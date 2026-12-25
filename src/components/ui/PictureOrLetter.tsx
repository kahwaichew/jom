"use client";

import { useState } from "react";

/**
 * A person's Google picture over their letter. The letter is always drawn
 * underneath, so it shows while the picture loads, offline, and if it fails.
 * The parent sets the size and colours, and must be `relative`.
 */
export function PictureOrLetter({ name, url }: { name: string; url?: string | null }) {
  // Remembers which link failed, so a new link gets its own try.
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <>
      {name.trim()[0]?.toUpperCase() ?? "?"}
      {url && url !== failed && (
        // eslint-disable-next-line @next/next/no-img-element -- tiny picture on Google's host; not worth image optimisation
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          // A picture that failed before the page became interactive never fires onError.
          ref={(img) => {
            if (img?.complete && img.naturalWidth === 0) setFailed(url);
          }}
          onError={() => setFailed(url)}
          className="absolute inset-0 size-full rounded-full object-cover"
        />
      )}
    </>
  );
}
