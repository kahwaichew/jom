/**
 * Where to send someone after sign-in. Only same-site relative paths are
 * allowed, so a crafted link cannot bounce users to another site.
 */
export function safeNext(value: unknown, fallback = "/trips"): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
    ? value
    : fallback;
}

/** The landing page doubles as the sign-in page (Chew's call, Dec 12). */
export function signInUrl(next = "/trips", error?: string): string {
  const q = new URLSearchParams();
  if (next !== "/trips") q.set("next", next);
  if (error) q.set("error", error);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}

/** Privacy and terms must be readable signed out (Google OAuth branding needs them). */
const LEGAL_PAGES = new Set(["/privacy", "/terms"]);

/** The service worker caches the offline page while installing, signed in or not. */
const APP_SHELL_PAGES = new Set(["/offline"]);

/** A plan its owner made public (ADR 0032). Only the page itself: nothing under it. */
const PUBLIC_PLAN = /^\/p\/[\w-]+$/;

/** Pages anyone can open. Every other page needs a signed-in account (ADR 0010). */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/auth/") || LEGAL_PAGES.has(pathname) || APP_SHELL_PAGES.has(pathname) || PUBLIC_PLAN.test(pathname);
}
