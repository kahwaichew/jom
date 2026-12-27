import type { NextRequest } from "next/server";
import { tripLegs } from "@/lib/domain/schemas";
import { buildGuide, guideVersion } from "@/lib/guide/model";
import { renderGuide } from "@/lib/guide/pdf";
import { findPhotos, loadPhotos } from "@/lib/guide/photos";
import { GuideLang } from "@/lib/guide/types";
import { guidePlaces } from "@/lib/guide/writer";
import { reportError } from "@/lib/observability/report";
import { guideStore } from "@/lib/store";
import { loadTrip } from "@/lib/trips/load";

export const maxDuration = 60;

/** The trip's guide as a PDF, drawn fresh each time from the plan and the stored text (ADR 0030). Members and the owner only. */
export async function GET(request: NextRequest, { params }: RouteContext<"/trips/[id]/guide/pdf">) {
  const { id } = await params;
  const { trip } = await loadTrip(id);
  const lang = GuideLang.catch("en").parse(request.nextUrl.searchParams.get("lang"));
  if (trip.status !== "ready" || !trip.plan) return new Response("The plan isn't ready yet.", { status: 409 });
  // The basic guide never uses Claude's text, even where a full guide is written.
  const basic = request.nextUrl.searchParams.get("kind") === "basic";
  const text = basic ? null : ((await (await guideStore()).all(id))?.[lang] ?? null);
  try {
    const stops = guidePlaces(trip);
    const cities = tripLegs(trip.preferences).map((l) => l.city);
    const { found, busy } = await findPhotos(stops, cities);
    const photos = await loadPhotos(found, stops);
    const pdf = await renderGuide(buildGuide(trip, lang, text, photos));
    const name = `${(text?.title || trip.plan.title).replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 80) || "Jom guide"}.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="jom-guide.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "private, no-store",
        // What this PDF was made from. The Guide tab drops it once that changes.
        "X-Guide-Version": guideVersion(trip, text),
        // The Guide tab then says that trying again later may add photos.
        ...(busy ? { "X-Photos-Busy": "1" } : {}),
      },
    });
  } catch (e) {
    console.error("[guide-pdf]", e instanceof Error ? e.message : e);
    reportError(e, { area: "guide-pdf", ids: { trip: id } });
    return new Response("Jom couldn't make the PDF.", { status: 500 });
  }
}
