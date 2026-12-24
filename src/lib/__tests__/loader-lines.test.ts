import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PlanStage } from "@/lib/domain/schemas";
import { loaderLines } from "@/lib/trips/loader-lines";

describe("loaderLines", () => {
  it("opens with the hello line and names the city", () => {
    const lines = loaderLines("places", "Shanghai").map((l) => l.text);
    expect(lines[0]).toBe("Get ready for your vacation");
    expect(lines[1]).toBe("Looking for nice food in Shanghai");
  });

  it("has different lines to loop through at every stage, never the same item twice in a row", () => {
    for (const stage of [...PlanStage.options, null]) {
      const lines = loaderLines(stage, "Seoul");
      expect(lines.length).toBeGreaterThan(1);
      expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
      lines.forEach((l, i) => expect(l.item).not.toBe(lines[(i + 1) % lines.length].item));
    }
  });

  it("keeps the animation as long as each line", () => {
    const ms = Number(readFileSync("src/components/trip/PlanningProgress.tsx", "utf8").match(/LINE_MS = ([\d_]+)/)?.[1].replace("_", ""));
    const s = Number(readFileSync("src/app/globals.css", "utf8").match(/--jom-pack-beat: ([\d.]+)s/)?.[1]);
    expect(s * 1000).toBe(ms);
  });
});
