import { describe, expect, it, vi } from "vitest";
import { tokyo } from "./fixtures/cities/tokyo";
import { type Place, Plan, type PlanStop, Trip, TripPreferences } from "@/lib/domain/schemas";
import { applyEdit, failEdit, runEditPlanJob } from "@/lib/jobs/edit-plan";
import type { TripEditor, TripEditorInput, TripEditorOutput } from "@/lib/llm/trip-editor";
import { FixtureProvider } from "./fixtures/provider";
import { DemoTripEditor } from "@/lib/llm/trip-editor";
import { describeRequest, EditError, editScope, editWithClaude, stayUnits } from "@/lib/planner/ai-edit";
import { confirmCopy, MemoryQuotaStore, reserveUnits } from "@/lib/quota/quota";
import { MemoryCityPoolStore } from "@/lib/spots/store";
import { MemoryTripRepository } from "@/lib/store/trips";

vi.mock("server-only", () => ({}));

const prefs = TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-03-15", days: 2 });
const [a, b, c, d] = tokyo.places.filter((p) => p.category !== "food");
const stop = (day: number, i: number, place: Place, start: string, end: string, extra: Partial<PlanStop> = {}): PlanStop => ({
  id: `d${day}-s${i}`, day, order: i, start, end, kind: "visit", place, origin: "suggested", note: `See ${place.name}`, ...extra,
});
const plan = Plan.parse({
  title: "Tokyo, 2 days",
  days: [
    { day: 1, date: "2027-03-15", theme: "Old Tokyo", city: "Tokyo", stops: [stop(1, 0, a, "09:00", "10:30"), stop(1, 1, b, "11:00", "12:00", { kept: true })] },
    { day: 2, date: "2027-03-16", theme: "New Tokyo", city: "Tokyo", stops: [stop(2, 0, c, "09:00", "11:00")] },
  ],
  stays: [{ areaName: "Shinjuku", center: a.location, avgTravelMin: 20, days: [1, 2], blurb: "Central" }],
  warnings: [],
});

type DraftStop = TripEditorOutput["days"][number]["stops"][number];
const draft = (placeId: string, name: string, start: string, end: string): DraftStop => ({
  placeId, name, category: "sight", kind: "visit", stayAction: "none", start, end, travelMin: 10, travelMode: "transit", note: `Note ${name}`, dishes: [], inside: [],
});
const fakeEditor = (make: (input: TripEditorInput) => TripEditorOutput, seen: TripEditorInput[] = []): TripEditor => ({
  name: "fake",
  async edit(input) {
    seen.push(input);
    return { output: make(input), usage: { model: "fake", inputTokens: 3000, outputTokens: 1000, costUsd: 0.02 } };
  },
});

describe("edit scope", () => {
  it("edits only the stop's day, both days for a move, or the asked day", () => {
    expect(editScope(plan, { kind: "remove", stopId: "d1-s0" })).toEqual([1]);
    expect(editScope(plan, { kind: "move", stopId: "d2-s0", toDay: 1 })).toEqual([1, 2]);
    expect(editScope(plan, { kind: "ask", text: "more food" })).toEqual([1, 2]);
    expect(editScope(plan, { kind: "ask", text: "more food", day: 2 })).toEqual([2]);
  });
  it("refuses changes to a kept stop, and moves to the same day", () => {
    expect(() => editScope(plan, { kind: "replace", stopId: "d1-s1" })).toThrow(EditError);
    expect(editScope(plan, { kind: "more_time", stopId: "d1-s1" })).toEqual([1]);
    expect(() => editScope(plan, { kind: "move", stopId: "d1-s0", toDay: 1 })).toThrow(/already on Day 1/);
    expect(() => editScope(plan, { kind: "remove", stopId: "gone" })).toThrow(/no longer/);
  });
  it("tells Claude the request in plain words", () => {
    expect(describeRequest(plan, { kind: "replace", stopId: "d1-s0", hint: "a café" })).toContain(`Replace "${a.name}" on Day 1`);
    expect(describeRequest(plan, { kind: "replace", stopId: "d1-s0", hint: "a café" })).toContain("a café");
    expect(describeRequest(plan, { kind: "ask", text: "chiller", day: 2 })).toBe("On Day 2: chiller");
  });
});

