"""Prove XLSX and JSON feeds reach the same validate/apply/sync path as CSV, and that hostile files fail once, cleanly."""
import io
import json
import time
import uuid
import zipfile
from xml.sax.saxutils import escape
from demo import call, wait

ROWS = 500

def xlsx(rows, shared=("version", "sku", "quantity")):
    """Minimal SpreadsheetML: header from the shared-string table, data as inline strings and numbers."""
    def cell(ref, v):
        if isinstance(v, str):
            return f'<c r="{ref}" t="inlineStr"><is><t>{escape(v)}</t></is></c>'
        return f'<c r="{ref}"><v>{v}</v></c>'
    header = "".join(f'<c r="{c}1" t="s"><v>{i}</v></c>' for i, c in enumerate("ABC"))
    body = "".join(f'<row r="{n}">' + "".join(cell(f"{c}{n}", v) for c, v in zip("ABC", r)) + "</row>" for n, r in enumerate(rows, start=2))
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    files = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
        "_rels/.rels": f'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f'<Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<?xml version="1.0" encoding="UTF-8"?><workbook {ns} xmlns:r="{rel}"><sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f'<Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/>'
            f'<Relationship Id="rId2" Type="{rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
        "xl/sharedStrings.xml": f'<?xml version="1.0" encoding="UTF-8"?><sst {ns} count="3" uniqueCount="3">' + "".join(f"<si><t>{s}</t></si>" for s in shared) + "</sst>",
        "xl/worksheets/sheet1.xml": f'<?xml version="1.0" encoding="UTF-8"?><worksheet {ns}><sheetData><row r="1">{header}</row>{body}</sheetData></worksheet>',
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in files.items():
            z.writestr(name, text)
    return out.getvalue()

def bomb():
    """Small upload whose worksheet unpacks to about 40 MB of whitespace: the guard must refuse it before parsing."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("xl/worksheets/sheet1.xml", " " * (40 * 1024 * 1024))
    return out.getvalue()

def run(body):
    job = call("POST", "/imports")
    path = "/imports/" + job["id"]
    call("PUT", job["uploadUrl"], body)
    call("POST", path + "/finalize")
    def done():
        s = call("GET", path)
        return s if s["status"] in ("processed", "failed") and s["pending"] == 0 else None
    return job["id"], path, wait(done, 180)

def main():
    call("POST", "/fake/fault/healthy")
    prefix = uuid.uuid4().hex[:8]
    results = []

    # XLSX: columns in a different order (version, sku, quantity); sheet row 251 carries a non-integer quantity.
    rows = [(1, f"{prefix}-x{n}", 3) for n in range(ROWS)]
    rows.insert(249, (1, f"{prefix}-xbad", 1.5))
    start = time.monotonic()
    iid, path, s = run(xlsx(rows))
    assert s["status"] == "processed" and s["rows"] == ROWS + 1 and s["rejects"] == 1, s
    report = call("GET", s["rejectUrl"]).decode()
    assert "251,invalid_record" in report, report
    assert call("GET", f"/fake/stock/{prefix}-x{ROWS-1}")["version"] == 1
    results.append(f"PASS xlsx: {s['rows']} rows, {s['rejects']} reject at sheet row 251, {s['delivered']} batches delivered in {time.monotonic()-start:.1f} s ({iid})")

    # JSON: element 101 has a string quantity, element 300 is not an object.
    items = [{"sku": f"{prefix}-j{n}", "quantity": n, "version": 2} for n in range(ROWS)]
    items[100]["quantity"] = "7"
    items.insert(299, "not-an-object")
    start = time.monotonic()
    iid, path, s = run(json.dumps(items).encode())
    assert s["status"] == "processed" and s["rows"] == ROWS + 1 and s["rejects"] == 2, s
    report = call("GET", s["rejectUrl"]).decode()
    assert "101,invalid_record" in report and "300,invalid_record" in report, report
    assert call("GET", f"/fake/stock/{prefix}-j{ROWS-1}")["version"] == 2
    results.append(f"PASS json: {s['rows']} rows, {s['rejects']} rejects at elements 101 and 300, {s['delivered']} batches delivered in {time.monotonic()-start:.1f} s ({iid})")

    # Hostile files: each must end failed with a reason, nothing applied, and stay failed (no redelivery loop).
    for name, body, reason in [
        ("zip bomb", bomb(), b"xlsx_unpacked_too_large"),
        ("truncated json", json.dumps(items[:50]).encode()[:-40], b"malformed_json"),
    ]:
        iid, path, s = run(body)
        assert s["status"] == "failed" and s["rows"] == 0 and s["delivered"] == 0, (name, s)
        assert reason in call("GET", s["rejectUrl"]), name
        time.sleep(3)
        again = call("GET", path)
        assert again["status"] == "failed" and again["rows"] == 0, (name, again)
        results.append(f"PASS {name}: failed with {reason.decode()}, 0 rows applied, still failed after 3 s ({iid})")
    print("\n".join(results))

if __name__ == "__main__":
    main()
