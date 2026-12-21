import { spotPhotosEnabled } from "@/lib/maps/place-photos";
import "server-only";
import type { Trip } from "@/lib/domain/schemas";
import { ticketLink, type AffiliateIds } from "@/lib/booking/links";
import { resolveProvider } from "@/lib/maps/registry";

const PROVIDER_NAME = {
  google: "Google",
  amap: "Amap",
  naver: "NAVER",
  curated: "Jom",
} as const;

/** Server-only bits the plan screens need: affiliate links (secret ids) and map labels. */
export function planViewModel(trip: Trip) {
  const ids = process.env as AffiliateIds;
  const ticketLinks: Record<string, string> = {};
  for (const d of trip.plan?.days ?? []) {
    for (const s of d.stops)
      if (s.place.ticketQuery)
        ticketLinks[s.id] = ticketLink(s.place.ticketQuery, ids).url;
  }
  const { provider, wanted, usingFallback } = resolveProvider(
    trip.preferences.country,
  );
  const providerLabel = usingFallback
    ? `Sample places · ${PROVIDER_NAME[wanted]} not connected`
    : `Places from ${PROVIDER_NAME[provider.id]}`;
  return {
    ticketLinks,
    providerLabel,
    tickets: trip.preferences.tickets ?? [],
    photos: spotPhotosEnabled(),
  };
}
