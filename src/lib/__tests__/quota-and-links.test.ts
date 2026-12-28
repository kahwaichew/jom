import { describe, expect, it } from "vitest";
import { hotelLinks, ticketLink } from "@/lib/booking/links";
import { confirmCopy, MemoryQuotaStore, QuotaExceededError } from "@/lib/quota/quota";

describe("quota", () => {
  it("reserves, blocks at the limit and refunds on failure", async () => {
    const q = new MemoryQuotaStore();
    for (const ref of ["a", "b", "c"]) await q.reserve("u1", "generate_plan", ref);
    await expect(q.reserve("u1", "generate_plan", "d")).rejects.toBeInstanceOf(QuotaExceededError);
    await q.refund("u1", "c");
    await expect(q.reserve("u1", "generate_plan", "d")).resolves.toBeUndefined();
  });

  it("writes the confirm sheet text with the count", async () => {
    const q = new MemoryQuotaStore();
    const copy = confirmCopy("generate_plan", await q.snapshot("u1"));
    expect(copy.allowed).toBe(true);
    expect(copy.detail).toBe("Uses 1 of your 3 free plans this month (2 left after this).");
  });
});

describe("booking links", () => {
  it("puts Trip.com first for China and fills dates and guests", () => {
    const links = hotelLinks({ country: "CN", city: "Shanghai", area: "People's Square", center: { lat: 31.2304, lng: 121.4737 }, checkIn: "2027-03-14", nights: 4, adults: 3 });
    expect(links[0].partner).toBe("tripcom");
    const u = new URL(links[1].url);
    expect(u.hostname).toBe("www.booking.com");
    expect(u.searchParams.get("checkout")).toBe("2027-03-18");
    expect(u.searchParams.get("group_adults")).toBe("3");
  });

  const tokyo = { country: "JP", city: "Tokyo", area: "Shinjuku Station area", center: { lat: 35.6896, lng: 139.7006 }, checkIn: "2027-12-04", nights: 9, adults: 8 };
  const link = (s: Parameters<typeof hotelLinks>[0], partner: string) => {
    const found = hotelLinks(s).find((l) => l.partner === partner);
    return found ? new URL(found.url) : null;
  };

  it("points Booking.com at the area on the map, with two adults to a room", () => {
    const q = link(tokyo, "booking")!.searchParams;
    expect(q.get("dest_type")).toBe("latlong");
    expect(q.get("latitude")).toBe("35.689600");
    expect(q.get("longitude")).toBe("139.700600");
    expect(q.get("checkout")).toBe("2027-12-13");
    expect(q.get("no_rooms")).toBe("4");
  });

  it("opens Agoda on the city by its number, with dates and guests", () => {
    const u = link(tokyo, "agoda")!;
    expect(u.pathname).toBe("/search");
    expect(Object.fromEntries(u.searchParams)).toEqual({ city: "5085", checkIn: "2027-12-04", los: "9", rooms: "4", adults: "8", children: "0" });
    expect(link({ ...tokyo, city: "New York City", country: "US" }, "agoda")!.searchParams.get("city")).toBe("318");
  });

  it("uses Agoda's city page for a city without a number, and no link when it can't name one", () => {
    expect(link({ ...tokyo, city: "Hội An", country: "VN" }, "agoda")!.pathname).toBe("/city/hoi-an-vn.html");
    expect(link({ ...tokyo, city: "Portland", country: "US" }, "agoda")).toBeNull();
    expect(link({ ...tokyo, city: "東京" }, "agoda")).toBeNull();
    expect(link({ ...tokyo, city: "Portland", country: "US" }, "booking")).not.toBeNull();
  });

  it("gives an age for each infant", () => {
    const s = { ...tokyo, adults: 2, infants: 2 };
    expect(link(s, "booking")!.searchParams.getAll("age")).toEqual(["1", "1"]);
    expect(link(s, "agoda")!.searchParams.get("childAges")).toBe("1,1");
  });

  it("adds affiliate ids only when configured", () => {
    expect(new URL(ticketLink("Shibuya Sky").url).searchParams.has("aid")).toBe(false);
    expect(new URL(ticketLink("Shibuya Sky", { KLOOK_AFFILIATE_ID: "123" }).url).searchParams.get("aid")).toBe("123");
  });
});
