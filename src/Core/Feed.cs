using System.Globalization;
using System.Text.RegularExpressions;
namespace SupplierSync;

public static partial class Feed
{
    [GeneratedRegex(@"^[A-Za-z0-9._-]{1,80}$")] private static partial Regex Sku();
    public static Change? Parse(string tenant, string line)
    {
        var fields = line.Split(',');
        return fields.Length == 3 ? Parse(tenant, fields[0], fields[1], fields[2]) : null;
    }
    // One validation rule set for every feed format: SKU pattern, non-negative integer quantity, version >= 1.
    public static Change? Parse(string tenant, string? sku, string? quantityText, string? versionText)
    {
        if (sku == null || !Sku().IsMatch(sku) ||
           !int.TryParse(quantityText, NumberStyles.None, CultureInfo.InvariantCulture, out var quantity) ||
           !long.TryParse(versionText, NumberStyles.None, CultureInfo.InvariantCulture, out var version) || version < 1) return null;
        return new(tenant, sku, quantity, version);
    }
}
