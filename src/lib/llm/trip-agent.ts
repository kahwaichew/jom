import Anthropic from "@anthropic-ai/sdk";
import { askRoads, type Pair, TIGHT_DAY, unknownRoads } from "@/lib/planner/road-times";
import { type Issue, travelLegs } from "@/lib/planner/agent/check-plan";
import { lookUp, lookupKey } from "@/lib/planner/look-up";
import { runInline } from "@/lib/planner/agent/run-step";
import {
  AGENT_TOOLS,
  check,
  checkReply,
  MAP_TOOLS,
  type MapToolResults,
  readRevise,
  readSubmit,
  runMapTools,
  type ToolOutput,
  travelPairs,
  travelTimes,
} from "@/lib/planner/agent/tools";
import { costUsd } from "./pricing";
import { AnthropicTripPlanner, PLANNING_SKILL, type PlannerRun, type TripPlanner, type TripPlannerInput, type TripPlannerOutput } from "./trip-planner";
import type { LlmUsage } from "./types";

/**
 * Jom's planning agent (ADR 0021). Claude plans the trip with tools: it looks up
 * what it is unsure of (opening hours, travel times, more places), submits a
 * plan, reads what Jom's plan checker found wrong, and fixes it, until the plan
 * passes or a limit is reached. Code never edits the plan; it only answers
 * tool calls and decides when to stop.
 *
 * Durable: every Claude turn and every turn's map lookups run as their own step
 * (`run.runStep`), so on Inngest a crash or timeout resumes at the turn it was
 * on, and finished turns are never paid for twice.
 */

/** Hard limits per plan. The plan costs the traveller 1 plan credit whatever happens here. */
export type AgentLimits = {
  /** Claude turns, counting the first. */
  maxTurns: number;
  /** submit_plan and revise_days calls that are checked. After the last, the best plan so far is used. */
  maxChecks: number;
  /** Stop starting new turns once a plan has cost this much (US$). */
  maxCostUsd: number;
  /** Once Claude has worked this long in total, start no more fixes after the first one. */
  maxMs: number;
  /** Longest one turn may take before there is a draft. Under 300 s, where the server would kill the step. */
  turnMs: number;
  /** Longest one turn may take to fix a draft; past it, the draft is used as it is. */
  fixTurnMs: number;
};

export const DEFAULT_LIMITS: AgentLimits = { maxTurns: 10, maxChecks: 4, maxCostUsd: 0.25, maxMs: 150_000, turnMs: 200_000, fixTurnMs: 75_000 };

/** How the run went, for logs, evals and the case study. */
export type AgentTrace = {
  turns: number;
  /** Time Claude spent, summed over the turns. */
  claudeMs: number;
  toolCalls: Record<string, number>;
  /** Facts to resolve the checker found on each check, in order. 0 last means the plan passed. */
  fixesPerCheck: number[];
  /** Why the loop stopped. */
  stop: "accepted" | "check_limit" | "turn_limit" | "cost_limit" | "time_limit" | "no_tool_call" | "refusal" | "max_tokens";
  /** Problems still in the plan when it stopped (for "accepted": none). */
  leftover: string[];
};

export const AGENT_SKILL = `${PLANNING_SKILL}

How you work in Jom: you have tools, and you deliver the plan only through them.
1. Read the inputs and plan in your head. Use a tool only for what the inputs do not already tell you: get_opening_hours for places you intend to use whose hours are missing, get_travel_times for the legs you are unsure of, and always for legs near a lake, river, bay or mountain (batch them), search_places when nothing in the input fits a need (a halal lunch near day 2's route, a night market). Call several tools in the same turn when you can. Keep lookups few: each round makes the traveller wait.
2. Call submit_plan with the whole plan. Do not write the plan as text.
3. Jom checks it against hard facts and replies. mustResolve lists facts your plan contradicts (a place Google Maps lists as closed that day, overlapping times, travel faster than possible, a stop during a booked train) or parts that are missing from it (a restaurant the map does not have, a day with no dinner or with open hours or only meals and no reason, a long visit with no steps inside). How to resolve each one is your decision as the planner. Send only the days that change with revise_days (each in full), plus stays if they change. Repeat until the plan is accepted.
4. hints are Jom's rules of thumb (public transport, prices, pace, buffers). They can be wrong. Follow one only if you agree with it; otherwise keep your plan.`;

/** Left at the end of an in-process run for placing the plan on the map and saving it. */
const SAVE_MS = 30_000;
/** Too little to get anything from Claude. */
const MIN_TURN_MS = 10_000;

