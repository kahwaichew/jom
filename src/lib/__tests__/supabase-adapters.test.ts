import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { QuotaExceededError } from "@/lib/quota/quota";
import { SupabaseQuotaStore } from "@/lib/quota/supabase-quota";
import { rowToTrip, SupabaseTripRepository } from "@/lib/store/supabase-trips";

describe("rowToTrip", () => {
  it("maps a database row to a validated Trip", () => {
    const trip = rowToTrip({
      id: "t1",
      owner_id: "u1",
      status: "generating",
      preferences: { city: "Tokyo", country: "jp", startDate: "2027-04-01", days: 3 },
      plan: null,
      error: null,
      usage: null,
      created_at: "2026-12-12T00:00:00Z",
    });
    expect(trip.ownerId).toBe("u1");
    expect(trip.preferences.country).toBe("JP");
    expect(trip.preferences.pace).toBe("normal"); // defaults filled in
  });
});

describe("SupabaseQuotaStore.reserve", () => {
  const store = (error: { message: string } | null) => {
    const rpc = vi.fn().mockResolvedValue({ error });
    return { rpc, q: new SupabaseQuotaStore({ rpc } as unknown as SupabaseClient) };
  };

  it("calls reserve_usage with the meter's free limit", async () => {
    const { rpc, q } = store(null);
    await q.reserve("u1", "replan_day", "edit-1");
    expect(rpc).toHaveBeenCalledWith("reserve_usage", { p_meter: "ai_edits", p_ref: "edit-1", p_limit: 10 });
  });

  it("turns the SQL quota error into QuotaExceededError", async () => {
    await expect(store({ message: "quota_exceeded" }).q.reserve("u1", "generate_plan", "t")).rejects.toBeInstanceOf(QuotaExceededError);
    await expect(store({ message: "boom" }).q.reserve("u1", "generate_plan", "t")).rejects.toThrow(/boom/);
  });
});

describe("SupabaseQuotaStore.snapshot", () => {
  const db = (override: { plans: number; ai_edits: number } | null) => {
    const chain = (data: unknown) => {
      const c: Record<string, unknown> = {};
      for (const k of ["select", "eq"]) c[k] = () => c;
      c.maybeSingle = async () => ({ data, error: null });
      c.then = (ok: (v: unknown) => unknown) => ok({ data: [{ meter: "plans" }], error: null });
      return c;
    };
    return { from: (t: string) => chain(t === "quota_overrides" ? override : null) } as unknown as SupabaseClient;
  };

  it("uses a test account's own limits", async () => {
    const s = await new SupabaseQuotaStore(db({ plans: 1000, ai_edits: 500 })).snapshot("u1");
    expect(s).toMatchObject({ tier: "tester", used: { plans: 1 }, limits: { plans: 1000, aiEdits: 500 } });
  });

  it("reads limits with the separate limits client when given (the server's secret key)", async () => {
    const s = await new SupabaseQuotaStore(db(null), db({ plans: 1000, ai_edits: 1000 })).snapshot("u1");
    expect(s).toMatchObject({ tier: "tester", limits: { plans: 1000, aiEdits: 1000 } });
  });

  it("falls back to the free tier without an override", async () => {
    const s = await new SupabaseQuotaStore(db(null)).snapshot("u1");
    expect(s).toMatchObject({ tier: "free", limits: { plans: 3, aiEdits: 10 } });
  });
});

describe("SupabaseTripRepository before the AI edits migration", () => {
  it("still lists trips when trips.versions and trips.edit do not exist", async () => {
    const asked: string[] = [];
    const row = { id: "t1", owner_id: "u1", status: "ready", preferences: { city: "Tokyo", country: "JP", startDate: "2027-04-01", days: 3 }, plan: null, error: null, usage: null, created_at: "2026-12-12T00:00:00Z" };
    const query = (cols: string) => {
      asked.push(cols);
      const result = cols.includes("versions")
        ? { data: null, error: { code: "42703", message: "column trips.versions does not exist" } }
        : { data: [row], error: null };
      const q = { eq: () => q, order: () => q, returns: () => Promise.resolve(result) };
      return q;
    };
    const db = { from: () => ({ select: query }) } as unknown as ConstructorParameters<typeof SupabaseTripRepository>[0];
    const repo = new SupabaseTripRepository(db);
    const trips = await repo.listByOwner("u1");
    expect(trips.map((t) => t.id)).toEqual(["t1"]);
    expect(trips[0].versions).toEqual([]);
    expect(asked).toHaveLength(3); // newest columns, without progress, without AI edits
    await repo.listByOwner("u1");
    expect(asked).toHaveLength(4); // remembers, no second failing query
  });
});

describe("SupabaseTripRepository before the plan progress migration", () => {
  const trip = { ...rowToTrip({ id: "t1", owner_id: "u1", status: "generating", preferences: { city: "Tokyo", country: "JP", startDate: "2027-04-01", days: 3 }, plan: null, error: null, usage: null, created_at: "2026-12-24T00:00:00Z" }), progress: { stage: "queued" as const, runner: "durable" as const, updatedAt: "2026-12-24T00:00:00Z" } };

  it("still creates trips, and reporting progress never throws", async () => {
    const inserted: Record<string, unknown>[] = [];
    const missing = { error: { code: "PGRST204", message: "Could not find the 'progress' column of 'trips'" } };
    let updates = 0;
    const db = {
      from: () => ({
        insert: async (row: Record<string, unknown>) => {
          inserted.push(row);
          return "progress" in row ? missing : { error: null };
        },
        update: () => ({ eq: () => ({ eq: async () => (updates++, missing) }) }),
      }),
    } as unknown as SupabaseClient;
    const repo = new SupabaseTripRepository(db);
    await repo.create(trip);
    expect(inserted.map((r) => "progress" in r)).toEqual([true, false]);
    await repo.reportProgress("t1", trip.progress);
    await repo.reportProgress("t1", trip.progress);
    expect(updates).toBe(1); // remembers
  });
});
