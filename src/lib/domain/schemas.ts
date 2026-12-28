import { z } from "zod";

/**
 * Shared domain schemas. The same Zod schemas validate the trip form,
 * server actions, the database payloads and the LLM's structured output,
 * so there is one definition of "a valid plan" across the app.
 */

export const Pace = z.enum(["relaxed", "normal", "packed"]);
export type Pace = z.infer<typeof Pace>;

export const Focus = z.enum(["food", "sights", "photo", "play", "shopping", "nature", "night"]);
export type Focus = z.infer<typeof Focus>;

export const Budget = z.enum(["low", "mid", "high"]);
export type Budget = z.infer<typeof Budget>;

export const PlaceCategory = z.enum([
  "food",
  "cafe",
  "sight",
  "museum",
  "park",
  "shopping",
  "nightlife",
  "play",
  "viewpoint",
]);
export type PlaceCategory = z.infer<typeof PlaceCategory>;

/** ISO 3166-1 alpha-2 code, upper case. */
export const CountryCode = z
  .string()
  .length(2)
  .transform((s) => s.toUpperCase());

export const LatLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof LatLng>;

/** One city of a multi-city trip, in travel order. */
export const TripLeg = z.object({
  city: z.string().trim().min(1).max(80),
  country: CountryCode,
  days: z.number().int().min(1).max(21),
});
export type TripLeg = z.infer<typeof TripLeg>;

/** A hotel or homestay the traveller already booked: the plan is built around it. */
export const BookedStay = z.object({
  /** Hotel name or address, as the traveller types it. */
  name: z.string().trim().min(2).max(160),
  checkIn: z.iso.date(),
  checkOut: z.iso.date(),
});
export type BookedStay = z.infer<typeof BookedStay>;

/** A train, flight, bus or ferry the traveller already has: fixed times the plan works around. */
export const Ticket = z.object({
  mode: z.enum(["train", "flight", "bus", "ferry"]),
  from: z.string().trim().min(2).max(120),
  to: z.string().trim().min(2).max(120),
  /** Local time, "YYYY-MM-DDTHH:MM". */
  departAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  arriveAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
});
export type Ticket = z.infer<typeof Ticket>;

/** How a traveller moves around: between stops, and on a day of the trip outline. */
export const TravelMode = z.enum(["walk", "transit", "taxi", "drive"]);
export type TravelMode = z.infer<typeof TravelMode>;

/**
 * One day of the trip outline (the day-by-day new-trip flow). Each day says
 * where the traveller sleeps and where the day is spent, which covers day
 * trips from a base, travel days, cities passed through and coming back to a
 * city. Empty values mean "Jom decides".
 */
export const TripDay = z.object({
  /** The city slept in that night. Null: Jom decides. */
  sleepIn: z.object({ city: z.string().trim().min(1).max(80), country: CountryCode }).nullable().default(null),
  /** explore: in and around sleepIn. day_trip: out to goingTo and back. travel: moving to sleepIn. auto: Jom decides. */
  kind: z.enum(["explore", "day_trip", "travel", "auto"]).default("auto"),
  /** Places, areas or cities for the day ("Dolomites", "Seceda"). */
  goingTo: z.array(z.string().trim().min(1).max(80)).max(8).default([]),
  /** Cities on the way on a travel day, with no night there. */
  passingThrough: z.array(z.string().trim().min(1).max(80)).max(4).default([]),
  /** "car": the traveller drives (rental or own). "any": Jom decides. */
  getAround: z.enum(["any", "car", "transit", "walk", "taxi"]).default("any"),
  note: z.string().trim().max(300).default(""),
});
export type TripDay = z.infer<typeof TripDay>;

/** "YYYY-MM-DD", "YYYY-MM-DDTHH:MM" or empty. */
const DateOrDateTime = z.string().regex(/^(\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?)?$/);

