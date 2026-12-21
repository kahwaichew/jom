import type { LatLng } from "@/lib/domain/schemas";
import { haversineM, roughMinutes, wgs84ToGcj02 } from "./geo";
import { providerIdForCountry } from "./registry-rules";

export type TravelMode = "walk" | "transit" | "taxi";

export type TravelOption = {
  mode: TravelMode;
  /** The plan's minutes for the mode Jom picked; Jom's rough estimate for the others. */
  minutes: number;
  /** The mode in the plan. */
  picked: boolean;
  /** Directions in the destination's map app, when it has a web link for them. */
  url?: string;
};

type End = { location: LatLng; name: string; placeId?: string };

/** Longest walk worth offering, in minutes. */
const MAX_WALK_MIN = 60;

/**
 * Other ways to make one leg of the day, next to the one in the plan, so the
 * traveller can choose (a tester was given a taxi where a bus and a short walk
 * worked). This decides nothing: the plan keeps Claude's pick, and the others
 * are rough minutes from distance with a link to real directions. A mode is
 * left out only when it makes no sense for the distance: a walk over an hour,
 * or a bus or taxi for a few hundred metres.
 */
export function travelOptions(
  from: End,
  to: End,
  picked: { mode?: TravelMode; minutes?: number },
  country: string,
): TravelOption[] {
  const km = haversineM(from.location, to.location) / 1000;
  const modes: TravelMode[] = ["walk", "transit", "taxi"];
  return modes.flatMap((mode) => {
    const isPicked = mode === picked.mode;
    const minutes = isPicked && picked.minutes !== undefined ? picked.minutes : roughMinutes(km, mode);
    if (!isPicked) {
      if (mode === "walk" && minutes > MAX_WALK_MIN) return [];
      if (mode !== "walk" && km < 0.6) return [];
    }
    return [{ mode, minutes, picked: isPicked, url: directionsUrl(from, to, mode, country) }];
  });
}

/** Directions from one point to another: Amap in mainland China, Google Maps elsewhere. NAVER Map has no documented web link for routes. */
export function directionsUrl(from: End, to: End, mode: TravelMode, country: string): string | undefined {
  switch (providerIdForCountry(country)) {
    case "amap": {
      const a = wgs84ToGcj02(from.location);
      const b = wgs84ToGcj02(to.location);
      const m = mode === "walk" ? "walk" : mode === "transit" ? "bus" : "car";
      return `https://uri.amap.com/navigation?from=${a.lng},${a.lat},${encodeURIComponent(from.name)}&to=${b.lng},${b.lat},${encodeURIComponent(to.name)}&mode=${m}&coordinate=gaode&callnative=1`;
    }
    case "naver":
      return undefined;
    default: {
      const m = mode === "walk" ? "walking" : mode === "transit" ? "transit" : "driving";
      const dest = to.placeId ? `&destination_place_id=${encodeURIComponent(to.placeId)}` : "";
      return `https://www.google.com/maps/dir/?api=1&origin=${from.location.lat},${from.location.lng}&destination=${to.location.lat},${to.location.lng}${dest}&travelmode=${m}`;
    }
  }
}
