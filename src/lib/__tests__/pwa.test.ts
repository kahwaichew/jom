import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { pageTitle, PAGES_CACHE } from "@/lib/pwa/client";
import { appleStartupImages } from "@/lib/pwa/splash";
import { isPublicPath } from "@/lib/auth/next-path";

type SwApi = { classify: (path: string, mode: string) => string; isSavedPage: (path: string) => boolean; PAGES: string };

/** Loads public/sw.js in a bare context and returns what it exposes for tests. */
function loadServiceWorker(): SwApi {
  const self: Record<string, unknown> = { addEventListener: () => undefined, location: { origin: "https://jom.test" } };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches: {}, URL, Headers, Response });
  return self.__jom as SwApi;
}

describe("service worker routes", () => {
  const sw = loadServiceWorker();

  it("never touches sign-in callbacks or APIs", () => {
    expect(sw.classify("/auth/callback", "navigate")).toBe("bypass");
    expect(sw.classify("/auth/confirm", "navigate")).toBe("bypass");
    expect(sw.classify("/api/anything", "navigate")).toBe("bypass");
    expect(sw.classify("/sw.js", "no-cors")).toBe("bypass");
  });

  it("keeps trip plans and saved places for offline use", () => {
    for (const p of ["/trips", "/saved", "/trips/abc-123", "/trips/abc-123/stay", "/trips/abc-123/map"]) {
      expect(sw.classify(p, "navigate")).toBe("page");
    }
  });

  it("does not keep forms, account or unknown pages", () => {
    expect(sw.classify("/trips/new", "navigate")).toBe("network");
    expect(sw.classify("/me", "navigate")).toBe("network");
    expect(sw.classify("/add", "navigate")).toBe("network");
    expect(sw.isSavedPage("/trips/abc/edit")).toBe(false);
  });

  it("treats the landing page specially so signing out wipes saved pages", () => {
    expect(sw.classify("/", "navigate")).toBe("landing");
  });

  it("caches build files and icons, but no other non-page requests", () => {
    expect(sw.classify("/_next/static/chunks/app.js", "no-cors")).toBe("static");
    expect(sw.classify("/icon-192.png", "no-cors")).toBe("static");
    expect(sw.classify("/splash/splash-1179x2556.png", "no-cors")).toBe("bypass");
    expect(sw.classify("/trips/abc", "cors")).toBe("bypass");
  });

  it("uses the same page cache name as the sign-out code", () => {
    expect(sw.PAGES).toBe(PAGES_CACHE);
  });
});

describe("offline page helpers", () => {
  it("names a saved plan by its heading", () => {
    const html = '<title>Jom</title><div hidden><h1 class="x">Kyoto <!-- -->&amp; Nara</h1></div>';
    expect(pageTitle(html)).toBe("Kyoto & Nara");
  });

  it("falls back to the document title, then a generic name", () => {
    expect(pageTitle("<title>Your trips · Jom</title>")).toBe("Your trips");
    expect(pageTitle("<title>Jom</title>")).toBe("Trip plan");
  });

  it("lets the offline page load signed out", () => {
    expect(isPublicPath("/offline")).toBe(true);
  });

  it("has a launch screen image for every listed iOS screen", () => {
    for (const img of appleStartupImages) {
      expect(() => readFileSync(`public${img.url}`)).not.toThrow();
      expect(img.media).toContain("orientation: portrait");
    }
  });
});