/** `timedOut`: the turn was stopped at its time limit; it has no content. */
type TurnResult = {
  timedOut?: boolean;
  /** How long the turn took. Stored with the step, so a replay makes the same choices. */
  ms: number;
  /**
   * Claude's answer (Anthropic.ContentBlock[]) as JSON text, not as an object: Inngest
   * stores step results with their keys sorted, and Claude refuses its earlier
   * thinking when anything before it, even key order, has changed.
   */
  content: string;
  stop_reason: Anthropic.Message["stop_reason"];
  usage: LlmUsage;
};

export class AgentTripPlanner implements TripPlanner {
  readonly name: string;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-sonnet-5-5",
    private readonly effort: "low" | "medium" | "high" = "medium",
    private readonly limits: AgentLimits = DEFAULT_LIMITS,
    client?: Anthropic,
    private readonly log: (step: string, detail?: Record<string, unknown>) => void = () => {},
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `agent:${model}`;
  }

  async plan(input: TripPlannerInput, run?: PlannerRun) {
    if (!run) throw new Error("The planning agent needs its tools (run.world).");
    const { world } = run;
    const runStep = run.runStep ?? runInline;
    const limits = this.limits;

    // The first message, word for word, as a step of its own: every later turn must
    // send exactly this text again, also when a resumed job rebuilds `input`.
    const firstMessage = await runStep("agent-input", async () => JSON.stringify(input));
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: firstMessage }];
    const usage: LlmUsage = { model: this.model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    const trace: AgentTrace = { turns: 0, claudeMs: 0, toolCalls: {}, fixesPerCheck: [], stop: "turn_limit", leftover: [] };
    const mapUsed = { searches: 0, lookups: 0 };
    let draft: TripPlannerOutput | null = null;
    let issues: Issue[] = [];
    let nudged = false;
    /** The turn the first draft came in. */
    let draftTurn = 0;
    let effort = this.effort;

    const finish = (stop: AgentTrace["stop"]) => {
      if (!draft) throw new Error(`The planning agent stopped (${stop}) before submitting a plan.`);
      trace.stop = stop;
      const fix = issues.filter((i) => i.severity === "fix");
      trace.leftover = fix.map((i) => i.message);
      this.log("agent-done", { ...trace, costUsd: round(usage.costUsd) });
      return { output: withLeftoverNotes(draft, fix), usage, trace };
    };

    for (let turn = 1; ; turn++) {
      // 1. Claude's turn, as a durable step.
      const res: TurnResult = await runStep(`agent-turn-${turn}`, () => {
        const left = run.deadline === undefined ? Infinity : run.deadline - Date.now() - SAVE_MS;
        // Keep time for the quicker second try when this job can't be resumed.
        const first = !draft && effort !== "low" ? left * 0.65 : left;
        return this.turn(messages, effort, Math.min(draft ? limits.fixTurnMs : limits.turnMs, first));
      });
      trace.turns = turn;
      trace.claudeMs += res.ms;
      if (res.timedOut) {
        this.log("agent-turn-timeout", { turn, ms: res.ms, effort });
        if (draft) return finish("time_limit");
        // Once more with less thinking, which is much quicker. Nothing was added to the conversation.
        if (effort !== "low" && turn < limits.maxTurns) {
          effort = "low";
          continue;
        }
        throw new Error("The planning agent ran out of time before submitting a plan.");
      }
      usage.inputTokens += res.usage.inputTokens;
      usage.outputTokens += res.usage.outputTokens;
      usage.costUsd += res.usage.costUsd;
      const answer = JSON.parse(res.content) as Anthropic.ContentBlock[];
      messages.push({ role: "assistant", content: answer });

      if (res.stop_reason === "refusal") return finish("refusal");
      // A tool input cut off at max_tokens may still parse: never run that turn's tools.
      if (res.stop_reason === "max_tokens") return finish("max_tokens");

      const calls = answer.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (calls.length === 0) {
        if (draft) return finish("no_tool_call");
        if (nudged) throw new Error("The planning agent answered without submitting a plan.");
        nudged = true;
        messages.push({ role: "user", content: "Deliver the plan by calling submit_plan." });
        continue;
      }
      for (const c of calls) trace.toolCalls[c.name] = (trace.toolCalls[c.name] ?? 0) + 1;

      // 2. Map tools, as one durable step; what they found is recorded here, the same way on replay.
      const mapCalls = calls.filter((c) => MAP_TOOLS.has(c.name));
      const mapped: MapToolResults = mapCalls.length
        ? await runStep(`agent-tools-${turn}`, () => runMapTools(mapCalls, world, { ...mapUsed }))
        : { results: {}, found: [], hours: {}, searches: 0, lookups: 0 };
      mapUsed.searches += mapped.searches;
      mapUsed.lookups += mapped.lookups;
      for (const f of mapped.found) world.addFound(f);
      for (const [id, hours] of Object.entries(mapped.hours)) {
        const p = world.check.places.get(id);
        if (p) p.hours = hours;
      }

      // Places Claude named itself: ask the map now, while Claude can still replace one it does not have.
      const toCheck = calls.flatMap((c) => {
        const read = c.name === "submit_plan" ? readSubmit(c) : c.name === "revise_days" ? readRevise(c, draft) : null;
        return read && "plan" in read ? unknownNames(read.plan, world) : [];
      });
      if (toCheck.length > 0) {
        const hits = new Map(await runStep(`agent-names-${turn}`, async () => [...(await lookUp(toCheck, world.provider)).entries()]));
        for (const n of toCheck) {
          const key = lookupKey(n.name, n.leg.city);
          world.check.named?.set(key, hits.get(key) ?? null);
        }
      }

      // Real driving times for the legs asked about or planned, where the map gives them.
      const roads = world.check.roads;
      if (roads && world.provider.driveTimes) {
        const legs = calls.flatMap((c): Pair[] => {
          if (c.name === "get_travel_times") return travelPairs(c, world);
          const read = c.name === "submit_plan" ? readSubmit(c) : c.name === "revise_days" ? readRevise(c, draft) : null;
          if (!read || !("plan" in read)) return [];
          return read.plan.days.flatMap((d) => travelLegs(d, read.plan, world.check).filter((l) => l.travelMode !== "walk"));
        });
        const ask = unknownRoads(legs, roads);
        if (ask.length > 0) {
          for (const [key, road] of await runStep(`agent-roads-${turn}`, () => askRoads(ask, world.provider))) roads.set(key, road);
        }
      }

      // 3. Plan tools: pure code, in call order.
      let checked = false;
      const results: Anthropic.ToolResultBlockParam[] = calls.map((call) => {
        let out: ToolOutput;
        if (mapped.results[call.id]) out = mapped.results[call.id];
        else if (call.name === "get_travel_times") out = travelTimes(call, world);
        else if (call.name === "submit_plan" || call.name === "revise_days") {
          if (trace.fixesPerCheck.length >= limits.maxChecks) {
            out = { content: "No more checks for this plan.", isError: true };
          } else {
            const read = call.name === "submit_plan" ? readSubmit(call) : readRevise(call, draft);
            if ("error" in read) out = read.error;
            else {
              draft = read.plan;
              draftTurn ||= turn;
              issues = check(draft, world);
              trace.fixesPerCheck.push(issues.filter((i) => i.severity === "fix").length);
              checked = true;
              out = checkReply(issues);
            }
          }
        } else out = { content: `Unknown tool ${call.name}.`, isError: true };
        return { type: "tool_result", tool_use_id: call.id, content: out.content, ...(out.isError ? { is_error: true } : {}) };
      });
      this.log("agent-turn", { turn, tools: calls.map((c) => c.name), fixes: checked ? trace.fixesPerCheck.at(-1) : undefined, ms: res.ms, costUsd: round(usage.costUsd) });

      // 4. Stop when the plan passes, or a limit is reached.
      if (checked && !issues.some((i) => i.severity === "fix")) return finish("accepted");
      if (draft && trace.fixesPerCheck.length >= limits.maxChecks) return finish("check_limit");
      // Writing a long trip can use up the time by itself, so the first draft always gets one fix.
      if (draft && trace.claudeMs >= limits.maxMs && turn > draftTurn) return finish("time_limit");
      const outOfTurns = turn >= limits.maxTurns;
      const outOfMoney = usage.costUsd >= limits.maxCostUsd;
      if (outOfTurns || outOfMoney) {
        if (draft) return finish(outOfMoney ? "cost_limit" : "turn_limit");
        throw new Error(`The planning agent reached its ${outOfMoney ? "cost" : "turn"} limit without a plan.`);
      }

      // Tell Claude when it is on its last turn, after the tool results (keeps the cached prefix).
      const last = turn + 1 >= limits.maxTurns || usage.costUsd >= limits.maxCostUsd * 0.75 || trace.fixesPerCheck.length + 1 >= limits.maxChecks || trace.claudeMs >= limits.maxMs * 0.5;
      const content: Anthropic.ContentBlockParam[] = [...results];
      if (last) content.push({ type: "text", text: "Jom: this is your last turn. Submit or fix the plan now; no more lookups." });
      messages.push({ role: "user", content });
    }
  }

  /**
   * One Claude turn, at most `maxMs` long in all, retries included. Streams (long
   * plans), and returns plain JSON so a durable step can store it.
   */
  private async turn(messages: Anthropic.MessageParam[], effort: "low" | "medium" | "high", maxMs: number): Promise<TurnResult> {
    const started = Date.now();
    const timedOut = (): TurnResult => ({ timedOut: true, ms: Date.now() - started, content: "[]", stop_reason: null, usage: { model: this.model, inputTokens: 0, outputTokens: 0, costUsd: 0 } });
    if (maxMs < MIN_TURN_MS) return timedOut();
    const signal = AbortSignal.timeout(Math.floor(maxMs));
    for (let attempt = 0; ; attempt++) {
      try {
        const stream = this.client.messages.stream({
          model: this.model,
          // Room for thinking plus a whole multi-city plan in one submit_plan call.
          max_tokens: 64000,
          // Moves the cache breakpoint to the end of each request: every turn reads the
          // skill, the tools and all earlier turns from the cache.
          cache_control: { type: "ephemeral" },
          system: AGENT_SKILL,
          tools: AGENT_TOOLS,
          output_config: { effort },
          messages,
        }, { signal });
        const m = await stream.finalMessage();
        return {
          ms: Date.now() - started,
          content: JSON.stringify(m.content),
          stop_reason: m.stop_reason,
          usage: {
            model: this.model,
            inputTokens: m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0),
            outputTokens: m.usage.output_tokens,
            costUsd: costUsd(this.model, m.usage),
          },
        };
      } catch (e) {
        if (signal.aborted) return timedOut();
        // A tool input that could not be parsed, or a dropped stream: try the turn once more.
        // API errors (bad key, rate limit, overload) go up: the SDK has already retried them.
        if (e instanceof Anthropic.APIError || attempt >= 1) throw e;
      }
    }
  }
}