/** A booking that is not a stay or a ticket: a car rental, a tour, a table, anything else. */
export const OtherBooking = z.object({
  kind: z.enum(["car_rental", "activity", "restaurant", "other"]),
  /** "Hertz car rental", "Seceda cable car", "Trattoria da Romano". */
  title: z.string().trim().min(2).max(160),
  startAt: DateOrDateTime.default(""),
  endAt: DateOrDateTime.default(""),
  /** Where it starts (a car's pick-up) and ends (its drop-off). Empty if one place or unknown. */
  from: z.string().trim().max(120).default(""),
  to: z.string().trim().max(120).default(""),
  details: z.string().trim().max(300).default(""),
});
export type OtherBooking = z.infer<typeof OtherBooking>;

/** What the traveller tells us on the trip setup form. Every field has a smart default. */
export const TripPreferences = z
  .object({
    city: z.string().trim().min(1).max(80),
    country: CountryCode,
    startDate: z.iso.date(),
    days: z.number().int().min(1).max(21),
    adults: z.number().int().min(1).max(20).default(2),
    elders: z.number().int().min(0).max(20).default(0),
    infants: z.number().int().min(0).max(20).default(0),
    pace: Pace.default("normal"),
    focus: z.array(Focus).min(1).max(4).default(["food", "sights"]),
    budget: Budget.default("mid"),
    /** Free text, for example "peanuts, shellfish". */
    allergies: z.string().trim().max(200).default(""),
    dietary: z.array(z.enum(["vegetarian", "vegan", "halal", "no-pork", "no-beef"])).default([]),
    /** Multi-city trips: every city in order. Empty for one city (city and country above). */
    legs: z.array(TripLeg).max(5).default([]),
    bookedStays: z.array(BookedStay).max(10).default([]),
    tickets: z.array(Ticket).max(10).default([]),
    /** The trip outline, one entry per trip day in order. Empty: no outline (older trips, or Jom decides everything). */
    itinerary: z.array(TripDay).max(21).default([]),
    otherBookings: z.array(OtherBooking).max(10).default([]),
    /** The traveller's own plan and wishes, in their words (from an import or typed). The planner follows it. */
    travellerNotes: z.string().trim().max(4000).default(""),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.legs.length > 0) {
      const total = p.legs.reduce((n, l) => n + l.days, 0);
      if (total !== p.days) ctx.addIssue({ code: "custom", path: ["legs"], message: `The cities add up to ${total} days, not ${p.days}.` });
      if (p.legs[0].city !== p.city || p.legs[0].country !== p.country) ctx.addIssue({ code: "custom", path: ["legs"], message: "The first city must match the trip's city." });
    }
    if (p.itinerary.length > 0 && p.itinerary.length !== p.days) {
      ctx.addIssue({ code: "custom", path: ["itinerary"], message: `The outline has ${p.itinerary.length} days, not ${p.days}.` });
    }
    for (const [i, b] of p.otherBookings.entries()) {
      if (b.startAt && b.endAt && b.endAt < b.startAt) ctx.addIssue({ code: "custom", path: ["otherBookings", i, "endAt"], message: "The end must be after the start." });
    }
    for (const [i, s] of p.bookedStays.entries()) {
      if (s.checkOut <= s.checkIn) ctx.addIssue({ code: "custom", path: ["bookedStays", i, "checkOut"], message: "Check-out must be after check-in." });
    }
    for (const [i, t] of p.tickets.entries()) {
      if (t.arriveAt && t.arriveAt < t.departAt) ctx.addIssue({ code: "custom", path: ["tickets", i, "arriveAt"], message: "Arrival must be after departure." });
    }
  });
export type TripPreferences = z.infer<typeof TripPreferences>;

/** The trip's cities in order, with their first trip day: one leg for a one-city trip. */
export function tripLegs(p: Pick<TripPreferences, "city" | "country" | "days" | "legs">): (TripLeg & { firstDay: number })[] {
  const legs = p.legs.length > 0 ? p.legs : [{ city: p.city, country: p.country, days: p.days }];
  let day = 1;
  return legs.map((l) => {
    const out = { ...l, firstDay: day };
    day += l.days;
    return out;
  });
}

/**
 * The trip's cities from an outline: each run of days that sleeps in the same
 * city is one leg. "Jom decides" days join the leg before them (or the first
 * leg, at the start). Coming back to a city makes a second leg for it.
 * Null when no day says where the traveller sleeps.
 */
