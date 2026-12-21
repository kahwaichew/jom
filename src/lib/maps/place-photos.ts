import { z } from "zod";

/**
 * What the stop cards may ask for: one cover photo per stop, then up to four
 * more when the traveller taps "More photos". Kept small because every photo
 * is a paid Google call (see GoogleProvider.placePhotos).
 */
export const PhotoQuery = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/),
  from: z.coerce.number().int().min(0).max(9).default(0),
  count: z.coerce.number().int().min(1).max(4).default(1),
});
export type PhotoQuery = z.infer<typeof PhotoQuery>;

/** Spot photos are on unless JOM_SPOT_PHOTOS=0 (to stop the Google photo bill at once). */
export function spotPhotosEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.GOOGLE_MAPS_API_KEY) && env.JOM_SPOT_PHOTOS !== "0";
}
