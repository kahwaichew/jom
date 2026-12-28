import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { TripPreferences } from "@/lib/domain/schemas";
import { AnthropicTripDetailsReader } from "@/lib/llm/trip-details-reader";
import { toTripFill } from "@/lib/trips/fill";

type Reply = { text: string; stop_reason?: string };

/** A client that gives these replies in turn and records what it was sent. */
function fakeClient(...replies: Reply[]) {
  const sent: Anthropic.MessageStreamParams[] = [];
  const client = {
    messages: {
      stream(params: Anthropic.MessageStreamParams) {
        sent.push({ ...params, messages: [...params.messages] });
        const { text, stop_reason = "end_turn" } = replies[sent.length - 1];
        return { finalMessage: async () => ({ content: [{ type: "text", text }], stop_reason, usage: { input_tokens: 100, output_tokens: 50 } }) };
      },
    },
  } as unknown as Anthropic;
  return { sent, reader: new AnthropicTripDetailsReader("k", undefined, client) };
}

/** A timetable like the Yunnan one that failed on Dec 28 (hotel names changed). */
const PASTED = `1Dec
10:00am\tKLIA T2 check in
01:05pm\t飞往昆明 (4h)
07:00pm\t入住-昆明酒店

2Dec
07:20am\t退房
08:34am\t昆明>大理 (高铁2h14m)
06:30pm\t入住-大理民宿

5Dec
07:30am\t前往玉龙雪山`;

const day = (sleepIn: string, more: object = {}) => ({ sleepIn, sleepInCountry: sleepIn ? "CN" : "", kind: "travel", goingTo: [], passingThrough: [], getAround: "any", note: "", ...more });
const yunnan = {
  cities: [
    { city: "Kunming", country: "CN", days: 1 },
    { city: "Dali", country: "CN", days: 2 },
    { city: "Lijiang", country: "CN", days: 2 },
    { city: "Shangri-La", country: "CN", days: 1 },
    { city: "Kunming", country: "CN", days: 2 },
  ],
  startDate: "2027-12-01",
  endDate: "2027-12-08",
  stays: [
    { name: "昆明酒店", city: "Kunming", checkIn: "2027-12-01", checkOut: "2027-12-02" },
    { name: "大理民宿", city: "Dali", checkIn: "2027-12-02", checkOut: "2027-12-04" },
  ],
  tickets: [
    { mode: "flight", from: "KLIA T2", to: "Kunming", departAt: "2027-12-01T13:05", arriveAt: "2027-12-01T17:00" },
    { mode: "train", from: "Kunming", to: "Dali", departAt: "2027-12-02T08:34", arriveAt: "2027-12-02T10:48" },
  ],
  adults: null,
  elders: null,
  infants: null,
  pace: null,
  focus: [],
  budget: null,
  dietary: [],
  allergies: "",
  days: [
    day("Kunming"),
    day("Dali"),
    day("Dali", { kind: "explore" }),
    day("Lijiang", { passingThrough: ["Shaxi"] }),
    day("Lijiang", { kind: "day_trip", goingTo: ["Jade Dragon Snow Mountain"] }),
    day("Shangri-La", { goingTo: ["Tiger Leaping Gorge"] }),
    day("Kunming"),
    day(""),
  ],
  otherBookings: [],
  planNotes: "",
  questions: [],
  assumptions: [],
};
const input = { text: PASTED, images: [], documents: [], today: "2026-12-28" };

describe("AnthropicTripDetailsReader", () => {
  it("does not ask the API to compile the schema: it is too large and every read answered 400 (Sentry, Dec 28)", async () => {
    const { sent, reader } = fakeClient({ text: JSON.stringify(yunnan) });
    await reader.read(input);
    expect(sent[0].output_config).toEqual({ effort: "low" });
    expect(sent[0].system).toContain('"otherBookings"');
    expect(JSON.stringify(sent[0].messages)).toContain("前往玉龙雪山");
  });

  it("fills an 8-day, 5-stop Yunnan trip that the trip schema accepts", async () => {
    const { reader } = fakeClient({ text: JSON.stringify(yunnan) });
    const { output } = await reader.read(input);
    const fill = toTripFill(output, { today: input.today, maxDays: 8 });
    expect(fill.notes).toEqual([]);
    expect(fill.legs.map((l) => [l.city, l.days])).toEqual([["Kunming", 1], ["Dali", 2], ["Lijiang", 2], ["Shangri-La", 1], ["Kunming", 2]]);
    expect(fill.itinerary[4]).toMatchObject({ kind: "day_trip", goingTo: ["Jade Dragon Snow Mountain"] });
    const prefs = TripPreferences.safeParse({
      city: "Kunming",
      country: "CN",
      startDate: fill.startDate,
      days: 8,
      legs: fill.legs,
      bookedStays: fill.stays,
      tickets: fill.tickets,
      itinerary: fill.itinerary,
    });
    expect(prefs.success).toBe(true);
  });

  it("accepts a code fence and blanks that were left out or null", async () => {
    const { allergies: _a, questions: _q, ...rest } = yunnan;
    const loose = { ...rest, planNotes: null, stays: [{ name: "昆明酒店", city: "Kunming", checkIn: "2027-12-01", checkOut: null }] };
    const { sent, reader } = fakeClient({ text: `Here it is:\n\`\`\`json\n${JSON.stringify(loose)}\n\`\`\`` });
    const { output } = await reader.read(input);
    expect(sent).toHaveLength(1);
    expect(output).toMatchObject({ allergies: "", questions: [], planNotes: "", stays: [{ checkOut: "" }] });
  });

  it("sends a wrong shape back once, saying what is wrong, and counts both calls", async () => {
    const wrong = { ...yunnan, tickets: [{ ...yunnan.tickets[0], mode: "plane" }] };
    const { sent, reader } = fakeClient({ text: JSON.stringify(wrong) }, { text: JSON.stringify(yunnan) });
    const { output, usage } = await reader.read(input);
    expect(output.tickets).toHaveLength(2);
    expect(usage).toMatchObject({ inputTokens: 200, outputTokens: 100 });
    expect(sent[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(sent[1].messages[2])).toContain("tickets.0.mode");
  });

  it("gives up after the second wrong answer, and at once when cut off or declined", async () => {
    const twice = fakeClient({ text: "sorry" }, { text: "{}" });
    await expect(twice.reader.read(input)).rejects.toThrow(/did not match the schema/);
    expect(twice.sent).toHaveLength(2);
    const cut = fakeClient({ text: '{"cities":[', stop_reason: "max_tokens" });
    await expect(cut.reader.read(input)).rejects.toThrow(/cut off/);
    const declined = fakeClient({ text: "", stop_reason: "refusal" });
    await expect(declined.reader.read(input)).rejects.toThrow(/declined/);
    expect(cut.sent.length + declined.sent.length).toBe(2);
  });
});
