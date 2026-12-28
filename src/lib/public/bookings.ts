import type { BookedStay, OtherBooking, Ticket } from "@/lib/domain/schemas";
import type { PublicTransport } from "./types";

/**
 * What travellers type for a booking can be anything: a hotel, a home address,
 * a booking code, a price, a friend's name. These rules publish only what is
 * recognisably a hotel, a city or a station, and cut the rest. When in doubt
 * they leave it out; the share page tells the owner what was left out.
 */

const LODGING =
  /\b(hotels?|hostels?|motels?|inn|resorts?|ryokan|aparthotel|riad|backpackers|khách sạn|hilton|marriott|hyatt|ibis|novotel|mercure|sofitel|pullman|sheraton|westin|ritz|radisson|wyndham|ramada|intercontinental|crowne plaza|four seasons|shangri-?la|fairmont|mandarin oriental|citadines|ascott|travelodge|moxy|doubletree|hampton by|aloft|conrad|kempinski|swiss[oô]tel|banyan tree)\b|酒店|宾馆|賓館|旅馆|旅館|饭店|飯店|ホテル|호텔/i;
/** Somebody's home, or a place described by what is around it. */
const HOME =
  /\b(airbnb|vrbo|couch ?surf\w*|home ?stays?|homes?|friends?|mum|mom|mother|dad|father|parents?|grandma|grandpa|grandmother|grandfather|grandparents?|aunt\w*|uncle|cousins?|brother|sister|in-laws?|relatives?)\b|民宿|朋友|家里/i;
const BESIDE = /\b(near|next to|opposite|behind|beside|close to)\b/i;
const STREET = /\b(street|road|rd|avenue|ave|lane|drive|boulevard|blvd|crescent|jalan|jln|lorong|soi|đường|via|rue|calle|strasse|straße|block|blk|unit|apt|apartments?|flat|condo\w*|villas?|house)\b|\bst\.? ?\d|[路街巷弄号號]|丁目|번길/i;
const STATION = /\b(airport|station|terminal|port|pier|ferry|harbou?r|railway|stesen|bus)\b|机场|機場|站|空港|駅|역/i;

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
/** From here on it is about the booking, not the place. */
const CUT = new RegExp(
  [
    "#",
    "\\b(?:room|rm|conf(?:irmation|\\.)?|book(?:ing|ed)|ref(?:erence|\\.)?|reservation|pnr|pin|under|for|seats?|gate|flight|check[ -]?(?:in|out)|tel|phone)\\b",
    "[$€£¥₫฿₩]|\\b(?:usd|sgd|myr|rm|eur|gbp|jpy|vnd|thb|cny|rmb|aud)\\s?\\d|\\d\\s?(?:usd|sgd|myr|eur|gbp|jpy|vnd|thb|cny|rmb|aud|k)\\b",
    `\\d{1,2}(?:st|nd|rd|th)?\\s?${MONTH}\\b|\\b${MONTH}\\s\\d|\\d{1,4}\\s?[-/.–]\\s?\\d{1,2}|\\b20[2-9]\\d\\b`,
    "\\+?\\d[\\d ]{6,}|https?:|www\\.|\\S+@\\S+",
  ].join("|"),
  "i",
);
/** Codes such as AK642 or X9KQ2P. KLIA2 is an airport. */
const isCode = (w: string) => /\d/.test(w) && ((/\p{L}/u.test(w) && ((w.match(/\d/g)?.length ?? 0) > 1 || w.length === 6 || /^\d/.test(w))) || /^\d{5,}$/.test(w));

const MAX = 60;
const parts = (text: string) => text.split(/[,;|\n·•()[\]（）【】，、:：]| [-–—] /).map((s) => s.trim()).filter(Boolean);
const tidy = (text: string) => {
  const at = text.search(CUT);
  const words = (at < 0 ? text : text.slice(0, at)).split(/\s+/).filter((w) => !isCode(w));
  return words.join(" ").replace(/[\s\-–—/.&]+$/, "").trim().slice(0, MAX);
};

/** The hotel's name alone, or null when it could be someone's home. */
export function publicHotel(typed: string, namesSomeone: (text: string) => boolean = () => false): string | null {
  const all = parts(typed);
  const at = all.findIndex((s) => LODGING.test(s));
  if (at < 0 || all.some((s) => HOME.test(s))) return null;
  // "12 Smith St, Hilton": an address first. An address after the hotel's name is only cut.
  if (all.slice(0, at).some((s) => /\d/.test(s) || STREET.test(s) || BESIDE.test(s))) return null;
  if (BESIDE.test(all[at]) || /^\d/.test(all[at])) return null;
  // "Hilton Road 12" is a street.
  if (STREET.test(all[at]) && /\d/.test(all[at])) return null;
  const name = tidy(all[at]);
  return LODGING.test(name) && !namesSomeone(name) ? name : null;
}

/** A city, airport or station from a ticket, or undefined. */
export function publicEnd(typed: string, namesSomeone: (text: string) => boolean = () => false): string | undefined {
  const [first = ""] = parts(typed);
  if (HOME.test(typed) || BESIDE.test(first) || /^\d/.test(first)) return undefined;
  const station = STATION.test(first);
  if (!station && (STREET.test(first) || /(^|\s)\d+(\s|$)/.test(first))) return undefined;
  if (station && STREET.test(first) && /\d/.test(first)) return undefined;
  const name = tidy(first);
  if (name.length < 2 || namesSomeone(name)) return undefined;
  const code = /\(([A-Z]{3})\)/.exec(typed)?.[1];
  return code ? `${name} (${code})` : name;
}

const DAY_MS = 86_400_000;

/** Flights, trains, buses, ferries and hired cars by trip day: route and time of day, never a date, company, code or price. */
export function publicTransport(
  { startDate, days, tickets, otherBookings }: { startDate: string; days: number; tickets: Ticket[]; otherBookings: OtherBooking[] },
  namesSomeone: (text: string) => boolean = () => false,
): PublicTransport[] {
  const dayOf = (at: string) => Math.round((Date.parse(`${at.slice(0, 10)}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY_MS) + 1;
  const during = (day: number | undefined) => day !== undefined && day >= 1 && day <= days;
  const time = (at: string) => at.slice(11, 16) || undefined;
  const end = (s: string) => publicEnd(s, namesSomeone);
  const rides = [
    ...tickets.map((t) => ({ mode: t.mode as PublicTransport["mode"], from: end(t.from), to: end(t.to), startAt: t.departAt, endAt: t.arriveAt ?? "" })),
    ...otherBookings.filter((b) => b.kind === "car_rental" && b.startAt).map((b) => ({ mode: "car" as const, from: end(b.from), to: end(b.to), startAt: b.startAt, endAt: b.endAt })),
  ];
  return rides
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .flatMap(({ mode, from, to, startAt, endAt }) => {
      const day = dayOf(startAt);
      const endDay = endAt ? dayOf(endAt) : undefined;
      // An overnight flight can leave the day before Day 1. Anything wholly outside the trip is another journey.
      if (!during(day) && !during(endDay)) return [];
      return [{ mode, day, ...(from && { from }), ...(to && { to }), ...(time(startAt) && { start: time(startAt) }), ...(endDay !== undefined && { endDay }), ...(time(endAt) && { end: time(endAt) }) }];
    });
}

/** Booked stays that stay private even when bookings are shared, for the owner's share page. */
export const privateStays = (stays: Pick<BookedStay, "name">[], namesSomeone?: (text: string) => boolean): string[] => [...new Set(stays.map((s) => s.name).filter((n) => !publicHotel(n, namesSomeone)))];
