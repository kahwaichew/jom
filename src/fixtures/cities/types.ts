import type { Place } from "@/lib/domain/schemas";

type Row = [
  id: string,
  name: string,
  localName: string | undefined,
  category: Place["category"],
  lat: number,
  lng: number,
  area: string,
  rating: number,
  priceLevel: number,
  durationMin: number,
  opens: string,
  closes: string,
  tags: string[],
  ticketQuery?: string,
];

/** Compact row format keeps the fixture files readable. */
export function rows(prefix: string, data: Row[]): Place[] {
  return data.map(([id, name, localName, category, lat, lng, area, rating, priceLevel, durationMin, opens, closes, tags, ticketQuery]) => ({
    provider: "curated" as const,
    providerPlaceId: `${prefix}_${id}`,
    name,
    localName,
    category,
    location: { lat, lng },
    area,
    rating,
    reviewCount: undefined,
    priceLevel,
    durationMin,
    opens,
    closes,
    tags,
    ticketQuery,
  }));
}
