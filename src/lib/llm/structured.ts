import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * The JSON schema for `output_config.format`, without the SDK's built-in parser.
 *
 * zodOutputFormat() carries a `parse` function, and the SDK runs it on the final
 * message before we ever see `stop_reason`. When the model runs out of tokens the
 * JSON is cut off mid-string, so the SDK threw "Failed to parse structured output
 * as JSON: Unterminated string" instead of the clear max_tokens error below.
 * Leaving `parse` out means we check the stop reason first and parse ourselves.
 */
export function jsonFormat(schema: z.ZodType) {
  const { type, schema: jsonSchema } = zodOutputFormat(schema);
  return { type, schema: jsonSchema };
}

/** Checks why the model stopped, then parses and validates its JSON answer. */
export function readJson<T extends z.ZodType>(
  response: Pick<Anthropic.Message, "content" | "stop_reason" | "usage">,
  schema: T,
  what: { refusal: string; cutOff: string; mismatch: string },
): z.infer<T> {
  if (response.stop_reason === "refusal") throw new Error(what.refusal);
  if (response.stop_reason === "max_tokens") {
    throw new Error(`${what.cutOff} (max_tokens, ${response.usage.output_tokens} output tokens).`);
  }
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error(`${what.mismatch} (invalid JSON: ${e instanceof Error ? e.message : String(e)})`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error(what.mismatch);
  return parsed.data;
}

/** The answer was not JSON, or did not fit the schema. `problems` can be shown to the model to fix it. */
export class StructuredMismatchError extends Error {
  constructor(
    message: string,
    readonly problems: string,
  ) {
    super(message);
  }
}

/**
 * For schemas too large for `output_config.format`: the API compiles that schema
 * and answers 400 ("The compiled grammar is too large") past an unpublished
 * size. This puts the schema in the prompt instead; read the answer with
 * readLooseJson().
 */
export function schemaPrompt(schema: z.ZodType): string {
  return `Answer with one JSON object and nothing else: no code fence, no text before or after it. Include every field. It must match this JSON schema:\n${JSON.stringify(z.toJSONSchema(schema))}`;
}

/** Like readJson(), for an answer the API did not force into shape: allows a code fence or stray text around the object. */
export function readLooseJson<T extends z.ZodType>(
  response: Pick<Anthropic.Message, "content" | "stop_reason" | "usage">,
  schema: T,
  what: { refusal: string; cutOff: string; mismatch: string },
): z.infer<T> {
  if (response.stop_reason === "refusal") throw new Error(what.refusal);
  if (response.stop_reason === "max_tokens") {
    throw new Error(`${what.cutOff} (max_tokens, ${response.usage.output_tokens} output tokens).`);
  }
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let json: unknown;
  try {
    json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    throw new StructuredMismatchError(`${what.mismatch} (invalid JSON)`, "it was not valid JSON.");
  }
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  // Paths and rules only, never the traveller's own text: this also goes to error reports.
  const problems = parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".") || "(top level)"}: ${i.message}`).join("; ");
  throw new StructuredMismatchError(`${what.mismatch} (${problems})`, problems);
}
