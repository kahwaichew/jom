// Draws the iOS launch screens (apple-touch-startup-image) into public/splash/:
// the white JOM wordmark and slogan on lime, one PNG per device size.
// iOS needs an exact-size image per screen; Android builds its own splash from the manifest.
// Run: node scripts/generate-splash.mjs   (needs Playwright with Chromium installed)
// Then shrink them; flat colours quantise well, for example to a 32-colour palette (about 15 KB each).
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// CommonJS require, so a globally installed Playwright is found too.
const { chromium } = createRequire(import.meta.url)("playwright");

// One entry per screen size; also read by src/lib/pwa/splash.ts for the <link> tags.
const SCREENS = JSON.parse(readFileSync(new URL("../src/lib/pwa/splash-screens.json", import.meta.url), "utf8"));

const svg = readFileSync(new URL("../public/jom-wordmark.svg", import.meta.url), "utf8").replace(/fill="#0E3B2E"/i, 'fill="#FFFFFF"');

const html = (w) => `<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600&display=block">
<style>
  html,body{margin:0;height:100%;background:#C6F432}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center}
  .mark{width:${w < 700 ? 224 : 288}px} .mark svg{display:block;width:100%;height:auto}
  p{margin:12px 0 0;color:#fff;font:600 ${w < 700 ? 14 : 17}px/1.3 "Plus Jakarta Sans",system-ui,sans-serif;max-width:${w < 700 ? 224 : 288}px;text-align:center}
  .lift{margin-bottom:6vh}
</style></head><body><div class="lift"><div class="mark">${svg}</div><p>Plan to go, go as planned.</p></div></body></html>`;

const out = new URL("../public/splash/", import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const { width: w, height: h, ratio: dpr } of SCREENS) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await page.setContent(html(w), { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: "png" });
  writeFileSync(new URL(`splash-${w * dpr}x${h * dpr}.png`, out), png);
  await page.close();
}
await browser.close();
console.log(`Wrote ${SCREENS.length} launch screens to public/splash/`);
