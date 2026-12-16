import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const { safeNext, isPublicPath, signInUrl } = await import("@/lib/auth/next-path");
const { isOAuthProvider } = await import("@/lib/auth/methods");
const { viewerFromClaims } = await import("@/lib/session/user");

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/trips/new?x=1")).toBe("/trips/new?x=1");
  });
  it.each(["//evil.com", "/\\evil.com", "https://evil.com", "", null, 42])("rejects %s", (v) => {
    expect(safeNext(v)).toBe("/trips");
  });
});

describe("isPublicPath", () => {
  it("only lets the landing page and auth callbacks through", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/privacy")).toBe(true);
    expect(isPublicPath("/terms")).toBe(true);
    expect(isPublicPath("/privacy/x")).toBe(false);
    expect(isPublicPath("/trips")).toBe(false);
    expect(isPublicPath("/sign-in")).toBe(false);
  });
});

describe("signInUrl", () => {
  it("points at the landing page and keeps where to go next", () => {
    expect(signInUrl()).toBe("/");
    expect(signInUrl("/trips/new")).toBe("/?next=%2Ftrips%2Fnew");
    expect(signInUrl("/me", "cancelled")).toBe("/?next=%2Fme&error=cancelled");
  });
});

describe("isOAuthProvider", () => {
  it("accepts only configured providers", () => {
    expect(isOAuthProvider("google")).toBe(true);
    expect(isOAuthProvider("github")).toBe(false);
    expect(isOAuthProvider(undefined)).toBe(false);
  });
});

describe("viewerFromClaims", () => {
  it("reads a Google account", () => {
    const v = viewerFromClaims({
      sub: "u1",
      email: "a@example.com",
      user_metadata: { full_name: "Ana", avatar_url: "https://x/y.png" },
      app_metadata: { provider: "google" },
    });
    expect(v).toEqual({ id: "u1", email: "a@example.com", name: "Ana", avatarUrl: "https://x/y.png", provider: "google" });
  });
  it("treats anonymous tokens as signed out", () => {
    expect(viewerFromClaims({ sub: "u2", is_anonymous: true })).toBeNull();
    expect(viewerFromClaims(null)).toBeNull();
  });
});
