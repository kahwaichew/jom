import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { Budget, Focus, Pace } from "@/lib/domain/schemas";
import type { PostImage } from "./post-reader";
import { costUsd } from "./pricing";
import { readLooseJson, StructuredMismatchError, schemaPrompt } from "./structured";
import type { LlmUsage } from "./types";

/** A booking confirmation or itinerary as a PDF (Claude reads it like a document). */
export type TripDocument = { mediaType: "application/pdf"; base64: string };

export type TripDetailsInput = {
  /** Pasted text and the contents of any text files (itinerary notes, emails, .ics). */
  text?: string;
  images: PostImage[];
  documents: TripDocument[];
  /** "YYYY-MM-DD": to pick the year when a booking leaves it out. */
  today: string;
};

/**
 * This schema is not sent as `output_config.format`: it grew past what the API
 * compiles ("The compiled grammar is too large", a 400 on every request). It
 * goes in the prompt and the answer is checked here instead. A blank left out
 * or sent as null becomes the empty value; a wrong shape is sent back once.
 */
const blank = () => z.string().catch("");

const DateOrEmpty = blank().describe('"YYYY-MM-DD", or empty if unknown');
const DateTimeOrEmpty = blank().describe('Local time "YYYY-MM-DDTHH:MM", or empty if unknown');

export const TripDetailsOutput = z.object({
  cities: z
    .array(
      z.object({
        city: z.string().describe("City or region in English, as people search for it on a map (Tokyo, Kyoto, Bali, Sabah)"),
        country: z.string().describe("ISO 3166-1 alpha-2 code, upper case (JP, CN, KR)"),
        days: z
          .number()
          .int()
          .catch(0)
          .describe("Trip days spent here, counting arrival and departure days. A day spent travelling between two cities counts for the city arrived in. 0 if unknown."),
      }),
    )
    .describe("The places the traveller visits on the trip, in travel order. Not the home city they fly from or back to. Empty if unknown."),
  startDate: DateOrEmpty.describe('First day of the trip (arrival at the first city), "YYYY-MM-DD", or empty if unknown'),
  endDate: DateOrEmpty.describe('Last day of the trip (leaving the last city), "YYYY-MM-DD", or empty if unknown'),
  stays: z
    .array(
      z.object({
        name: z.string().describe("Hotel or homestay name, copied exactly as written with its branch in brackets, never translated or explained; for an Airbnb or apartment without a name, its address"),
        city: z.string().describe("City in English"),
        checkIn: DateOrEmpty,
        checkOut: DateOrEmpty,
      }),
    )
    .describe("Hotels, Airbnbs and other stays already booked. Empty if none."),
  tickets: z
    .array(
      z.object({
        mode: z.enum(["train", "flight", "bus", "ferry"]),
        from: z.string().describe("Departure city or station, short, in English (for example Tokyo Station, KUL, Singapore)"),
        to: z.string().describe("Arrival city or station, short, in English"),
        departAt: DateTimeOrEmpty,
        arriveAt: DateTimeOrEmpty,
      }),
    )
    .describe("Every train, flight, bus or ferry already booked, including the flights there and back. Empty if none."),
  adults: z.number().int().nullable().catch(null).describe("Adult travellers (age 13 to 64) if the bookings say, else null"),
  elders: z.number().int().nullable().catch(null).describe("Travellers 65 or older if stated, else null"),
  infants: z.number().int().nullable().catch(null).describe("Children and infants if stated, else null"),
  pace: Pace.nullable().catch(null).describe("Only if the traveller says how busy they want the days, else null"),
  focus: z.array(Focus).catch([]).describe("Interests the traveller states (food, sights, photo, play, shopping, nature, night). Empty if not stated."),
  budget: Budget.nullable().catch(null).describe("Only if the traveller states a budget style, else null"),
  dietary: z.array(z.enum(["vegetarian", "vegan", "halal", "no-pork", "no-beef"])).catch([]).describe("Diets stated. Empty if none."),
  allergies: blank().describe("Food allergies stated, comma separated, or empty"),
  days: z
    .array(
      z.object({
        sleepIn: blank().describe("City slept in that night, in English, as on a map (Bolzano). Empty if not stated or the trip ends that day"),
        sleepInCountry: blank().describe("ISO 3166-1 alpha-2 code of sleepIn, or empty"),
        kind: z
          .enum(["explore", "day_trip", "travel", "auto"])
          .catch("auto")
          .describe("explore: the day is spent in and around sleepIn. day_trip: out from sleepIn to somewhere else and back the same day. travel: moving to a new city (arrival day too). auto: the traveller did not say"),
        goingTo: z.array(z.string()).catch([]).describe("Places, areas or cities the traveller names for this day (Dolomites, Seceda, Lago di Braies). Empty if none"),
        passingThrough: z.array(z.string()).catch([]).describe("Cities on the way on a travel day with no night there (Verona). Empty if none"),
        getAround: z.enum(["any", "car", "transit", "walk", "taxi"]).catch("any").describe("car when they drive that day (a rental car covers its days), otherwise only what they say, else any"),
        note: blank().describe("The traveller's own wish for this day, short. Empty if none"),
      }),
    )
    .describe("One entry per trip day, in order, from the first day to the last, when the traveller describes their days or the bookings make them clear. Empty if they only give cities."),
  otherBookings: z
    .array(
      z.object({
        kind: z.enum(["car_rental", "activity", "restaurant", "other"]),
        title: z.string().describe("Short name: 'Hertz car rental', 'Seceda cable car', 'Trattoria da Romano'"),
        startAt: blank().describe('"YYYY-MM-DDTHH:MM" or "YYYY-MM-DD" (a car pick-up, a tour start), or empty'),
        endAt: blank().describe('Same formats (a car drop-off), or empty'),
        from: blank().describe("Where it starts, such as a car pick-up place, or empty"),
        to: blank().describe("Where it ends, such as a car drop-off place, or empty"),
        details: blank().describe("Anything else useful for planning, short, or empty"),
      }),
    )
    .describe("Bookings that are not stays, trains, flights, buses or ferries: car rentals, tours, tickets, restaurant tables, anything else. Empty if none."),
  planNotes: blank().describe("The traveller's own plan and wishes, kept close to their words, for the trip planner: what they want to do, see, eat and avoid, and anything that has no other field. Leave out booking numbers, prices, names and personal details. At most 1500 characters. Empty if none."),
  questions: z
    .array(
      z.object({
        question: z.string().describe("A short, friendly question, at most 90 characters"),
        options: z.array(z.string()).describe("2 or 3 short answers, at most 30 characters each"),
      }),
    )
    .catch([])
    .describe("At most 3, only where the answer would change the plan and you cannot make a sensible assumption. Empty if none."),
  assumptions: z.array(z.string()).catch([]).describe("Short notes (at most 80 characters) on sensible assumptions you made, such as '2 adults from the flight booking'. At most 4. Empty if none."),
});
export type TripDetailsOutput = z.infer<typeof TripDetailsOutput>;

