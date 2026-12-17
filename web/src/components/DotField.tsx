// Signature graphics from the spec: a halftone atmosphere and 11-by-11 dot-matrix icons.
const W = 1100;
const H = 760;
const PITCH = 8;
const CX = 600;
const RX = 330;
const RY = 82;
// Three stacked system layers: the pipeline is ingestion, catalog and storefront sync.
const LAYERS = [250, 390, 530];

const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

// Dots are grouped by size and colour so the whole field is a handful of <path> elements.
const PATHS = (() => {
  const buckets = new Map<string, string>();
  for (let row = 0; row * PITCH < H; row++) {
    const y = row * PITCH + 4;
    const offset = row % 2 ? PITCH / 2 : 0;
    for (let x = offset; x < W; x += PITCH) {
      let edge = 0;
      for (const cy of LAYERS) {
        const nx = (x - CX) / RX;
        const ny = (y - cy) / RY;
        const d = nx * nx + ny * ny;
        if (d < 1) edge = Math.max(edge, 1 - Math.sqrt(d));
      }
      if (edge <= 0.02) continue;
      const level = Math.min(5, Math.floor(smooth(Math.min(1, edge * 2.4)) * 5.99));
      const r = 0.6 + level * 0.48;
      const colour = Math.round(Math.min(1, Math.max(0, (y - 150) / 460)) * 4);
      const key = `${level}|${colour}`;
      buckets.set(
        key,
        (buckets.get(key) ?? "") + `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`,
      );
    }
  }
  return [...buckets].map(([key, d]) => {
    const [level, colour] = key.split("|").map(Number);
    const t = colour / 4;
    return { d, fill: `rgb(${mix(127, 69, t)} ${mix(216, 117, t)} ${mix(196, 205, t)})`, opacity: 0.3 + level * 0.11 };
  });
})();

// A navy point and a short dotted trail: one record on its way down through the layers.
const TRAIL = Array.from({ length: 22 }, (_, i) => {
  const t = 0.64 - i * 0.026;
  return { x: CX + 250 - 190 * t + 18 * Math.sin(t * 9), y: 110 + 520 * t, r: Math.max(0.8, 2.4 - i * 0.08), o: Math.max(0.1, 0.8 - i * 0.034) };
});
const HEAD = { x: CX + 250 - 190 * 0.664 + 18 * Math.sin(0.664 * 9), y: 110 + 520 * 0.664 };

export function HalftoneAtmosphere({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="halftone-fade-grad" cx="0.55" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id="halftone-fade" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <rect width={W} height={H} fill="url(#halftone-fade-grad)" />
        </mask>
      </defs>
      <g mask="url(#halftone-fade)">
        {PATHS.map((p) => (
          <path key={p.fill + p.opacity} d={p.d} fill={p.fill} fillOpacity={p.opacity} />
        ))}
      </g>
      {TRAIL.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#111a4a" fillOpacity={d.o} />
      ))}
      <circle cx={HEAD.x} cy={HEAD.y} r="5" fill="#111a4a" />
    </svg>
  );
}

const ICONS = {
  download: [
    ".....#.....",
    ".....#.....",
    ".....#.....",
    ".....#.....",
    "..#..#..#..",
    "...#.#.#...",
    "....###....",
    ".....#.....",
    "...........",
    "#.........#",
    "###########",
  ],
  queues: [
    "...........",
    "..........#",
    "..........#",
    "......#...#",
    "......#...#",
    "..#...#...#",
    "..#...#...#",
    "..#...#...#",
    "..#...#...#",
    "...........",
    "###########",
  ],
  trace: [
    "###########",
    "#.........#",
    "#.........#",
    "#.........#",
    "#.........#",
    "###########",
    "..##.......",
    "...##......",
    "....#......",
    "...........",
    "...........",
  ],
} as const;

/** 11-by-11 grid on a 6px pitch: inactive 2px dots at 20% opacity, active 4px dots in dot blue. */
export function DotIcon({ kind }: { kind: keyof typeof ICONS }) {
  const grid = ICONS[kind];
  return (
    <svg width="66" height="66" viewBox="0 0 66 66" aria-hidden="true" focusable="false">
      {grid.flatMap((line, row) =>
        Array.from({ length: 11 }, (_, col) => {
          const on = line[col] === "#";
          return (
            <circle
              key={`${row}-${col}`}
              cx={col * 6 + 3}
              cy={row * 6 + 3}
              r={on ? 2 : 1}
              fill="#4575cd"
              fillOpacity={on ? 1 : 0.2}
            />
          );
        }),
      )}
    </svg>
  );
}
