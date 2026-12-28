/**
 * Picks the map listing a name means. Chains list every branch under one name
 * ("云栖酒店(昆明车站北广场店)", "云栖酒店(昆明翠湖店)"), so the branch in
 * brackets counts: another branch is another place, never "close enough".
 */

const MIN_NAME = 0.6;
const MIN_BRANCH = 0.3;

const clean = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "云栖酒店(昆明车站北广场店)" -> the name before the brackets, and the branch in them. */
export function splitBranch(name: string): { base: string; branch: string } {
  const m = name.normalize("NFKC").match(/^([^(]+)\(([^)]*)\)?/);
  return m ? { base: m[1].trim(), branch: m[2].trim() } : { base: name.trim(), branch: "" };
}

/** Shared letter pairs, 0 to 1. */
function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const pairs = (s: string) => new Set(s.length < 2 ? [s] : Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2)));
  const [x, y] = [pairs(a), pairs(b)];
  const shared = [...x].filter((p) => y.has(p)).length;
  return (2 * shared) / (x.size + y.size);
}

/** How well a listing fits the wanted name; 0 when it is a different place. */
export function matchScore(wanted: string, listed: string): number {
  const [w, l] = [splitBranch(wanted), splitBranch(listed)];
  const [wb, lb] = [clean(w.base), clean(l.base)];
  const contains = Math.min(wb.length, lb.length) >= 2 && (wb.includes(lb) || lb.includes(wb));
  const whole = similarity(clean(wanted), clean(listed));
  const name = Math.max(similarity(wb, lb), contains ? 0.8 : 0, whole);
  if (name < MIN_NAME) return 0;
  if (!w.branch) return name;
  if (!l.branch) return name * 0.7;
  const kind = /[店站]$/;
  const branch = similarity(clean(w.branch).replace(kind, ""), clean(l.branch).replace(kind, ""));
  return branch < MIN_BRANCH ? 0 : name * 0.6 + branch * 0.4;
}

/** The best listing for a name; the map's own order decides between equals. */
export function bestMatch<T extends { name: string }>(wanted: string, listed: T[]): T | null {
  let best: { item: T; score: number } | null = null;
  for (const item of listed) {
    const score = matchScore(wanted, item.name);
    if (score > 0 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item ?? null;
}