export function legsFromItinerary(itinerary: TripDay[]): TripLeg[] | null {
  const firstKnown = itinerary.find((d) => d.sleepIn)?.sleepIn;
  if (!firstKnown) return null;
  const legs: TripLeg[] = [];
  let current = firstKnown;
  for (const d of itinerary) {
    const at = d.sleepIn ?? current;
    const last = legs.at(-1);
    if (last && last.city === at.city && last.country === at.country) last.days += 1;
    else legs.push({ city: at.city, country: at.country, days: 1 });
    current = at;
  }
  return legs;
}

/**
 * A real place, as returned by a map provider. Coordinates are always WGS-84,
 * whatever the provider uses natively.
 */
export const Place = z.object({
  /** curated: only in plans made while Jom still had starter lists. */
  provider: z.enum(["google", "amap", "naver", "curated", "mock"]),
  providerPlaceId: z.string(),
  name: z.string(),
  /** Local-script name, for example 豫园. Shown next to the English name. */
  localName: z.string().optional(),
  category: PlaceCategory,
  location: LatLng,
  area: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  reviewCount: z.number().int().nonnegative().optional(),
  /** 0 = free, 1 = cheap ... 4 = very expensive */
  priceLevel: z.number().int().min(0).max(4).optional(),
  /** Typical visit length in minutes. */
  durationMin: z.number().int().positive().optional(),
  /** Simple opening window in local time, "HH:MM". */
  opens: z.string().optional(),
  closes: z.string().optional(),
  tags: z.array(z.string()).default([]),
  /** Klook or similar ticket search term when the place needs a ticket. */
  ticketQuery: z.string().optional(),
});
export type Place = z.infer<typeof Place>;

export const StopOrigin = z.enum(["saved", "suggested"]);
export type StopOrigin = z.infer<typeof StopOrigin>;

/** One step inside a long visit (a theme park, a hilltop resort): what to do there, in order. Written by Claude, not checked on the map. */
export const InsideStep = z.object({
  start: z.string(), // "HH:MM"
  name: z.string(),
  kind: z.enum(["see", "eat"]),
  note: z.string().default(""),
});
export type InsideStep = z.infer<typeof InsideStep>;

export const PlanStop = z.object({
  id: z.string(),
  day: z.number().int().min(1),
  order: z.number().int().min(0),
  start: z.string(), // "HH:MM"
  end: z.string(),
  /** stay: checking in or out of a booked hotel (stayAction says which). */
  kind: z.enum(["visit", "meal", "stay"]),
  stayAction: z.enum(["check_in", "check_out"]).optional(),
  place: Place,
  origin: StopOrigin,
  note: z.string().default(""),
  /** Meals: dishes the place is known for, as Claude named them. */
  dishes: z.array(z.string()).max(5).optional(),
  /** Long visits: what to do inside, in order. */
  inside: z.array(InsideStep).max(8).optional(),
  /** Minutes of travel from the previous stop (for the first stop: from the night's stay), and how. */
  travelMin: z.number().int().nonnegative().optional(),
  travelMode: TravelMode.optional(),
  /** Length of that leg by road, when the map gave it. */
  roadKm: z.number().nonnegative().optional(),
  /** False when Jom had no real opening hours and used typical ones: "check before you go". */
  hoursChecked: z.boolean().optional(),
  /** Pinned by the traveller: AI edits never change it. */
  kept: z.boolean().optional(),
});
export type PlanStop = z.infer<typeof PlanStop>;

export const StaySuggestion = z.object({
  areaName: z.string(),
  center: LatLng,
  /** Average one-way minutes from the base to the stops it serves. */
  avgTravelMin: z.number().int().nonnegative(),
  days: z.array(z.number().int().min(1)),
  blurb: z.string().default(""),
  /** The traveller already booked this stay. */
  booked: z.boolean().optional(),
});
export type StaySuggestion = z.infer<typeof StaySuggestion>;

