import type { LatLng } from "@/lib/domain/schemas";
import { addDays } from "@/lib/planner/time";
import { agodaCityUrl } from "./agoda-cities";

export type HotelPartner = "tripcom" | "booking" | "agoda";
export type BookingLink = { partner: HotelPartner | "klook"; label: string; url: string; /** Opens the whole city, not the area. */ wholeCity?: boolean };

export type AffiliateIds = Partial<{
  BOOKING_AFFILIATE_ID: string;
  TRIPCOM_ALLIANCE_ID: string;
  TRIPCOM_SID: string;
  AGODA_CID: string;
  KLOOK_AFFILIATE_ID: string;
}>;

/** Partner order per destination. Trip.com first for China (licensed hotels for foreign guests). */
const HOTEL_PARTNERS: Record<string, HotelPartner[]> = {
  CN: ["tripcom", "booking"],
  JP: ["booking", "agoda"],
  KR: ["agoda", "booking"],
  TH: ["agoda", "booking"],
  MY: ["agoda", "booking"],
  SG: ["agoda", "booking"],
  VN: ["agoda", "booking"],
  ID: ["agoda", "booking"],
};

export function hotelPartnersFor(country: string): HotelPartner[] {
  return HOTEL_PARTNERS[country.toUpperCase()] ?? ["booking", "agoda"];
}

/**
 * The place a stay is named after, as a hotel site would list it: "Shinjuku
 * Station area" -> "Shinjuku Station". With the extra words Booking.com finds
 * no such place and searches the whole city.
 */
export function searchName(area: string): string {
  const name = area
    .replace(/\s*[([（].*$/, "")
    .split(/\s*\/\s*|\s+or\s+/i)[0]
    .replace(/^(?:the\s+)?(?:area\s+)?(?:near|around)\s+/i, "")
    .replace(/(?<!\bbay)\s+(?:area|neighbou?rhood|surroundings|vicinity)$/i, "")
    .trim();
  return name || area;
}

type HotelSearch = {
  country: string;
  city: string;
  area: string;
  /** The traveller's own hotel: its name is searched as written. */
  booked?: boolean;
  /** The middle of the area on the map. */
  center: LatLng;
  checkIn: string; // YYYY-MM-DD
  nights: number;
  adults: number;
  /** Under 2 years old. */
  infants?: number;
};

/** Two adults to a room, so a group isn't searched for as one huge room. Partners let the traveller change it. */
const roomsFor = (adults: number) => Math.max(1, Math.ceil(adults / 2));

/**
 * Deep links that open each partner's search with the place, dates and guests
 * filled in. Booking.com searches around the area; Agoda takes only a city.
 * Parameter names follow each partner's public search URLs; confirm against the
 * affiliate docs when each programme is approved.
 */
export function hotelLinks(s: HotelSearch, ids: AffiliateIds = {}): BookingLink[] {
  const checkOut = addDays(s.checkIn, Math.max(1, s.nights));
  const place = s.booked ? s.area : searchName(s.area);
  const q = place.toLowerCase().endsWith(s.city.toLowerCase()) ? place : `${place}, ${s.city}`;
  const rooms = String(roomsFor(s.adults));
  const infants = s.infants ?? 0;
  return hotelPartnersFor(s.country).flatMap((partner): BookingLink[] => {
    switch (partner) {
      case "booking": {
        const u = new URL("https://www.booking.com/searchresults.html");
        u.searchParams.set("ss", q);
        // Booking.com goes by the text when it knows the place. The coordinates are a hint for when it doesn't.
        u.searchParams.set("dest_type", "latlong");
        u.searchParams.set("latitude", s.center.lat.toFixed(6));
        u.searchParams.set("longitude", s.center.lng.toFixed(6));
        u.searchParams.set("checkin", s.checkIn);
        u.searchParams.set("checkout", checkOut);
        u.searchParams.set("group_adults", String(s.adults));
        u.searchParams.set("group_children", String(infants));
        for (let i = 0; i < infants; i++) u.searchParams.append("age", "1");
        u.searchParams.set("no_rooms", rooms);
        if (ids.BOOKING_AFFILIATE_ID) u.searchParams.set("aid", ids.BOOKING_AFFILIATE_ID);
        return [{ partner, label: "Booking.com", url: u.toString() }];
      }
      case "tripcom": {
        const u = new URL("https://www.trip.com/hotels/list");
        u.searchParams.set("keyword", q);
        u.searchParams.set("checkIn", s.checkIn.replaceAll("-", "/"));
        u.searchParams.set("checkOut", checkOut.replaceAll("-", "/"));
        u.searchParams.set("adult", String(s.adults));
        u.searchParams.set("children", String(infants));
        if (ids.TRIPCOM_ALLIANCE_ID) u.searchParams.set("Allianceid", ids.TRIPCOM_ALLIANCE_ID);
        if (ids.TRIPCOM_SID) u.searchParams.set("SID", ids.TRIPCOM_SID);
        return [{ partner, label: "Trip.com", url: u.toString() }];
      }
      case "agoda": {
        const u = agodaCityUrl(s.city, s.country);
        if (!u) return [];
        u.searchParams.set("checkIn", s.checkIn);
        u.searchParams.set("los", String(Math.max(1, s.nights)));
        u.searchParams.set("rooms", rooms);
        u.searchParams.set("adults", String(s.adults));
        u.searchParams.set("children", String(infants));
        if (infants > 0) u.searchParams.set("childAges", Array(infants).fill("1").join(","));
        if (ids.AGODA_CID) u.searchParams.set("cid", ids.AGODA_CID);
        return [{ partner, label: "Agoda", url: u.toString(), wholeCity: true }];
      }
    }
  });
}

/** Ticket search on Klook for a stop that needs one. */
export function ticketLink(query: string, ids: AffiliateIds = {}): BookingLink {
  const u = new URL("https://www.klook.com/en-US/search/result/");
  u.searchParams.set("query", query);
  if (ids.KLOOK_AFFILIATE_ID) u.searchParams.set("aid", ids.KLOOK_AFFILIATE_ID);
  return { partner: "klook", label: "Tickets on Klook", url: u.toString() };
}
