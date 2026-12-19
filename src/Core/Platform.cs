using System.Diagnostics;
using System.Diagnostics.Metrics;
using Amazon.S3;
using Amazon.SQS;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace SupplierSync;

public class Import
{
    public Guid Id { get; set; }
    public required string Tenant { get; set; }
    public string Supplier { get; set; } = "General";
    public string Status { get; set; } = "awaiting_upload";
    public string? ObjectVersion { get; set; }
    public int Rows { get; set; }
    public int Rejects { get; set; }
    public DateTime Created { get; set; } = DateTime.UtcNow;
}
public record Change(string Tenant, string Sku, int Quantity, long Version);
public class Stock
{
    public required string Tenant { get; set; }
    public required string Sku { get; set; }
    public int Quantity { get; set; }
    public long Version { get; set; }
}
public class Job
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime Created { get; set; } = DateTime.UtcNow;
    public Guid ImportId { get; set; }
    public required string Kind { get; set; }
    public required string Payload { get; set; }
    public string? Parent { get; set; } = Activity.Current?.Id;
    public bool Published { get; set; }
    public bool Done { get; set; }
}
public class Db(DbContextOptions<Db> options) : DbContext(options)
{
    public DbSet<Import> Imports => Set<Import>();
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<Stock> Stocks => Set<Stock>();
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Stock>().HasKey(x => new { x.Tenant, x.Sku });
        b.Entity<Job>().HasIndex(x => new { x.Published, x.Id });
        b.Entity<Job>().HasIndex(x => x.ImportId);
    }
}
public static class Platform
{
    public static string Env(string key) => Environment.GetEnvironmentVariable(key) ?? throw new InvalidOperationException(key + " required");
    public static string Key(Import i) => $"{i.Tenant}/{i.Id}/raw.csv";
    public static readonly ActivitySource Traces = new("SupplierSync");
    public static readonly Meter Meter = new("SupplierSync");
    public static readonly Histogram<double> Duration = Meter.CreateHistogram<double>("import.duration", "s");
    public static readonly Counter<long> Failures = Meter.CreateCounter<long>("sync.failures");
    public static void Configure(IHostApplicationBuilder b, string service)
    {
        b.Logging.AddFilter("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);
        b.Services.AddDbContextFactory<Db>(o => o.UseNpgsql(Env("DATABASE")));
        b.Services.AddSingleton<IAmazonS3>(_ => S3(Environment.GetEnvironmentVariable("AWS_ENDPOINT")));
        b.Services.AddSingleton<IAmazonSQS>(_ => new AmazonSQSClient(new AmazonSQSConfig { ServiceURL = Environment.GetEnvironmentVariable("AWS_ENDPOINT") }));
        b.Services.AddOpenTelemetry().ConfigureResource(r => r.AddService(service))
            .WithTracing(t => t.SetSampler(new AlwaysOnSampler()).AddAspNetCoreInstrumentation().AddSource("SupplierSync").AddOtlpExporter())
            .WithMetrics(m => m.AddMeter("SupplierSync").AddOtlpExporter());
        b.Logging.AddOpenTelemetry(o => { o.IncludeScopes = true; o.SetResourceBuilder(ResourceBuilder.CreateDefault().AddService(service)); o.AddOtlpExporter(); });
    }
    public static AmazonS3Client S3(string? endpoint) => new(new AmazonS3Config { ServiceURL = endpoint, ForcePathStyle = endpoint != null });
}
