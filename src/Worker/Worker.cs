using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Net.Http.Json;
using System.Text.Json;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.EntityFrameworkCore;
using SupplierSync;

public class Catalog(IDbContextFactory<Db> factory, IAmazonS3 s3, IWorkQueue queue, Events events, ILogger<Catalog> log) : BackgroundService
{

    protected override Task ExecuteAsync(CancellationToken ct) => Task.WhenAll(
        Loop(Publish, ct), Loop(events.Publish, ct), Loop(ObserveQueues, ct), Loop(t => Consume("import", t), ct), Loop(t => Consume("sync", t), ct));
    static readonly Gauge<long> QueueAge = Platform.Meter.CreateGauge<long>("queue.oldest.observed", "s");
    static readonly Gauge<long> DeadLetters = Platform.Meter.CreateGauge<long>("queue.dead_letters");
    async Task ObserveQueues(CancellationToken ct)
    {
        foreach (var kind in new[] { "import", "sync" })
        {
            DeadLetters.Record(await queue.DeadLetters(kind, ct), new KeyValuePair<string, object?>("queue", kind));
            await using var db = await factory.CreateDbContextAsync(ct);
            var oldest = await db.Jobs.Where(j => j.Kind == kind && !j.Done).MinAsync(j => (DateTime?)j.Created, ct);
            QueueAge.Record(oldest == null ? 0 : (long)(DateTime.UtcNow - oldest.Value).TotalSeconds, new KeyValuePair<string, object?>("queue", kind));
        }
        await Task.Delay(5000, ct);
    }
    async Task Loop(Func<CancellationToken, Task> action, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try { await action(ct); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e) { log.LogError("Operation failed with {error_type}", e.GetType().Name); await Task.Delay(1000, ct); }
        }
    }
    async Task Publish(CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var jobs = await db.Jobs.FromSqlRaw("""SELECT * FROM "Jobs" WHERE NOT "Published" AND "Kind"<>'stock' ORDER BY "Id" LIMIT 10 FOR UPDATE SKIP LOCKED""").ToListAsync(ct);
        foreach (var j in jobs)
        {
            await queue.Send(j.Kind, j.Id.ToString(), j.Parent, ct); j.Published = true;
        }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        if (jobs.Count == 0) await Task.Delay(250, ct);
    }
    async Task Consume(string kind, CancellationToken ct)
    {
        foreach (var m in await queue.Receive(kind, ct))
        {
            ActivityContext.TryParse(m.TraceParent, null, true, out var parent);
            using var span = Platform.Traces.StartActivity(kind, ActivityKind.Consumer, parent);
            await using var db = await factory.CreateDbContextAsync(ct);
            try
            {
                var j = await db.Jobs.SingleAsync(x => x.Id == Guid.Parse(m.Body) && x.Kind == kind, ct);
                var i = await db.Imports.SingleAsync(x => x.Id == j.ImportId, ct);
                span?.SetTag("import_id", i.Id.ToString());
                span?.SetTag("tenant_id", i.Tenant);
                using var scope = log.BeginScope(new Dictionary<string, object?> { ["tenant_id"] = i.Tenant, ["import_id"] = i.Id, ["trace_id"] = Activity.Current?.TraceId.ToString() });
                if (!j.Done)
                {
                    if (kind == "import") await Process(db, i, ct);
                    else await DeliveryServices.Send(i, j, ct);
                    j.Done = true; await db.SaveChangesAsync(ct);
                    if (kind == "import" && i.Status == "failed")
                        await DeliveryServices.Notify($"Import {i.Id} failed validation. Review the reject report.", log, ct);
                    log.LogInformation("Committed {kind} job {job_id}", kind, j.Id);
                    if (Environment.GetEnvironmentVariable("CRASH_AFTER_JOB") == kind) Environment.Exit(73);
                }
                await queue.Ack(m, ct);
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                span?.SetStatus(ActivityStatusCode.Error);
                if (kind == "sync") Platform.Failures.Add(1);
                log.LogWarning("Job {job_id} attempt {attempt} failed with {error_type}", m.Body, m.Attempt, e.GetType().Name);
                await queue.Retry(m, ct);
                if (m.Attempt == 3 && Guid.TryParse(m.Body, out var jobId))
                    await DeliveryServices.Notify($"Job {jobId} failed three {kind} attempts. Check delivery and queue health.", log, ct);
            }
        }
    }
    async Task Process(Db db, Import i, CancellationToken ct)
    {
        var bucket = Platform.Env("BUCKET");
        var path = Path.GetTempFileName();
        var feed = Path.GetTempFileName();
        try
        {
            await using var report = new StreamWriter(path);
            await report.WriteLineAsync("line,reason");
            var status = "processed";
            try
            {
                await Download(bucket, i, feed, ct);
                var reader = Formats.Sniff(feed);
                Activity.Current?.SetTag("feed_format", reader.Format);
                // Structured formats are read once to the end before anything is applied, so a file that turns out
                // malformed halfway fails as a whole instead of leaving its first batches applied.
                if (reader is not CsvReader) await foreach (var _ in reader.Read(i.Tenant, feed, ct)) { }
                var batch = new List<Change>(); int rows = 0, rejects = 0;
                await foreach (var row in reader.Read(i.Tenant, feed, ct))
                {
                    rows++;
                    if (row.Change == null) { rejects++; await report.WriteLineAsync($"{row.Line},invalid_record"); }
                    else batch.Add(row.Change);
                    if (rows % 250 == 0) { await Apply(db, i, batch, rows, rejects, ct); batch.Clear(); }
                }
                await Apply(db, i, batch, rows, rejects, ct);
            }
            catch (FeedException e)
            {
                // A whole-file problem is final: report it and finish the job, so the message is not redelivered forever.
                await report.WriteLineAsync($"{(e.Fatal ? 0 : 1)},{e.Message}"); i.Rejects = Math.Max(i.Rejects, 1);
                if (e.Fatal) status = "failed";
                log.LogWarning("Import feed rejected with {reason}", e.Message);
            }
            await report.FlushAsync(ct);
            if (i.Rejects > 0) await s3.PutObjectAsync(new PutObjectRequest { BucketName = bucket, Key = $"{i.Tenant}/{i.Id}/rejects.csv", FilePath = path }, ct);
            if (status == "processed")
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO inventory_history(id,tenant,units)
                    SELECT {i.Id},{i.Tenant},coalesce(sum("Quantity"),0) FROM "Stocks" WHERE "Tenant"={i.Tenant}
                    ON CONFLICT(id) DO NOTHING
                    """,ct);
            i.Status = status; Platform.Duration.Record((DateTime.UtcNow - i.Created).TotalSeconds);
        }
        finally { File.Delete(path); File.Delete(feed); }
    }
    async Task Download(string bucket, Import i, string feed, CancellationToken ct)
    {
        using var obj = await s3.GetObjectAsync(new GetObjectRequest { BucketName = bucket, Key = Platform.Key(i), VersionId = i.ObjectVersion }, ct);
        if (obj.ContentLength > Formats.MaxBytes) throw new FeedException("feed_too_large");
        await using var file = File.Create(feed);
        var buffer = new byte[81920]; long total = 0; int n;
        while ((n = await obj.ResponseStream.ReadAsync(buffer, ct)) > 0)
        {
            // Do not trust the declared length alone.
            if ((total += n) > Formats.MaxBytes) throw new FeedException("feed_too_large");
            await file.WriteAsync(buffer.AsMemory(0, n), ct);
        }
    }
    static async Task Apply(Db db, Import i, List<Change> batch, int rows, int rejects, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        int claimed = await db.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "Imports" SET "Rows"={rows},"Rejects"={rejects} WHERE "Id"={i.Id} AND "Rows"<{rows}""", ct);
        if (claimed > 0)
        {
            var changed = new List<Change>();
            foreach (var c in batch.OrderBy(c => c.Sku, StringComparer.Ordinal))
            {
                int count = await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO "Stocks" ("Tenant","Sku","Quantity","Version") VALUES({c.Tenant},{c.Sku},{c.Quantity},{c.Version})
                    ON CONFLICT ("Tenant","Sku") DO UPDATE SET "Quantity"=excluded."Quantity","Version"=excluded."Version"
                    WHERE "Stocks"."Version"<excluded."Version"
                    """, ct);
                if (count > 0) changed.Add(c);
            }
            if (changed.Count > 0)
            {
                var payload = JsonSerializer.Serialize(changed);
                db.Add(new Job { Kind = "sync", ImportId = i.Id, Payload = payload });
                // StockChanged events share the outbox transaction; only written when Kafka audit is enabled.
                if (Events.Enabled) db.Add(new Job { Kind = "stock", ImportId = i.Id, Payload = payload });
            }
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        // SQL owns checkpoint fields, so tracked values must match before final status save.
        await db.Entry(i).ReloadAsync(ct);
    }
}
