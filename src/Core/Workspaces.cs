using System.Text.Json;
using System.Text.RegularExpressions;

namespace SupplierSync;

public static class Workspaces
{
    static readonly Dictionary<string,string> Keys = Load();
    static Dictionary<string,string> Load()
    {
        var keys = JsonSerializer.Deserialize<Dictionary<string,string>>(
            Environment.GetEnvironmentVariable("TENANT_KEYS") is { Length: > 0 } json ? json : "{}")!;
        keys.Add(Platform.Env("TENANT"), Platform.Env("API_TOKEN"));
        if (keys.Any(pair => !Regex.IsMatch(pair.Key, @"\A[A-Za-z0-9_-]{1,60}\z") ||
            string.IsNullOrWhiteSpace(pair.Value)) || keys.Values.Distinct().Count() != keys.Count)
            throw new InvalidOperationException("Each tenant needs a unique, nonempty API key and a safe identifier.");
        return keys;
    }
    public static string? Identify(string authorization) =>
        Keys.FirstOrDefault(pair => authorization == "Bearer " + pair.Value).Key;
    public static string KeyFor(string tenant) => Keys[tenant];
}
