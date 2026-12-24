import { InngestTestEngine } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Trip, TripPreferences } from "@/lib/domain/schemas";
import { memoryQuotaStore } from "@/lib/quota/quota";
import { memoryTripRepository } from "@/lib/store/trips";

vi.mock("server-only", () => ({}));

// The planner itself is tested elsewhere; here it only has to succeed, fail, or crash on cue.
// A plain function, not vi.fn(): vitest's spy reports a rejected promise it returned as unhandled.
const planner = vi.hoisted(() => ({
  impl: async (): Promise<unknown> => {
    throw new Error("no planner set");
  },
  calls: [] as unknown[][],
}));
vi.mock("@/lib/planner/pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/planner/pipeline")>()),
  generatePlan: (...args: unknown[]) => {
    planner.calls.push(args);
    return planner.impl();
  },
}));

const { PlanningError } = await import("@/lib/planner/pipeline");
const { failPlan, writePlan } = await import("@/lib/jobs/generate-plan");
const { buildCityPoolFn, generatePlanFn } = await import("@/lib/jobs/inngest");
const { durableJobsEnabled } = await import("@/lib/jobs/queue");

const prefs = TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-03-15", days: 2 });
const plan = { title: "Tokyo, 2 days", days: [], stays: [], warnings: [] };
const usage = { model: "fake", inputTokens: 10, outputTokens: 20, costUsd: 0.05 };
const inputs = { spotPools: [{ city: "Tokyo", country: "JP", spots: [] }], savedPlaces: [] };

let n = 0;
async function newTrip() {
  const id = `trip-${++n}`;
  await memoryTripRepository().create(
    Trip.parse({ id, ownerId: `user-${n}`, createdAt: "2026-12-20T00:00:00Z", status: "generating", preferences: prefs, plan: null, error: null, usage: null }),
  );
  await memoryQuotaStore().reserve(`user-${n}`, "generate_plan", id);
  return { id, owner: `user-${n}` };
}
const plansUsed = async (owner: string) => (await memoryQuotaStore().snapshot(owner)).used.plans;

beforeEach(() => {
  planner.calls = [];
})

describe("plan job steps", () => {
  it("saves the plan once; a retry after success plans nothing and bills nothing", async () => {
    const { id, owner } = await newTrip();
    planner.impl = async () => ({ plan, usage });
    await writePlan(id, inputs, { runner: "durable" });
    await writePlan(id, inputs, { runner: "durable" });
    expect(planner.calls).toHaveLength(1);
    expect((await memoryTripRepository().get(id))?.status).toBe("ready");
    expect(await plansUsed(owner)).toBe(1);
  });

  it("throws unexpected errors so the runner retries, and leaves the trip generating", async () => {
    const { id, owner } = await newTrip();
    planner.impl = async () => { throw new Error("socket hang up"); };
    await expect(writePlan(id, inputs, { runner: "durable" })).rejects.toThrow("socket hang up");
    expect((await memoryTripRepository().get(id))?.status).toBe("generating");
    expect(await plansUsed(owner)).toBe(1);
  });

  it("fails an explained PlanningError at once, with its message and a refund", async () => {
    const { id, owner } = await newTrip();
    planner.impl = async () => { throw new PlanningError("We could not find Tokyo on the map."); };
    await writePlan(id, inputs, { runner: "durable" });
    expect(await memoryTripRepository().get(id)).toMatchObject({ status: "failed", error: "We could not find Tokyo on the map." });
    expect(await plansUsed(owner)).toBe(0);
  });

  it("failPlan refunds once and never touches a finished trip", async () => {
    const { id, owner } = await newTrip();
    await failPlan(id, new Error("boom"));
    await failPlan(id, new Error("boom again"));
    expect(await memoryTripRepository().get(id)).toMatchObject({ status: "failed", error: expect.stringContaining("not used") });
    expect(await plansUsed(owner)).toBe(0);

    const done = await newTrip();
    planner.impl = async () => ({ plan, usage });
    await writePlan(done.id, inputs, { runner: "durable" });
    await failPlan(done.id, new Error("late failure"));
    expect((await memoryTripRepository().get(done.id))?.status).toBe("ready");
    expect(await plansUsed(done.owner)).toBe(1);
  });
});

describe("durable generate-plan function", () => {
  it("runs gather then write, and a resumed run reuses the saved gather step", async () => {
    const { id } = await newTrip();
    planner.impl = async () => ({ plan, usage });
    const gather = vi.fn(() => inputs);
    const t = new InngestTestEngine({ function: generatePlanFn });
    const { result } = await t.execute({
      events: [{ name: "jom/plan.requested", data: { tripId: id } }],
      // As on a retry: the gather step's stored result is replayed, not run again.
      steps: [{ id: "gather-places", handler: gather }],
    });
    expect(result).toEqual({ tripId: id });
    expect(gather).toHaveBeenCalledTimes(1);
    expect(planner.calls[0][0]).toMatchObject({ spotPools: inputs.spotPools });
    expect((await memoryTripRepository().get(id))?.status).toBe("ready");
  });

  it("skips a trip that is no longer generating", async () => {
    const t = new InngestTestEngine({ function: generatePlanFn });
    const { result } = await t.execute({
      events: [{ name: "jom/plan.requested", data: { tripId: "missing" } }],
      steps: [{ id: "gather-places", handler: () => null }],
    });
    expect(result).toEqual({ skipped: true });
    expect(planner.calls).toHaveLength(0);
  });
});

describe("durable build-city-pool function", () => {
  it("runs one build at a time per city, so repeated requests can't pay for the same pool twice", () => {
    expect(buildCityPoolFn.opts.concurrency).toEqual({ limit: 1, key: 'event.data.country + ":" + event.data.city' });
  });
});

describe("durableJobsEnabled", () => {
  it("is on with an event key or local dev mode, off otherwise", () => {
    expect(durableJobsEnabled({})).toBe(false);
    expect(durableJobsEnabled({ INNGEST_EVENT_KEY: "k" })).toBe(true);
    expect(durableJobsEnabled({ INNGEST_DEV: "1" })).toBe(true);
    expect(durableJobsEnabled({ INNGEST_DEV: "0" })).toBe(false);
  });
  it("keeps Vercel previews in-process unless previews are opted in", () => {
    expect(durableJobsEnabled({ INNGEST_EVENT_KEY: "k", VERCEL_ENV: "production" })).toBe(true);
    expect(durableJobsEnabled({ INNGEST_EVENT_KEY: "k", VERCEL_ENV: "preview" })).toBe(false);
    expect(durableJobsEnabled({ INNGEST_EVENT_KEY: "k", VERCEL_ENV: "preview", JOM_INNGEST_PREVIEWS: "1" })).toBe(true);
  });
});
