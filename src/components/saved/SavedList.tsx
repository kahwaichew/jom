"use client";

import { useOptimistic, useTransition } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { removeSaved } from "@/app/saved-actions";
import { PlaceIcon } from "@/components/trip/PlaceIcon";
import { type SavedPlace, SOURCE_LABEL } from "@/lib/saved/types";

/** Saved places grouped by city, newest city first. Removing one is instant. */
export function SavedList({ items }: { items: SavedPlace[] }) {
  const [shown, hide] = useOptimistic(items, (all, id: string) =>
    all.filter((i) => i.id !== id),
  );
  const [, start] = useTransition();
  const cities = new Map<string, SavedPlace[]>();
  for (const i of shown) {
    const key = `${i.city}|${i.country}`;
    cities.set(key, [...(cities.get(key) ?? []), i]);
  }
  return (
    <div className="mt-6 space-y-6">
      {[...cities.values()].map((list) => (
        <section key={`${list[0].city}|${list[0].country}`}>
          <h2 className="flex items-baseline justify-between">
            <span className="text-lg font-extrabold tracking-tight">
              {list[0].city}
            </span>
            <span className="text-xs text-mute">
              {list.length} place{list.length === 1 ? "" : "s"} · added to new
              trips here
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">
            {list.map((i) => (
              <li key={i.id} className="flex items-start gap-3 p-3">
                <PlaceIcon category={i.place.category} className="size-11" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold leading-snug">
                    {i.place.name}
                    {i.place.localName &&
                      i.place.localName !== i.place.name && (
                        <span className="ml-1.5 font-normal text-mute">
                          {i.place.localName}
                        </span>
                      )}
                  </p>
                  {i.tip && <p className="mt-0.5 text-sm">{i.tip}</p>}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-mute">
                    {i.place.area && (
                      <span className="truncate">{i.place.area}</span>
                    )}
                    {i.sourceUrl ? (
                      <a
                        href={i.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-lime-text"
                      >
                        From {SOURCE_LABEL[i.sourceKind]}{" "}
                        <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span>From {SOURCE_LABEL[i.sourceKind]}</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${i.place.name}`}
                  onClick={() =>
                    start(async () => {
                      hide(i.id);
                      await removeSaved(i.id);
                    })
                  }
                  className="grid size-9 shrink-0 place-items-center rounded-full text-mute hover:bg-mist hover:text-coral-text"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
