/**
 * Browser-side helpers for the service worker in public/sw.js (ADR 0016).
 * Every function is a no-op where service workers or the Cache API are missing.
 */

/** Must match PAGES in public/sw.js. */
export const PAGES_CACHE = "jom-pages-v2";

/** Remove every saved trip page from this device (sign-out, account deletion). */
export async function clearOfflineCopies(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  await caches.delete(PAGES_CACHE).catch(() => undefined);
}

/** Ask the service worker to keep a copy of these pages for offline use. */
export async function warmOfflineCopies(paths: string[]): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || paths.length === 0) return;
  const reg = await navigator.serviceWorker.getRegistration();
  reg?.active?.postMessage({ type: "warm", paths });
}

export type OfflineTrip = { path: string; title: string; savedAt: number | null };

/** Trip plans that have a saved copy on this device, newest first. */
export async function listOfflineTrips(): Promise<OfflineTrip[]> {
  if (typeof window === "undefined" || !("caches" in window)) return [];
  const cache = await caches.open(PAGES_CACHE);
  const out: OfflineTrip[] = [];
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (!/^\/trips\/[\w-]+$/.test(path)) continue;
    const res = await cache.match(req);
    if (!res) continue;
    out.push({ path, title: pageTitle(await res.text()), savedAt: Number(res.headers.get("x-jom-cached-at")) || null });
  }
  return out.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

/** The trip's name from a saved plan page: its first heading, else the document title. */
export function pageTitle(html: string): string {
  const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]?.replace(/<[^>]*>/g, "");
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.replace(/\s*·\s*Jom$/, "");
  for (const raw of [heading, title]) {
    const text = decode(raw?.replace(/<!-- -->/g, "").trim() ?? "");
    if (text && text !== "Jom") return text;
  }
  return "Trip plan";
}

function decode(s: string): string {
  return s
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
