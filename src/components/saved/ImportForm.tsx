"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CircleCheck, CircleX, ImagePlus, Link2, X } from "lucide-react";
import { importSaved, type ImportState } from "@/app/saved-actions";
import { Spinner } from "@/components/ui/Spinner";
import { shrinkImage } from "@/lib/images/shrink";
import { MAX_IMAGES } from "@/lib/saved/types";

/** Paste a post's caption and link, or add screenshots; Jom finds the places and saves them. Free, no confirm (Chew). */
export function ImportForm({ left, limit }: { left: number; limit: number }) {
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<ImportState | null>(null);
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
            setResult(res);
            if (!res.error) {
              formRef.current?.reset();
              setFiles([]);
            }
          });
        }}
      >
        <label className="block">
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <Link2 className="size-4" /> Link to the post{" "}
            <span className="font-normal text-mute">(optional)</span>
          </span>
          <input
            name="url"
            inputMode="url"
            placeholder="Paste what the Share button copies"
            className="mt-1.5 h-11 w-full rounded-xl bg-mist px-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
        </label>
        <p className="text-xs text-mute">
          Jom can&apos;t open the post, so add screenshots of it or copy its caption. The link takes you back to it later.
        </p>
        <label className="block">
          <span className="text-sm font-bold">Caption or notes</span>
          <textarea
            name="text"
            rows={5}
            maxLength={5000}
            placeholder={
              "Paste the post's caption, or type places, one per line.\nFor example: Gwangjang Market, Seoul"
            }
            className="mt-1.5 w-full rounded-xl bg-mist px-3 py-2.5 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
        </label>
        <div>
          <span className="text-sm font-bold">Screenshots</span>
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
        <label className="block">
          <span className="text-sm font-bold">
            City{" "}
            <span className="font-normal text-mute">
              (optional, helps when the post doesn&apos;t say)
            </span>
          </span>
          <input
            name="city"
            placeholder="Seoul"
            className="mt-1.5 h-11 w-full rounded-xl bg-mist px-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
        </label>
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
          Jom reads only what you paste or upload, never the post itself.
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
      {result && !result.error && <ImportResult result={result} />}
    </div>
  );
}

function ImportResult({ result }: { result: ImportState }) {
  const saved = result.saved ?? [];
  const already = result.already ?? [];
  const missing = result.notFound ?? [];
  return (
    <section
      aria-live="polite"
      className="rounded-2xl bg-card p-4 ring-1 ring-line"
    >
      <h2 className="font-extrabold">
        {saved.length
          ? `Saved ${saved.length} place${saved.length === 1 ? "" : "s"} from ${result.from}`
          : "No new places saved"}
      </h2>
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
        {missing.map((p) => (
          <li key={`m-${p.name}`} className="flex items-center gap-2 text-mute">
            <CircleX className="size-4 shrink-0 text-coral-text" /> {p.name}{" "}
            <span>· not found on the map</span>
          </li>
        ))}
        {!saved.length && !already.length && !missing.length && (
          <li className="text-mute">
            {result.onlyTitle
              ? "The share link only carries the post's title, which doesn't name a place. Add screenshots of the post (or its caption) with the link and try again."
              : "Jom didn't spot any places in that post."}
          </li>
        )}
      </ul>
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
