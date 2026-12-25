"use client";

import { type ReactNode, useCallback, useState } from "react";
import type { Cover } from "@/lib/covers/pick";

/** The photo itself, or `fallback` when it can't be loaded, for example offline. */
export function CoverPhoto({ cover, sizes, className, fallback }: { cover: Cover; sizes: string; className: string; fallback: ReactNode }) {
  const [broken, setBroken] = useState(false);
  // It can fail before this code runs, and then no error event arrives.
  const check = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setBroken(true);
  }, []);
  if (broken) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Wikimedia serves these at ready-made sizes, free
    <img ref={check} src={cover.url} srcSet={cover.srcSet} sizes={sizes} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`bg-lime-soft object-cover ${className}`} />
  );
}
