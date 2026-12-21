"use client";

import { useRef, useState, useTransition } from "react";
import { FilePlus2, X } from "lucide-react";
import { readTripDetails } from "@/app/trip-import-actions";
import { Spinner } from "@/components/ui/Spinner";
import { shrinkImage } from "@/lib/images/shrink";
import { MONTHLY_IMPORTS } from "@/lib/saved/types";
import type { TripFill } from "@/lib/trips/fill";
import { MAX_TRIP_FILES, MAX_TRIP_TEXT, TEXT_FILE_TYPES } from "@/lib/trips/import-limits";

const isTextFile = (f: File) => f.type.startsWith("text/") || TEXT_FILE_TYPES.some((ext) => f.name.toLowerCase().endsWith(ext));

const EXAMPLE = `For example:
7 Mar fly SIN → Venice, 2 nights Venice
9 Mar pick up Hertz car 09:00, drive to Bolzano via Verona
Hotel Greif Bolzano 9 to 13 Mar
10 to 12 Mar self drive Dolomites, back to the hotel every night
2 of us, love food and views`;

/**
 * "I have a plan or bookings": the traveller's own plan, booking emails,
 * screenshots, PDFs or text files, read by Claude into the day-by-day outline
 * (ADR 0018, 0023). Free, shares the monthly import allowance.
 */
export function PastePlan({ onFill, onSkip }: { onFill: (fill: TripFill, left?: number) => void; onSkip: () => void }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    // Copy before clearing the input: clearing empties the live FileList.
    const picked = list ? Array.from(list) : [];
    if (fileRef.current) fileRef.current.value = "";
    if (picked.length) setFiles((cur) => [...cur, ...picked].slice(0, MAX_TRIP_FILES + 4));
  };

  const read = () => {
    setError(null);
    start(async () => {
      const data = new FormData();
      // Text files are read here and sent as text; pictures are shrunk before upload.
      const texts = await Promise.all(files.filter(isTextFile).map(async (f) => `--- ${f.name} ---\n${(await f.text()).slice(0, MAX_TRIP_TEXT)}`));
      data.set("text", [text, ...texts].filter(Boolean).join("\n\n").slice(0, MAX_TRIP_TEXT));
      const uploads = files.filter((f) => !isTextFile(f));
      if (uploads.length > MAX_TRIP_FILES) {
        setError(`Add up to ${MAX_TRIP_FILES} screenshots or PDFs at a time.`);
        return;
      }
      for (const f of await Promise.all(uploads.map((f) => shrinkImage(f)))) data.append("files", f);
      const res = await readTripDetails(data).catch(() => ({ error: "Jom couldn't reach the server. Check your connection and try again." }) as const);
      if ("error" in res && res.error) return setError(res.error);
      if ("fill" in res && res.fill) onFill(res.fill, res.left);
    });
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        maxLength={MAX_TRIP_TEXT}
        aria-label="Your plan, bookings or notes"
        placeholder={EXAMPLE}
        className="min-h-64 w-full rounded-2xl bg-card px-4 py-3 text-base leading-relaxed outline-none ring-2 ring-forest placeholder:text-mute md:text-sm"
      />
      <div className="flex flex-wrap gap-2">
        {files.map((f, i) => (
          <span key={`${f.name}-${i}`} className="flex h-9 max-w-[14rem] items-center gap-1.5 rounded-full bg-card pl-3 pr-1 text-xs ring-1 ring-line">
            <span className="truncate">{f.name}</span>
            <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} className="grid size-7 place-items-center rounded-full hover:bg-mist">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <button type="button" onClick={() => fileRef.current?.click()} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-forest ring-[1.5px] ring-forest hover:bg-lime-soft">
          <FilePlus2 className="size-4" /> Add screenshots, PDFs or text files
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf", "text/plain", ...TEXT_FILE_TYPES].join(",")}
          multiple
          hidden
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={read}
        disabled={pending || (!text.trim() && files.length === 0)}
        className="flex h-13 items-center justify-center gap-2 rounded-[14px] bg-lime text-base font-extrabold text-forest disabled:opacity-60"
      >
        {pending ? (
          <>
            <Spinner className="size-5" /> Reading your plan…
          </>
        ) : (
          "Lay out my days"
        )}
      </button>
      <p className="text-center text-xs text-mute">
        Free, uses 1 of your {MONTHLY_IMPORTS} imports this month. Your own words are kept as notes for the planner; booking numbers and passport details are ignored.
      </p>
      <button type="button" onClick={onSkip} className="mx-auto text-sm font-bold text-lime-text">
        Skip, I&apos;ll fill in the days myself
      </button>
    </div>
  );
}
