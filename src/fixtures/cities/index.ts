import { shanghai } from "./shanghai";
import { tokyo } from "./tokyo";
import { seoul } from "./seoul";

export const CURATED_CITIES = [shanghai, tokyo, seoul];
export type CuratedCityData = (typeof CURATED_CITIES)[number];

export function findCuratedCity(city: string): CuratedCityData | undefined {
  const q = city.trim().toLowerCase();
  return CURATED_CITIES.find((c) => c.aliases.includes(q) || c.city.toLowerCase() === q);
}
