import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Trip } from "@/lib/domain/schemas";
import { cleanName, type GroupStore, MemoryGroupStore, SupabaseGroupStore } from "@/lib/groups/store";
import { GroupError, MAX_MEMBERS } from "@/lib/groups/types";

const trip = {
  id: "t1",
  ownerId: "owner",
  createdAt: "2026-12-01T00:00:00.000Z",
  status: "ready",
  preferences: { city: "Shanghai", startDate: "2027-03-14", days: 5 },
  plan: { title: "Shanghai, 5 days" },
} as unknown as Trip;

const store = () => new MemoryGroupStore(async (id) => (id === trip.id ? trip : null));
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe("trip groups (demo store)", () => {
  it("joins from a link once, owner first, and shows the trip as shared", async () => {
    const g = store();
    await g.rename("owner", "Chew");
    await g.rename("mei", "Mei");
    await g.saveInvite("t1", "owner", { token: "tok", expiresAt: later(14) });
    expect((await g.preview("tok", "mei"))?.status).toBe("ok");
    expect(await g.join("tok", "mei")).toBe("t1");
    await g.join("tok", "mei");
    const members = await g.members("t1");
    expect(members.map((m) => [m.name, m.role])).toEqual([
      ["Chew", "owner"],
      ["Mei", "member"],
    ]);
    expect(await g.sharedTripIds("mei")).toEqual(["t1"]);
    expect(await g.sharedTripIds("owner")).toEqual([]);
    expect((await g.preview("tok", "mei"))?.status).toBe("member");
  });

  it("refuses unknown, expired and full links", async () => {
    const g = store();
    await expect(g.join("nope", "x")).rejects.toThrow(GroupError);
    await g.saveInvite("t1", "owner", { token: "old", expiresAt: later(-1) });
    await expect(g.join("old", "x")).rejects.toMatchObject({ code: "invite_expired" });
    await g.saveInvite("t1", "owner", { token: "new", expiresAt: later(1) });
    await expect(g.join("old", "x")).rejects.toMatchObject({ code: "invite_invalid" });
    for (let i = 1; i < MAX_MEMBERS; i++) await g.join("new", `u${i}`);
    await expect(g.join("new", "late")).rejects.toMatchObject({ code: "trip_full" });
    await g.remove("t1", "u1");
    expect(await g.join("new", "late")).toBe("t1");
  });

  it("cleans display names", () => {
    expect(cleanName("  Mei   Lin ")).toBe("Mei Lin");
    expect(cleanName("x".repeat(60))).toHaveLength(40);
  });
});

describe("trip groups (Supabase store)", () => {
  /** A trip with one member; `hasPictures` false is a database without migration 20261231. */
  const withProfiles = (hasPictures: boolean) => {
    const answer = (table: string, columns: string) => {
      if (table === "trip_members") return { data: [{ user_id: "u1", role: "owner", joined_at: "2026-12-01" }], error: null };
      if (!columns.includes("avatar_url")) return { data: [{ id: "u1", display_name: "Chew" }], error: null };
      return hasPictures
        ? { data: [{ id: "u1", display_name: "Chew", avatar_url: "https://lh3.googleusercontent.com/a/x" }], error: null }
        : { data: null, error: { code: "42703", message: "column profiles.avatar_url does not exist" } };
    };
    const from = (table: string) => ({
      select: (columns: string) => {
        const end = { returns: async () => answer(table, columns) };
        return { eq: () => end, in: () => end };
      },
    });
    return new SupabaseGroupStore({ from } as unknown as SupabaseClient);
  };

  it("gives members their Google picture link", async () => {
    expect((await withProfiles(true).members("t1"))[0]).toMatchObject({ name: "Chew", avatarUrl: "https://lh3.googleusercontent.com/a/x" });
  });

  it("still lists members before the picture migration has run", async () => {
    expect((await withProfiles(false).members("t1"))[0]).toMatchObject({ name: "Chew", avatarUrl: null });
  });

  const withRpc = (result: { data: unknown; error: { code?: string; message: string } | null }) =>
    new SupabaseGroupStore({ rpc: async () => result } as unknown as SupabaseClient) as GroupStore;

  it("turns database join errors into GroupError codes", async () => {
    await expect(withRpc({ data: null, error: { code: "P0001", message: "trip_full" } }).join("t", "u")).rejects.toMatchObject({ code: "trip_full" });
    await expect(withRpc({ data: null, error: { code: "P0001", message: "invite_expired" } }).join("t", "u")).rejects.toMatchObject({ code: "invite_expired" });
    expect(await withRpc({ data: "trip-id", error: null }).join("t", "u")).toBe("trip-id");
  });

  it("says which migration to run when groups aren't set up", async () => {
    await expect(withRpc({ data: null, error: { code: "PGRST202", message: "not found" } }).join("t", "u")).rejects.toThrow(/20261222/);
  });

  it("maps the preview row", async () => {
    const p = await withRpc({
      data: [{ trip_id: "t1", title: "Shanghai", city: "Shanghai", start_date: "2027-03-14", days: 5, owner_name: "Chew", member_names: ["Chew"], member_count: 1, status: "ok" }],
      error: null,
    }).preview("tok", "u");
    expect(p).toMatchObject({ tripId: "t1", ownerName: "Chew", memberCount: 1, status: "ok" });
    expect(await withRpc({ data: [], error: null }).preview("tok", "u")).toBeNull();
  });
});