describe("editWithClaude", () => {
  const provider = Object.assign(new FixtureProvider(), {
    async findPlace(name: string) {
      return name === "Real Café" ? { place: { ...d, providerPlaceId: "cafe", name: "Real Café", category: "food" as const } } : null;
    },
  });
  const deps = (editor: TripEditor) => ({ provider, editor, spotPools: [] });

  it("changes only the editable days, checks new places on the map and keeps pinned stops", async () => {
    const seen: TripEditorInput[] = [];
    const editor = fakeEditor(
      () => ({
        // Claude drops the kept stop, adds a real café and a made-up place, and tries to rewrite Day 2 too.
        days: [
          { day: 1, theme: "Slow Old Tokyo", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: ["Cafés open at 10."], stops: [draft("", "Real Café", "10:00", "11:00"), draft("", "Made-up Bar", "12:30", "13:00")] },
          { day: 2, theme: "Should not change", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [] },
        ],
        changes: [
          { day: 1, change: "replaced", name: "Real Café", reason: "Slower start" },
          { day: 1, change: "added", name: "Made-up Bar", reason: "Fun" },
        ],
        summary: "Swapped the first sight for a café.",
      }),
      seen,
    );
    const result = await editWithClaude(prefs, plan, { kind: "replace", stopId: "d1-s0", hint: "a café" }, [1], deps(editor));

    expect(seen[0].editableDays).toEqual([1]);
    expect(seen[0].plan[0].stops[1]).toMatchObject({ name: b.name, kept: true });
    const [day1, day2] = result.proposal.days;
    expect(day1.stops.map((s) => s.place.name)).toEqual(["Real Café", b.name]);
    expect(day1.stops.map((s) => s.id)).toEqual(["d1-s0", "d1-s1"]);
    expect(day1.stops[1]).toMatchObject({ kept: true, start: "11:00" });
    expect(day1.theme).toBe("Slow Old Tokyo");
    expect(day2).toEqual(plan.days[1]);
    expect(result.proposal.warnings.join(" ")).toContain("Made-up Bar");
    expect(result.changes.map((x) => x.name)).toEqual(["Real Café"]);
    expect(result.proposal.stays).toEqual(plan.stays);
  });

  it("does not let an edit reuse a place from a day it cannot change", async () => {
    const editor = fakeEditor(() => ({
      days: [{ day: 1, theme: "", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [draft(c.providerPlaceId, c.name, "09:00", "10:00"), draft(b.providerPlaceId, b.name, "11:00", "12:00")] }],
      changes: [],
      summary: "",
    }));
    const result = await editWithClaude(prefs, plan, { kind: "remove", stopId: "d1-s0" }, [1], deps(editor));
    expect(result.proposal.days[0].stops.map((s) => s.place.name)).toEqual([b.name]);
  });

  it("adds the steps inside a long visit when asked, and keeps them only while the visit keeps its times", async () => {
    const steps = [{ start: "09:00", name: "Main hall", kind: "see" as const, note: "Quiet early." }, { start: "12:30", name: "Too late", kind: "eat" as const, note: "" }];
    const run = (from: Plan, end: string, inside: typeof steps) =>
      editWithClaude(prefs, from, { kind: "ask", text: "What do we do there?", day: 2 }, [2], deps(fakeEditor(() => ({
        days: [{ day: 2, theme: "New Tokyo", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [{ ...draft(c.providerPlaceId, c.name, "09:00", end), inside }] }],
        changes: [], summary: "Done.",
      }))));
    const detailed = (await run(plan, "11:00", steps)).proposal;
    // The step after the visit ends is left out.
    expect(detailed.days[1].stops[0].inside).toEqual([steps[0]]);
    expect((await run(detailed, "12:00", [])).proposal.days[1].stops[0].inside).toBeUndefined();
    // Nothing else changed, so the old steps stay and the edit is refunded.
    await expect(run(detailed, "11:00", [])).rejects.toThrow("Done.");
  });

  it("fails when nothing changed, so the edit is refunded", async () => {
    const editor = fakeEditor(() => ({
      days: [{ day: 2, theme: "New Tokyo", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [draft(c.providerPlaceId, c.name, "09:00", "11:00")] }],
      changes: [],
      summary: "Day 2 already has plenty of time there.",
    }));
    await expect(editWithClaude(prefs, plan, { kind: "more_time", stopId: "d2-s0" }, [2], deps(editor))).rejects.toThrow("plenty of time");
  });
});

