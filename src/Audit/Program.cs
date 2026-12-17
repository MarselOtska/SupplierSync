using System.Text;
using System.Text.Json;
using Confluent.Kafka;
using Npgsql;
using SupplierSync;

// Independent consumer of stock-changed. Each consumer group keeps its own audit rows, so a replay is
// simply a new AUDIT_GROUP reading from the earliest offset while the live group carries on.
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<Audit>();
await builder.Build().RunAsync();

sealed class Audit(ILogger<Audit> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var group = Environment.GetEnvironmentVariable("AUDIT_GROUP") ?? "audit";
        await using var source = NpgsqlDataSource.Create(Platform.Env("DATABASE"));
        await source.CreateCommand("""
            CREATE TABLE IF NOT EXISTS audit_events (consumer_group text, event_id text, tenant text, sku text, quantity integer,
              version bigint, import_id uuid, topic_partition integer, topic_offset bigint, received timestamptz DEFAULT now(),
              PRIMARY KEY (consumer_group, event_id))
            """).ExecuteNonQueryAsync(ct);
        using (var admin = new AdminClientBuilder(new AdminClientConfig { BootstrapServers = Platform.Env("KAFKA_BOOTSTRAP") }).Build())
            try { await admin.CreateTopicsAsync([new Confluent.Kafka.Admin.TopicSpecification { Name = "stock-changed", NumPartitions = 3, ReplicationFactor = 1 }]); }
            catch (Confluent.Kafka.Admin.CreateTopicsException e) when (e.Results.All(r => r.Error.Code == ErrorCode.TopicAlreadyExists)) { }
        using var consumer = new ConsumerBuilder<string, string>(new ConsumerConfig
        {
            BootstrapServers = Platform.Env("KAFKA_BOOTSTRAP"),
            GroupId = group,
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = true,
            EnableAutoOffsetStore = false, // store an offset only after its row is durable: at-least-once
        }).Build();
        consumer.Subscribe("stock-changed");
        log.LogInformation("Audit consumer {group} subscribed to {topic}", group, "stock-changed");
        await Task.Yield();
        while (!ct.IsCancellationRequested)
        {
            var r = consumer.Consume(TimeSpan.FromSeconds(1));
            if (r == null || r.IsPartitionEOF) continue;
            var c = JsonSerializer.Deserialize<Change>(r.Message.Value)!;
            string? Header(string k) => r.Message.Headers.TryGetLastBytes(k, out var b) ? Encoding.UTF8.GetString(b) : null;
            await using var cmd = source.CreateCommand("""
                INSERT INTO audit_events (consumer_group,event_id,tenant,sku,quantity,version,import_id,topic_partition,topic_offset)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING
                """);
            foreach (var v in new object?[] { group, Header("event_id") ?? $"{c.Tenant}:{c.Sku}:{c.Version}", c.Tenant, c.Sku, c.Quantity, c.Version,
                         Guid.TryParse(Header("import_id"), out var id) ? id : DBNull.Value, r.Partition.Value, r.Offset.Value })
                cmd.Parameters.Add(new NpgsqlParameter { Value = v ?? DBNull.Value });
            await cmd.ExecuteNonQueryAsync(ct);
            consumer.StoreOffset(r);
        }
        consumer.Close();
    }
}
