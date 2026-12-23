import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Imports send screenshots and PDFs (shrunk in the browser first). Vercel caps bodies at 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // The PDF guide reads its fonts from disk at run time, which file tracing cannot see.
  outputFileTracingIncludes: {
    // The key is a glob, where [id] would mean "i or d".
    "/trips/*/guide/pdf": [
      "./node_modules/@expo-google-fonts/plus-jakarta-sans/{500Medium,800ExtraBold}/*.ttf",
      "./node_modules/@expo-google-fonts/noto-sans-{sc,kr}/{500Medium,700Bold}/*.ttf",
    ],
  },
  async headers() {
    return [
      {
        // The service worker must never be served stale, or updates to it would stall.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Sentry build step (ADR 0017). Uploads source maps only when SENTRY_AUTH_TOKEN, SENTRY_ORG
// and SENTRY_PROJECT are set in Vercel, so stack traces show real file names; otherwise it does nothing.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  telemetry: false,
});
