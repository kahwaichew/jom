import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonFormat, readJson } from "@/lib/llm/structured";

const Schema = z.object({ title: z.string() });
const what = { refusal: "declined", cutOff: "The plan was cut off", mismatch: "bad plan" };
const usage = { input_tokens: 10, output_tokens: 31999 } as never;
const reply = (stop_reason: string, text: string) =>
  ({ stop_reason, usage, content: [{ type: "text", text }] }) as never;

describe("structured output", () => {
  it("sends the JSON schema without the SDK's own parser", () => {
    const format = jsonFormat(Schema);
    expect(format.type).toBe("json_schema");
    expect(format.schema).toMatchObject({ type: "object" });
    // With `parse` present, the SDK parses before we can see stop_reason.
    expect("parse" in format).toBe(false);
  });

  it("reports a cut-off answer as max_tokens, not as a JSON error (Sentry, Dec 19)", () => {
    expect(() => readJson(reply("max_tokens", '{"title":"Bolzano and Ven'), Schema, what)).toThrow(
      "The plan was cut off (max_tokens, 31999 output tokens).",
    );
  });

  it("throws on refusal, bad JSON and schema mismatch, and returns valid output", () => {
    expect(() => readJson(reply("refusal", ""), Schema, what)).toThrow("declined");
    expect(() => readJson(reply("end_turn", "{oops"), Schema, what)).toThrow(/bad plan \(invalid JSON/);
    expect(() => readJson(reply("end_turn", '{"title":1}'), Schema, what)).toThrow("bad plan");
    expect(readJson(reply("end_turn", '{"title":"Italy"}'), Schema, what)).toEqual({ title: "Italy" });
  });
});
