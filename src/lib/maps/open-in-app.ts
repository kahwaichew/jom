import type { Place } from "@/lib/domain/schemas";
import { wgs84ToGcj02 } from "./geo";
import { providerIdForCountry } from "./registry-rules";

/**
 * Link that opens a place in the right map app for the destination:
 * Amap in mainland China, NAVER Map in Korea, Google Maps elsewhere.
 * Pure function, safe to use in client components.
 */
export function openInMapUrl(
  place: Place,
  country: string,
): { url: string; app: string } {
  switch (providerIdForCountry(country)) {
    case "amap": {
      const g = wgs84ToGcj02(place.location);
      const name = encodeURIComponent(place.localName ?? place.name);
      // The AI's position is approximate: let Amap find the real one by name.
      if (place.provider === "ai") return { app: "Amap", url: `https://uri.amap.com/search?keyword=${name}&callnative=1` };
      return {
        app: "Amap",
        url: `https://uri.amap.com/marker?position=${g.lng},${g.lat}&name=${name}&coordinate=gaode&callnative=1`,
      };
    }
    case "naver":
      return {
        app: "NAVER Map",
        url: `https://map.naver.com/p/search/${encodeURIComponent(place.localName ?? place.name)}`,
      };
    default: {
      const q = encodeURIComponent(place.name);
      const id =
        place.provider === "google"
          ? `&query_place_id=${encodeURIComponent(place.providerPlaceId)}`
          : "";
      return {
        app: "Google Maps",
        url: `https://www.google.com/maps/search/?api=1&query=${q}${id}`,
      };
    }
  }
}
