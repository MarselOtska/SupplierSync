using System.Text;
using System.Threading.Channels;
using Amazon.SQS;
using Amazon.SQS.Model;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using SupplierSync;

/// <summary>A work-queue transport: SQS on AWS, RabbitMQ for a self-hosted customer. One per deployment, never chained.</summary>
public interface IWorkQueue
{
    Task Send(string kind, string body, string? traceparent, CancellationToken ct);
    Task<IReadOnlyList<Delivery>> Receive(string kind, CancellationToken ct);
    Task Ack(Delivery d, CancellationToken ct);
    /// <summary>Return the message for a later attempt. The broker dead-letters it once its delivery budget is spent.</summary>
    Task Retry(Delivery d, CancellationToken ct);
    Task<long> DeadLetters(string kind, CancellationToken ct);
}
public record Delivery(string Kind, string Body, string? TraceParent, int Attempt, object Handle);

public class SqsQueue(IAmazonSQS sqs) : IWorkQueue
{
    static string Url(string kind) => Platform.Env(kind.ToUpperInvariant() + "_QUEUE");
    public async Task Send(string kind, string body, string? traceparent, CancellationToken ct)
    {
        var request = new SendMessageRequest { QueueUrl = Url(kind), MessageBody = body };
        if (traceparent != null) request.MessageAttributes = new() { ["traceparent"] = new() { DataType = "String", StringValue = traceparent } };
        await sqs.SendMessageAsync(request, ct);
    }
    public async Task<IReadOnlyList<Delivery>> Receive(string kind, CancellationToken ct)
    {
        var res = await sqs.ReceiveMessageAsync(new ReceiveMessageRequest { QueueUrl = Url(kind), WaitTimeSeconds = 5, VisibilityTimeout = 120, MessageAttributeNames = ["All"], MessageSystemAttributeNames = ["ApproximateReceiveCount"] }, ct);
        return (res.Messages ?? []).Select(m => new Delivery(kind, m.Body, m.MessageAttributes?.GetValueOrDefault("traceparent")?.StringValue,
            int.Parse(m.Attributes["ApproximateReceiveCount"]), m.ReceiptHandle)).ToList();
    }
    public Task Ack(Delivery d, CancellationToken ct) => sqs.DeleteMessageAsync(Url(d.Kind), (string)d.Handle, ct);
    public Task Retry(Delivery d, CancellationToken ct) =>
        sqs.ChangeMessageVisibilityAsync(Url(d.Kind), (string)d.Handle, Math.Min(60, 1 << Math.Min(d.Attempt, 6)), ct);
    public async Task<long> DeadLetters(string kind, CancellationToken ct) =>
        (await sqs.GetQueueAttributesAsync(Url(kind) + "-dlq", ["ApproximateNumberOfMessages"], ct)).ApproximateNumberOfMessages;
}

/// <summary>
/// Quorum queues with a delivery limit and a dead-letter route to {kind}-dlq, publisher confirms,
/// manual acknowledgements and a bounded prefetch. Mirrors the SQS redrive policy of five receives.
/// </summary>
public sealed class RabbitQueue : IWorkQueue, IAsyncDisposable
{
    readonly SemaphoreSlim gate = new(1, 1);
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, (IChannel Channel, Channel<Delivery> Inbox)> consumers = new();
    IConnection? connection;
    IChannel? publisher;
    static readonly ushort Prefetch = ushort.Parse(Environment.GetEnvironmentVariable("RABBITMQ_PREFETCH") ?? "10");
    static readonly int DeliveryLimit = int.Parse(Environment.GetEnvironmentVariable("RABBITMQ_DELIVERY_LIMIT") ?? "5");

