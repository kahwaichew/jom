"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CircleCheck, CircleX, ImagePlus, Link2, X } from "lucide-react";
import {
  importSaved,
  saveToCity,
  type ImportState,
  type PlaceToSort,
} from "@/app/saved-actions";
import { DestinationSearch } from "@/components/form/DestinationSearch";
import { Spinner } from "@/components/ui/Spinner";
import { shrinkImage } from "@/lib/images/shrink";
import type { Destination } from "@/lib/maps/destinations";
import { MAX_IMAGES } from "@/lib/saved/types";

/** Paste a post's link, add screenshots, or both; Jom finds the places and saves them. Free, no confirm (Chew). */
export function ImportForm({ left, limit }: { left: number; limit: number }) {
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<
    (ImportState & { importKey: number }) | null
  >(null);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    // Copy now: the FileList is live, and clearing the input below empties it
    // before React runs the state updater.
    const picked = Array.from(list);
    setFiles((f) => [...f, ...picked].slice(0, MAX_IMAGES));
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="mt-5 space-y-4">
      <form
        ref={formRef}
        className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-line"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          data.delete("images");
          start(async () => {
            // Shrunk in the browser so 4 phone screenshots fit the upload limit.
            for (const f of await Promise.all(files.map((f) => shrinkImage(f)))) data.append("images", f);
            const res = await importSaved(data);
            setResult((r) => ({ ...res, importKey: (r?.importKey ?? 0) + 1 }));
            if (!res.error) {
              formRef.current?.reset();
              setFiles([]);
            }
          });
        }}
      >
        <label className="block">
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <Link2 className="size-4" /> Link to the post
          </span>
          <input
            name="url"
            autoComplete="off"
            placeholder="Paste what the Share button copies"
            className="mt-1.5 h-11 w-full rounded-xl bg-mist px-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
        </label>
        <div>
          <span className="text-sm font-bold">Screenshots</span>
          <p className="mt-0.5 text-xs text-mute">
            Use these for videos, or if Jom can&apos;t read everything from the link.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {files.map((f, i) => (
              <span
                key={`${f.name}-${i}`}
                className="flex h-9 max-w-[12rem] items-center gap-1.5 rounded-full bg-mist pl-3 pr-1 text-xs ring-1 ring-line"
              >
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() =>
                    setFiles((all) => all.filter((_, j) => j !== i))
                  }
                  className="grid size-7 place-items-center rounded-full hover:bg-line"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            {files.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 ring-line"
              >
                <ImagePlus className="size-4" /> Add screenshots
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={pending || left <= 0}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-60"
        >
          {pending ? (
            <>
              <Spinner className="size-5" /> Finding places…
            </>
          ) : (
            "Find places"
          )}
        </button>
        <p className="text-center text-xs text-mute">
          {left > 0
            ? `Free: ${left} of ${limit} imports left this month.`
            : `You have used all ${limit} free imports this month.`}{" "}
          Add a RedNote or Instagram link, screenshots, or both.
        </p>
      </form>

      {result?.error && (
        <p
          role="alert"
          className="rounded-2xl bg-card p-4 text-sm ring-1 ring-line"
        >
          {result.error}
        </p>
      )}
      {result && !result.error && (
        <ImportResult key={result.importKey} result={result} />
      )}
    </div>
  );
}

function ImportResult({ result }: { result: ImportState }) {
  const [saved, setSaved] = useState(result.saved ?? []);
  const [already, setAlready] = useState(result.already ?? []);
  const [missing, setMissing] = useState(result.notFound ?? []);
  const [toSort, setToSort] = useState(result.needsCity ?? []);
  const nothing =
    !saved.length && !already.length && !missing.length && !toSort.length;
  return (
    <section
      aria-live="polite"
      className="rounded-2xl bg-card p-4 ring-1 ring-line"
    >
      {(saved.length > 0 || !toSort.length) && (
        <h2 className="font-extrabold">
          {saved.length
            ? `Saved ${saved.length} place${saved.length === 1 ? "" : "s"} from ${result.from}`
            : "No new places saved"}
        </h2>
      )}
      {result.linkUnread && (
        <p className="mt-1 text-sm text-mute">
          Jom couldn&apos;t open the link, so it read only your screenshots.
        </p>
      )}
      <ul className="mt-2 space-y-1.5 text-sm">
        {saved.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <CircleCheck className="size-4 shrink-0 text-lime-text" /> {p.name}{" "}
            <span className="text-mute">· {p.city}</span>
          </li>
        ))}
        {already.map((name) => (
          <li key={`a-${name}`} className="flex items-center gap-2 text-mute">
            <CircleCheck className="size-4 shrink-0" /> {name} (already saved)
          </li>
        ))}
        {missing.map((p, i) => (
          <li key={`m-${i}`} className="flex items-center gap-2 text-mute">
            <CircleX className="size-4 shrink-0 text-coral-text" /> {p.name}{" "}
            <span>· not found on the map</span>
          </li>
        ))}
        {nothing && (
          <li className="text-mute">
            Jom didn&apos;t spot any places in that post.
          </li>
        )}
      </ul>
      {result.unseen && (
        <p className="mt-2 text-sm text-mute">
          {result.unseen === "video"
            ? "This post is a video, which Jom can't watch, so it read only the caption. If more places are in the video, add screenshots of them."
            : "Jom couldn't load this post's pictures, so it read only the caption. If more places are on them, add screenshots."}
        </p>
      )}
      {toSort.length > 0 && (
        <SortIntoCity
          places={toSort}
          url={result.url}
          onSaved={(done, res) => {
            setToSort((all) => all.filter((p) => !done.includes(p)));
            setSaved((all) => [...all, ...(res.saved ?? [])]);
            setAlready((all) => [...new Set([...all, ...(res.already ?? [])])]);
            setMissing((all) => [...all, ...(res.notFound ?? [])]);
          }}
        />
      )}
      {(saved.length > 0 || already.length > 0) && (
        <Link
          href="/saved"
          className="mt-3 inline-block text-sm font-bold text-lime-text underline underline-offset-2"
        >
          See your saved places
        </Link>
      )}
    </section>
  );
}

