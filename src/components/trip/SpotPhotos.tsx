"use client";

import { useEffect, useRef, useState } from "react";
import { Images } from "lucide-react";
import type { PlacePhoto } from "@/lib/maps/providers/google";

/**
 * Answers already fetched while this page is open, so switching days does not
 * pay Google twice. Kept in memory only: Google's terms do not allow storing
 * place photos (see /api/place-photos).
 */
const seen = new Map<string, Promise<PlacePhoto[]>>();

function loadPhotos(placeId: string, from: number, count: number): Promise<PlacePhoto[]> {
  const key = `${placeId}:${from}:${count}`;
  let p = seen.get(key);
  if (!p) {
    p = fetch(`/api/place-photos?id=${encodeURIComponent(placeId)}&from=${from}&count=${count}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ photos: PlacePhoto[] }>) : { photos: [] }))
      .then((j) => j.photos)
      .catch(() => []);
    // A failed lookup may work next time.
    p.then((photos) => photos.length === 0 && seen.delete(key));
    seen.set(key, p);
  }
  return p;
}

/**
 * A photo of a stop from Google Maps, so the traveller can see the place
 * without opening the map. It loads when the card scrolls near the screen.
 * "More photos" fetches up to four more only when tapped: every photo is a
 * paid Google call. Google asks that the photographer is named on each photo.
 */
export function SpotPhotos({ placeId, name, moreLabel = "More photos" }: { placeId: string; name: string; moreLabel?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [cover, setCover] = useState<PlacePhoto[] | null>(null);
  const [more, setMore] = useState<PlacePhoto[] | "loading" | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const start = () => loadPhotos(placeId, 0, 1).then((p) => live && setCover(p));
    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => {
        live = false;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          start();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [placeId]);

  if (cover && cover.length === 0) return null;
  const showMore = () => {
    setMore("loading");
    loadPhotos(placeId, 1, 4).then(setMore);
  };

  return (
    <div ref={box} className="mt-2">
      {cover ? (
        <Photo photo={cover[0]} alt={name} className="aspect-[16/9] max-h-48 w-full" />
      ) : (
        <div aria-hidden="true" className="shimmer aspect-[16/9] max-h-48 w-full rounded-xl" />
      )}
      {cover && more === null && (
        <button type="button" onClick={showMore} className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-forest">
          <Images className="size-3.5" /> {moreLabel}
        </button>
      )}
      {more === "loading" && <div aria-hidden="true" className="shimmer mt-2 h-28 w-full rounded-xl" />}
      {Array.isArray(more) &&
        (more.length > 0 ? (
          <div className="mt-2 flex w-0 min-w-full snap-x gap-2 overflow-x-auto pb-1">
            {more.map((p) => (
              <Photo key={p.uri} photo={p} alt={name} className="aspect-square h-32 shrink-0 snap-start" />
            ))}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-mute">No more photos on Google Maps.</p>
        ))}
    </div>
  );
}

function Photo({ photo, alt, className }: { photo: PlacePhoto; alt: string; className: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  const by = photo.author ? `Photo: ${photo.author}` : "Photo: Google Maps";
  return (
    <figure className={`relative overflow-hidden rounded-xl bg-lime-soft ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Google serves these already sized; next/image would store them */}
      <img src={photo.uri} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full object-cover" />
      <figcaption className="absolute bottom-1 right-1 max-w-[90%] truncate rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
        {photo.authorUri ? (
          <a href={photo.authorUri} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
            {by}
          </a>
        ) : (
          by
        )}
      </figcaption>
    </figure>
  );
}