    async Task<IChannel> Publisher(CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (publisher is { IsOpen: true }) return publisher;
            connection ??= await new ConnectionFactory { Uri = new Uri(Platform.Env("RABBITMQ_URL")), ClientProvidedName = "catalog" }.CreateConnectionAsync(ct);
            // Tracking makes BasicPublishAsync wait for the broker confirm and throw on nack or return.
            publisher = await connection.CreateChannelAsync(new CreateChannelOptions(true, true), ct);
            foreach (var kind in new[] { "import", "sync" })
            {
                await publisher.QueueDeclareAsync(kind + "-dlq", true, false, false, new Dictionary<string, object?> { ["x-queue-type"] = "quorum" }, cancellationToken: ct);
                await publisher.QueueDeclareAsync(kind, true, false, false, new Dictionary<string, object?>
                {
                    ["x-queue-type"] = "quorum",
                    ["x-delivery-limit"] = DeliveryLimit - 1,
                    ["x-dead-letter-exchange"] = "",
                    ["x-dead-letter-routing-key"] = kind + "-dlq",
                }, cancellationToken: ct);
            }
            return publisher;
        }
        finally { gate.Release(); }
    }
    public async Task Send(string kind, string body, string? traceparent, CancellationToken ct)
    {
        var channel = await Publisher(ct);
        var props = new BasicProperties { Persistent = true, MessageId = body };
        if (traceparent != null) props.Headers = new Dictionary<string, object?> { ["traceparent"] = traceparent };
        await channel.BasicPublishAsync("", kind, true, props, Encoding.UTF8.GetBytes(body), ct);
    }
    async Task<(IChannel Channel, Channel<Delivery> Inbox)> Consumer(string kind, CancellationToken ct)
    {
        if (consumers.TryGetValue(kind, out var existing) && existing.Channel.IsOpen) return existing;
        await Publisher(ct);
        var channel = await connection!.CreateChannelAsync(cancellationToken: ct);
        await channel.BasicQosAsync(0, Prefetch, false, ct);
        var inbox = Channel.CreateUnbounded<Delivery>();
        var consumer = new AsyncEventingBasicConsumer(channel);
        consumer.ReceivedAsync += (_, e) =>
        {
            var headers = e.BasicProperties.Headers;
            object? Get(string key) => headers != null && headers.TryGetValue(key, out var v) ? v : null;
            string? Header(string key) => Get(key) switch { byte[] b => Encoding.UTF8.GetString(b), string s => s, _ => null };
            // Quorum queues report earlier failed deliveries in x-delivery-count.
            var previous = Get("x-delivery-count") is { } n ? Convert.ToInt32(n) : 0;
            inbox.Writer.TryWrite(new Delivery(kind, Encoding.UTF8.GetString(e.Body.Span), Header("traceparent"), previous + 1, e.DeliveryTag));
            return Task.CompletedTask;
        };
        await channel.BasicConsumeAsync(kind, false, consumer, ct);
        consumers[kind] = (channel, inbox);
        return consumers[kind];
    }
    public async Task<IReadOnlyList<Delivery>> Receive(string kind, CancellationToken ct)
    {
        var (_, inbox) = await Consumer(kind, ct);
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(ct);
        wait.CancelAfter(TimeSpan.FromSeconds(5));
        var list = new List<Delivery>();
        try { if (await inbox.Reader.WaitToReadAsync(wait.Token)) while (list.Count < Prefetch && inbox.Reader.TryRead(out var d)) list.Add(d); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
        return list;
    }
    public Task Ack(Delivery d, CancellationToken ct) => consumers[d.Kind].Channel.BasicAckAsync((ulong)d.Handle, false, ct).AsTask();
    public async Task Retry(Delivery d, CancellationToken ct)
    {
        // RabbitMQ has no per-message visibility delay; hold the prefetch slot briefly, then requeue.
        await Task.Delay(TimeSpan.FromMilliseconds(Math.Min(5000, 100 << Math.Min(d.Attempt, 6))), ct);
        await consumers[d.Kind].Channel.BasicNackAsync((ulong)d.Handle, false, true, ct);
    }
    public async Task<long> DeadLetters(string kind, CancellationToken ct) => await (await Publisher(ct)).MessageCountAsync(kind + "-dlq", ct);
    public async ValueTask DisposeAsync()
    {
        if (connection != null) await connection.CloseAsync();
    }
}
