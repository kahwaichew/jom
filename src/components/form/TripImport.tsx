"use client";

import { useRef, useState, useTransition } from "react";
import { ChevronDown, CircleCheck, CircleHelp, FilePlus2, FileText, Info, X } from "lucide-react";
import { readTripDetails } from "@/app/trip-import-actions";
import { Spinner } from "@/components/ui/Spinner";
import { shrinkImage } from "@/lib/images/shrink";
import { MONTHLY_IMPORTS } from "@/lib/saved/types";
import { fillSummary, type TripFill } from "@/lib/trips/fill";
import { MAX_TRIP_FILES, MAX_TRIP_TEXT, TEXT_FILE_TYPES } from "@/lib/trips/import-limits";

const isTextFile = (f: File) => f.type.startsWith("text/") || TEXT_FILE_TYPES.some((ext) => f.name.toLowerCase().endsWith(ext));

/**
 * "Fill in from your bookings": paste confirmations or an itinerary, or add
 * screenshots, PDFs or text files. Claude reads them and the form is filled in
 * for the traveller to check. Free, shares the monthly import allowance.
 */
export function TripImport({ onFill, onAnswer }: { onFill: (fill: TripFill) => void; onAnswer: (question: string, answer: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ fill: TripFill; left?: number } | null>(null);
  // One-tap answers to Jom's questions, by question index. They go to the planner with the traveller's notes.
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    // Copy now: the FileList is live, and clearing the input below empties it
    // before React runs the state updater.
    const picked = Array.from(list);
    setFiles((cur) => [...cur, ...picked].slice(0, MAX_TRIP_FILES + 4));
    if (fileRef.current) fileRef.current.value = "";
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
      if ("fill" in res && res.fill) {
        onFill(res.fill);
        setDone({ fill: res.fill, left: res.left });
        setAnswers({});
        setText("");
        setFiles([]);
        setOpen(false);
      }
    });
  };

  const summary = done ? fillSummary(done.fill) : "";

  return (
    <section className="rounded-[18px] bg-forest p-4 text-white md:p-5 lg:col-span-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 text-left">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-forest">
          <FileText className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold">Have a plan or bookings? Let Jom fill this in</span>
          <span className="block text-sm text-white/75">Paste your own plan, booking emails or notes, or add screenshots. Nothing gets lost.</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-4 space-y-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            maxLength={MAX_TRIP_TEXT}
            aria-label="Bookings or itinerary"
            placeholder={"Paste booking emails or notes, for example:\nSQ638 SIN → HND, 3 Mar 23:30\nHotel Gracery Shinjuku, 4 to 6 Mar\nShinkansen Tokyo → Kyoto, 6 Mar 10:00\n2 adults"}
            className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-ink outline-none ring-1 ring-white/20 placeholder:text-mute focus:ring-2 focus:ring-lime"
          />
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="flex h-9 max-w-[14rem] items-center gap-1.5 rounded-full bg-white/10 pl-3 pr-1 text-xs ring-1 ring-white/20">
                <span className="truncate">{f.name}</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} className="grid size-7 place-items-center rounded-full hover:bg-white/15">
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            <button type="button" onClick={() => fileRef.current?.click()} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 ring-white/30 hover:bg-white/10">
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
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-60"
          >
            {pending ? (
              <>
                <Spinner className="size-5" /> Reading your bookings…
              </>
            ) : (
              "Fill in the form"
            )}
          </button>
          <p className="text-center text-xs text-white/70">
            Free, uses 1 of your {MONTHLY_IMPORTS} imports this month. Jom only keeps what goes into the form; booking numbers and passport details are ignored.
          </p>
        </div>
      )}

      {done && !open && (
        <div aria-live="polite" className="mt-4 rounded-xl bg-white p-3 text-sm text-ink">
          <p className="flex items-start gap-2 font-bold">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-lime-text" />
            {summary ? `Filled in ${summary}. Check the form below before generating.` : "Jom didn't find trip details in that. Try a clearer screenshot or paste the booking email."}
          </p>
          {done.fill.questions.map((q, i) => (
            <div key={q.question} className="mt-3 rounded-xl bg-lime-soft p-3">
              <p className="flex items-start gap-2 font-bold text-forest">
                <CircleHelp className="mt-0.5 size-4 shrink-0" /> {q.question}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {q.options.map((o) => (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={answers[i] === o}
                    disabled={answers[i] !== undefined}
                    onClick={() => {
                      setAnswers((cur) => ({ ...cur, [i]: o }));
                      onAnswer(q.question, o);
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ${answers[i] === o ? "bg-forest text-lime" : "bg-card text-forest ring-1 ring-line disabled:opacity-50"}`}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {done.fill.notes.length > 0 && (
            <ul className="mt-3 space-y-1">
              {done.fill.notes.map((n) => (
                <li key={n} className="flex items-start gap-2 font-semibold text-ink">
                  <Info className="mt-0.5 size-4 shrink-0 text-forest" /> {n}
                </li>
              ))}
            </ul>
          )}
          {done.fill.assumptions.length > 0 && <p className="mt-2 text-xs text-mute">Jom assumed: {done.fill.assumptions.join(" · ")}</p>}
          {done.left !== undefined && <p className="mt-2 text-xs text-mute">{done.left} of {MONTHLY_IMPORTS} free imports left this month.</p>}
        </div>
      )}
    </section>
  );
}
