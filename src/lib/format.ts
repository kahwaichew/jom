import { addDays } from "@/lib/planner/time";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: MONTH[m - 1], d };
}

/** "14 to 18 Mar", or "30 Mar to 2 Apr" across months. */
export function dateRange(startIso: string, days: number): string {
  const a = parts(startIso);
  const b = parts(addDays(startIso, days - 1));
  if (days === 1) return `${a.d} ${a.m}`;
  return a.m === b.m ? `${a.d} to ${b.d} ${b.m}` : `${a.d} ${a.m} to ${b.d} ${b.m}`;
}

export function shortDate(iso: string): string {
  const p = parts(iso);
  const weekday = new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  return `${weekday} ${p.d} ${p.m}`;
}

export function travellers(p: { adults: number; elders: number; infants: number }): string {
  const n = p.adults + p.elders + p.infants;
  return `${n} ${n === 1 ? "traveller" : "travellers"}`;
}

export function daysUntil(iso: string, today = new Date()): number {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - t) / 86_400_000);
}
