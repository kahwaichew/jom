import "server-only";
import { cache } from "react";
import { publicPlanStore } from "@/lib/store";

/** The public plan behind a link, or null. Loaded once per request for the page and its link preview. */
export const loadPublicPlan = cache(async (slug: string) => {
  if (!/^[\w-]{8,32}$/.test(slug)) return null;
  const plan = await (await publicPlanStore()).bySlug(slug);
  return plan && !plan.hidden ? plan : null;
});
