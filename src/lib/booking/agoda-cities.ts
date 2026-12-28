import { fold } from "@/lib/plan-notes";

/**
 * Agoda's number for a city, by country. Agoda's search ignores free text, so a
 * link without this number opens its home page. The numbers come from public lists
 * that agree where they overlap; use Agoda's own Hotel Data File once the
 * affiliate programme is approved.
 */
const AGODA_CITY_IDS: Record<string, Record<string, number>> = {
  AE: { "abu dhabi": 10182, dubai: 2994 },
  AT: { vienna: 16582 },
  AU: { cairns: 13550, "gold coast": 16611, melbourne: 10372, sydney: 14370 },
  BE: { brussels: 15904 },
  CA: { toronto: 4495 },
  CH: { zurich: 16462 },
  CN: { beijing: 1569, kunming: 5445, lijiang: 79756, nanjing: 7875, shanghai: 3987, wuhan: 5818 },
  CZ: { prague: 15977 },
  DE: { berlin: 2366, frankfurt: 15847, hamburg: 7169, munich: 16017 },
  DK: { copenhagen: 16480 },
  EG: { cairo: 7923 },
  ES: { barcelona: 2002, madrid: 5531, seville: 16577 },
  FI: { helsinki: 11154 },
  FR: { lyon: 11361, nice: 5277, paris: 15470, strasbourg: 7254 },
  GB: { edinburgh: 18924, london: 233, manchester: 12349 },
  GR: { athens: 16571 },
  HK: { "hong kong": 16808 },
  HU: { budapest: 10647 },
  ID: { bali: 17193, batam: 19392, denpasar: 17193, jakarta: 8691, ubud: 17193, yogyakarta: 14018 },
  IE: { dublin: 1131 },
  IN: { mumbai: 16850 },
  IT: { florence: 16573, milan: 16585, rome: 16594, venice: 17164 },
  JP: { kanazawa: 18826, kyoto: 1784, nagoya: 13740, osaka: 9590, tokyo: 5085 },
  KR: { busan: 9394, jeju: 16901, seoul: 14690 },
  LA: { pakse: 21265 },
  MY: { "george town": 16087, "kuala lumpur": 14524, langkawi: 16928, penang: 16087 },
  NO: { oslo: 12746 },
  PH: { manila: 1622 },
  PL: { krakow: 15790, warsaw: 16587 },
  PT: { lisbon: 16364, porto: 8738 },
  QA: { doha: 4472 },
  SA: { jeddah: 9777 },
  SE: { stockholm: 1618 },
  SG: { singapore: 4064 },
  TH: { bangkok: 9395, "chiang mai": 7401, pattaya: 8584, phuket: 16056 },
  TR: { antalya: 7493, istanbul: 14932, izmir: 13183 },
  TW: { taipei: 4951 },
  US: { chicago: 13899, "los angeles": 12772, "new york": 318, "san francisco": 13801 },
  VN: { "da nang": 16440, hanoi: 2758, "ho chi minh city": 13170 },
};

/** Agoda's city pages here need a state or province Jom doesn't know ("new-york-ny-us"). */
const NEEDS_STATE = new Set(["US", "CA"]);

/**
 * The Agoda page that lists a city's hotels: its search when Jom knows the
 * number, else its city page ("hoi-an-vn"). Null when neither can be named.
 */
export function agodaCityUrl(city: string, country: string): URL | null {
  const cc = country.toUpperCase();
  const name = fold(city).replace(/\s+(city|shi)$/, "");
  const id = AGODA_CITY_IDS[cc]?.[fold(city)] ?? AGODA_CITY_IDS[cc]?.[name];
  if (id) {
    const u = new URL("https://www.agoda.com/search");
    u.searchParams.set("city", String(id));
    return u;
  }
  const slug = fold(city).replace(/ /g, "-");
  if (!/^[a-z][a-z0-9-]*$/.test(slug) || NEEDS_STATE.has(cc)) return null;
  return new URL(`https://www.agoda.com/city/${slug}-${cc.toLowerCase()}.html`);
}
