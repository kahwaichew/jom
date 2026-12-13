"use client";

import { useState } from "react";
import type { CityPhoto as Photo } from "@/lib/spots/types";
import { CityArt } from "./CityArt";

/**
 * A real photo of the city when Jom has one, otherwise the drawn skyline.
 * Falls back to the skyline too if the photo link has expired.
 * Google asks that the photographer is named wherever the photo is shown.
 * The credit is plain text: covers often sit inside a link, and links cannot nest.
 */
export function CityPhoto({
  city,
  photo,
  className = "",
  credit = true,
}: {
  city: string;
  photo: Photo | null | undefined;
  className?: string;
  /** Show the photographer on the image. Small thumbnails name them in a tooltip instead. */
  credit?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (!photo || broken) return <CityArt city={city} className={className} />;
  const by = photo.author ? `Photo: ${photo.author} on Google Maps` : "Photo from Google Maps";
  return (
    <div className={`relative overflow-hidden bg-lime-soft ${className}`} title={credit ? undefined : by}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Google photo URLs are already sized and served by Google */}
      <img src={photo.uri} alt={city} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full object-cover" />
      {credit && (
        <span className="absolute bottom-1.5 right-2 max-w-[80%] truncate rounded bg-black/45 px-1.5 py-0.5 text-[10px] text-white">
          {by}
        </span>
      )}
    </div>
  );
}
