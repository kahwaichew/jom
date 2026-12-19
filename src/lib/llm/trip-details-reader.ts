import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { Budget, Focus, Pace } from "@/lib/domain/schemas";
import type { PostImage } from "./post-reader";
import { costUsd } from "./pricing";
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

const DateOrEmpty = z.string().describe('"YYYY-MM-DD", or empty if unknown');
const DateTimeOrEmpty = z.string().describe('Local time "YYYY-MM-DDTHH:MM", or empty if unknown');

export const TripDetailsOutput = z.object({
  cities: z
    .array(
      z.object({
        city: z.string().describe("City or region in English, as people search for it on a map (Tokyo, Kyoto, Bali, Sabah)"),
        country: z.string().describe("ISO 3166-1 alpha-2 code, upper case (JP, CN, KR)"),
        days: z
          .number()
          .int()
          .describe("Trip days spent here, counting arrival and departure days. A day spent travelling between two cities counts for the city arrived in. 0 if unknown."),
      }),
    )
    .describe("The places the traveller visits on the trip, in travel order. Not the home city they fly from or back to. Empty if unknown."),
  startDate: DateOrEmpty.describe('First day of the trip (arrival at the first city), "YYYY-MM-DD", or empty if unknown'),
  endDate: DateOrEmpty.describe('Last day of the trip (leaving the last city), "YYYY-MM-DD", or empty if unknown'),
  stays: z
    .array(
      z.object({
        name: z.string().describe("Hotel or homestay name; for an Airbnb or apartment without a name, its address"),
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
  adults: z.number().int().nullable().describe("Adult travellers (age 13 to 64) if the bookings say, else null"),
  elders: z.number().int().nullable().describe("Travellers 65 or older if stated, else null"),
  infants: z.number().int().nullable().describe("Children and infants if stated, else null"),
  pace: Pace.nullable().describe("Only if the traveller says how busy they want the days, else null"),
  focus: z.array(Focus).describe("Interests the traveller states (food, sights, photo, play, shopping, nature, night). Empty if not stated."),
  budget: Budget.nullable().describe("Only if the traveller states a budget style, else null"),
  dietary: z.array(z.enum(["vegetarian", "vegan", "halal", "no-pork", "no-beef"])).describe("Diets stated. Empty if none."),
  allergies: z.string().describe("Food allergies stated, comma separated, or empty"),
  unclear: z
    .array(z.string())
    .describe("Short notes (at most 100 characters each) on anything important that was unreadable or contradictory, for the traveller to check. Empty if none."),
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
- Never invent bookings, places or dates that are not there. Leave a field empty or null when unsure, and say what was unclear.
- Ignore booking references, prices, ads and personal details such as passport numbers; they are not needed.`;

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
    const response = await this.client.messages
      .stream({
        model: this.model,
        max_tokens: 4000,
        system: SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(TripDetailsOutput) },
        messages: [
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
        ],
      })
      .finalMessage();
    if (response.stop_reason === "refusal") throw new Error("The model declined to read these bookings.");
    if (response.stop_reason === "max_tokens") throw new Error("Reading the bookings was cut off (max_tokens).");
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const parsed = TripDetailsOutput.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error("The model returned trip details that did not match the schema.");
    return {
      output: parsed.data,
      usage: {
        model: this.model,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        costUsd: costUsd(this.model, response.usage),
      },
    };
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
      unclear: [],
    };
    return { output, usage: { model: "demo", inputTokens: 0, outputTokens: 0, costUsd: 0 } };
  }
}

export function getTripDetailsReader(env: Partial<Record<string, string | undefined>> = process.env): TripDetailsReader | null {
  if (env.JOM_DEMO_IMPORT === "1") return new DemoTripDetailsReader();
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  return new AnthropicTripDetailsReader(env.ANTHROPIC_API_KEY, env.JOM_IMPORT_MODEL || "claude-haiku-5-5");
}
