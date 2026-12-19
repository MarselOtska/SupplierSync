using System.IO.Compression;
using System.Runtime.CompilerServices;
using System.Text.Json;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
namespace SupplierSync;

/// <summary>One parsed record. Change is null when the record is rejected; Line is the number shown in the reject report.</summary>
public record FeedRow(int Line, Change? Change);

/// <summary>Whole-file problem. Fatal marks the import failed; non-fatal (bad header) keeps the existing processed-with-one-reject behaviour.</summary>
public class FeedException(string reason, bool fatal = true) : Exception(reason)
{
    public bool Fatal { get; } = fatal;
}

public interface IFeedReader
{
    string Format { get; }
    IAsyncEnumerable<FeedRow> Read(string tenant, string path, CancellationToken ct);
}

/// <summary>Picks a reader from the first bytes of the file, so the API and upload contract stay format-agnostic.</summary>
public static class Formats
{
    public static long MaxBytes => long.TryParse(Environment.GetEnvironmentVariable("MAX_FEED_BYTES"), out var b) ? b : 50L * 1024 * 1024;

    public static IFeedReader Sniff(string path)
    {
        Span<byte> head = stackalloc byte[64];
        int n;
        using (var f = File.OpenRead(path)) n = f.Read(head);
        head = head[..n];
        if (head.StartsWith("PK\x03\x04"u8)) return new XlsxReader();
        if (head.StartsWith((ReadOnlySpan<byte>)[0xEF, 0xBB, 0xBF])) head = head[3..];
        foreach (var b in head)
        {
            if (b is (byte)' ' or (byte)'\t' or (byte)'\r' or (byte)'\n') continue;
            if (b == (byte)'[') return new JsonFeedReader();
            break;
        }
        return new CsvReader();
    }
}

public class CsvReader : IFeedReader
{
    public string Format => "csv";
    public async IAsyncEnumerable<FeedRow> Read(string tenant, string path, [EnumeratorCancellation] CancellationToken ct)
    {
        using var reader = new StreamReader(path);
        if (await reader.ReadLineAsync(ct) != "sku,quantity,version") throw new FeedException("invalid_header", fatal: false);
        int line = 1;
        while (await reader.ReadLineAsync(ct) is { } text) yield return new(++line, Feed.Parse(tenant, text));
    }
}

/// <summary>Top-level array of {"sku","quantity","version"} objects, streamed one element at a time.</summary>
public class JsonFeedReader : IFeedReader
{
    static readonly JsonSerializerOptions Options = new() { MaxDepth = 4 };
    public string Format => "json";
    public async IAsyncEnumerable<FeedRow> Read(string tenant, string path, [EnumeratorCancellation] CancellationToken ct)
    {
        await using var stream = File.OpenRead(path);
        var items = JsonSerializer.DeserializeAsyncEnumerable<JsonElement>(stream, Options, ct);
        var e = items.GetAsyncEnumerator(ct);
        int index = 0;
        try
        {
            while (true)
            {
                try { if (!await e.MoveNextAsync()) break; }
                catch (JsonException) { throw new FeedException("malformed_json"); }
                yield return new(++index, ToChange(tenant, e.Current));
            }
        }
        finally { await e.DisposeAsync(); }
    }
    static Change? ToChange(string tenant, JsonElement o)
    {
        if (o.ValueKind != JsonValueKind.Object) return null;
        string? Text(string name, JsonValueKind kind) =>
            o.TryGetProperty(name, out var v) && v.ValueKind == kind ? (kind == JsonValueKind.String ? v.GetString() : v.GetRawText()) : null;
        // Raw numeric text goes through the same integer rules as CSV, so 1.5, 1e3 and -2 are rejected.
        return Feed.Parse(tenant, Text("sku", JsonValueKind.String), Text("quantity", JsonValueKind.Number), Text("version", JsonValueKind.Number));
    }
}

/// <summary>First worksheet, header row naming sku, quantity and version in any order. Cached cell values only; formulas and macros are never evaluated.</summary>
public class XlsxReader : IFeedReader
{
    const int MaxEntries = 200;
    static long MaxUnpacked => Formats.MaxBytes * 4;
    public string Format => "xlsx";

