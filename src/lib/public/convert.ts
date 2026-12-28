import { type Plan, type PlanStop, type Trip, TripPreferences, tripLegs } from "@/lib/domain/schemas";
import { fold } from "@/lib/plan-notes";
import { addDays } from "@/lib/planner/time";
import { publicHotel, publicTransport } from "./bookings";
import { PublicPlan } from "./types";

/**
 * Words that point at the traveller's own bookings, health, family or dates.
 * A tip containing one is left out whole: losing a harmless tip costs little,
 * publishing someone's flight or allergy does not.
 */
const MONTH = "(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)";
const PERSONAL = new RegExp(
  [
    "flights?|airports?|boarding|terminal|layover|jet ?lag|hotels?|hostels?|airbnb|homestay|check(ed|ing)?[ -]?(in|out)|luggage|suitcases?|passports?",
    "booked|reserved|confirmation|your (\\S+ )?(booking|reservation|ticket|train|bus|ferry|car|rental|stay|room|table|tour)s?",
    "allerg\\w*|intoleran\\w*|coeliac|celiac|gluten|vegan|vegetarian|halal|kosher|diet\\w*|medic\\w*|pregnan\\w*|wheelchairs?|mobility",
    "elders?|elderly|parents?|grand(ma|pa|mother|father|parents?|child|children|kids?)|mother|father|mum|mom|dad|wife|husband|partner|baby|babies|infants?|toddlers?|kids?|child(ren)?|strollers?|prams?|your (sons?|daughters?)",
    "birthdays?|anniversar\\w*|honeymoon|wedding",
    `${MONTH} \\d{1,2}|\\d{1,2}(st|nd|rd|th)? ${MONTH}|\\d{4}-\\d{2}-\\d{2}`,
  ]
    .map((g) => `\\b(${g})\\b`)
    .join("|"),
  "i",
);

/** Names and words this traveller typed that must not appear in public text. */
function privateTerms(trip: Trip, people: string[]): string[] {
  const p = trip.preferences;
  const typed = [
    ...p.bookedStays.map((s) => s.name),
    ...(trip.plan?.stays.filter((s) => s.booked).map((s) => s.areaName) ?? []),
    ...(trip.plan?.days.flatMap((d) => d.stops.filter((s) => s.kind === "stay").flatMap((s) => [s.place.name, s.place.localName ?? ""])) ?? []),
    ...p.otherBookings.flatMap((b) => [b.title, b.from, b.to]),
    ...p.tickets.flatMap((t) => [t.from, t.to]).filter((place) => !tripLegs(p).some((l) => fold(place).includes(fold(l.city)))),
    ...p.allergies.split(/[,;/]|\band\b/),
    ...p.dietary.map((d) => d.replace("no-", "")),
    ...people,
  ];
  // "Seashore Hotel" is also private as "Seashore".
  return [...new Set(typed.flatMap((t) => [fold(t), fold(t).replace(/\b(hotel|hostel|resort|the|inn|apartments?)\b/g, "").replace(/\s+/g, " ").trim()]))].filter((t) => t.length >= 2);
}

/** Whole words, but "peanut" also catches "peanuts" and the other way round. Chinese and Japanese have no spaces to go by. */
function mentions(folded: string, term: string) {
  if (/[^\x00-\x7F]/.test(term)) return folded.includes(term);
  return folded.includes(` ${term} `) || folded.includes(` ${term}s `) || (term.length > 3 && term.endsWith("s") && folded.includes(` ${term.slice(0, -1)} `));
}

function personalCheck(trip: Trip, people: string[]) {
  const terms = privateTerms(trip, people);
  return (text: string) => {
    const folded = ` ${fold(text)} `;
    return PERSONAL.test(text) || terms.some((t) => mentions(folded, t));
  };
}

/** Whether text names someone in the group. */
export const namesPerson = (people: string[]) => {
  const names = people.map(fold).filter((n) => n.length >= 2);
  return (text: string) => names.some((n) => mentions(` ${fold(text)} `, n));
};

/** Whether a title or introduction seems to give something private away, to warn the owner before publishing. */
export const looksPersonal = (trip: Trip, people: string[], text: string) => personalCheck(trip, people)(text);

/**
 * The public copy of a trip's plan. Left out: dates, who is travelling, booked
 * hotels (and journeys to and from them), tickets, other bookings, allergies,
 * day and trip notes, what was a saved place, and tips that seem personal.
 * With `includeTravel` it also has hotels by name, the way to and from them, and
 * the route and times of day of flights, trains and hired cars (ADR 0032).
 */
