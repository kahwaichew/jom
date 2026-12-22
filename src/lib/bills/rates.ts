import "server-only";
import { z } from "zod";

/**
 * Daily exchange rates from ExchangeRate-API's open endpoint: free, no key,
 * covers currencies the European Central Bank list lacks. Its terms ask for a
 * link on pages that use the rates (RATES_CREDIT in BillSheets.tsx) and allow caching.
 */

const Response = z.object({ result: z.literal("success"), rates: z.record(z.string(), z.number().positive()) });
const TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; rates: Record<string, number> }>();

async function ratesFor(base: string, fetcher: typeof fetch): Promise<Record<string, number> | null> {
  const hit = cache.get(base);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rates;
  try {
    const res = await fetcher(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`, { signal: AbortSignal.timeout(4000) });
    const parsed = Response.safeParse(res.ok ? await res.json() : null);
    if (parsed.success) {
      cache.set(base, { at: Date.now(), rates: parsed.data.rates });
      return parsed.data.rates;
    }
  } catch {
    // Fall through to an older copy, or none.
  }
  return hit?.rates ?? null;
}

/** 1 unit of `from` in `to`, to 6 significant figures. Null when the service can't be reached: people type the rate instead. */
export async function exchangeRate(from: string, to: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  if (from === to) return 1;
  const inverse = (await ratesFor(to, fetcher))?.[from];
  if (!inverse) return null;
  // Tiny published numbers (1 IDR in SGD) carry few digits: read the pair the other way round instead.
  const direct = inverse < 0.01 ? (await ratesFor(from, fetcher))?.[to] : undefined;
  return Number((direct ?? 1 / inverse).toPrecision(6));
}
