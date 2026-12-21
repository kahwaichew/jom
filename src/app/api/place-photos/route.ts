import { type NextRequest, NextResponse } from "next/server";
import { GoogleProvider } from "@/lib/maps/providers/google";
import { PhotoQuery, spotPhotosEnabled } from "@/lib/maps/place-photos";
import { reportError } from "@/lib/observability/report";

/**
 * Photos for a stop card: /api/place-photos?id=<Google place id>&from=0&count=1.
 * Signed-in only (src/proxy.ts gates /api). Google's terms do not allow storing
 * photo names or photos, so this asks Google each time and sends no-store; the
 * page keeps what it got in memory while it is open. The service worker never
 * caches /api/ (public/sw.js).
 */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const parsed = PhotoQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ photos: [] }, { status: 400, headers });
  if (!spotPhotosEnabled()) return NextResponse.json({ photos: [] }, { headers });
  const { id, from, count } = parsed.data;
  try {
    const photos = await new GoogleProvider(process.env.GOOGLE_MAPS_API_KEY!).placePhotos(id, { from, count });
    return NextResponse.json({ photos }, { headers });
  } catch (e) {
    reportError(e, { area: "place-photos", ids: { placeId: id } });
    return NextResponse.json({ photos: [] }, { status: 502, headers });
  }
}
