"use server";

import { createHash } from "node:crypto";
import type { PostImage } from "@/lib/llm/post-reader";
import { getTripDetailsReader, type TripDocument } from "@/lib/llm/trip-details-reader";
import { reportError } from "@/lib/observability/report";
import { MAX_TRIP_DAYS } from "@/lib/quota/quota";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MONTHLY_IMPORTS } from "@/lib/saved/types";
import { currentUserId } from "@/lib/session/user";
import { requestStores, savedStore } from "@/lib/store";
import { toTripFill, type TripFill } from "@/lib/trips/fill";
import { MAX_TRIP_FILES, MAX_TRIP_PDF_BYTES, MAX_TRIP_TEXT } from "@/lib/trips/import-limits";

export type TripImportState = { error?: string; fill?: TripFill; left?: number };

/**
 * Reads bookings the traveller pasted or uploaded (text, screenshots, PDFs) and
 * returns values for the new-trip form. Nothing is saved: the traveller checks
 * the form, then generates as usual. Free, sharing the monthly import allowance
 * with saved-place imports (no confirm sheet, Chew Dec 16).
 */
export async function readTripDetails(form: FormData): Promise<TripImportState> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };

  const text = String(form.get("text") ?? "").slice(0, MAX_TRIP_TEXT).trim();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_TRIP_FILES) return { error: `Add up to ${MAX_TRIP_FILES} screenshots or PDFs at a time.` };
  for (const f of files) {
    if (f.type === "application/pdf") {
      if (f.size > MAX_TRIP_PDF_BYTES) return { error: `${f.name} is over 3 MB. Try a screenshot of it instead.` };
    } else if ((IMAGE_TYPES as readonly string[]).includes(f.type)) {
      if (f.size > MAX_IMAGE_BYTES) return { error: `${f.name} is over 5 MB. Try a smaller screenshot.` };
    } else {
      return { error: `${f.name} isn't something Jom can read. Use a screenshot, a PDF or a text file.` };
    }
  }
  if (!files.length && text.length < 10) return { error: "Paste your bookings or itinerary, or add screenshots of them." };

  const reader = getTripDetailsReader();
  if (!reader) return { error: "Reading bookings needs Claude, which isn't connected right now." };
  const saved = await savedStore();
  const used = await saved.importsThisMonth(userId);
  if (used >= MONTHLY_IMPORTS) return { error: `You have used all ${MONTHLY_IMPORTS} free imports this month. They reset on the 1st. You can still fill in the form yourself.` };

  const images: PostImage[] = [];
  const documents: TripDocument[] = [];
  for (const f of files) {
    const base64 = Buffer.from(await f.arrayBuffer()).toString("base64");
    if (f.type === "application/pdf") documents.push({ mediaType: "application/pdf", base64 });
    else images.push({ mediaType: f.type as PostImage["mediaType"], base64 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const importId = crypto.randomUUID();
  try {
    const { output, usage } = await reader.read({ text: text || undefined, images, documents, today });
    const tier = (await (await requestStores()).quota.snapshot(userId)).tier;
    const fill = toTripFill(output, { today, maxDays: MAX_TRIP_DAYS[tier] });
    const hash = createHash("sha256").update(`trip\u0000${text}`);
    for (const x of [...images, ...documents]) hash.update(`\u0000${x.base64}`);
    await saved
      .logImport(userId, {
        id: importId,
        linkHash: `trip:${hash.digest("hex")}`,
        found: fill.legs.length + fill.stays.length + fill.tickets.length,
        usage,
      })
      .catch((e: Error) => console.error(`[trip-import ${importId}] log failed`, e.message));
    return { fill, left: Math.max(0, MONTHLY_IMPORTS - used - 1) };
  } catch (e) {
    console.error(`[trip-import ${importId}] failed`, e);
    reportError(e, { area: "trip-import", ids: { importId } });
    return { error: "Jom couldn't read those bookings just now. Nothing was used; please try again." };
  }
}