export const Plan = z.object({
  title: z.string(),
  days: z.array(
    z.object({
      day: z.number().int().min(1),
      date: z.iso.date(),
      theme: z.string().default(""),
      /** The city this day is spent in (multi-city trips). */
      city: z.string().optional(),
      stops: z.array(PlanStop),
      /** Things to know for this day only: bookings, closures, diet at a stop. */
      notes: z.array(z.string()).default([]),
      /** Minutes from the last stop back to the night's stay, and how. Missing when unknown. */
      returnMin: z.number().int().nonnegative().optional(),
      /** Length of the way back by road, when the map gave it. */
      returnKm: z.number().nonnegative().optional(),
      returnMode: TravelMode.optional(),
    }),
  ),
  stays: z.array(StaySuggestion),
  /** Things to know for the whole trip. Older plans put day notes here as "Day 2: ..." (split when shown). */
  warnings: z.array(z.string()).default([]),
});
export type Plan = z.infer<typeof Plan>;

/** What the traveller asked an AI edit to do (ADR 0014). */
export const EditRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ask"), text: z.string().trim().min(3).max(300), day: z.number().int().min(1).optional() }),
  z.object({ kind: z.literal("replace"), stopId: z.string(), hint: z.string().trim().max(200).optional() }),
  z.object({ kind: z.literal("remove"), stopId: z.string() }),
  z.object({ kind: z.literal("move"), stopId: z.string(), toDay: z.number().int().min(1) }),
  z.object({ kind: z.literal("more_time"), stopId: z.string() }),
  /** A hotel booked after the plan was made: Claude fits the days around it (costs more, see ACTION_UNITS). */
  z.object({ kind: z.literal("add_stay"), stay: BookedStay }),
  /** A place the traveller picked (from Saved or a map search): Claude fits it in. No day: Claude picks the best one. */
  z.object({ kind: z.literal("add_place"), place: z.lazy(() => Place), day: z.number().int().min(1).optional() }),
]);
export type EditRequest = z.infer<typeof EditRequest>;

export const EditChange = z.object({
  day: z.number().int().min(1),
  change: z.enum(["added", "removed", "moved", "replaced", "retimed"]),
  name: z.string(),
  reason: z.string(),
});
export type EditChange = z.infer<typeof EditChange>;

/** An AI edit in progress, or waiting for the traveller to apply or discard it. */
export const PendingEdit = z.object({
  /** Also the usage ledger ref: one AI edit per id. */
  id: z.string(),
  status: z.enum(["running", "ready", "failed"]),
  request: EditRequest,
  /** The days the edit may change. */
  days: z.array(z.number().int().min(1)),
  createdAt: z.string(),
  /** AI edits reserved for it: 1, or 5 for adding a hotel. */
  units: z.number().int().min(1).default(1),
  proposal: z.lazy(() => Plan).optional(),
  changes: z.array(EditChange).default([]),
  summary: z.string().default(""),
  error: z.string().optional(),
});
export type PendingEdit = z.infer<typeof PendingEdit>;

export const TripStatus = z.enum(["draft", "generating", "ready", "failed"]);
export type TripStatus = z.infer<typeof TripStatus>;

/** What the plan job is doing now, in the order it happens. */
export const PlanStage = z.enum(["queued", "places", "planning", "checking", "finishing"]);
export type PlanStage = z.infer<typeof PlanStage>;

/** The plan job's last sign of life (ADR 0031). */
export const PlanProgress = z.object({
  stage: PlanStage,
  updatedAt: z.string(),
  /** durable: Inngest, which resumes and retries. in-process: lost if the server stops. */
  runner: z.enum(["durable", "in-process"]),
});
export type PlanProgress = z.infer<typeof PlanProgress>;

export const Trip = z.object({
  id: z.string(),
  ownerId: z.string(),
  createdAt: z.string(),
  status: TripStatus,
  preferences: TripPreferences,
  plan: Plan.nullable(),
  error: z.string().nullable().default(null),
  usage: z
    .object({ inputTokens: z.number(), outputTokens: z.number(), costUsd: z.number() })
    .nullable()
    .default(null),
  /** Earlier plans, newest first, for Undo (at most 10). */
  versions: z.array(Plan).default([]),
  edit: PendingEdit.nullable().default(null),
  /** Only while generating. Null on older trips, and until migration 20261229 has run. */
  progress: PlanProgress.nullable().default(null).catch(null),
});
export type Trip = z.infer<typeof Trip>;