/** The post didn't say which city these are in: tick the ones in a city, choose it, save. */
function SortIntoCity({
  places,
  url,
  onSaved,
}: {
  places: PlaceToSort[];
  url?: string;
  onSaved: (done: PlaceToSort[], result: ImportState) => void;
}) {
  const [skipped, setSkipped] = useState<PlaceToSort[]>([]);
  const [city, setCity] = useState<Destination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const picked = places.filter((p) => !skipped.includes(p));
  return (
    <div className="mt-3 rounded-xl bg-lime-soft p-3">
      <h3 className="font-extrabold">Which city are these in?</h3>
      <p className="mt-0.5 text-sm text-mute">
        The post doesn&apos;t say. Different cities? Tick the ones in one city, save, then do the rest.
      </p>
      <ul className="mt-1">
        {places.map((p, i) => (
          <li key={i}>
            <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-forest"
                checked={!skipped.includes(p)}
                disabled={pending}
                onChange={(e) => {
                  const on = e.target.checked;
                  setSkipped((all) =>
                    on ? all.filter((x) => x !== p) : [...all, p],
                  );
                }}
              />
              <span>
                {p.name}
                {p.localName && p.localName !== p.name && (
                  <span className="ml-1.5 font-normal text-mute">
                    {p.localName}
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {/* A new search for each round, so the last city typed doesn't linger. */}
      <DestinationSearch key={places.length} value={city} onChange={setCity} />
      <button
        type="button"
        disabled={pending || !city || !picked.length}
        onClick={() =>
          start(async () => {
            if (!city) return;
            const res = await saveToCity({
              places: picked,
              city: city.city,
              country: city.country,
              url,
            });
            setError(res.error ?? null);
            if (res.error) return;
            onSaved(picked, res);
            setCity(null);
            setSkipped([]);
          })
        }
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-60"
      >
        {pending ? (
          <>
            <Spinner className="size-5" /> Saving…
          </>
        ) : (
          `Save ${picked.length} place${picked.length === 1 ? "" : "s"}${city ? ` to ${city.city}` : ""}`
        )}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-coral-text">
          {error}
        </p>
      )}
    </div>
  );
}
