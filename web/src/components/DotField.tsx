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
