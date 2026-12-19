using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using SupplierSync;

public static class DeliveryServices
{
    static string? Setting(string name) => Environment.GetEnvironmentVariable(name);
    static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false })
    { Timeout = TimeSpan.FromSeconds(30) };

    public static async Task Send(Import import, Job job, CancellationToken ct)
    {
        var woo = Setting("WOO_URL");
        var production = import.Tenant != Platform.Env("TENANT") && !string.IsNullOrWhiteSpace(woo) && import.Tenant == Setting("WOO_TENANT");
        using var request = new HttpRequestMessage(HttpMethod.Put, production
            ? woo!.TrimEnd('/') + "/wp-json/suppliersync/v1/stock"
            : Platform.Env("STOREFRONT") + "/fake/stock");
        if (production)
        {
            if (request.RequestUri?.Scheme != "https") throw new InvalidOperationException("WooCommerce requires HTTPS.");
            var credentials = Platform.Env("WOO_USER") + ":" + Platform.Env("WOO_APP_PASSWORD");
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(credentials)));
        }
        else request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Workspaces.KeyFor(import.Tenant));
        request.Content = new StringContent(job.Payload, Encoding.UTF8, "application/json");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        if (!production) timeout.CancelAfter(TimeSpan.FromSeconds(5));
        using var response = await Client.SendAsync(request, timeout.Token);
        response.EnsureSuccessStatusCode();
        if (production)
        {
            var result = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (!result.GetProperty("accepted").GetBoolean()) throw new InvalidOperationException("Store rejected delivery.");
        }
    }

    public static async Task Notify(string message, ILogger logger, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(8));
        if (Setting("SLACK_WEBHOOK") is { Length: > 0 } webhook)
        {
            try
            {
                using var response = await Client.PostAsJsonAsync(webhook,new { text = message },timeout.Token);
                response.EnsureSuccessStatusCode();
            }
            catch(Exception e) { logger.LogWarning("Slack alert failed ({error})",e.GetType().Name); }
        }
        if (Setting("SMTP_HOST") is { Length: > 0 } host)
        {
            try
            {
                using var smtp = new SmtpClient(host,int.Parse(Setting("SMTP_PORT") ?? "587")) { EnableSsl = true };
                if (Setting("SMTP_USER") is { Length: > 0 } user)
                    smtp.Credentials = new NetworkCredential(user,Platform.Env("SMTP_PASSWORD"));
                using var email = new MailMessage(Platform.Env("ALERT_FROM"),Platform.Env("ALERT_TO"),"SupplierSync delivery alert",message);
                await smtp.SendMailAsync(email,timeout.Token);
            }
            catch(Exception e) { logger.LogWarning("Email alert failed ({error})",e.GetType().Name); }
        }
    }
}
