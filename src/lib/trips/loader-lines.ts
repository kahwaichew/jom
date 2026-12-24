import type { PlanStage } from "@/lib/domain/schemas";

/** What drops into the suitcase while a line shows (drawn in PackingScene.tsx). */
export type PackItem = "sunglasses" | "noodles" | "camera" | "coffee" | "icecream" | "sneaker" | "map" | "clock" | "ticket" | "pin";
export type LoaderLine = { text: string; item: PackItem };

/**
 * Friendly lines for the wait. They set the mood; the checklist under them says
 * what is really happening. So keep them playful, and never let one claim a
 * result ("Found 12 cafes") or a step that the job has not reported.
 */
const HELLO: LoaderLine = { text: "Get ready for your vacation", item: "sunglasses" };

const ANY_TIME: LoaderLine[] = [
  { text: "Saving room for dessert", item: "icecream" },
  { text: "Breaking in your walking shoes", item: "sneaker" },
  { text: "Charging the camera", item: "camera" },
  { text: "Leaving space for souvenirs", item: "ticket" },
  { text: "Dreaming about the first coffee", item: "coffee" },
];

const BY_STAGE: Record<PlanStage, (city: string) => LoaderLine[]> = {
  queued: () => [HELLO],
  places: (city) => [
    HELLO,
    { text: `Looking for nice food in ${city}`, item: "noodles" },
    { text: "Scouting spots worth a photo", item: "camera" },
  ],
  planning: () => [
    { text: "Fitting the fun into each day", item: "map" },
    { text: "Making time for a slow lunch", item: "noodles" },
    { text: "Keeping the zigzags out of your route", item: "pin" },
  ],
  checking: () => [
    { text: "Making sure the doors are open", item: "clock" },
    { text: "Working out how to get around", item: "ticket" },
    { text: "Adding a little time to wander", item: "sneaker" },
  ],
  finishing: () => [
    { text: "Zipping up the suitcase", item: "sunglasses" },
    { text: "Dropping the last pins", item: "pin" },
  ],
};

/** The lines to loop through at a stage: its own first, then the ones that fit any time. */
export function loaderLines(stage: PlanStage | null, city: string): LoaderLine[] {
  // Finishing is short, so it stays on its own two lines.
  if (stage === "finishing") return BY_STAGE.finishing(city);
  return [...BY_STAGE[stage ?? "places"](city), ...ANY_TIME];
}
