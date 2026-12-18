import { afterEach, describe, expect, it, vi } from "vitest";
import { DISMISS_KEY, INSTALLED_KEY, SNOOZE_MS, installMode, nudgeAllowed, snoozeNudges } from "@/lib/pwa/install";

function fakeBrowser(ua: string, opts: { standalone?: boolean; touch?: number } = {}) {
  const store = new Map<string, string>();
  vi.stubGlobal("window", { matchMedia: () => ({ matches: Boolean(opts.standalone) }), addEventListener: () => undefined });
  vi.stubGlobal("navigator", { userAgent: ua, maxTouchPoints: opts.touch ?? 0 });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  return store;
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.1 Safari/605.1.15";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";

afterEach(() => vi.unstubAllGlobals());

describe("install mode", () => {
  it("shows Share steps on iPhone and iPad", () => {
    fakeBrowser(IPHONE);
    expect(installMode()).toBe("ios");
    fakeBrowser(IPAD, { touch: 5 });
    expect(installMode()).toBe("ios");
  });

  it("shows browser-menu steps on phones with no install dialog", () => {
    fakeBrowser(ANDROID_FIREFOX);
    expect(installMode()).toBe("menu");
  });

  it("asks nothing on a desktop without the install dialog", () => {
    fakeBrowser(DESKTOP);
    expect(installMode()).toBe("none");
  });

  it("never asks once installed", () => {
    fakeBrowser(IPHONE, { standalone: true });
    expect(installMode()).toBe("none");
    fakeBrowser(IPHONE).set(INSTALLED_KEY, "1");
    expect(installMode()).toBe("none");
  });
});

describe("30-day snooze", () => {
  it("hides nudges for 30 days after a dismiss", () => {
    const store = fakeBrowser(IPHONE);
    expect(nudgeAllowed()).toBe(true);
    const now = 1_800_000_000_000;
    snoozeNudges(now);
    expect(store.get(DISMISS_KEY)).toBe(String(now));
    expect(nudgeAllowed(now + SNOOZE_MS - 1)).toBe(false);
    expect(nudgeAllowed(now + SNOOZE_MS + 1)).toBe(true);
  });
});