    /// <summary>Zip-bomb guard, run before the Open XML SDK touches the package.</summary>
    public static void Guard(string path)
    {
        ZipArchive zip;
        try { zip = ZipFile.OpenRead(path); }
        catch (InvalidDataException) { throw new FeedException("malformed_xlsx"); }
        using (zip)
        {
            if (zip.Entries.Count > MaxEntries) throw new FeedException("xlsx_too_many_entries");
            long total = 0;
            foreach (var entry in zip.Entries)
            {
                total += entry.Length;
                if (total > MaxUnpacked || (entry.CompressedLength > 0 && entry.Length / entry.CompressedLength > 200)) throw new FeedException("xlsx_unpacked_too_large");
            }
        }
    }

    public async IAsyncEnumerable<FeedRow> Read(string tenant, string path, [EnumeratorCancellation] CancellationToken ct)
    {
        Guard(path);
        SpreadsheetDocument doc;
        // Declared zip sizes can lie, so the SDK also caps characters per part as it reads.
        try { doc = SpreadsheetDocument.Open(path, false, new OpenSettings { MaxCharactersInPart = MaxUnpacked }); }
        catch (Exception e) when (e is OpenXmlPackageException or InvalidDataException or IOException) { throw new FeedException("malformed_xlsx"); }
        using (doc)
        {
            var book = doc.WorkbookPart ?? throw new FeedException("malformed_xlsx");
            var strings = book.SharedStringTablePart?.SharedStringTable?.Elements<SharedStringItem>().Select(s => s.InnerText).ToArray() ?? [];
            var first = book.Workbook?.Sheets?.Elements<Sheet>().FirstOrDefault() ?? throw new FeedException("xlsx_no_sheet");
            if (first.Id?.Value is not { } id || book.GetPartById(id) is not WorksheetPart sheet) throw new FeedException("xlsx_no_sheet");
            using var reader = new OpenXmlPartReader(sheet, new OpenXmlPartReaderOptions { MaxCharactersInPart = MaxUnpacked });
            int[]? columns = null; // positions of sku, quantity, version
            int rowNumber = 0;
            while (true)
            {
                bool more;
                try { more = reader.Read(); }
                catch (System.Xml.XmlException) { throw new FeedException("malformed_xlsx"); }
                if (!more) break;
                if (reader.ElementType != typeof(Row) || !reader.IsStartElement) continue;
                var row = (Row)reader.LoadCurrentElement()!;
                rowNumber = row.RowIndex?.Value is { } r ? (int)r : rowNumber + 1;
                var cells = new Dictionary<int, string?>();
                foreach (var c in row.Elements<Cell>()) cells[Column(c.CellReference?.Value, cells.Count)] = Value(c, strings);
                if (columns == null)
                {
                    if (cells.Count == 0) continue;
                    int Find(params string[] names)
                    {
                        var matches = cells.Where(kv => names.Contains(kv.Value?.Trim(), StringComparer.OrdinalIgnoreCase)).ToArray();
                        return matches.Length == 1 ? matches[0].Key : -1;
                    }
                    columns = [Find("sku","supplier sku","item code","product code"), Find("quantity","available","qty","stock"), Find("version","revision","rev")];
                    if (columns.Contains(-1)) throw new FeedException("invalid_header", fatal: false);
                    continue;
                }
                if (cells.Values.All(string.IsNullOrWhiteSpace)) continue;
                yield return new(rowNumber, Feed.Parse(tenant, cells.GetValueOrDefault(columns[0]), cells.GetValueOrDefault(columns[1]), cells.GetValueOrDefault(columns[2])));
                if (rowNumber % 1000 == 0) await Task.Yield();
            }
            if (columns == null) throw new FeedException("invalid_header", fatal: false);
        }
    }

    static string? Value(Cell c, string[] strings)
    {
        if (c.DataType?.Value == CellValues.InlineString) return c.InlineString?.InnerText;
        var raw = c.CellValue?.Text;
        if (c.DataType?.Value == CellValues.SharedString)
            return int.TryParse(raw, out var i) && i >= 0 && i < strings.Length ? strings[i] : null;
        return raw;
    }

    static int Column(string? reference, int fallback)
    {
        if (string.IsNullOrEmpty(reference)) return fallback;
        int col = 0;
        foreach (var ch in reference)
        {
            if (ch is < 'A' or > 'Z') break;
            col = col * 26 + (ch - 'A' + 1);
        }
        return col - 1;
    }
}
