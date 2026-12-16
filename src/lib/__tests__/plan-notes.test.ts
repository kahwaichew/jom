import { describe, expect, it } from "vitest";
import { Plan } from "@/lib/domain/schemas";
import { splitNotes } from "@/lib/plan-notes";

describe("plan notes", () => {
  it("shows each day only its own notes, and trip notes once", () => {
    const plan = Plan.parse({
      title: "t",
      days: [
        { day: 1, date: "2027-01-01", stops: [], notes: ["Book the cable car."] },
        { day: 2, date: "2027-01-02", stops: [] },
      ],
      stays: [],
      warnings: ["Day 2: The museum closes at 17:00, so go early.", "Grab works well here."],
    });
    const { byDay, trip } = splitNotes(plan);
    expect(byDay.get(1)).toEqual(["Book the cable car."]);
    expect(byDay.get(2)).toEqual(["The museum closes at 17:00, so go early."]);
    expect(trip).toEqual(["Grab works well here."]);
  });

  it("moves a trip note that names a stop to that stop's day", () => {
    const place = (name: string) => ({ provider: "curated", providerPlaceId: name, name, category: "sight", location: { lat: 1, lng: 1 }, tags: [] });
    const stop = (day: number, name: string) => ({ id: `${day}-${name}`, day, order: 0, start: "09:00", end: "10:00", kind: "visit", place: place(name), origin: "suggested", note: "" });
    const plan = Plan.parse({
      title: "t",
      days: [
        { day: 1, date: "2027-01-01", stops: [stop(1, "Dragon Bridge")] },
        { day: 2, date: "2027-01-02", stops: [stop(2, "Ba Na Hills")] },
        { day: 3, date: "2027-01-03", stops: [] },
      ],
      stays: [],
      warnings: ["Book Ba Na Hills cable car tickets online to skip the queue.", "The beach is best on Day 3 morning.", "Carry cash for taxis."],
    });
    const { byDay, trip } = splitNotes(plan);
    expect(byDay.get(1)).toEqual([]);
    expect(byDay.get(2)).toEqual(["Book Ba Na Hills cable car tickets online to skip the queue."]);
    expect(byDay.get(3)).toEqual(["The beach is best on Day 3 morning."]);
    expect(trip).toEqual(["Carry cash for taxis."]);
  });
});
