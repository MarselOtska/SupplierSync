export const HEADER = "sku,quantity,version";
export const BAD_ROW = "invalid,-1,abc";

/** A valid feed with one malformed row in the middle, so the reject report carries a real line number. */
export function sampleCsv(rows: number): { text: string; badLine: number } {
  const prefix = Math.random().toString(16).slice(2, 10);
  const middle = Math.floor(rows / 2);
  const lines = [HEADER];
  for (let i = 0; i < rows; i++) {
    if (i === middle) lines.push(BAD_ROW);
    lines.push(`${prefix}-${i},${(i * 7) % 90 + 1},1`);
  }
  return { text: lines.join("\n") + "\n", badLine: middle + 2 };
}

export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export async function countDataRows(file: File): Promise<{ rows: number; headerOk: boolean } | null> {
  if (file.size > 25 * 1024 * 1024) return null;
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  return { rows: Math.max(0, lines.length - 1), headerOk: lines[0]?.trim() === HEADER };
}
