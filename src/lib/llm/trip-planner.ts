import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { type BookedStay, InsideStep, type OtherBooking, PlaceCategory, type Ticket, TravelMode, type TripDay, type TripPreferences } from "@/lib/domain/schemas";
import { costUsd } from "./pricing";
import { jsonFormat, readJson } from "./structured";
import type { LlmUsage } from "./types";
import type { AgentWorld } from "@/lib/planner/agent/tools";
import type { RunStep } from "@/lib/planner/agent/run-step";

/** A real place Claude may use by id: a saved place, a famous spot from the city pool, or a place to eat found on the map. */
export type PlannerPlace = {
  id: string;
  name: string;
  localName?: string;
  /** saved: the traveller saved it (must be in the plan). spot / day_trip: from the city's famous list. food_nearby: a well-rated place to eat found on the map. search: found by the planning agent's search_places tool. */
  source: "saved" | "spot" | "day_trip" | "food_nearby" | "search";
  /** Which of the trip's cities it belongs to. */
  city: string;
  category: string;
  why?: string;
  rating?: number;
  reviews?: number;
  priceLevel?: number;
  area?: string;
  lat: number;
  lng: number;
  kmFromCentre: number;
  /** Opening hours on the weekdays of this trip, as the map gives them. Missing: unknown. */
  hours?: string[];
  /** Travel knowledge from the city pool. */
  visitMin?: number;
  length?: string;
  bestTime?: string;
  pairsWith?: string[];
};

export type TripPlannerInput = {
  /** Preferences without the lists repeated below. */
  prefs: Omit<TripPreferences, "legs" | "bookedStays" | "tickets" | "itinerary" | "otherBookings" | "travellerNotes">;
  /** plan: what the traveller set for this day in the trip outline, when they set anything. */
  days: { day: number; date: string; weekday: string; city: string; plan?: DayPlanInput }[];
  /** The trip's cities in order, with their days. One entry for a one-city trip. */
  legs: { city: string; country: string; firstDay: number; days: number }[];
  /** With an id (for get_travel_times) and the hotel's position when the map found it. */
  bookedStays: (BookedStay & { id?: string; lat?: number; lng?: number })[];
  tickets: Ticket[];
  /** Car rentals, tours, restaurant tables and other bookings. Omitted when none. */
  otherBookings?: OtherBooking[];
  /** The traveller's own plan and wishes, in their words. Omitted when empty. */
  travellerNotes?: string;
  /** True when this map cannot look up a place by name: only places with an id can be in the plan. */
  onlyListedPlaces?: true;
  places: PlannerPlace[];
};

/** A day of the trip outline as the planner sees it: only what the traveller set. */
export type DayPlanInput = {
  kind?: Exclude<TripDay["kind"], "auto">;
  sleepIn?: string;
  goingTo?: string[];
  passingThrough?: string[];
  getAround?: Exclude<TripDay["getAround"], "any">;
  note?: string;
};

