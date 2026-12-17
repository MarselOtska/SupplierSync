import type { CSSProperties } from "react";

// The signature moment: supplier files of every shape fall through one glass validator.
// Clean rows come out underneath; an invalid quantity goes to the reject report.
// Every element's resting style is the composed still frame, so reduced motion loses nothing.

type Format = "csv" | "xlsx" | "json" | "invalid";

const GLYPHS: Record<Format, string[]> = {
  csv: [
    "########...",
    "#......##..",
    "#......#.#.",
    "#......####",
    "#.##.#.##.#",
    "#.........#",
    "#.##.#.##.#",
    "#.........#",
    "#.##.#.##.#",
    "#.........#",
    "###########",
  ],
  xlsx: [
    "########...",
    "#......##..",
    "#......#.#.",
    "###########",
    "#..#...#..#",
    "###########",
    "#..#...#..#",
    "###########",
    "#..#...#..#",
    "#..#...#..#",
    "###########",
  ],
  json: [
    "########...",
    "#......##..",
    "#......#.#.",
    "#......####",
    "#..#...#..#",
    "#.#.....#.#",
    "##.......##",
    "#.#.....#.#",
    "#..#...#..#",
    "#.........#",
    "###########",
  ],
  invalid: [
    "########...",
    "#......##..",
    "#......#.#.",
    "#......####",
    "#.#######.#",
    "#.........#",
    "#.#####...#",
    "#.........#",
    "#.######..#",
    "#.........#",
    "###########",
  ],
};

const FILES: { format: Format; label: string; sku: string; qty: string }[] = [
  { format: "csv", label: "CSV", sku: "1042", qty: "qty 18" },
  { format: "xlsx", label: "XLSX", sku: "1043", qty: "qty 0" },
  { format: "json", label: "JSON", sku: "1044", qty: "qty 7" },
  { format: "invalid", label: "CSV", sku: "1045", qty: "qty −2" },
];

const BLUE = "#4575cd";
const AMBER = "#c56f1f";

function FileGlyph({ format }: { format: Format }) {
  const fill = format === "invalid" ? AMBER : BLUE;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
      {GLYPHS[format].flatMap((line, row) =>
        Array.from({ length: 11 }, (_, col) => {
          const on = line[col] === "#";
          return (
            <circle
              key={`${row}-${col}`}
              cx={col * 4 + 2}
              cy={row * 4 + 2}
              r={on ? 1.45 : 0.75}
              fill={fill}
              fillOpacity={on ? 1 : 0.18}
            />
          );
        }),
      )}
    </svg>
  );
}

function Particle({ amber }: { amber: boolean }) {
  const fill = amber ? AMBER : BLUE;
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={c * 5 + 2} cy={r * 5 + 2} r={1.7} fill={fill} fillOpacity={r === 1 && c === 1 ? 1 : 0.6} />),
      )}
    </svg>
  );
}

const delay = (i: number) => ({ "--d": `${i * 0.45}s` }) as CSSProperties;

export function Validator() {
  return (
    <figure
      className="relative mx-auto h-[452px] w-full max-w-[520px] select-none"
      aria-label="CSV, Excel and JSON rows pass through validation. A negative quantity goes to the reject report."
    >
      {/* Layer 1: file chips, falling records and the rows that come out. */}
      <div className="absolute inset-0 grid grid-cols-4 gap-2.5 sm:gap-3" aria-hidden="true">
        {FILES.map((f, i) => {
          const invalid = f.format === "invalid";
          return (
            <div key={f.format} className="relative flex flex-col items-center">
              <div className="flex h-[92px] w-full flex-col items-center justify-center gap-2 rounded-lg bg-white shadow-catalog-edge">
                <FileGlyph format={f.format} />
                <span className="font-mono text-[11px] uppercase leading-none tracking-[0.04em] text-secondary-ink">
                  {f.label}
                  {invalid ? <span className="text-[#a4561a]"> · error</span> : null}
                </span>
              </div>

              <div className="vx-particle absolute top-[104px]" style={delay(i)}>
                <Particle amber={invalid} />
              </div>

              {invalid ? (
                <div
                  className="vx-divert absolute top-[366px] w-full rounded-lg bg-[#fff6ec] px-2 py-2 shadow-[0_0_0_1px_rgba(197,111,31,0.45),0_6px_16px_-6px_rgba(197,111,31,0.45)]"
                  style={delay(i)}
                >
                  <p className="font-mono text-[11px] leading-[14px] text-[#8a4a12]">SKU {f.sku}</p>
                  <p className="text-[11px] leading-[14px] font-medium text-[#8a4a12]">{f.qty}</p>
                </div>
              ) : (
                <div
                  className="vx-out absolute top-[276px] w-full rounded-lg bg-white px-2 py-2 shadow-catalog-edge"
                  style={delay(i)}
                >
                  <p className="font-mono text-[11px] leading-[14px] text-heading-ink">SKU {f.sku}</p>
                  <p className="flex items-center gap-1 text-[11px] leading-[14px] font-medium text-proof-green">
                    <span className="size-1.5 rounded-full bg-proof-green" />
                    {f.qty}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Layer 2: the validator itself, the one panel of glass that earns its blur. */}
      <div className="liquid liquid-refract absolute inset-x-0 top-[152px] flex h-[100px] flex-col justify-center gap-2.5 px-5">
        <p className="text-[15px] font-semibold leading-none tracking-[-0.01em] text-navy">Validator</p>
        <p className="flex flex-wrap gap-1.5 text-[12px] leading-none text-body-ink">
          {["Check fields", "Keep latest", "Skip duplicates"].map((rule) => (
            <span key={rule} className="rounded-md bg-white/70 px-2 py-1.5 shadow-[0_0_0_1px_rgba(17,26,74,0.06)]">
              {rule}
            </span>
          ))}
        </p>
      </div>

      {/* Layer 3: the rejected row stays visible with its reason. */}
      <div
        className="vx-lane-glow absolute inset-x-0 top-[352px] flex h-[96px] items-end rounded-xl border border-dashed border-[#d9a46c] bg-[#fffaf4]/70 p-3"
        style={delay(3)}
        aria-hidden="true"
      >
        <p className="max-w-[68%] text-[12px] leading-[16px] text-[#8a4a12]">
          <span className="font-semibold">Reject report</span><br />Row 502 · Negative quantity
        </p>
      </div>
    </figure>
  );
}
