import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { creatorBadges, finishedTrips, stamps, travelBadges } from "@/lib/badges/badges";
import { isPublicPath } from "@/lib/auth/next-path";
import { Trip } from "@/lib/domain/schemas";
import { countPlaces, looksPersonal, planFromPublic, preferencesFromPublic, toPublicPlan } from "@/lib/public/convert";
import { privateStays, publicEnd, publicHotel, publicTransport } from "@/lib/public/bookings";
import { rideDetail, rideRoute, ridesOn } from "@/lib/public/rides";
import { exploreHref, readQuery } from "@/lib/public/explore-query";
import { MemoryPublicPlanStore } from "@/lib/public/store";
import { PublicPlan, PublishInput } from "@/lib/public/types";
import { daNang } from "./guide-fixture";

const pub = (trip: Trip = daNang, includeTips = true, people: string[] = []) => toPublicPlan(trip, { includeTips, people })!;

/** daNang with one stop's tip replaced. */
function withTip(note: string, patch: Partial<Trip["preferences"]> = {}): Trip {
  const t = structuredClone(daNang);
  t.preferences = { ...t.preferences, ...patch };
  t.plan!.days[0].stops.find((s) => s.kind !== "stay")!.note = note;
  return t;
}
const tips = (p: PublicPlan) => p.days.flatMap((d) => d.stops.map((s) => s.note)).join("|");