export function toPublicPlan(trip: Trip, { includeTips, includeTravel = false, people = [] }: { includeTips: boolean; includeTravel?: boolean; people?: string[] }): PublicPlan | null {
  const { plan, preferences: p } = trip;
  if (!plan) return null;
  const personal = personalCheck(trip, people);
  const safe = (text: string) => (personal(text) ? "" : text);
  const bookedNight = (day: number) => plan.stays.some((s) => s.booked && s.days.includes(day));
  const suggestedNight = (day: number) => plan.stays.some((s) => !s.booked && s.days.includes(day));
  const someone = namesPerson(people);
  const hotels = includeTravel
    ? plan.stays.filter((s) => s.booked).flatMap((s) => {
        const name = publicHotel(s.areaName, someone);
        return name ? [{ areaName: name, center: s.center, avgTravelMin: s.avgTravelMin, days: s.days, blurb: "", hotel: true as const }] : [];
      })
    : [];
  // A hotel shared for some of its night's stays only counts if no private stay shares that night.
  const sharedNight = (day: number) => hotels.some((h) => h.days.includes(day)) && plan.stays.filter((s) => s.booked && s.days.includes(day)).every((s) => publicHotel(s.areaName, someone));
  const transport = includeTravel ? publicTransport(p, someone) : [];

  const days = plan.days.map((d) => {
    const stops = d.stops.flatMap((s, i) => {
      if (s.kind === "stay") return [];
      // Minutes from a booked hotel would help place it on a map.
      const fromHotel = i === 0 ? !sharedNight(d.day - 1) && (bookedNight(d.day - 1) || !suggestedNight(d.day - 1)) : d.stops[i - 1].kind === "stay";
      const { opens, closes, ...place } = s.place;
      return [
        {
          id: `${d.day}-${i}`,
          day: d.day,
          order: 0,
          start: s.start,
          end: s.end,
          kind: s.kind,
          place: { ...place, tags: [], ...(s.hoursChecked === false ? {} : { opens, closes }) },
          note: includeTips ? safe(s.note) : "",
          dishes: s.dishes,
          inside: s.inside?.filter((x) => !personal(x.name)).map((x) => ({ ...x, note: includeTips ? safe(x.note) : "" })),
          hoursChecked: s.hoursChecked,
          ...(fromHotel ? {} : { travelMin: s.travelMin, travelMode: s.travelMode }),
        },
      ];
    });
    const lastIsStay = d.stops.at(-1)?.kind === "stay";
    return {
      day: d.day,
      theme: safe(d.theme),
      city: d.city,
      stops: stops.map((s, order) => ({ ...s, id: `${d.day}-${order}`, order })),
      ...((sharedNight(d.day) || (suggestedNight(d.day) && !bookedNight(d.day))) && !lastIsStay ? { returnMin: d.returnMin, returnMode: d.returnMode } : {}),
    };
  });

  const out = PublicPlan.safeParse({
    legs: tripLegs(p).map(({ city, country, days: n }) => ({ city, country, days: n })),
    country: p.country,
    pace: p.pace,
    focus: p.focus,
    budget: p.budget,
    startWeekday: weekday(p.startDate),
    days,
    stays: [
      ...hotels,
      ...plan.stays.filter((s) => !s.booked).map((s) => ({ areaName: s.areaName, center: s.center, avgTravelMin: s.avgTravelMin, days: s.days, blurb: safe(s.blurb) })),
    ],
    ...(transport.length ? { transport } : {}),
  });
  return out.success && countPlaces(out.data) > 0 ? out.data : null;
}

export const countPlaces = (plan: PublicPlan) => plan.days.reduce((n, d) => n + d.stops.length, 0);

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/**
 * A private plan made from a public one, on the new traveller's dates. No AI
 * is involved. Opening hours were checked for the original weekdays, so on
 * other weekdays every stop says "check before you go".
 */
export function planFromPublic(pub: PublicPlan, title: string, startDate: string): Plan {
  const sameWeekdays = weekday(startDate) === pub.startWeekday;
  return {
    title,
    days: pub.days.map((d) => ({
      ...d,
      date: addDays(startDate, d.day - 1),
      notes: [],
      stops: d.stops.map((s): PlanStop => {
        const { opens, closes, ...place } = s.place;
        return { ...s, origin: "suggested", place: sameWeekdays ? { ...place, opens, closes } : place, hoursChecked: sameWeekdays ? s.hoursChecked : false };
      }),
    })),
    // A shared hotel becomes a suggestion: the new traveller hasn't booked it. Their transport is their own.
    stays: pub.stays.map(({ hotel: _hotel, ...s }) => s),
    warnings: [],
  };
}

/** Trip details for a copy: the plan's style, the new traveller's dates and party. */
export function preferencesFromPublic(pub: PublicPlan, startDate: string, adults: number) {
  const [first] = pub.legs;
  return TripPreferences.safeParse({
    city: first.city,
    country: first.country,
    startDate,
    days: pub.days.length,
    adults,
    pace: pub.pace,
    focus: pub.focus,
    budget: pub.budget,
    legs: pub.legs.length > 1 ? pub.legs : [],
  });
}
