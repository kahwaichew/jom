import { toMin } from "./time";

export type DayHours = { closed: true } | { closed: false; opens: string; closes: string };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "9:00 AM" / "9 PM" / "21:30" / "12:00 PM" -> "HH:MM". */
function to24h(raw: string, fallbackMeridiem?: "AM" | "PM"): { hhmm: string; meridiem?: "AM" | "PM" } | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const meridiem = (m[3]?.toUpperCase() as "AM" | "PM" | undefined) ?? fallbackMeridiem;
  if (meridiem === "PM" && h < 12) h += 12;
  if (meridiem === "AM" && h === 12) h = 0;
  if (h > 24 || min > 59) return null;
  return { hhmm: `${String(h % 24).padStart(2, "0")}:${String(min).padStart(2, "0")}`, meridiem };
}

/**
 * Reads Google's opening hours text ("Monday: 9:00 AM – 5:00 PM",
 * "Tuesday: Closed", "Friday: 9:00 AM – 12:00 PM, 1:00 – 6:00 PM",
 * "Sunday: Open 24 hours") for the weekday of an ISO date.
 * Split hours are merged into first opening to last closing.
 * Returns null when there is no usable line for that day.
 */
export function hoursOn(descriptions: string[] | undefined, isoDate: string): DayHours | null {
  if (!descriptions?.length) return null;
  const weekday = WEEKDAYS[new Date(`${isoDate}T00:00:00Z`).getUTCDay()];
  const line = descriptions.find((d) => d.toLowerCase().startsWith(weekday));
  if (!line) return null;
  const text = line.slice(line.indexOf(":") + 1).replace(/[   ]/g, " ").trim();
  if (/closed/i.test(text)) return { closed: true };
  if (/open 24 hours/i.test(text)) return { closed: false, opens: "00:00", closes: "23:59" };

  const ranges = text.split(",").map((r) => r.split(/\s*[–-]\s*/));
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  if (first.length !== 2 || last.length !== 2) return null;
  // "1:00 – 6:00 PM": the start borrows the end's AM/PM.
  const endMeridiem = (s: string) => (s.match(/[AaPp][Mm]/)?.[0].toUpperCase() as "AM" | "PM" | undefined);
  const opens = to24h(first[0], endMeridiem(first[0]) ?? endMeridiem(first[1]));
  const closes = to24h(last[1]);
  if (!opens || !closes) return null;
  // Closing after midnight ("6:00 PM – 2:00 AM") counts as open until late.
  const closesAt = toMin(closes.hhmm) <= toMin(opens.hhmm) ? "23:59" : closes.hhmm;
  return { closed: false, opens: opens.hhmm, closes: closesAt };
}
