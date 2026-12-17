using System.Text;
using System.Text.Json;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using SupplierSync;

/// <summary>
/// Relays StockChanged events from the outbox to the stock-changed topic, keyed by tenant:sku so each SKU
/// stays ordered within one partition. Disabled unless KAFKA_BOOTSTRAP is set.
/// </summary>
public sealed class Events(IDbContextFactory<Db> factory) : IDisposable
{
    public const string Topic = "stock-changed";
    public static bool Enabled => !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("KAFKA_BOOTSTRAP"));
    readonly Lazy<IProducer<string, string>> producer = new(() => new ProducerBuilder<string, string>(new ProducerConfig
    {
        BootstrapServers = Environment.GetEnvironmentVariable("KAFKA_BOOTSTRAP"),
        EnableIdempotence = true, // implies acks=all and ordered retries per partition
        LingerMs = 5,
    }).Build());

    public async Task Publish(CancellationToken ct)
    {
        if (!Enabled) { await Task.Delay(Timeout.Infinite, ct); return; }
        await using var db = await factory.CreateDbContextAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // One relay at a time across replicas, in commit order, so per-SKU versions reach the topic in order.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(4242)", ct);
        var jobs = await db.Jobs.FromSqlRaw("""SELECT * FROM "Jobs" WHERE NOT "Published" AND "Kind"='stock' ORDER BY "Created","Id" LIMIT 20""").ToListAsync(ct);
        var sends = new List<Task<DeliveryResult<string, string>>>();
        foreach (var j in jobs)
            foreach (var c in JsonSerializer.Deserialize<Change[]>(j.Payload)!)
            {
                var headers = new Headers { { "event_id", Encoding.UTF8.GetBytes($"{c.Tenant}:{c.Sku}:{c.Version}") }, { "import_id", Encoding.UTF8.GetBytes(j.ImportId.ToString()) } };
                if (j.Parent != null) headers.Add("traceparent", Encoding.UTF8.GetBytes(j.Parent));
                sends.Add(producer.Value.ProduceAsync(Topic, new Message<string, string> { Key = $"{c.Tenant}:{c.Sku}", Value = JsonSerializer.Serialize(c), Headers = headers }, ct));
            }
        await Task.WhenAll(sends); // throws on any failed delivery, leaving the jobs unpublished for a retry
        foreach (var j in jobs) { j.Published = true; j.Done = true; }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        if (jobs.Count == 0) await Task.Delay(250, ct);
    }
    public void Dispose() { if (producer.IsValueCreated) { producer.Value.Flush(TimeSpan.FromSeconds(5)); producer.Value.Dispose(); } }
}