/** Stops of a plan with no known id, whose names the map has not been asked about yet. */
function unknownNames(plan: TripPlannerOutput, world: PlannerRun["world"]) {
  return plan.days.flatMap((d) => {
    const city = world.check.days.find((x) => x.day === d.day)?.city;
    if (!city) return [];
    return d.stops
      .filter((s) => s.kind !== "stay" && !s.placeId && !world.check.named?.has(lookupKey(s.name, city)))
      .map((s) => ({ name: s.name, leg: { city, country: world.check.countryOf(city) } }));
  });
}

/** Problems the agent could not fix in time become notes on their day, so the traveller knows to check. */
function withLeftoverNotes(plan: TripPlannerOutput, fix: Issue[]): TripPlannerOutput {
  if (fix.length === 0) return plan;
  return {
    ...plan,
    days: plan.days.map((d) => {
      const extra = fix
        .filter((i) => i.day === d.day && (i.code === "closed" || i.code === "outside_hours"))
        .map((i) => {
          const name = d.stops.find((s) => s.placeId && s.placeId === i.placeId)?.name ?? "one stop";
          return `Check ${name}'s opening hours before you go: it may be closed at the planned time.`;
        });
      if (fix.some((i) => i.day === d.day && (i.code === "overlap" || i.code === "impossible_travel"))) {
        extra.push(TIGHT_DAY);
      }
      return extra.length ? { ...d, notes: [...d.notes, ...new Set(extra)] } : d;
    }),
  };
}

