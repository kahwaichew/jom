import "server-only";
import type { Place, Trip } from "@/lib/domain/schemas";
import { ticketLink, type AffiliateIds } from "@/lib/booking/links";

const PROVIDER_LABEL: Record<Place["provider"], string> = {
  google: "Places from Google",
  amap: "Places from Amap",
  naver: "Places from NAVER",
  ai: "Places from AI · pins approximate",
  curated: "Sample places",
  mock: "Sample places",
};

/** Server-only bits the plan screens need: affiliate links (secret ids) and map labels. */
export function planViewModel(trip: Trip) {
  const ids = process.env as AffiliateIds;
  const ticketLinks: Record<string, string> = {};
  for (const d of trip.plan?.days ?? []) {
    for (const s of d.stops)
      if (s.place.ticketQuery)
        ticketLinks[s.id] = ticketLink(s.place.ticketQuery, ids).url;
  }
  // From the plan itself: a source set up later did not supply these places.
  const from = trip.plan?.days.flatMap((d) => d.stops.map((x) => x.place.provider)) ?? [];
  const source = from.find((p) => p === "ai") ?? from[0];
  const providerLabel = source ? PROVIDER_LABEL[source] : "";
  return {
    ticketLinks,
    providerLabel,
    tickets: trip.preferences.tickets ?? [],
  };
}
