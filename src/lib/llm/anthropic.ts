import Anthropic from "@anthropic-ai/sdk";
import { costUsd } from "./pricing";
import { jsonFormat, readJson } from "./structured";
import { PlanWriterOutput, type PlanWriter, type PlanWriterInput } from "./types";

/**
 * Kept byte-for-byte stable across calls so prompt caching can reuse it.
 * Nothing request-specific (dates, names, ids) belongs here.
 */
const SYSTEM_PROMPT = `You are Jom's trip writer. Jom is a travel planner for independent travellers.

You receive a finished day-by-day timetable of real places that code has already chosen, ordered and timed, plus the traveller's preferences. Your job is only to write short, useful words for it:

- title: a short trip title in the form "<City>, <N> days".
- days: a 3 to 6 word theme for each day, based on its stops (for example "Old town and dumplings").
- stops: one practical sentence per stop id: what to do or order there, or a timing tip. Use plain, friendly English. Do not invent prices, opening hours, phone numbers or facts you are not given; prefer advice that holds anywhere (go early, book ahead, bring cash).
- stays: one sentence per stay area on why it suits this plan, using the average travel time you are given.
- warnings: flag any stop that may conflict with the traveller's allergies, dietary needs, infants or elders, naming the stop. Return an empty list when nothing conflicts.

Rules: never add, remove, rename or reorder places. Return every stop id you were given exactly once. Write in English; keep local-script names as they are.`;

/** Simple notes are used past this: the traveller has usually waited long already when the code planner runs. */
const WRITER_MS = 20_000;

export class AnthropicPlanWriter implements PlanWriter {
  readonly name: string;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-haiku-5-5",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async write(input: PlanWriterInput) {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 8000,
      // Cache the stable system prompt + schema prefix across plans.
      cache_control: { type: "ephemeral" },
      system: SYSTEM_PROMPT,
      output_config: {
        // Writing short notes is simple work; low effort keeps cost and latency down.
        effort: "low",
        format: jsonFormat(PlanWriterOutput),
      },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    }, { signal: AbortSignal.timeout(WRITER_MS) });

    const output = readJson(response, PlanWriterOutput, {
      refusal: "The model declined to write this plan.",
      cutOff: "Plan text was cut off",
      mismatch: "The model returned text that did not match the plan schema.",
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
