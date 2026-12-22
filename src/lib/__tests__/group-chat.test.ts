import { describe, expect, it } from "vitest";
import { MemoryChatStore, NewMessage, rowToMessage } from "@/lib/groups/chat";
import { MemoryGroupStore } from "@/lib/groups/store";
import type { Place, Trip } from "@/lib/domain/schemas";

const place: Place = { provider: "mock", providerPlaceId: "p1", name: "Gwangjang Market", category: "food", location: { lat: 37.57, lng: 127 }, tags: [] } as Place;

describe("group chat (demo store)", () => {
  it("lists newest page oldest first, catches up, and counts unread from others", async () => {
    const chat = new MemoryChatStore();
    const a = await chat.send("t1", "chew", { kind: "text", body: "hi" });
    await chat.send("t1", "mei", { kind: "text", body: "hello" });
    await chat.send("t1", "mei", { kind: "place", place, body: "" });
    await chat.send("t2", "mei", { kind: "text", body: "other trip" });
    expect((await chat.list("t1")).map((m) => m.body || m.place?.name)).toEqual(["hi", "hello", "Gwangjang Market"]);
    expect((await chat.list("t1", { limit: 1 })).map((m) => m.kind)).toEqual(["place"]);
    expect(await chat.since("t1", a.createdAt)).toHaveLength(2);
    expect((await chat.unreadCounts("chew")).get("t1")).toBe(2);
    await chat.markRead("t1", "chew");
    expect((await chat.unreadCounts("chew")).get("t1")).toBeUndefined();
  });

  it("lets only the author delete, and wipes the content", async () => {
    const chat = new MemoryChatStore();
    const m = await chat.send("t1", "mei", { kind: "place", place, body: "" });
    await chat.remove(m.id, "chew");
    expect((await chat.list("t1"))[0].deletedAt).toBeNull();
    await chat.remove(m.id, "mei");
    const [gone] = await chat.list("t1");
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.place).toBeNull();
    expect(await chat.since("t1", m.createdAt)).toHaveLength(1);
  });

  it("posts joined and left lines in demo mode", async () => {
    const chat = new MemoryChatStore();
    const trip = { id: "t1", ownerId: "chew", createdAt: "2026-12-01T00:00:00Z", preferences: { city: "Seoul", startDate: "2027-05-02", days: 3 }, plan: null } as unknown as Trip;
    const groups = new MemoryGroupStore(async () => trip, (t, line) => chat.system(t, line));
    await groups.rename("mei", "Mei");
    await groups.saveInvite("t1", "chew", { token: "tok", expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
    await groups.join("tok", "mei");
    await groups.remove("t1", "mei");
    expect((await chat.list("t1")).map((m) => m.body)).toEqual(["Mei joined the trip", "Mei is no longer in the trip"]);
  });
});

describe("chat messages", () => {
  it("validates new messages", () => {
    expect(NewMessage.safeParse({ kind: "text", body: "   " }).success).toBe(false);
    expect(NewMessage.safeParse({ kind: "text", body: "x".repeat(2001) }).success).toBe(false);
    expect(NewMessage.safeParse({ kind: "place", place }).success).toBe(true);
  });

  it("reads Realtime rows, treating a broken place card as deleted", () => {
    const row = { id: "m1", trip_id: "t1", author_id: null, kind: "place" as const, body: "", place: { name: "bad" }, created_at: "2026-12-22T10:00:00Z", deleted_at: null };
    expect(rowToMessage(row)).toMatchObject({ place: null, deletedAt: "2026-12-22T10:00:00Z" });
    expect(rowToMessage({ ...row, place }).place?.name).toBe("Gwangjang Market");
  });
});
