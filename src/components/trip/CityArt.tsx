/**
 * Flat illustrated skyline used as a cover until real photos arrive.
 * Colours are picked from the city name so each trip looks different but stable.
 */
const PALETTES = [
  { sky: ["#ff8a65", "#ffb199"], sun: "#ffe08a", ink: "#3b2257", ground: "#5b2a86" },
  { sky: ["#7fd3f7", "#c9efff"], sun: "#fff3b0", ink: "#14506b", ground: "#2c9ab7" },
  { sky: ["#c6f432", "#eef8d3"], sun: "#ffffff", ink: "#0e3b2e", ground: "#164a3a" },
  { sky: ["#f9c5d1", "#fde2e4"], sun: "#ffd6a5", ink: "#7a2048", ground: "#b83b5e" },
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function CityArt({ city, className }: { city: string; className?: string }) {
  const h = hash(city);
  const p = PALETTES[h % PALETTES.length];
  const bars = Array.from({ length: 16 }, (_, i) => {
    const v = (h >> (i % 16)) & 7;
    return { x: 6 + i * 12, w: 7 + (v % 3), height: 18 + v * 6 };
  });
  const id = `sky-${h}`;
  return (
    <svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.sky[0]} />
          <stop offset="1" stopColor={p.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="200" height="100" fill={`url(#${id})`} />
      <circle cx={130 + (h % 30)} cy={34} r={13} fill={p.sun} />
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={88 - b.height} width={b.w} height={b.height} fill={p.ink} rx={i % 3 === 0 ? 3 : 0} />
      ))}
      <rect y="86" width="200" height="14" fill={p.ground} />
    </svg>
  );
}