const round = (n: number) => Math.round(n * 100_000) / 100_000;

/**
 * The trip planner Jom uses: the planning agent on Sonnet 5.5 at medium effort
 * (JOM_TRIP_MODEL, JOM_TRIP_EFFORT override). JOM_TRIP_AGENT=0 goes back to the
 * one-call planner of ADR 0013. None without a key.
 */
export function getTripPlanner(
  env: Partial<Record<string, string | undefined>> = process.env,
  log?: (step: string, detail?: Record<string, unknown>) => void,
): TripPlanner | null {
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  const effort = (["low", "medium", "high"] as const).find((e) => e === env.JOM_TRIP_EFFORT) ?? "medium";
  const model = env.JOM_TRIP_MODEL || "claude-sonnet-5-5";
  if (env.JOM_TRIP_AGENT === "0") return new AnthropicTripPlanner(env.ANTHROPIC_API_KEY, model, effort);
  const maxCostUsd = Number(env.JOM_AGENT_MAX_USD) > 0 ? Number(env.JOM_AGENT_MAX_USD) : DEFAULT_LIMITS.maxCostUsd;
  return new AgentTripPlanner(env.ANTHROPIC_API_KEY, model, effort, { ...DEFAULT_LIMITS, maxCostUsd }, undefined, log);
}
