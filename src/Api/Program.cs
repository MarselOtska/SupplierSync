using Scalar.AspNetCore;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.EntityFrameworkCore;
using SupplierSync;

var builder = WebApplication.CreateBuilder(args);
Platform.Configure(builder, "ingestion");
builder.Services.AddOpenApi();
var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<Db>();
    await db.Database.EnsureCreatedAsync();
    await Operations.Migrate(db);
    await db.Database.ExecuteSqlRawAsync("""
      CREATE TABLE IF NOT EXISTS destination (tenant text, sku text, quantity integer, version bigint, PRIMARY KEY(tenant,sku));
      CREATE TABLE IF NOT EXISTS fault (singleton boolean primary key default true, mode text);
      """);
}
app.MapOpenApi();
app.MapScalarApiReference();
Operations.Register(app);
var bucket = Platform.Env("BUCKET");
using var signer = Platform.S3(Environment.GetEnvironmentVariable("PUBLIC_AWS_ENDPOINT") ?? Environment.GetEnvironmentVariable("AWS_ENDPOINT"));
var protocol = signer.Config.ServiceURL?.StartsWith("http://") == true ? Protocol.HTTP : Protocol.HTTPS;
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Path.StartsWithSegments("/health") || ctx.Request.Path.StartsWithSegments("/scalar") || ctx.Request.Path.StartsWithSegments("/openapi")) { await next(); return; }
    var tenant = Workspaces.Identify(ctx.Request.Headers.Authorization.ToString());
    if (tenant == null) { ctx.Response.StatusCode = 401; return; }
    ctx.Items["tenant"] = tenant;
    using var span = Platform.Traces.StartActivity(ctx.Request.Method + " " + ctx.Request.Path);
    await next();
});
app.MapGet("/health/live", () => Results.Ok());
app.MapGet("/health/ready", async (Db db) => await db.Database.CanConnectAsync() ? Results.Ok() : Results.StatusCode(503));
app.MapPost("/imports", async (Db db, HttpContext ctx, string? supplier) =>
{
    var tenant = Operations.Tenant(ctx);
    var name = supplier?.Trim() ?? "General";
    if (name.Length is 0 or > 80) return Results.BadRequest("Invalid supplier");
    if (name != "General" && !await db.Database.SqlQuery<int>($"SELECT 1 AS \"Value\" FROM suppliers WHERE tenant={tenant} AND name={name}").AnyAsync())
        return Results.BadRequest("Unknown supplier");
    var i = new Import { Id = Guid.NewGuid(), Tenant = tenant, Supplier = name }; db.Add(i); await db.SaveChangesAsync();
    var uploadUrl = await signer.GetPreSignedURLAsync(new() { Protocol = protocol, BucketName = bucket, Key = Platform.Key(i), Verb = HttpVerb.PUT, Expires = DateTime.UtcNow.AddMinutes(10) });
    return Results.Created($"/imports/{i.Id}", new { i.Id, uploadUrl });
});
app.MapPost("/imports/{id:guid}/finalize", async (Guid id, Db db, IAmazonS3 s3, HttpContext ctx) =>
{
    var tenant = Operations.Tenant(ctx);
    await using var tx = await db.Database.BeginTransactionAsync();
    var i = await db.Imports.FromSqlInterpolated($"""SELECT * FROM "Imports" WHERE "Id"={id} FOR UPDATE""").SingleOrDefaultAsync();
    if (i == null || i.Tenant != tenant) return Results.NotFound();
    if (i.Status == "awaiting_upload")
    {
        GetObjectMetadataResponse meta;
        try { meta = await s3.GetObjectMetadataAsync(bucket, Platform.Key(i)); }
        catch (AmazonS3Exception e) when ((int)e.StatusCode == 404) { return Results.Conflict("Upload missing"); }
        if (string.IsNullOrEmpty(meta.VersionId) || meta.VersionId == "null") return Results.Problem("Bucket versioning required");
        i.ObjectVersion = meta.VersionId; i.Status = "queued";
        db.Add(new Job { ImportId = id, Kind = "import", Payload = "" }); await db.SaveChangesAsync();
    }
    await tx.CommitAsync(); return Results.Accepted($"/imports/{id}", new { id, statusUrl = $"/imports/{id}" });
});
app.MapGet("/imports/{id:guid}", async (Guid id, Db db, HttpContext ctx) =>
{
    var tenant = Operations.Tenant(ctx);
    var i = await db.Imports.SingleOrDefaultAsync(x => x.Id == id && x.Tenant == tenant);
    if (i == null) return Results.NotFound();
    var delivered = await db.Jobs.CountAsync(x => x.ImportId == id && x.Kind == "sync" && x.Done);
    var pending = await db.Jobs.CountAsync(x => x.ImportId == id && x.Kind == "sync" && !x.Done);
    var rejectUrl = i.Rejects > 0 && i.Status is "processed" or "failed" ? await signer.GetPreSignedURLAsync(new() { Protocol = protocol, BucketName = bucket, Key = $"{tenant}/{id}/rejects.csv", Expires = DateTime.UtcNow.AddMinutes(10) }) : null;
    return Results.Ok(new { i.Id, i.Status, i.Rows, i.Rejects, pending, delivered, rejectUrl });
});
app.MapPost("/fake/fault/{mode}", async (string mode, Db db, HttpContext ctx) =>
{
    var tenant = Operations.Tenant(ctx);
    if (!new[] { "healthy", "offline", "throttle", "timeout" }.Contains(mode)) return Results.BadRequest();
    await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO storefront_modes VALUES({tenant},{mode}) ON CONFLICT(tenant) DO UPDATE SET mode=excluded.mode"); return Results.NoContent();
});
app.MapPut("/fake/stock", async (Change[] changes, Db db, HttpContext ctx) =>
{
    var tenant = Operations.Tenant(ctx);
    var mode = await db.Database.SqlQuery<string>($"SELECT mode AS \"Value\" FROM storefront_modes WHERE tenant={tenant}").SingleOrDefaultAsync();
    if (mode == "offline") return Results.StatusCode(503);
    if (mode == "throttle") return Results.StatusCode(429);
    if (changes.Any(x => x.Tenant != tenant)) return Results.StatusCode(403);
    await using var tx = await db.Database.BeginTransactionAsync();
    foreach (var c in changes.OrderBy(c => c.Sku, StringComparer.Ordinal))
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO destination VALUES({c.Tenant},{c.Sku},{c.Quantity},{c.Version}) ON CONFLICT(tenant,sku) DO UPDATE SET quantity=excluded.quantity, version=excluded.version WHERE destination.version<excluded.version");
    await tx.CommitAsync();
    if (mode == "timeout") await Task.Delay(7000);
    return Results.NoContent();
});
app.MapGet("/fake/stock/{sku}", async (string sku, Db db, HttpContext ctx) => await db.Database.SqlQuery<Change>($"SELECT tenant AS \"Tenant\",sku AS \"Sku\",quantity AS \"Quantity\",version AS \"Version\" FROM destination WHERE tenant={Operations.Tenant(ctx)} AND sku={sku}").SingleOrDefaultAsync());
app.Run();
