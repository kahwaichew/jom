import "server-only";
import { COUNTRIES } from "@/components/form/options";
import { CURATED_CITIES } from "@/fixtures/cities";

const PLACES_URL = "https://places.googleapis.com/v1";

/** One suggestion in the "Where to?" search: a city or a region such as Sabah or Bali. */
export type DestinationSuggestion = {
  /** Google place id, or "sample:<city>" for Jom's starter lists. */
  id: string;
  name: string;
  /** "Vietnam", "Malaysia": shown under the name. */
  detail: string;
};

export type Destination = { city: string; country: string; label: string };

type Env = Partial<Record<string, string | undefined>>;

/**
 * Suggestions for what the traveller typed: Google Places Autocomplete (New),
 * cities and regions only, in English. One session token per search keeps the
 * suggestions free when followed by `resolveDestination`. Without a key, Jom's
 * starter cities that match.
 */
export async function suggestDestinations(
  query: string,
  sessionToken: string,
  env: Env = process.env,
): Promise<DestinationSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  if (!env.GOOGLE_MAPS_API_KEY) {
    return CURATED_CITIES.filter((c) =>
      c.city.toLowerCase().includes(q.toLowerCase()),
    ).map((c) => ({
      id: `sample:${c.city}`,
      name: c.city,
      detail: COUNTRIES.find((x) => x.code === c.country)?.name ?? c.country,
    }));
  }
  const res = await fetch(`${PLACES_URL}/places:autocomplete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY,
    },
    body: JSON.stringify({
      input: q,
      includedPrimaryTypes: ["(regions)"],
      languageCode: "en",
      sessionToken,
    }),
  });
  if (!res.ok) throw new Error(`Place search failed (${res.status}).`);
  const json = (await res.json()) as {
    suggestions?: {
      placePrediction?: {
        placeId: string;
        types?: string[];
        structuredFormat?: {
          mainText?: { text: string };
          secondaryText?: { text: string };
        };
      };
    }[];
  };
  return (
    (json.suggestions ?? [])
      .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
      // A whole country or a postcode is too broad or too narrow to plan.
      .filter(
        (p) => !p.types?.some((t) => t === "country" || t === "postal_code"),
      )
      .slice(0, 6)
      .map((p) => ({
        id: p.placeId,
        name: p.structuredFormat?.mainText?.text ?? "",
        detail: p.structuredFormat?.secondaryText?.text ?? "",
      }))
      .filter((p) => p.name)
  );
}

/** The chosen suggestion's name and country code (Place Details Essentials: name and address parts only). */
export async function resolveDestination(
  id: string,
  sessionToken: string,
  env: Env = process.env,
): Promise<Destination | null> {
  if (id.startsWith("sample:")) {
    const c = CURATED_CITIES.find((x) => x.city === id.slice("sample:".length));
    return c ? { city: c.city, country: c.country, label: c.city } : null;
  }
  if (!env.GOOGLE_MAPS_API_KEY) return null;
  const url = `${PLACES_URL}/places/${encodeURIComponent(id)}?languageCode=en&sessionToken=${encodeURIComponent(sessionToken)}`;
  const res = await fetch(url, {
    headers: {
      "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY,
      "X-Goog-FieldMask": "displayName,addressComponents,formattedAddress",
    },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    displayName?: { text: string };
    formattedAddress?: string;
    addressComponents?: { shortText: string; types: string[] }[];
  };
  const country = json.addressComponents?.find((a) =>
    a.types.includes("country"),
  )?.shortText;
  const city = json.displayName?.text;
  if (!country || country.length !== 2 || !city) return null;
  return {
    city,
    country: country.toUpperCase(),
    label: json.formattedAddress ?? city,
  };
}