describe("add a place", () => {
  const deps = (editor: TripEditor) => ({ provider: new FixtureProvider(), editor, spotPools: [] });

  it("scopes to the chosen day, or every day, and refuses a place already in the trip", () => {
    expect(editScope(plan, { kind: "add_place", place: d, day: 2 })).toEqual([2]);
    expect(editScope(plan, { kind: "add_place", place: d })).toEqual([1, 2]);
    expect(() => editScope(plan, { kind: "add_place", place: a })).toThrow(/already in this trip/);
    expect(describeRequest(plan, { kind: "add_place", place: d, day: 2 })).toContain(`Add "${d.name}" (placeId ${d.providerPlaceId}`);
  });

  it("offers the picked place to Claude and marks it as the traveller's", async () => {
    const seen: TripEditorInput[] = [];
    const editor = fakeEditor(
      () => ({
        days: [{ day: 2, theme: "New Tokyo", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [draft(c.providerPlaceId, c.name, "09:00", "11:00"), draft(d.providerPlaceId, d.name, "11:30", "13:00")] }],
        changes: [{ day: 2, change: "added", name: d.name, reason: "You picked it." }],
        summary: "Added it.",
      }),
      seen,
    );
    const result = await editWithClaude(prefs, plan, { kind: "add_place", place: d, day: 2 }, [2], deps(editor));
    expect(seen[0].places.find((p) => p.id === d.providerPlaceId)).toMatchObject({ source: "saved", name: d.name });
    expect(result.proposal.days[1].stops.find((s) => s.place.providerPlaceId === d.providerPlaceId)).toMatchObject({ origin: "saved", start: "11:30" });
  });

  it("works with the demo editor", async () => {
    const result = await editWithClaude(prefs, plan, { kind: "add_place", place: d, day: 1 }, [1], deps(new DemoTripEditor()));
    expect(result.proposal.days[0].stops.map((s) => s.place.name)).toContain(d.name);
  });
});

describe("edit-plan job", () => {
  const setup = async () => {
    const trips = new MemoryTripRepository();
    const quota = new MemoryQuotaStore();
    const trip = Trip.parse({
      id: "t1", ownerId: "u1", createdAt: "2026-12-16T00:00:00Z", status: "ready", preferences: prefs, plan,
      edit: { id: "e1", status: "running", request: { kind: "remove", stopId: "d1-s0" }, days: [1], createdAt: new Date().toISOString() },
    });
    await trips.create(trip);
    await quota.reserve("u1", "edit_plan", "e1");
    return { trips, quota, pools: new MemoryCityPoolStore() };
  };

  it("leaves a proposal to preview and keeps the AI edit used", async () => {
    const s = await setup();
    const editor = fakeEditor(() => ({
      days: [{ day: 1, theme: "Old Tokyo", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], stops: [draft(b.providerPlaceId, b.name, "11:00", "12:00")] }],
      changes: [{ day: 1, change: "removed", name: a.name, reason: "You asked" }],
      summary: `Removed ${a.name}.`,
    }));
    await runEditPlanJob("t1", "e1", { ...s, editor, provider: new FixtureProvider() });
    const trip = await s.trips.get("t1");
    expect(trip?.edit?.status).toBe("ready");
    expect(trip?.edit?.proposal?.days[0].stops.map((x) => x.place.name)).toEqual([b.name]);
    expect(trip?.plan).toEqual(plan); // nothing saved until Apply
    expect((await s.quota.snapshot("u1")).used.aiEdits).toBe(1);
  });

  it("refunds the AI edit when Claude fails", async () => {
    const s = await setup();
    const editor: TripEditor = { name: "broken", edit: async () => { throw new Error("overloaded"); } };
    await runEditPlanJob("t1", "e1", { ...s, editor, provider: new FixtureProvider() });
    const trip = await s.trips.get("t1");
    expect(trip?.edit).toMatchObject({ status: "failed" });
    expect(trip?.edit?.error).toContain("not used");
    expect((await s.quota.snapshot("u1")).used.aiEdits).toBe(0);
  });

  it("on the durable runner, leaves a crashed edit running for a retry; failEdit then refunds it once", async () => {
    const s = await setup();
    const editor: TripEditor = { name: "broken", edit: async () => { throw new Error("overloaded"); } };
    await expect(applyEdit("t1", "e1", { ...s, editor, provider: new FixtureProvider() })).rejects.toThrow("overloaded");
    expect((await s.trips.get("t1"))?.edit?.status).toBe("running");
    expect((await s.quota.snapshot("u1")).used.aiEdits).toBe(1);
    await failEdit("t1", "e1", new Error("overloaded"), s);
    await failEdit("t1", "e1", new Error("overloaded"), s);
    expect((await s.trips.get("t1"))?.edit?.status).toBe("failed");
    expect((await s.quota.snapshot("u1")).used.aiEdits).toBe(0);
  });
});