export interface TripDetailsReader {
  readonly name: string;
  read(input: TripDetailsInput): Promise<{ output: TripDetailsOutput; usage: LlmUsage }>;
}

const SYSTEM = `You fill in a trip planning form from what a traveller pasted or uploaded: booking confirmations, e-tickets, hotel emails, itinerary notes, chat messages or screenshots of them.
- Read every item: flights, trains, buses, ferries, hotels, Airbnbs, cities visited, dates and who is travelling.
- Cities are the places the traveller stays or visits, in order. The home city they fly out from and back to is not one.
- If a date has no year, use the first such date on or after today. Times are local times as printed.
- Count the travellers from passenger and guest names or counts. Only fill pace, focus, budget, diet and allergies when the traveller says so; never guess them.
- When the traveller describes their days, fill days: one entry per day, saying where they sleep and where the day goes. A hotel they come back to every night is the sleepIn of those days, and a place they drive or go to from there and come back from is a day_trip, not a new city. A day spent travelling counts for the city slept in that night.
- Every booking goes somewhere: stays, tickets, or otherBookings (car rentals, tours, tables, anything else). planNotes keeps the traveller's own plan and wishes so nothing they wrote is lost.
- Copy hotel, restaurant and place names exactly as written, in their own script, with the branch in brackets: 格菲酒店(昆明车站北广场站) stays exactly that. Only cities and stations are given in English.
- sleepIn is where that night's hotel is, which is not always where the day was spent: a stop on the way goes in passingThrough. Judge by the hotel's name and by where the next morning starts (a night before 玉龙雪山 is in Lijiang). When the city is still unclear, ask.
- A meal at a named restaurant is an otherBookings entry of kind restaurant with its time. A check-in or check-out time goes in that day's note, for example 'Check in 18:30'.
- Never invent bookings, places or dates that are not there. Leave a field empty or null when unsure. Prefer a sensible assumption (listed in assumptions) to a question; ask only when the answer would change the plan.
- Ignore booking references, prices, ads and personal details such as passport numbers; they are not needed.
- The text can be in any language or layout, such as a date on its own line with times and activities under it. A check-in and the next check-out belong to the same stay.

${schemaPrompt(TripDetailsOutput)}`;

