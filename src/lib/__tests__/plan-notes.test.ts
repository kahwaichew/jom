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
});
