"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/**
 * Vercel Web Analytics: cookie-free page-view counts (ADR 0017).
 * Pages are reported by route pattern (/trips/[id]), so trip ids are not sent,
 * and query strings are dropped because they can hold a return path or sign-in code.
 * Collects nothing until Web Analytics is turned on for the project in Vercel.
 */
export function PageAnalytics() {
  return <Analytics beforeSend={dropQuery} />;
}

export function dropQuery(event: BeforeSendEvent): BeforeSendEvent {
  const i = event.url.search(/[?#]/);
  return i === -1 ? event : { ...event, url: event.url.slice(0, i) };
}
