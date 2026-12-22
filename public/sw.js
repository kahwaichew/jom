/*
 * Jom service worker (ADR 0016).
 *
 * - App shell: /_next/static files, fonts and icons are cached the first time
 *   they load (cache first; their names change with every build).
 * - Trip pages (/trips, /trips/<id>, its stay, map and budget tabs, /saved) are fetched
 *   from the network first. Each good copy is kept, so a plan someone has
 *   opened, or that the trip list warmed, still opens with no signal.
 * - Every other page goes to the network, with an offline page as the fallback.
 * - Sign-in never touches the cache: /auth/* is not intercepted at all, POSTs
 *   (server actions) pass straight through, and redirects are never stored.
 * - Signing out wipes the saved pages (the client clears them, and a signed-out
 *   landing page clears them here too), so the next person on the device sees nothing.
 *
 * Plain JS with no build step. Bump VERSION when this file's caching changes.
 */
const VERSION = "v2";
const SHELL = `jom-shell-${VERSION}`;
const STATIC = `jom-static-${VERSION}`;
const PAGES = `jom-pages-${VERSION}`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/jom-wordmark.svg"];
const MAX_STATIC = 300;
const MAX_PAGES = 60;
/** Warmed pages younger than this are not fetched again. */
const WARM_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const CACHED_AT = "x-jom-cached-at";

/**
 * How a same-origin GET is handled. Exposed for unit tests.
 * @returns {"bypass" | "static" | "page" | "landing" | "network"}
 */
function classify(pathname, mode) {
  if (pathname === "/sw.js" || pathname.startsWith("/auth/") || pathname.startsWith("/api/")) return "bypass";
  if (pathname.startsWith("/_next/static/") || /^\/(icon|apple-icon|splash)[\w-]*\.png$/.test(pathname) || pathname === "/jom-wordmark.svg") return "static";
  if (mode !== "navigate") return "bypass";
  if (pathname === "/") return "landing";
  if (isSavedPage(pathname)) return "page";
  return "network";
}

/** Pages whose last good copy is kept for offline use. */
function isSavedPage(pathname) {
  if (pathname === "/trips" || pathname === "/saved") return true;
  return pathname !== "/trips/new" && /^\/trips\/[\w-]+(\/(map|stay|budget))?$/.test(pathname);
}

self.__jom = { classify, isSavedPage, PAGES };

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("jom-") && ![SHELL, STATIC, PAGES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // React Server Component fetches from the client router: never cached.
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  switch (classify(url.pathname, request.mode)) {
    case "static":
      event.respondWith(cacheFirst(request));
      return;
    case "page":
      event.respondWith(networkFirstPage(request, url));
      return;
    case "landing":
      event.respondWith(landing(request));
      return;
    case "network":
      event.respondWith(fetch(request).catch(offlinePage));
      return;
    default:
      return;
  }
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "warm" && Array.isArray(data.paths)) event.waitUntil(warm(data.paths));
  if (data.type === "clear") event.waitUntil(caches.delete(PAGES));
});

/** The offline page and the build files it needs, so it renders and hydrates with no network. */
async function precache() {
  const shell = await caches.open(SHELL);
  await shell.addAll(PRECACHE);
  const html = await (await shell.match(OFFLINE_URL)).text();
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])];
  const statics = await caches.open(STATIC);
  await Promise.all(assets.map((a) => statics.add(a).catch(() => undefined)));
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") {
    const cache = await caches.open(STATIC);
    await cache.put(request, res.clone());
    trim(STATIC, MAX_STATIC);
  }
  return res;
}

async function networkFirstPage(request, url) {
  try {
    const res = await fetch(request);
    // Redirects (for example to sign-in) arrive as opaque redirects with status 0 and are not kept.
    if (res.ok && res.type === "basic") await savePage(pageKey(url), res.clone());
    return res;
  } catch {
    const hit = await caches.match(pageKey(url), { cacheName: PAGES });
    return hit || offlinePage();
  }
}

/** A 200 from "/" means a signed-out visitor (signed-in ones are redirected to /trips). */
async function landing(request) {
  try {
    const res = await fetch(request);
    if (res.status === 200) await caches.delete(PAGES);
    return res;
  } catch {
    return offlinePage();
  }
}

async function warm(paths) {
  const cache = await caches.open(PAGES);
  for (const path of paths.slice(0, 20)) {
    const url = new URL(path, self.location.origin);
    if (url.origin !== self.location.origin || !isSavedPage(url.pathname)) continue;
    const key = pageKey(url);
    const hit = await cache.match(key);
    if (hit && Date.now() - Number(hit.headers.get(CACHED_AT) || 0) < WARM_MAX_AGE_MS) continue;
    try {
      const res = await fetch(key, { credentials: "same-origin", redirect: "manual" });
      if (!res.ok || res.type !== "basic") return; // signed out or offline: stop warming
      await savePage(key, res);
    } catch {
      return;
    }
  }
}

/** One copy per page, whatever the query string. */
function pageKey(url) {
  return new URL(url.pathname, self.location.origin).href;
}

async function savePage(key, res) {
  const headers = new Headers(res.headers);
  headers.set(CACHED_AT, String(Date.now()));
  const body = await res.blob();
  const cache = await caches.open(PAGES);
  await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
  trim(PAGES, MAX_PAGES);
}

async function offlinePage() {
  return (await caches.match(OFFLINE_URL, { cacheName: SHELL })) || new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
}

/** Oldest entries go first: Cache keys come back in insertion order. */
async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

/*
 * Notifications (ADR 0027): new polls and @mentions in a trip's chat.
 * The payload is JSON { title, body, url, tag } from src/lib/notify/push.ts.
 * Tapping one focuses an open Jom window on that page, or opens one.
 */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/trips";
  event.waitUntil(
    self.registration.showNotification(data.title || "Jom", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/trips", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const same = windows.find((w) => w.url === url);
      if (same) return same.focus();
      const any = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (any && "navigate" in any) return any.navigate(url).then((w) => (w || any).focus());
      return self.clients.openWindow(url);
    }),
  );
});
