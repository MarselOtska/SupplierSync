using Microsoft.EntityFrameworkCore;
using SupplierSync;

public record SupplierInput(string Name, int IntervalHours);
public record SupplierInfo(string Name, int IntervalHours, DateTime? LastImport);
public record StockSummary(long Products, long Units, long Empty);
public record InventoryPoint(DateTime At, long Units);
public static class Operations
{
    public static string Tenant(HttpContext context) => (string)context.Items["tenant"]!;
    public static async Task Migrate(Db db)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlRawAsync("""
            SELECT pg_advisory_xact_lock(768329);
            CREATE TABLE IF NOT EXISTS schema_versions(version int PRIMARY KEY, applied timestamptz DEFAULT now());
            CREATE TABLE IF NOT EXISTS suppliers(tenant text, name text, hours int NOT NULL, PRIMARY KEY(tenant,name));
            ALTER TABLE "Imports" ADD COLUMN IF NOT EXISTS "Supplier" text NOT NULL DEFAULT 'General';
            CREATE TABLE IF NOT EXISTS storefront_modes(tenant text PRIMARY KEY, mode text NOT NULL);
            CREATE TABLE IF NOT EXISTS inventory_history(id uuid PRIMARY KEY,tenant text,recorded timestamptz DEFAULT now(),units bigint);
            CREATE INDEX IF NOT EXISTS inventory_history_by_time ON inventory_history(tenant,recorded DESC);
            CREATE INDEX IF NOT EXISTS imports_by_tenant ON "Imports"("Tenant","Created" DESC);
            INSERT INTO schema_versions(version) VALUES(1) ON CONFLICT DO NOTHING;
            """);
        await tx.CommitAsync();
    }
    public static void Register(WebApplication app)
    {
        app.MapGet("/workspace",async (HttpContext ctx,Db db) =>
        {
            var tenant = Tenant(ctx);
            var suppliers = await db.Database.SqlQuery<SupplierInfo>($"""
                SELECT s.name AS "Name",s.hours AS "IntervalHours", max(i."Created") AS "LastImport"
                FROM suppliers s LEFT JOIN "Imports" i ON i."Supplier"=s.name AND i."Tenant"=s.tenant AND i."Status"='processed'
                WHERE s.tenant={tenant} GROUP BY s.name,s.hours ORDER BY s.name
                """).ToListAsync();
            var history = await db.Imports.Where(i=>i.Tenant==tenant && i.Status!="awaiting_upload")
                .OrderByDescending(i=>i.Created).Take(50).Select(i=>new {
                    i.Id,i.Supplier,i.Status,i.Rows,i.Rejects,i.Created,
                    pending=db.Jobs.Count(j=>j.ImportId==i.Id && j.Kind=="sync" && !j.Done)
                }).ToListAsync();
            var inventory = await db.Database.SqlQuery<StockSummary>($"""
                SELECT count(*) AS "Products",coalesce(sum("Quantity"),0) AS "Units",
                count(*) FILTER(WHERE "Quantity"=0) AS "Empty" FROM "Stocks" WHERE "Tenant"={tenant}
                """).SingleAsync();
            var trend = await db.Database.SqlQuery<InventoryPoint>($"""
                SELECT recorded AS "At",units AS "Units" FROM inventory_history
                WHERE tenant={tenant} ORDER BY recorded DESC LIMIT 20
                """).ToListAsync();
            trend.Reverse();
            var mode=await db.Database.SqlQuery<string>($"SELECT mode AS \"Value\" FROM storefront_modes WHERE tenant={tenant}").SingleOrDefaultAsync();
            return Results.Ok(new {tenant,suppliers,history,inventory,trend,mode=mode??"healthy"});
        });
        app.MapPut("/suppliers",async (SupplierInput input,HttpContext ctx,Db db) =>
        {
            var name=input.Name?.Trim();
            if(string.IsNullOrEmpty(name)||name=="General"||name.Length>80||input.IntervalHours is < 1 or > 8760)
                return Results.BadRequest("Enter a supplier name and an interval between 1 and 8760 hours.");
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO suppliers VALUES({Tenant(ctx)},{name},{input.IntervalHours})
                ON CONFLICT(tenant,name) DO UPDATE SET hours=excluded.hours
                """);
            return Results.NoContent();
        });
    }
}
