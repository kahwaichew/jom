# 0016. Installable PWA with offline trip plans

Date: 2026-12-18 · Status: Accepted

## Context
Travellers check their plan where signal is poor or roaming is off. Chew asked for Jom to install like an app (home-screen icon, full screen, splash) and to show saved trip plans offline. ADR 0002 already chose a Next.js PWA; the native app (share sheet on iOS) stays in phase 6. Push notifications are out of scope.

## Decision
- **Manifest** (`src/app/manifest.ts`): standalone, portrait, start at `/trips`, lime theme and background, the white JOM on lime icons (any + maskable), shortcuts to New trip and Saved, and the Android share target from earlier.
- **Launch screens:** Android draws its own from the manifest. iOS needs one exact-size image per screen, so `scripts/generate-splash.mjs` draws 18 (white wordmark and slogan on lime) into `public/splash/`, listed in `src/lib/pwa/splash-screens.json` and linked through `appleWebApp.startupImage`.
- **Service worker** (`public/sw.js`, hand-written, no library or build step):
  - `/_next/static`, fonts and icons: cache first (file names change every build). The offline page and its files are cached on install.
  - Trip list, plan, stay and map tabs, and Saved: network first, and each good copy is kept (at most 60 pages). The trip list also warms the 10 newest ready plans in the background, so a plan opens offline even if it was never opened, and copies under 6 hours old are not fetched again.
  - Every other page: network, with `/offline` as the fallback. It lists the plans saved on the device.
  - Never cached: `/auth/*` (Google and email-link callbacks are not even intercepted), non-GET requests (server actions), React Server Component fetches, redirects (opaque, status 0) and other sites (Supabase, Google Maps).
- **Offline navigation:** while offline, in-app links do a full page load so the service worker answers with the saved copy or the offline page, rather than a client-side navigation stalling on code that was never downloaded. A forest pill says "Offline. Showing what's saved on this device."
- **Privacy:** saved pages belong to the signed-in person. Sign out and Delete my account clear them in the browser, and a signed-out landing page (a 200 from `/`) clears them in the worker too.
- **Install prompt:** a card on Me. Chrome and Edge get an Install button; iPhone and iPad get "tap Share, then Add to Home Screen". Hidden once installed.
- The worker registers only in production builds, so `next dev` never serves stale pages.

## Consequences
- Offline plans are read-only; AI edits, the map tiles and city photos need a connection.
- The worker's caching rules are tested in `src/lib/__tests__/pwa.test.ts`; bump `VERSION` in `public/sw.js` when they change, which drops old caches on activate.
- Splash images must be redrawn if the wordmark changes, and a new iPhone size needs a line in the JSON.