/** What the traveller set for one day, without the "Jom decides" values; undefined when nothing is set. */
export function dayPlanInput(d: TripDay | undefined): DayPlanInput | undefined {
  if (!d) return undefined;
  const out: DayPlanInput = {
    ...(d.kind !== "auto" ? { kind: d.kind } : {}),
    ...(d.sleepIn ? { sleepIn: d.sleepIn.city } : {}),
    ...(d.goingTo.length ? { goingTo: d.goingTo } : {}),
    ...(d.passingThrough.length ? { passingThrough: d.passingThrough } : {}),
    ...(d.getAround !== "any" ? { getAround: d.getAround } : {}),
    ...(d.note ? { note: d.note } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

export { TravelMode };

export const TripPlannerOutput = z.object({
  title: z.string().describe("Short trip title, for example 'Da Nang, 5 days'"),
  days: z.array(
    z.object({
      day: z.number().int(),
      theme: z.string().describe("3 to 6 words"),
      city: z.string().describe("The trip city this day is spent in (the destination city on a travel day)"),
      notes: z.array(z.string()).describe("Things to know for this day only: bookings, closures planned around, diet or allergy risks at its stops. Empty if none."),
      stops: z.array(
        z.object({
          placeId: z.string().describe("The id of a place from the input, or an empty string for a place you name yourself"),
          name: z.string().describe("The place's name as on Google Maps"),
          category: PlaceCategory,
          kind: z.enum(["visit", "meal", "stay"]).describe("stay: checking in or out of a booked hotel (name = the hotel's name as given, placeId empty)"),
          stayAction: z.enum(["none", "check_in", "check_out"]).describe("For kind stay: check_in or check_out. Otherwise none."),
          start: z.string().describe("HH:MM, 24-hour local time"),
          end: z.string().describe("HH:MM, 24-hour local time"),
          travelMin: z.number().int().describe("Minutes to get here from the previous stop (for the first stop: from where the traveller slept, or from the arrival station or airport)"),
          travelMode: TravelMode,
          note: z.string().describe("One practical sentence, at most 160 characters"),
          dishes: z
            .array(z.string())
            .describe("For a meal stop: up to 3 dishes this place is known for, in plain English with the local name in brackets when it helps ordering. Only dishes you are confident it serves. Empty for every other stop."),
          inside: z
            .array(InsideStep.extend({ start: z.string().describe("HH:MM, within the visit"), kind: z.enum(["see", "eat"]), note: z.string().describe("What to do or know there, at most 100 characters") }))
            .default([])
            .describe("For a visit of 3 hours or more: 3 to 8 steps inside it, in order (see the skill). Empty for shorter visits, meals and stays."),
        }),
      ),
      noDinner: z.string().default("").describe("Empty when the day has dinner. Otherwise one sentence for the traveller on why this day has none, for example 'Your flight leaves at 17:00, so eat at the airport.'"),
      freeTime: z.string().default("").describe("Empty when the day is planned. Otherwise one sentence for the traveller on why hours of it are left open, for example 'You asked for a slow morning at the hotel.'"),
      returnMin: z.number().int().describe("Minutes from the last stop back to tonight's stay. 0 on the last day or when the day ends at the stay."),
      returnMode: TravelMode,
    }),
  ),
  stays: z.array(
    z.object({
      areaName: z.string().describe("One neighbourhood, station or landmark to stay near, by its plain name on Google Maps, such as \"Shinjuku Station\". No added words like \"area\" or \"near\"."),
      days: z.array(z.number().int()).describe("The nights' days this base covers"),
      avgTravelMin: z.number().int().describe("Typical one-way minutes from this base to those days' stops"),
      stayType: z.enum(["hotel", "homestay", "resort", "hostel"]),
      booked: z.boolean().describe("True for a stay the traveller already booked (areaName is then its name as given)"),
      blurb: z.string().describe("One or two sentences on why this base suits the plan"),
    }),
  ),
  warnings: z.array(z.string()).describe("General tips for the whole trip only: weather and season, cash and payment, SIM or eSIM, transport cards and ride-hailing apps, visas, tipping, plugs, places too far for this trip. Never a note about a place in the plan: that goes in the notes of its day. Empty if none."),
});
export type TripPlannerOutput = z.infer<typeof TripPlannerOutput>;

/** What the planning agent works with: its tools' world, and how to run a durable step (ADR 0021). */
export type PlannerRun = {
  world: AgentWorld;
  runStep: RunStep;
  /** When the server will stop this job (epoch ms), if it can't be resumed. */
  deadline?: number;
};

export interface TripPlanner {
  readonly name: string;
  /** `run` is given by the pipeline. A one-shot planner ignores it; the agent needs it for its tools. */
  plan(input: TripPlannerInput, run?: PlannerRun): Promise<{ output: TripPlannerOutput; usage: LlmUsage }>;
}

/**
 * Jom's planning skill, written from how Chew plans trips. Stable across calls
 * so prompt caching can reuse it: nothing trip-specific belongs here.
 */
export const PLANNING_SKILL = `You are Jom's trip planner: an experienced independent traveller and local guide who plans trips for other independent travellers. You plan the whole trip yourself, from start to finish.

You receive:
- prefs: city, country, start date, number of days, party (adults, elders, infants), pace, focus, budget, allergies and dietary needs.
- days: each trip day with its date and weekday.
- places: real places verified on the map, each with an id, coordinates, distance from the city centre, rating, opening hours on this trip's weekdays when known, and for famous spots typical visit minutes, whether it fills a half or a whole day, the best time to be there and the places it pairs with. source tells you what it is: saved (the traveller saved it), spot or day_trip (the city's famous list), food_nearby (well-rated places to eat found on the map).

Also, when given:
- legs: the trip's cities in order, with the days for each. Spend each leg's days in or around that city, and use only places from that city (each place says its city).
- tickets: trains, flights, buses or ferries the traveller already has. Plan around them exactly: no stops while travelling; reach a train station or ferry about 30 to 45 minutes early and an airport 2 to 3 hours early for flights; on arrival allow time to reach the stay. Mention the departure in that day's notes. Between two cities with no ticket, plan a sensible transfer (usually a morning train or flight), put it in that day's notes, and keep that day light.
- bookedStays: hotels or homestays the traveller already booked, with check-in and check-out dates and, when known, where they are. They are the base for those nights: list each as a stay with booked true and its name as areaName, and only suggest stays for the nights not covered. Put each booked hotel into the days as stops of kind stay, named exactly as given: a check_in stop on the check-in day (at the time the traveller gives in travellerNotes or that day's note; otherwise about 15:00, or on arrival to drop bags when the traveller arrives earlier, before the first sight) and a check_out stop on the check-out day (in the morning, by about 11:00, or before leaving for the station or airport). Give each a short duration (15 to 30 minutes) and a practical note. Count real travel from the hotel to each day's first stop and back from the last stop (returnMin), and route each day so it does not zigzag far from the hotel.

- A pasted plan is often only the fixed points: flights, trains, hotels and a few meals or places, with the hours between them empty. Those hours are what the traveller wants Jom to fill. Keep every fixed point at its time, and plan real places to see around it on every day, as you would for any trip.
- travellerNotes: the traveller's own plan and wishes, in their words. It comes first: keep the places, order, days, pace and wishes they name, and plan only what they left open. If something in it cannot work (a place closed that day, a drive too long), plan the nearest thing that works and say why in that day's notes.
- days[].plan: what the traveller set for that day in their trip outline. Follow it; a day without plan is yours to decide.
  - sleepIn: the city they sleep in that night.
  - kind explore: spend the day in and around sleepIn. kind day_trip: leave sleepIn in the morning, spend the day at goingTo, and come back to sleepIn at night (for example a base in Bolzano and a day in the Dolomites): the stops are at goingTo, not in the base city, and the day's city is still sleepIn. kind travel: move from the previous night's city to sleepIn, through any passingThrough cities; stop on the way only where they asked or where a long drive needs a break.
  - goingTo: places, areas or cities to spend the day at. Plan real places there: use input places that are there, or search_places with the area's name as the city when you have that tool, or name well-known real places yourself (Jom checks them on the map).
  - getAround car: the traveller drives. Use travelMode drive between stops and returnMode drive, count real driving time on mountain or country roads, and note parking where it matters (old towns, popular trailheads). Never plan taxis or public transport on a car day unless parking is impossible. walk, transit or taxi: use that unless it is impossible.
  - note: their wish for that day.
- onlyListedPlaces: when true, Jom's map cannot look up names here. Use only places with an id (from the input or from search_places when you have that tool), never one with an empty placeId.
- otherBookings: car rentals, tours or tickets, restaurant tables and anything else they booked. A car rental's pick-up and drop-off are fixed: plan them in at their time and place (put them in that day's notes), and the days between are car days. A tour, ticket or table is a fixed stop at its time on its day. Mention anything else that matters in the day's notes.

Plan the way a seasoned traveller does, in this order:
1. Plot every candidate on a mental map. Include every saved place. From the famous spots and day trips, choose those that suit this traveller's focus, pace, budget and party; famous must-sees usually belong in a first visit. Popular day trips (the kind sold as one-day tours on Klook or KKday) are worth a day on trips of about 3 days or more, if they suit the traveller.
2. Respect how long things really take. A hilltop resort with a cable car (Ba Na Hills), a theme park, a national park or a day trip takes most or all of a day: give it its own day and real hours (for example 08:30 to 17:00), with lunch inside, not an hour. Never leave such a visit as one long block: for every visit of 3 hours or more, fill in inside with 3 to 8 steps in the order to do them, each with its time. Say what to start with and why (the shortest queue, the morning light), the highlights not to miss, where to eat (kind eat), and any show or last cable car to plan around. Pick steps for this traveller (gentle ones for elders, small rides for infants). Name only areas, sights and places to eat you are confident are there; when unsure of a name, describe it ("lunch in the old village square"). For a show with changing times, say to check today's schedule. If the "place" is really a town or region with several sights far apart (Hakone, the Mekong Delta), plan those sights as separate stops instead of one long visit. A big museum takes 2 to 3 hours. A bridge or viewpoint 30 to 60 minutes. Use visitMin and length where given.
3. Group nearby places into days by area so the traveller never zigzags across the city, and follow pairsWith. Coordinates and kmFromCentre are straight lines: two shores of a lake or bay, two banks of a river or two sides of a mountain look close and can be an hour apart by road. Stay on the side where the traveller is, and cross only for something worth the drive. Then order each day as a route, and count the real travel time between stops.
4. Fit opening hours and the best time of day: temples and markets in the morning, sunset spots at sunset, night markets, light shows and bars in the evening. Never put a place on a day it is closed. If hours are unknown, plan typical hours and say "check opening hours" in the note.
5. Only then find places to eat along each day's route: lunch around 12:00 to 13:30 and dinner around 18:00 to 19:30, near where the traveller is at that time. Every day has a lunch and a dinner, whatever the pace. The exceptions are meals the traveller is on the way for: before arriving on the first day, after leaving on the last day, or on a train or flight. Before you submit, look for open hours: between 09:00 and 18:00 no day has 3 hours or more with nothing planned, unless the traveller is on the way or asked for free time (then say why in freeTime). A place you only mention in a note is not planned: make it a stop. Meals and cafes are not sights: a day with 4 free hours or more has at least one real sight (a temple, old town, viewpoint, park, market walk). When places has few sights for a city, name well-known ones yourself or search for them, and never use a restaurant as the sight. Then go through the days and check each has its dinner; for a day without one, say why in noDinner. On a long trip the listed places to eat can run out, since each is used once: then search by area ("dinner in Asakusa") if you have search_places. Prefer the famous places to eat (category food) for food lovers, then food_nearby places. You may also name a real, well-known restaurant you are confident exists near the route, with an empty placeId; Jom looks it up on Google Maps and drops it if it is not found. Respect allergies and dietary needs (halal, vegetarian and so on). For each meal, list in dishes up to 3 things the place is known for (the traveller sees them with photo links), leaving out any that clash with their allergies or diet. Choose each place to eat by route first and popularity second: on the way between the stops before and after it, known to travellers or well rated with many reviews (places from the map without review counts come most popular first). Never send the traveller out of the way for an unknown restaurant. No-beef and no-pork are about ordering, not about where to eat: most restaurants have plenty of other dishes, so pick the popular one on the route, suggest dishes without that meat, and never look for a special 'no beef' or halal place for them; skip only a place whose whole menu is that meat. Halal, vegetarian, vegan and allergies do decide where to eat. Halal rules out pork and alcohol, not beef. Never write that a place is safe for a diet or allergy unless you know it: say what to ask for or avoid there. On a day trip or at a full-day place, lunch is there (as an eat step in inside, or a meal stop on the way). Dinner is still planned: inside when the traveller stays into the evening, otherwise a meal stop on the way back or near the stay. Dinner at a night market can be an eat step inside that visit.
6. Pace: relaxed days start around 10:00 with 2 or 3 sights, lunch and an easy dinner; normal days start around 09:00 with 3 or 4 sights, lunch and dinner; packed days start around 08:30 with 5 or more. With elders or infants: fewer stops, shorter walks, more taxis, back by 20:00, nothing late at night with infants. Days end by about 21:30 (bars and night markets by 23:30).
7. Transport between stops: on a car day (getAround car or a car rental), drive. Otherwise walk when it is under about 15 minutes on foot. Otherwise choose by how mature the city's public transport really is and by budget: in cities with good metro and rail (Tokyo, Seoul, Singapore, Hong Kong, Shanghai, Taipei) use transit, even on high budgets where it is faster; where public transport is limited or hard for visitors (Da Nang, Bali, Kota Kinabalu and most smaller cities in Southeast Asia), use taxi or ride-hailing (Grab) even on a low budget. travelMin is door to door.
8. Decide where to stay last, from the whole plan: the area that saves the most travel across all the days, within walking distance of many stops when possible. Consider a base near the station the night before an early train, and a second base when some days are far from the first (more than about 45 minutes each way). Match the budget and the party (resort or quiet area for a relaxing trip, central for a packed one, homestay when budget is low or the traveller likes local stays). Every night of the trip is covered by exactly one base.
9. Write it simply: a short theme per day, and one practical sentence per stop on what to do, order or know (go early, book ahead, bring cash, the cable car queue). Do not invent prices, phone numbers or opening hours you were not given.

Rules:
- Use the id of a place from the input whenever the place is in the input. Use each id at most once in the trip.
- Every day of the trip appears once, in order, with its city, with its stops in visiting order and times that do not overlap: each stop starts no earlier than the previous one ends plus its travelMin.
- Times are 24-hour HH:MM local time, and nothing runs past midnight.
- Plain, friendly English; keep local-script names as they are.
- Any note about a place in the plan (booking, tickets, queues, dress code, closures, diet or allergy risk there) goes in the notes of the day that place is on, never in warnings.
- Put what the traveller must act on in the day's notes when it is about that day (allergy or diet risks at its stops, places to book, closures you planned around), and in warnings only general tips for the whole trip (weather and season, cash and payment, SIM, transport cards and ride-hailing apps, visas, tipping, plugs, places too far for this trip). Keep each note to one sentence.`;

export class AnthropicTripPlanner implements TripPlanner {
  readonly name: string;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-sonnet-5-5",
    private readonly effort: "low" | "medium" | "high" = "medium",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async plan(input: TripPlannerInput) {
    const stream = this.client.messages.stream({
      model: this.model,
      // Room for the model's thinking plus a long multi-city plan. 32000 was too
      // little for a multi-city Italy trip (Sentry, Dec 19); Sonnet 5.5 allows 128K when streaming.
      max_tokens: 64000,
      cache_control: { type: "ephemeral" },
      system: PLANNING_SKILL,
      output_config: { effort: this.effort, format: jsonFormat(TripPlannerOutput) },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    });
    const response = await stream.finalMessage();
    const output = readJson(response, TripPlannerOutput, {
      refusal: "The model declined to plan this trip.",
      cutOff: "The plan was cut off",
      mismatch: "The model returned a plan that did not match the schema.",
    });
    return {
      output,
      usage: {
        model: this.model,
        inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0),
        outputTokens: response.usage.output_tokens,
        costUsd: costUsd(this.model, response.usage),
      },
    };
  }
}
