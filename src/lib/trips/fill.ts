import { type Budget, type Focus, legsFromItinerary, OtherBooking, type Pace, type Ticket, TripDay, type TripLeg } from "@/lib/domain/schemas";
import type { TripDetailsOutput } from "@/lib/llm/trip-details-reader";

/**
 * What an import fills in on the new-trip form. Missing values are left out,
 * so the form keeps what the traveller already had. Booked stays may have an
 * empty date for the traveller to finish; the form drops them if left empty.
 */
export type TripFill = {
  startDate?: string;
  legs: TripLeg[];
  stays: { name: string; checkIn: string; checkOut: string }[];
  tickets: { mode: Ticket["mode"]; from: string; to: string; departAt: string; arriveAt: string }[];
  adults?: number;
  elders?: number;
  infants?: number;
  pace?: Pace;
  focus?: Focus[];
  budget?: Budget;
  dietary?: string[];
  allergies?: string;
  /** The day-by-day outline, when the import described the days. Its length is the trip's length. */
  itinerary: TripDay[];
  otherBookings: OtherBooking[];
  /** The traveller's own plan and wishes, for the planner. */
  travellerNotes?: string;
  /** Questions whose answer changes the plan, with one-tap answers. */
  questions: { question: string; options: string[] }[];
  /** What Jom assumed, for the traveller to glance at. */
  assumptions: string[];
  /** Things to fix before generating (dates passed, too long, missing booking dates). */
  notes: string[];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const date = (s: string) => (ISO_DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : "");
const dateTime = (s: string) => (ISO_DATETIME.test(s) ? s : "");
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Turns what Claude read into form values: checks formats and limits, and fills gaps in the days. */
export function toTripFill(out: TripDetailsOutput, opts: { today: string; maxDays: number }): TripFill {
  const notes: string[] = [];

  const stays = out.stays
    .filter((s) => s.name.trim().length >= 2)
    .slice(0, 10)
    .map((s) => {
      const checkIn = date(s.checkIn);
      let checkOut = date(s.checkOut);
      if (checkIn && checkOut && checkOut <= checkIn) checkOut = "";
      return { name: s.name.trim().slice(0, 160), checkIn, checkOut };
    });

  const tickets = out.tickets
    .filter((t) => t.from.trim().length >= 2 && t.to.trim().length >= 2)
    .slice(0, 10)
    .map((t) => {
      const departAt = dateTime(t.departAt);
      let arriveAt = dateTime(t.arriveAt);
      if (arriveAt && departAt && arriveAt < departAt) arriveAt = "";
      return { mode: t.mode, from: t.from.trim().slice(0, 120), to: t.to.trim().slice(0, 120), departAt, arriveAt };
    });

  const startDate = date(out.startDate) || stays.map((s) => s.checkIn).filter(Boolean).sort()[0] || undefined;
  const endDate = date(out.endDate) || stays.map((s) => s.checkOut).filter(Boolean).sort().at(-1) || "";
  const totalFromDates = startDate && endDate && endDate >= startDate ? daysBetween(startDate, endDate) + 1 : null;

  const cities = out.cities
    .filter((c) => c.city.trim() && /^[A-Za-z]{2}$/.test(c.country.trim()))
    .slice(0, 5)
    .map((c) => ({ city: c.city.trim().slice(0, 80), country: c.country.trim().toUpperCase(), days: c.days > 0 ? c.days : 0 }));
  if (out.cities.length > 5) notes.push("Jom plans up to 5 cities in one trip, so only the first 5 were added.");

  const known = cities.reduce((n, c) => n + c.days, 0);
  const unknown = cities.filter((c) => c.days === 0);
  if (unknown.length) {
    // Share the days the dates leave over between the cities with no day count.
    const spare = totalFromDates ? Math.max(totalFromDates - known, unknown.length) : unknown.length * 2;
    unknown.forEach((c, i) => {
      c.days = Math.floor(spare / unknown.length) + (i < spare % unknown.length ? 1 : 0);
    });
  } else if (totalFromDates && cities.length && known !== totalFromDates) {
    // Trust the dates: the last city takes the difference, as long as it keeps a day.
    const last = cities[cities.length - 1];
    if (last.days + totalFromDates - known >= 1) last.days += totalFromDates - known;
  }
  const itinerary = readItinerary(out.days);
  const fromDays = itinerary.length ? legsFromItinerary(itinerary) : null;
  const useDays = fromDays !== null && fromDays.length <= 5;
  const legs = useDays ? fromDays : cities.map((c) => ({ ...c, days: clamp(c.days, 1, 21) }));
  const total = legs.reduce((n, l) => n + l.days, 0);
  const otherBookings = out.otherBookings.flatMap((b) => {
    const parsed = OtherBooking.safeParse({ ...b, startAt: dateOrDateTime(b.startAt), endAt: dateOrDateTime(b.endAt) });
    return parsed.success ? [parsed.data] : [];
  }).slice(0, 10);

  if (startDate && startDate < opts.today) notes.push(`The trip starts on ${startDate}, which has passed. Change the first day before generating.`);
  if (total > opts.maxDays) notes.push(`The trip is ${total} days; this account plans up to ${opts.maxDays}. Shorten a city before generating.`);
  if (stays.some((s) => !s.checkIn || !s.checkOut)) notes.push("Some stay dates were missing. Fill them in, or the stay is left out.");
  if (tickets.some((t) => !t.departAt)) notes.push("Some departure times were missing. Fill them in, or the ticket is left out.");

  return {
    startDate,
    legs,
    stays,
    tickets,
    adults: out.adults != null && out.adults > 0 ? clamp(out.adults, 1, 20) : undefined,
    elders: out.elders != null && out.elders >= 0 ? clamp(out.elders, 0, 20) : undefined,
    infants: out.infants != null && out.infants >= 0 ? clamp(out.infants, 0, 20) : undefined,
    pace: out.pace ?? undefined,
    focus: out.focus.length ? [...new Set(out.focus)].slice(0, 4) : undefined,
    budget: out.budget ?? undefined,
    dietary: out.dietary.length ? [...new Set(out.dietary)] : undefined,
    allergies: out.allergies.trim() ? out.allergies.trim().slice(0, 200) : undefined,
    itinerary: useDays ? itinerary : [],
    otherBookings,
    travellerNotes: out.planNotes.trim() ? out.planNotes.trim().slice(0, 4000) : undefined,
    questions: out.questions
      .filter((q) => q.question.trim() && q.options.filter((o) => o.trim()).length >= 2)
      .slice(0, 3)
      .map((q) => ({ question: q.question.trim().slice(0, 140), options: q.options.map((o) => o.trim()).filter(Boolean).slice(0, 3).map((o) => o.slice(0, 40)) })),
    assumptions: out.assumptions.map((a) => a.trim()).filter(Boolean).slice(0, 4).map((a) => a.slice(0, 120)),
    notes,
  };
}

/** The import's days as outline days: unknown values become "Jom decides", bad countries are dropped. */
function readItinerary(days: TripDetailsOutput["days"]): TripDay[] {
  return days.slice(0, 21).map((d) => {
    const country = d.sleepInCountry.trim();
    const sleepIn = d.sleepIn.trim() && /^[A-Za-z]{2}$/.test(country) ? { city: d.sleepIn.trim().slice(0, 80), country } : null;
    const names = (list: string[], max: number) => list.map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, max);
    return TripDay.parse({
      sleepIn,
      kind: d.kind,
      goingTo: names(d.goingTo, 8),
      passingThrough: names(d.passingThrough, 4),
      getAround: d.getAround,
      note: d.note.trim().slice(0, 300),
    });
  });
}

const dateOrDateTime = (s: string) => date(s) || dateTime(s);

/** "2 cities, 1 stay, 3 tickets": what the import filled, for the summary line. */
export function fillSummary(f: TripFill): string {
  const n = (count: number, one: string, many: string) => (count ? [`${count} ${count === 1 ? one : many}`] : []);
  const parts = [
    ...(f.itinerary.length ? [`${f.itinerary.length} days`] : []),
    ...n(f.legs.length, "city", "cities"),
    ...(f.startDate ? ["dates"] : []),
    ...n(f.stays.length, "stay", "stays"),
    ...n(f.tickets.length, "ticket", "tickets"),
    ...n(f.otherBookings.length, "other booking", "other bookings"),
    ...(f.adults !== undefined || f.elders !== undefined || f.infants !== undefined ? ["travellers"] : []),
    ...(f.pace || f.focus || f.budget || f.dietary || f.allergies ? ["preferences"] : []),
  ];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}
