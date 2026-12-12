import { addDays } from "@/lib/planner/time";

export type HotelPartner = "tripcom" | "booking" | "agoda";
export type BookingLink = { partner: HotelPartner | "klook"; label: string; url: string };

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

type HotelSearch = {
  country: string;
  city: string;
  area: string;
  checkIn: string; // YYYY-MM-DD
  nights: number;
  adults: number;
  children?: number;
};

/**
 * Deep links that open each partner's search with the area, dates and guests
 * filled in, so the traveller lands on the right page in one tap.
 * Parameter names follow each partner's public search URLs; confirm against the
 * affiliate docs when each programme is approved.
 */
export function hotelLinks(s: HotelSearch, ids: AffiliateIds = {}): BookingLink[] {
  const checkOut = addDays(s.checkIn, Math.max(1, s.nights));
  const q = `${s.area}, ${s.city}`;
  return hotelPartnersFor(s.country).map((partner) => {
    switch (partner) {
      case "booking": {
        const u = new URL("https://www.booking.com/searchresults.html");
        u.searchParams.set("ss", q);
        u.searchParams.set("checkin", s.checkIn);
        u.searchParams.set("checkout", checkOut);
        u.searchParams.set("group_adults", String(s.adults));
        u.searchParams.set("group_children", String(s.children ?? 0));
        u.searchParams.set("no_rooms", "1");
        if (ids.BOOKING_AFFILIATE_ID) u.searchParams.set("aid", ids.BOOKING_AFFILIATE_ID);
        return { partner, label: "Booking.com", url: u.toString() };
      }
      case "tripcom": {
        const u = new URL("https://www.trip.com/hotels/list");
        u.searchParams.set("keyword", q);
        u.searchParams.set("checkIn", s.checkIn.replaceAll("-", "/"));
        u.searchParams.set("checkOut", checkOut.replaceAll("-", "/"));
        u.searchParams.set("adult", String(s.adults));
        u.searchParams.set("children", String(s.children ?? 0));
        if (ids.TRIPCOM_ALLIANCE_ID) u.searchParams.set("Allianceid", ids.TRIPCOM_ALLIANCE_ID);
        if (ids.TRIPCOM_SID) u.searchParams.set("SID", ids.TRIPCOM_SID);
        return { partner, label: "Trip.com", url: u.toString() };
      }
      case "agoda": {
        const u = new URL("https://www.agoda.com/search");
        u.searchParams.set("textToSearch", q);
        u.searchParams.set("checkIn", s.checkIn);
        u.searchParams.set("los", String(Math.max(1, s.nights)));
        u.searchParams.set("adults", String(s.adults));
        u.searchParams.set("children", String(s.children ?? 0));
        u.searchParams.set("rooms", "1");
        if (ids.AGODA_CID) u.searchParams.set("cid", ids.AGODA_CID);
        return { partner, label: "Agoda", url: u.toString() };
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
