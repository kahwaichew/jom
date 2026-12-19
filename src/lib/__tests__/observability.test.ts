import type { ErrorEvent } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropQuery } from "@/components/analytics/PageAnalytics";
import { reportError } from "@/lib/observability/report";
import { IGNORED_ERRORS, baseSentryOptions, scrubEvent } from "@/lib/observability/sentry-options";

describe("Sentry settings", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("stays off without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    expect(baseSentryOptions()).toMatchObject({ enabled: false, dsn: undefined, sendDefaultPii: false });
  });

  it("turns on with a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", " https://k@o1.ingest.sentry.io/2 ");
    expect(baseSentryOptions()).toMatchObject({ enabled: true, dsn: "https://k@o1.ingest.sentry.io/2" });
  });

  it("drops console breadcrumbs, which can hold plan text", () => {
    const { beforeBreadcrumb } = baseSentryOptions();
    expect(beforeBreadcrumb({ category: "console" })).toBeNull();
    expect(beforeBreadcrumb({ category: "navigation" })).toEqual({ category: "navigation" });
  });
});

describe("ignored browser network errors", () => {
  const ignored = (m: string) => IGNORED_ERRORS.some((r) => r.test(m));

  it("drops dropped-connection fetch errors from every browser (Sentry, Dec 19)", () => {
    for (const m of ["TypeError: network error", "network error", "TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
      expect(ignored(m)).toBe(true);
    }
    expect(baseSentryOptions().ignoreErrors).toBe(IGNORED_ERRORS);
  });

  it("keeps real errors, including ones that mention the network", () => {
    for (const m of ["TypeError: Cannot read properties of undefined", "Error: network error while saving trip", "AnthropicError: Connection error."]) {
      expect(ignored(m)).toBe(false);
    }
  });
});

describe("scrubEvent", () => {
  it("removes who the person is and what they sent", () => {
    const event = {
      type: undefined,
      user: { id: "u1", email: "a@b.co", ip_address: "1.2.3.4" },
      request: {
        url: "https://jom.global/auth/callback?code=secret#x",
        query_string: "code=secret",
        cookies: { "sb-access-token": "t" },
        data: { caption: "my trip" },
        headers: { "User-Agent": "Safari", Cookie: "sb=t", "x-forwarded-for": "1.2.3.4", referer: "https://jom.global/trips" },
      },
      contexts: { nextjs: { request_path: "/auth/callback?code=secret" } },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.user).toEqual({ id: "u1" });
    expect(out.request).toEqual({ url: "https://jom.global/auth/callback", query_string: undefined, headers: { "User-Agent": "Safari", referer: "https://jom.global/trips" } });
    expect(out.contexts?.nextjs).toEqual({ request_path: "/auth/callback" });
  });
});

describe("reportError", () => {
  it("is a quiet no-op when Sentry is off", () => {
    expect(() => reportError(new Error("x"), { area: "test", ids: { tripId: "t1", editId: undefined } })).not.toThrow();
  });
});

describe("analytics dropQuery", () => {
  it("drops query strings and hashes from page views", () => {
    expect(dropQuery({ type: "pageview", url: "https://jom.global/?next=%2Ftrips%2F1#top" })).toEqual({ type: "pageview", url: "https://jom.global/" });
    expect(dropQuery({ type: "pageview", url: "https://jom.global/trips/[id]" })).toEqual({ type: "pageview", url: "https://jom.global/trips/[id]" });
  });
});
