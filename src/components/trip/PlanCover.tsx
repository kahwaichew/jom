import { Suspense } from "react";
import type { Cover } from "@/lib/covers/pick";
import { CityArt } from "./CityArt";
import { CoverPhoto } from "./CoverPhoto";

type Covers = Promise<Map<string, Cover>>;

/** A plan's cover: a free photo of one of its sights, as in the PDF guide, or a drawn skyline of its own. Never holds the page up. */
export function PlanCover({ id, covers, sizes, className = "" }: { id: string; covers: Covers; sizes: string; className?: string }) {
  const art = <CityArt city={id} className={className} />;
  return (
    <Suspense fallback={<div className={`shimmer ${className}`} aria-hidden="true" />}>
      <Loaded id={id} covers={covers} sizes={sizes} className={className} art={art} />
    </Suspense>
  );
}

async function Loaded({ id, covers, sizes, className, art }: { id: string; covers: Covers; sizes: string; className: string; art: React.ReactNode }) {
  const cover = (await covers).get(id);
  return cover ? <CoverPhoto cover={cover} sizes={sizes} className={className} fallback={art} /> : art;
}

/** Names the photographers, as the licences ask, away from the pictures. */
export function CoverCredits({ covers, className = "" }: { covers: Covers; className?: string }) {
  return (
    <Suspense fallback={null}>
      <Credits covers={covers} className={className} />
    </Suspense>
  );
}

async function Credits({ covers, className }: { covers: Covers; className: string }) {
  const list = [...new Map([...(await covers).values()].map((c) => [c.page, c])).values()];
  if (!list.length) return null;
  return (
    <details className={`text-xs text-mute ${className}`}>
      <summary className="w-fit cursor-pointer font-semibold">Photo credits</summary>
      <ul className="mt-2 grid gap-1">
        {list.map((c) => (
          <li key={c.page}>
            <a href={c.page} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {c.title}
            </a>
            , {c.author}, {c.license}, Wikimedia Commons
          </li>
        ))}
      </ul>
    </details>
  );
}
