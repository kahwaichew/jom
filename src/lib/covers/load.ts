import "server-only";
import type { PlanStop } from "@/lib/domain/schemas";
import { coverChoices } from "@/lib/guide/photos";
import { reportError } from "@/lib/observability/report";
import { type Cover, pickCovers } from "./pick";

export type CoverRequest = { id: string; cities: string[]; stops: Pick<PlanStop, "kind" | "place">[] };

/** Covers by plan id, for one page. Never throws: a plan without one gets a drawn cover. */
export async function loadCovers(plans: CoverRequest[] | Promise<CoverRequest[]>): Promise<Map<string, Cover>> {
  try {
    const list = await plans;
    const photos = await coverChoices(list);
    return pickCovers(list.map((p, i) => ({ id: p.id, photos: photos[i] })));
  } catch (e) {
    console.error("[covers]", e instanceof Error ? e.message : e);
    reportError(e, { area: "covers" });
    return new Map();
  }
}