describe("adding a booked hotel", () => {
  const stay = { name: "Hotel Gracery Shinjuku", checkIn: "2027-03-15", checkOut: "2027-03-16" }; // night of Day 1, out on Day 2
  const near = { lat: a.location.lat + 0.005, lng: a.location.lng }; // ~0.6 km from the suggested area
  const far = { lat: a.location.lat + 0.1, lng: a.location.lng }; // ~11 km

  it("touches the nights and the check-out day, and costs 1 near Jom's area or 5 further away", () => {
    expect(editScope(plan, { kind: "add_stay", stay })).toEqual([1, 2]);
    expect(() => editScope(plan, { kind: "add_stay", stay: { ...stay, checkIn: "2027-04-01", checkOut: "2027-04-02" } })).toThrow(/not part of this trip/);
    expect(stayUnits(plan, stay, near).units).toBe(1);
    expect(stayUnits(plan, stay, far)).toMatchObject({ units: 5, nearKm: 11.1 });
  });

  it("adds check-in and check-out stops and makes the hotel the stay for its nights", async () => {
    const provider = Object.assign(new FixtureProvider(), { geocode: async () => near });
    const result = await editWithClaude(prefs, plan, { kind: "add_stay", stay }, [1, 2], { provider, editor: new DemoTripEditor(), spotPools: [] });
    const [day1, day2] = result.proposal.days;
    expect(day1.stops.at(-1)).toMatchObject({ kind: "stay", stayAction: "check_in", place: { name: stay.name, location: near } });
    expect(day2.stops[0]).toMatchObject({ kind: "stay", stayAction: "check_out" });
    expect(result.proposal.stays).toEqual([
      expect.objectContaining({ areaName: stay.name, booked: true, days: [1], center: near }),
      expect.objectContaining({ areaName: "Shinjuku", days: [2] }),
    ]);
  });

  it("fails without charging when the hotel is not on the map", async () => {
    const provider = Object.assign(new FixtureProvider(), { geocode: async () => null });
    await expect(editWithClaude(prefs, plan, { kind: "add_stay", stay }, [1, 2], { provider, editor: new DemoTripEditor(), spotPools: [] })).rejects.toThrow(/couldn't find/);
  });

  it("reserves all 5 AI edits or none, and the cost sheet says so", async () => {
    const quota = new MemoryQuotaStore();
    for (let i = 0; i < 7; i++) await quota.reserve("u1", "edit_plan", `e${i}`);
    expect(confirmCopy("add_stay", await quota.snapshot("u1"), 5)).toMatchObject({ allowed: false });
    await expect(reserveUnits(quota, "u1", "add_stay", "stay1", 5)).rejects.toThrow();
    expect((await quota.snapshot("u1")).used.aiEdits).toBe(7);
    await reserveUnits(quota, "u1", "add_stay", "stay2", 1);
    expect((await quota.snapshot("u1")).used.aiEdits).toBe(8);
    expect(confirmCopy("add_stay", await quota.snapshot("u1"), 1).detail).toContain("Uses 1 of your 10 free AI edits");
  });
});
