import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Trip, TripPreferences } from "@/lib/domain/schemas";
import { memoryQuotaStore } from "@/lib/quota/quota";
import { memoryTripRepository } from "@/lib/store/trips";
import { isStalled, progressAt, SILENT_MS, stageOfStep } from "@/lib/trips/progress";

vi.mock("server-only", () => ({}));
const planner = vi.hoisted(() => ({ impl: async (deps: { runStep?: <T>(id: string, fn: () => Promise<T>) => Promise<T> }): Promise<unknown> => deps }));
vi.mock("@/lib/planner/pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/planner/pipeline")>()),
  generatePlan: (_input: unknown, deps: never) => planner.impl(deps),
}));

const { IN_PROCESS_BUDGET_MS, runGeneratePlanJob, writePlan } = await import("@/lib/jobs/generate-plan");
const { RESCUE_AFTER_MS, rescueUnstarted } = await import("@/lib/jobs/queue");
const { gatherPlanInputs } = await import("@/lib/jobs/generate-plan");
const { settleStalled } = await import("@/lib/trips/stalled");

const NOW = Date.parse("2026-12-24T06:30:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const generating = (createdAt: string, progress: Trip["progress"] = null) => ({ status: "generating" as const, createdAt, progress });

describe("isStalled", () => {
  it("counts silence from the last report, by how the job runs", () => {
    expect(isStalled(generating(ago(9), progressAt("planning", "durable", new Date(NOW - 9 * 60_000))), NOW)).toBe(false);
    expect(isStalled(generating(ago(20), progressAt("checking", "durable", new Date(NOW - 60_000))), NOW)).toBe(false);
    expect(isStalled(generating(ago(11), progressAt("queued", "durable", new Date(NOW - 11 * 60_000))), NOW)).toBe(true);
    expect(isStalled(generating(ago(7), progressAt("planning", "in-process", new Date(NOW - 7 * 60_000))), NOW)).toBe(true);
  });
  it("goes by age when the job can't report, and never lets a trip load forever", () => {
    expect(isStalled(generating(ago(19)), NOW)).toBe(false);
    expect(isStalled(generating(ago(13 * 60)), NOW)).toBe(true); // the tester's trip
    expect(isStalled(generating(ago(41), progressAt("checking", "durable", new Date(NOW))), NOW)).toBe(true);
  });
  it("leaves finished trips alone", () => {
    expect(isStalled({ ...generating(ago(600)), status: "ready" }, NOW)).toBe(false);
  });
  it("gives an in-process job longer than it can live", () => {
    expect(SILENT_MS["in-process"]).toBeGreaterThan(IN_PROCESS_BUDGET_MS);
  });
});

describe("stages", () => {
  it("names what each step is doing", () => {
    expect(["find-city", "gather-map", "agent-turn-1", "agent-tools-1", "agent-turn-2", "verify-places"].map(stageOfStep)).toEqual(["places", "places", "planning", "checking", "checking", "finishing"]);
  });
});

let n = 0;
async function newTrip(createdAt = new Date().toISOString()) {
  const id = `stall-${++n}`;
  const preferences = TripPreferences.parse({ city: "Shanghai", country: "CN", startDate: "2027-03-15", days: 2 });
  const trip = Trip.parse({ id, ownerId: `owner-${n}`, createdAt, status: "generating", preferences, plan: null });
  await memoryTripRepository().create(trip);
  await memoryQuotaStore().reserve(trip.ownerId, "generate_plan", id);
  return trip;
}
const plansUsed = async (owner: string) => (await memoryQuotaStore().snapshot(owner)).used.plans;

describe("settling a stalled plan", () => {
  it("fails it and gives the plan back, once", async () => {
    const trip = await newTrip(new Date(Date.now() - 13 * 3600_000).toISOString());
    expect(await settleStalled(trip)).toMatchObject({ status: "failed", error: expect.stringContaining("too long") });
    expect(await plansUsed(trip.ownerId)).toBe(0);
    expect((await settleStalled(trip)).status).toBe("failed");
  });
  it("leaves a plan that is still being written alone", async () => {
    const trip = await newTrip();
    expect((await settleStalled(trip)).status).toBe("generating");
    expect(await plansUsed(trip.ownerId)).toBe(1);
  });
});

describe("the plan job", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("in-process: fails and refunds before the server would stop it", async () => {
    const trip = await newTrip();
    planner.impl = () => new Promise(() => {}); // hangs
    const job = runGeneratePlanJob(trip.id);
    await vi.advanceTimersByTimeAsync(IN_PROCESS_BUDGET_MS - 1000);
    expect((await memoryTripRepository().get(trip.id))?.status).toBe("generating");
    await vi.advanceTimersByTimeAsync(2000);
    await job;
    expect(await memoryTripRepository().get(trip.id)).toMatchObject({ status: "failed", error: expect.stringContaining("too long") });
    expect(await plansUsed(trip.ownerId)).toBe(0);
  });

  it("plans in-process when Inngest took the event but never started, and a late Inngest run stands aside", async () => {
    const trip = await newTrip();
    await memoryTripRepository().reportProgress(trip.id, progressAt("queued", "durable"));
    let late: unknown = "not asked";
    planner.impl = async () => {
      late = await gatherPlanInputs(trip.id, "durable");
      return { plan: { title: "x", days: [], stays: [], warnings: [] }, usage: { model: "m", inputTokens: 0, outputTokens: 0, costUsd: 0 } };
    };
    const rescue = rescueUnstarted(trip.id);
    await vi.advanceTimersByTimeAsync(RESCUE_AFTER_MS);
    await rescue;
    expect((await memoryTripRepository().get(trip.id))?.status).toBe("ready");
    expect(late).toBeNull();
  });

  it("leaves a plan Inngest has started alone", async () => {
    const trip = await newTrip();
    await memoryTripRepository().reportProgress(trip.id, progressAt("places", "durable"));
    planner.impl = async () => { throw new Error("should not plan"); };
    const rescue = rescueUnstarted(trip.id);
    await vi.advanceTimersByTimeAsync(RESCUE_AFTER_MS);
    await rescue;
    expect((await memoryTripRepository().get(trip.id))?.status).toBe("generating");
  });

  it("reports the stage as each step starts, but not for steps replayed from storage", async () => {
    const trip = await newTrip();
    const seen: unknown[] = [];
    const stage = async () => (await memoryTripRepository().get(trip.id))?.progress?.stage;
    planner.impl = async ({ runStep }) => {
      for (const id of ["find-city", "agent-turn-1", "agent-turn-2"]) {
        await runStep!(id, async () => null);
        seen.push(await stage());
      }
      return { plan: { title: "x", days: [], stays: [], warnings: [] }, usage: { model: "m", inputTokens: 0, outputTokens: 0, costUsd: 0 } };
    };
    // find-city is replayed: its work does not run again.
    await writePlan(trip.id, { spotPools: [], savedPlaces: [] }, { runner: "durable", runStep: (id, fn) => (id === "find-city" ? Promise.resolve(null as never) : fn()) });
    expect(seen).toEqual([undefined, "planning", "checking"]);
    expect((await memoryTripRepository().get(trip.id))?.status).toBe("ready");
  });
});