describe("what a public plan leaves out", () => {
  it("has no dates, bookings, allergies, travellers' notes or ids", () => {
    const t = structuredClone(daNang);
    t.preferences.bookedStays = [{ name: "Seashore Hotel", checkIn: "2027-11-02", checkOut: "2027-11-03" }];
    t.preferences.otherBookings = [{ kind: "car_rental", title: "Hertz pick-up", startAt: "", endAt: "", from: "", to: "", details: "ref 9XK2" }];
    t.plan!.warnings = ["WARNING NOTE"];
    t.plan!.days[0].notes = ["DAY NOTE"];
    const json = JSON.stringify(pub(t));
    for (const secret of ["2027", "Seashore", "Hertz", "9XK2", "peanut", "SECRET NOTE", "Kuala Lumpur", "WARNING NOTE", "DAY NOTE", t.id, t.ownerId, "saved"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("removes booked hotels and the travel times that would place them", () => {
    const t = structuredClone(daNang);
    t.plan!.stays = [{ areaName: "Seashore Hotel", center: { lat: 16.06, lng: 108.245 }, avgTravelMin: 8, days: [1], blurb: "", booked: true }];
    t.plan!.days[0].returnMin = 11;
    t.plan!.days[1].stops[0].travelMin = 13;
    const p = pub(t);
    expect(p.stays).toEqual([]);
    expect(p.days[0].returnMin).toBeUndefined();
    expect(p.days[1].stops[0].travelMin).toBeUndefined();
    expect(p.days.flatMap((d) => d.stops).some((s) => s.place.name.includes("Hotel"))).toBe(false);
  });

  it("shows the steps inside a long visit, without personal ones", () => {
    const t = structuredClone(daNang);
    const beach = t.plan!.days[0].stops[2];
    beach.inside = [
      { start: "17:00", name: "Sunset walk", kind: "see", note: "Easy with a stroller." },
      { start: "17:45", name: "Drinks at Seashore Hotel", kind: "eat", note: "" },
    ];
    t.preferences.bookedStays = [{ name: "Seashore Hotel", checkIn: "2027-11-02", checkOut: "2027-11-03" }];
    expect(pub(t).days[0].stops.find((s) => s.start === beach.start)!.inside).toEqual([{ start: "17:00", name: "Sunset walk", kind: "see", note: "" }]);
  });

  it("drops the travel time after a hotel check-in", () => {
    const t = structuredClone(daNang);
    const stops = t.plan!.days[0].stops;
    const i = stops.findIndex((s) => s.kind === "stay");
    expect(i).toBeGreaterThanOrEqual(0);
    const next = stops[i + 1];
    expect(next).toBeDefined();
    next.travelMin = 9;
    const shared = pub(t).days[0].stops.find((s) => s.place.name === next.place.name && s.start === next.start)!;
    expect(shared.travelMin).toBeUndefined();
  });

  it.each([
    "Head here straight from the airport.",
    "Close to Seashore, so walk over.",
    "They can cook without peanut sauce.",
    "Easy with a stroller.",
    "Your 14:20 train leaves from the next street.",
    "Perfect for the anniversary dinner.",
    "Closed on 4 November.",
    "A treat for Mei, who loves pagodas.",
    "Ask for a table near 小美.",
  ])("leaves out a personal tip: %s", (note) => {
    const t = withTip(note, { bookedStays: [{ name: "Seashore Hotel", checkIn: "2027-11-02", checkOut: "2027-11-03" }] });
    expect(tips(pub(t, true, ["Mei", "小美"]))).not.toContain(note);
  });

  it("keeps place names that look like family words", () => {
    expect(pub().days[0].theme).toBe("Son Tra peninsula and the beach");
  });

  it("keeps useful tips, and drops them all when the owner says so", () => {
    const note = "Go before 9:00 to beat the crowds, and may be windy.";
    expect(tips(pub(withTip(note), true, ["Mo"]))).toContain(note);
    expect(tips(pub(withTip(note), false)).replace(/\|/g, "")).toBe("");
  });

  it("warns about a personal title", () => {
    expect(looksPersonal(daNang, ["Mei"], "Honeymoon in Da Nang")).toBe(true);
    expect(looksPersonal(daNang, ["Mei"], "Da Nang with Mei")).toBe(true);
    expect(looksPersonal(daNang, ["Mei"], "Da Nang food and beaches")).toBe(false);
  });

  it("is null without a plan or without places", () => {
    expect(toPublicPlan({ ...daNang, plan: null }, { includeTips: true })).toBeNull();
    const empty = structuredClone(daNang);
    empty.plan!.days.forEach((d) => (d.stops = []));
    expect(toPublicPlan(empty, { includeTips: true })).toBeNull();
  });
});

describe("sharing hotels and transport", () => {
  /** A hotel on night 1, flights in and out, and a hired car, with private details typed into every field. */
  function booked(stay = "Seashore Hotel, 12 Vo Nguyen Giap, conf #88XKQ1"): Trip {
    const t = structuredClone(daNang);
    t.preferences.bookedStays = [{ name: stay, checkIn: "2027-11-02", checkOut: "2027-11-03" }];
    t.preferences.tickets = [
      { mode: "flight", from: "Kuala Lumpur (KUL) T1 AK642", to: "Da Nang", departAt: "2027-11-01T23:50", arriveAt: "2027-11-02T01:30" },
      { mode: "train", from: "Da Nang", to: "Hue, PNR QWERTY", departAt: "2027-11-03T21:00", arriveAt: "2027-11-04T00:10" },
      { mode: "flight", from: "Singapore", to: "Kuala Lumpur", departAt: "2027-10-20T10:00", arriveAt: "2027-10-20T11:00" },
    ];
    t.preferences.otherBookings = [
      { kind: "car_rental", title: "Hertz 9XK2 John Tan", startAt: "2027-11-02T09:00", endAt: "2027-11-03T18:00", from: "Da Nang Airport", to: "45 Le Loi Street", details: "US$120, driver John Tan" },
      { kind: "restaurant", title: "Table for John Tan", startAt: "2027-11-02T19:00", endAt: "", from: "", to: "", details: "" },
    ];
    t.plan!.stays = [{ areaName: stay, center: { lat: 16.06, lng: 108.245 }, avgTravelMin: 8, days: [1], blurb: "Mum loved it", booked: true }];
    t.plan!.days[0].returnMin = 11;
    t.plan!.days[1].stops[0].travelMin = 13;
    return t;
  }
  const travel = (t: Trip, people: string[] = []) => toPublicPlan(t, { includeTips: true, includeTravel: true, people })!;

  it("is off unless asked for, and then changes nothing", () => {
    const off = pub(booked());
    expect(off.transport).toBeUndefined();
    expect(off.stays).toEqual([]);
    expect(PublishInput.parse({ title: "a", authorName: "b" }).includeTravel).toBe(false);
  });

  it("shows the hotel's name, the way to and from it, and rides by day and time", () => {
    const p = travel(booked());
    expect(p.stays).toEqual([{ areaName: "Seashore Hotel", center: { lat: 16.06, lng: 108.245 }, avgTravelMin: 8, days: [1], blurb: "", hotel: true }]);
    expect(p.days[0].returnMin).toBe(11);
    expect(p.days[1].stops[0].travelMin).toBe(13);
    expect(p.transport).toEqual([
      { mode: "flight", day: 0, from: "Kuala Lumpur (KUL)", to: "Da Nang", start: "23:50", endDay: 1, end: "01:30" },
      { mode: "car", day: 1, from: "Da Nang Airport", start: "09:00", endDay: 2, end: "18:00" },
      { mode: "train", day: 2, from: "Da Nang", to: "Hue", start: "21:00", endDay: 3, end: "00:10" },
    ]);
  });

  it("never has dates, prices, codes, names, home addresses or other bookings", () => {
    const json = JSON.stringify(travel(booked(), ["John Tan"]));
    for (const secret of ["2027", "88XKQ1", "Vo Nguyen Giap", "QWERTY", "AK642", "Hertz", "9XK2", "John", "120", "Le Loi", "Mum", "Table", "peanut", "SECRET NOTE", "Singapore"]) expect(json).not.toContain(secret);
  });

  it("keeps a private home out completely", () => {
    const t = booked("Mum's flat, 12 Smith Street");
    const p = travel(t);
    expect(p.stays).toEqual([]);
    expect(p.days[0].returnMin).toBeUndefined();
    expect(p.days[1].stops[0].travelMin).toBeUndefined();
    expect(JSON.stringify(p)).not.toMatch(/Smith|108\.245/);
    expect(privateStays(t.preferences.bookedStays)).toEqual(["Mum's flat, 12 Smith Street"]);
  });

  it.each([
    ["Hilton Da Nang", "Hilton Da Nang"],
    ["Hotel 81 Bugis", "Hotel 81 Bugis"],
    ["Toyoko Inn Shinjuku (2 rooms)", "Toyoko Inn Shinjuku"],
    ["My Khe Beach Hotel - John Smith", "My Khe Beach Hotel"],
    ["Novotel Danang room 1204", "Novotel Danang"],
    ["Seashore Hotel $120/night", "Seashore Hotel"],
    ["Seashore Hotel 2-5 Nov", "Seashore Hotel"],
    ["Seashore Hotel for Mei", "Seashore Hotel"],
    ["Seashore Hotel X9KQ2P", "Seashore Hotel"],
    ["上海和平饭店", "上海和平饭店"],
    ["12 Smith St, Hilton", null],
    ["Hilton Road 12", null],
    ["Airbnb near Hilton", null],
    ["Dad's house next to the Marriott", null],
    ["Sunny apartment in My Khe", null],
    ["Lakeview villa", null],
    ["人民路123号", null],
    ["大理民宿", null],
    ["Mei's Inn", null],
  ])("reads %s as %s", (typed, shown) => {
    expect(publicHotel(typed, (text) => /\bMei\b/.test(text))).toBe(shown);
  });

  it.each([
    ["Kuala Lumpur International Airport (KUL)", "Kuala Lumpur International Airport (KUL)"],
    ["KLIA2", "KLIA2"],
    ["Hanoi, Vietnam", "Hanoi"],
    ["Beijing South Railway Station", "Beijing South Railway Station"],
    ["Home", undefined],
    ["12 Smith Street", undefined],
    ["Jalan Ampang 5", undefined],
    ["Mum's place", undefined],
  ])("reads the end of a journey %s as %s", (typed, shown) => {
    expect(publicEnd(typed)).toBe(shown);
  });

  it("puts rides on the right day, in words without dates", () => {
    const rides = travel(booked()).transport!;
    expect(ridesOn(rides, 1).map((r) => [r.at, rideRoute(r.ride), rideDetail(r.ride, 1)])).toEqual([
      ["01:30", "Kuala Lumpur (KUL) to Da Nang", "Departs 23:50 the day before · arrives 01:30"],
      ["09:00", "from Da Nang Airport", "Picked up 09:00 · returned 18:00 the next day"],
    ]);
    expect(ridesOn(rides, 2).map((r) => rideDetail(r.ride, 2))).toEqual(["Departs 21:00 · arrives 00:10 the next day"]);
  });

  it("leaves out a car with no day", () => {
    expect(publicTransport({ startDate: "2027-11-02", days: 2, tickets: [], otherBookings: [{ kind: "car_rental", title: "x", startAt: "", endAt: "", from: "", to: "", details: "" }] })).toEqual([]);
  });

  it("turns a shared hotel into a suggestion when copied, and leaves the rides behind", () => {
    const copy = planFromPublic(travel(booked()), "Mine", "2028-03-07");
    expect(copy.stays[0]).toMatchObject({ areaName: "Seashore Hotel" });
    expect(copy.stays[0]).not.toHaveProperty("hotel");
    expect(copy.stays[0].booked).toBeUndefined();
    expect(JSON.stringify(copy)).not.toContain("Kuala Lumpur");
  });
});

describe("copying a public plan", () => {
  it("makes a valid trip on the new dates", () => {
    const p = pub();
    const preferences = preferencesFromPublic(p, "2028-03-07", 3);
    expect(preferences.success).toBe(true);
    const trip = Trip.parse({ id: "n", ownerId: "u2", createdAt: "2026-12-24T00:00:00Z", status: "ready", preferences: preferences.data, plan: planFromPublic(p, "Mine", "2028-03-07") });
    expect(trip.plan!.days.map((d) => d.date)).toEqual(["2028-03-07", "2028-03-08"]);
    expect(trip.preferences.adults).toBe(3);
    expect(trip.preferences.allergies).toBe("");
    expect(countPlaces(p)).toBe(trip.plan!.days.flatMap((d) => d.stops).length);
  });

  it("keeps checked hours only when the weekdays match", () => {
    const t = structuredClone(daNang);
    const first = t.plan!.days[0].stops.find((s) => s.kind !== "stay")!;
    first.hoursChecked = true;
    first.place.closes = "18:00";
    const stop = (date: string) => planFromPublic(pub(t), "x", date).days[0].stops.find((s) => s.place.name === first.place.name)!;
    // 2 November 2027 is a Tuesday, and so is 9 November.
    expect(stop("2027-11-09")).toMatchObject({ hoursChecked: true, place: { closes: "18:00" } });
    expect(stop("2027-11-10").hoursChecked).toBe(false);
    expect(stop("2027-11-10").place.closes).toBeUndefined();
  });

  it("copies trips through several cities", () => {
    const t = structuredClone(daNang);
    t.preferences.legs = [
      { city: "Da Nang", country: "VN", days: 1 },
      { city: "Hoi An", country: "VN", days: 1 },
    ];
    expect(preferencesFromPublic(pub(t), "2028-03-07", 2).data?.legs).toHaveLength(2);
  });
});

describe("the public plan store (demo mode)", () => {
  let trips: Set<string>;
  let store: MemoryPublicPlanStore;
  const publish = (tripId: string, title = "Da Nang", ownerId = "owner") => store.publish({ tripId, ownerId, title, authorName: "Mei", intro: "", plan: pub() }, `slug-${tripId}`);
  beforeEach(() => {
    trips = new Set(["a", "b"]);
    store = new MemoryPublicPlanStore(async (id) => trips.has(id), async () => "Alex");
  });

  it("keeps the link and likes when updated", async () => {
    const slug = await publish("a");
    const { id } = (await store.bySlug(slug))!;
    await store.setLike(id, "fan", true);
    await store.setLike(id, "fan", true);
    expect(await store.publish({ tripId: "a", ownerId: "owner", title: "New", authorName: "Mei", intro: "", plan: pub() }, "other-slug")).toBe(slug);
    expect(await store.bySlug(slug)).toMatchObject({ title: "New", likes: 1 });
  });

  it("refuses likes and copies from the owner, and counts a copy once", async () => {
    const { id } = (await store.bySlug(await publish("a")))!;
    await expect(store.setLike(id, "owner", true)).rejects.toThrow("own_plan");
    await expect(store.recordCopy(id, "owner")).rejects.toThrow("own_plan");
    await store.recordCopy(id, "fan");
    await store.recordCopy(id, "fan");
    expect(await store.authorStats("owner")).toEqual({ plans: 1, likes: 0, copies: 1 });
  });

  it("searches, filters and sorts", async () => {
    await publish("a", "Food crawl");
    const b = (await store.bySlug(await publish("b", "Beach days")))!;
    await store.setLike(b.id, "fan", true);
    const titles = async (q: Partial<Parameters<typeof store.explore>[0]>) => (await store.explore({ sort: "popular", limit: 24, ...q })).map((p) => p.title);
    expect(await titles({})).toEqual(["Beach days", "Food crawl"]);
    expect(await titles({ q: "FOOD" })).toEqual(["Food crawl"]);
    expect(await titles({ q: "da nang" })).toHaveLength(2);
    expect(await titles({ length: "long" })).toEqual([]);
  });

  it("goes away with its trip, and lets only the author or owner delete a comment", async () => {
    const slug = await publish("a");
    const { id } = (await store.bySlug(slug))!;
    await store.addComment(id, "fan", "Nice");
    const [c] = await store.comments(id);
    expect(c.authorName).toBe("Alex");
    await store.deleteComment(c.id, "someone");
    expect(await store.comments(id)).toHaveLength(1);
    await store.deleteComment(c.id, "owner");
    expect(await store.comments(id)).toHaveLength(0);
    trips.delete("a");
    expect(await store.bySlug(slug)).toBeNull();
  });
});

describe("badges", () => {
  it("count finished trips only", () => {
    expect(finishedTrips([daNang], "2027-11-03")).toHaveLength(0);
    expect(finishedTrips([daNang], "2027-11-04")).toHaveLength(1);
  });
  it("stamp each country once, and add up planned stops", () => {
    expect(stamps([daNang, daNang])).toEqual([{ country: "VN", cities: ["Da Nang"] }]);
    const food = travelBadges(Array(12).fill(daNang)).find((b) => b.id === "dumpling-hunter")!;
    expect(food).toMatchObject({ earned: true, have: 12 });
    expect(travelBadges([]).every((b) => !b.earned && b.have === 0)).toBe(true);
  });
  it("reward likes and copies", () => {
    expect(creatorBadges({ plans: 1, likes: 24, copies: 10 }).map((b) => b.earned)).toEqual([true, false, true]);
  });
});

describe("the public address", () => {
  it("opens only the plan page itself", () => {
    expect(isPublicPath("/p/abc-DEF_1")).toBe(true);
    for (const p of ["/p", "/p/", "/p/a/b", "/p/../trips", "/explore", "/trips/x/share"]) expect(isPublicPath(p)).toBe(false);
  });
});

describe("the Explore address", () => {
  it("round-trips a search and ignores anything unknown", () => {
    const query = { q: "da nang", length: "short", focus: "food", sort: "new", limit: 48 } as const;
    expect(readQuery(Object.fromEntries(new URL(exploreHref(query), "https://jom.global").searchParams))).toEqual(query);
    expect(exploreHref(readQuery({ length: "toString", focus: "x", sort: "y", show: "9e9" }))).toBe("/explore?show=240");
    expect(exploreHref(readQuery({}))).toBe("/explore");
  });
});
