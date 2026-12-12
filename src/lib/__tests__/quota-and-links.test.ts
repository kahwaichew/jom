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
    const links = hotelLinks({ country: "CN", city: "Shanghai", area: "People's Square", checkIn: "2027-03-14", nights: 4, adults: 3 });
    expect(links[0].partner).toBe("tripcom");
    const u = new URL(links[1].url);
    expect(u.hostname).toBe("www.booking.com");
    expect(u.searchParams.get("checkout")).toBe("2027-03-18");
    expect(u.searchParams.get("group_adults")).toBe("3");
  });

  it("adds affiliate ids only when configured", () => {
    expect(new URL(ticketLink("Shibuya Sky").url).searchParams.has("aid")).toBe(false);
    expect(new URL(ticketLink("Shibuya Sky", { KLOOK_AFFILIATE_ID: "123" }).url).searchParams.get("aid")).toBe("123");
  });
});