export class AnthropicTripDetailsReader implements TripDetailsReader {
  readonly name: string;
  private readonly client: Anthropic;
  constructor(
    apiKey: string,
    private readonly model = "claude-haiku-5-5",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async read(input: TripDetailsInput) {
    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: [
          ...input.documents.map((d) => ({
            type: "document" as const,
            source: { type: "base64" as const, media_type: d.mediaType, data: d.base64 },
          })),
          ...input.images.map((img) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 },
          })),
          {
            type: "text" as const,
            text: [
              `Today is ${input.today}.`,
              input.text ? `Pasted text:\n${input.text}` : "",
              input.images.length ? `${input.images.length} screenshot(s) attached.` : "",
              input.documents.length ? `${input.documents.length} PDF(s) attached.` : "",
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
        ],
      },
    ];
    const total = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
    for (let attempt = 1; ; attempt++) {
      const response = await this.client.messages
        .stream({
          model: this.model,
          max_tokens: 16000,
          system: SYSTEM,
          output_config: { effort: "low" },
          messages,
        })
        .finalMessage();
      total.inputTokens += response.usage.input_tokens;
      total.outputTokens += response.usage.output_tokens;
      total.costUsd += costUsd(this.model, response.usage);
      try {
        const output = readLooseJson(response, TripDetailsOutput, {
          refusal: "The model declined to read these bookings.",
          cutOff: "Reading the bookings was cut off",
          mismatch: "The model returned trip details that did not match the schema.",
        });
        return { output, usage: { model: this.model, ...total } };
      } catch (e) {
        // One chance to correct its own answer; anything else is a real failure.
        if (!(e instanceof StructuredMismatchError) || attempt === 2 || !response.content.length) throw e;
        messages.push(
          { role: "assistant", content: response.content },
          { role: "user", content: `That answer could not be used: ${e.problems}\nSend the whole JSON object again, corrected.` },
        );
      }
    }
  }
}

/** For local demos without a key (JOM_DEMO_IMPORT=1): a fixed Tokyo and Kyoto trip a month from today. */
export class DemoTripDetailsReader implements TripDetailsReader {
  readonly name = "demo";
  async read(input: TripDetailsInput) {
    const d = (n: number) => {
      const t = new Date(`${input.today}T00:00:00Z`);
      t.setUTCDate(t.getUTCDate() + n);
      return t.toISOString().slice(0, 10);
    };
    const output: TripDetailsOutput = {
      cities: [
        { city: "Tokyo", country: "JP", days: 3 },
        { city: "Kyoto", country: "JP", days: 2 },
      ],
      startDate: d(30),
      endDate: d(34),
      stays: [
        { name: "Hotel Gracery Shinjuku", city: "Tokyo", checkIn: d(30), checkOut: d(32) },
        { name: "Kyoto Granbell Hotel", city: "Kyoto", checkIn: d(32), checkOut: d(34) },
      ],
      tickets: [
        { mode: "flight", from: "Singapore", to: "Tokyo Haneda", departAt: `${d(29)}T23:30`, arriveAt: `${d(30)}T07:30` },
        { mode: "train", from: "Tokyo Station", to: "Kyoto Station", departAt: `${d(32)}T10:00`, arriveAt: `${d(32)}T12:15` },
        { mode: "flight", from: "Osaka Kansai", to: "Singapore", departAt: `${d(34)}T18:00`, arriveAt: "" },
      ],
      adults: 2,
      elders: null,
      infants: null,
      pace: null,
      focus: [],
      budget: null,
      dietary: [],
      allergies: "",
      days: [
        { sleepIn: "Tokyo", sleepInCountry: "JP", kind: "travel", goingTo: [], passingThrough: [], getAround: "any", note: "" },
        { sleepIn: "Tokyo", sleepInCountry: "JP", kind: "explore", goingTo: ["Asakusa", "Ueno"], passingThrough: [], getAround: "transit", note: "" },
        { sleepIn: "Kyoto", sleepInCountry: "JP", kind: "travel", goingTo: [], passingThrough: [], getAround: "any", note: "" },
        { sleepIn: "Kyoto", sleepInCountry: "JP", kind: "day_trip", goingTo: ["Nara"], passingThrough: [], getAround: "transit", note: "See the deer early" },
        { sleepIn: "", sleepInCountry: "", kind: "travel", goingTo: [], passingThrough: [], getAround: "any", note: "" },
      ],
      otherBookings: [{ kind: "activity", title: "teamLab Planets", startAt: `${d(31)}T10:00`, endAt: "", from: "", to: "", details: "2 tickets" }],
      planNotes: "Day trip to Nara from Kyoto. We love street food.",
      questions: [{ question: "Last day: anything before your 18:00 flight?", options: ["Half a day in Osaka", "Straight to the airport"] }],
      assumptions: ["2 adults, from the flight booking"],
    };
    return { output, usage: { model: "demo", inputTokens: 0, outputTokens: 0, costUsd: 0 } };
  }
}

export function getTripDetailsReader(env: Partial<Record<string, string | undefined>> = process.env): TripDetailsReader | null {
  if (env.JOM_DEMO_IMPORT === "1") return new DemoTripDetailsReader();
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  return new AnthropicTripDetailsReader(env.ANTHROPIC_API_KEY, env.JOM_IMPORT_MODEL || "claude-haiku-5-5");
}
