"use client";

import { useEffect, useState } from "react";
import { Check, Download, FileText, RefreshCw, Share2, Sparkles } from "lucide-react";
import { writeGuide } from "@/app/guide-actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { Spinner } from "@/components/ui/Spinner";
import { GUIDE_LANGS, type GuideLang } from "@/lib/guide/types";

type Kind = "basic" | "full";
/** One PDF each: the basic guide, and the full guide per language. */
type Key = "basic" | GuideLang;
type Made = { version: string; file: File; photosBusy: boolean };

/**
 * A link to a file held in memory. It is made each time the page is shown:
 * Next.js keeps a page you leave hidden with its state, but runs its effects'
 * cleanups, so a link kept in state would be dead when you come back.
 */
function useFileUrl(file: File | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the link lives and dies with this effect
    setUrl(next);
    return () => {
      URL.revokeObjectURL(next);
      setUrl(undefined);
    };
  }, [file]);
  return url;
}

/**
 * The Guide tab, in two parts. Basic is free and comes straight from the plan.
 * Full is written by Claude in a chosen language (1 AI edit, after the cost
 * sheet). Each PDF made is kept, so switching between them loses nothing.
 */
export function GuidePanel({
  tripId,
  owner,
  confirm,
  notSetUp,
  flightFrom,
  from: savedFrom,
  written,
  versions,
}: {
  tripId: string;
  owner: boolean;
  /** Cost sheet copy. Missing when the viewer can't write the guide (a member, or no Claude). */
  confirm?: { title: string; detail: string; allowed: boolean };
  notSetUp?: string;
  /** Where their flight there leaves from. Empty: the plan has no flight, so ask. */
  flightFrom: string;
  from: string;
  /** Languages already written, and how many places or days changed since. */
  written: Partial<Record<GuideLang, { changes: number }>>;
  /** What each PDF would be made from now. One made from anything else is dropped. */
  versions: Record<Key, string>;
}) {
  const writtenLang = GUIDE_LANGS.find((l) => written[l.id])?.id;
  const [kind, setKind] = useState<Kind>(writtenLang ? "full" : "basic");
  const [lang, setLang] = useState<GuideLang>(writtenLang ?? "en");
  const [from, setFrom] = useState(savedFrom);
  const [asking, setAsking] = useState(false);
  const [made, setMade] = useState<Partial<Record<Key, Made>>>({});
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [making, setMaking] = useState<Partial<Record<Key, boolean>>>({});
  const [writingLang, setWritingLang] = useState<GuideLang | null>(null);

  const key: Key = kind === "basic" ? "basic" : lang;
  const language = GUIDE_LANGS.find((l) => l.id === lang)!;
  const current = kind === "full" ? written[lang] : undefined;
  const pdf = made[key]?.version === versions[key] ? made[key] : undefined;
  const url = useFileUrl(pdf?.file);
  const makingThis = Boolean(making[key]);
  const writingThis = kind === "full" && writingLang === lang;
  const setError = (k: Key, text?: string) => setErrors((cur) => ({ ...cur, [k]: text }));

  const make = async (k: Key) => {
    setError(k);
    setMaking((cur) => ({ ...cur, [k]: true }));
    try {
      const res = await fetch(`/trips/${tripId}/guide/pdf?${k === "basic" ? "kind=basic" : `lang=${k}`}`);
      if (!res.ok || !res.headers.get("Content-Type")?.includes("pdf")) throw new Error();
      // The server's name and version, not this render's: right after writing, both are newer there.
      const name = decodeURIComponent(res.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''(\S+)/)?.[1] ?? "Jom%20guide.pdf");
      const file = new File([await res.blob()], name, { type: "application/pdf" });
      setMade((cur) => ({ ...cur, [k]: { version: res.headers.get("X-Guide-Version") ?? "", file, photosBusy: res.headers.get("X-Photos-Busy") === "1" } }));
    } catch {
      setError(k, navigator.onLine ? "Jom couldn't make the PDF. Please try again." : "You seem to be offline. The PDF needs a connection the first time.");
    } finally {
      setMaking((cur) => ({ ...cur, [k]: false }));
    }
  };
  const write = async () => {
    setAsking(false);
    setError(lang);
    setWritingLang(lang);
    try {
      const r = await writeGuide(tripId, lang, from);
      if (r.ok) void make(lang);
      else setError(lang, r.error);
    } catch {
      setError(lang, "The connection dropped while writing. Reload this page to see if the guide is ready.");
    } finally {
      setWritingLang(null);
    }
  };
  const share = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, "") });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(key, "Sharing didn't work here. Download the PDF instead.");
    }
  };

  const mainButton = "flex h-12 items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-60";
  const note = "text-center text-xs text-mute";

  return (
    <div className="mt-4 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <section className="rounded-[18px] bg-card p-5 shadow-[0_0_0_1px_var(--color-line)]">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <FileText className="size-5 text-lime-text" /> PDF travel guide
        </h2>

        <fieldset className="mt-4">
          <legend className="sr-only">Which guide</legend>
          <div className="flex gap-1 rounded-2xl bg-mist p-1 ring-1 ring-line">
            {(
              [
                { id: "basic", label: "Basic", price: "Free" },
                { id: "full", label: "Full", price: "1 AI edit" },
              ] as const
            ).map((k) => (
              <label
                key={k.id}
                className={`flex h-14 flex-1 cursor-pointer flex-col items-center justify-center rounded-xl has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${kind === k.id ? "bg-forest text-lime" : "text-forest"}`}
              >
                <input type="radio" name="guide-kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} className="sr-only" />
                <span className="text-sm font-extrabold">{k.label}</span>
                <span className="text-xs font-medium">{k.price}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <p className="mt-4 text-sm text-mute">
          {kind === "basic"
            ? "Your timetable, photos and the short notes already in your plan, on one long page. In English."
            : "Everything in Basic, plus what to prepare, an introduction to every place, and tips and warnings. Written by AI in the language you pick."}
        </p>

        {kind === "full" && (
          <fieldset className="mt-5">
            <legend className="text-sm font-bold">Guide language</legend>
            <div className="mt-2 flex gap-2">
              {GUIDE_LANGS.map((l) => (
                <label
                  key={l.id}
                  className={`flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${lang === l.id ? "bg-forest text-lime" : "text-forest ring-[1.5px] ring-line"}`}
                >
                  <input type="radio" name="guide-lang" value={l.id} checked={lang === l.id} onChange={() => setLang(l.id)} className="sr-only" />
                  <span lang={l.id}>{l.label}</span>
                  {written[l.id] && <Check className="size-4" aria-label="written" />}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {kind === "full" && confirm && !flightFrom && (
          <label className="mt-4 block text-sm font-bold">
            Where are you travelling from? <span className="font-medium text-mute">(optional)</span>
            <input
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              maxLength={60}
              disabled={writingLang !== null}
              placeholder="Malaysia"
              autoComplete="country-name"
              className="mt-2 h-11 w-full rounded-xl bg-mist px-3 text-base font-medium ring-1 ring-line"
            />
            <span className="mt-1 block text-xs font-medium text-mute">Used for the notes on entry, time difference and plugs.</span>
          </label>
        )}

        <div className="mt-5 grid gap-2">
          {current && current.changes > 0 && (
            <p className="rounded-xl bg-lime-soft p-3 text-sm text-lime-text">
              The plan has changed since this guide was written. The new parts show the plan&apos;s own notes{owner ? " until you rewrite it" : ""}.
            </p>
          )}

          {pdf ? (
            <>
              <a href={url} download={pdf.file.name} className={mainButton}>
                <Download className="size-5" /> Download PDF
              </a>
              {"canShare" in navigator && navigator.canShare({ files: [pdf.file] }) && (
                <button type="button" onClick={() => share(pdf.file)} className="flex h-12 items-center justify-center gap-2 rounded-[14px] font-bold text-forest ring-[1.5px] ring-line">
                  <Share2 className="size-4" /> Share or save to phone
                </button>
              )}
              {pdf.photosBusy && (
                <p className="text-sm text-mute">
                  The photo library was busy, so some photos are missing.{" "}
                  <button type="button" disabled={makingThis} onClick={() => make(key)} className="font-bold text-forest underline disabled:opacity-60">
                    {makingThis ? "Trying again…" : "Try again"}
                  </button>
                </p>
              )}
            </>
          ) : makingThis ? (
            <button type="button" disabled className={mainButton}>
              <Spinner className="size-4" /> Finding photos and making the PDF…
            </button>
          ) : kind === "basic" || (current && !writingThis) ? (
            <>
              <button type="button" onClick={() => make(key)} className={mainButton}>
                {kind === "basic" ? "Make my basic guide" : "Get my PDF guide"}
              </button>
              <p className={note}>{kind === "basic" ? "Free, no AI." : `Your ${language.label} guide is written. This makes the PDF from your latest plan, free.`}</p>
            </>
          ) : null}

          {kind === "full" && !current && confirm && !makingThis && (
            <>
              <button type="button" disabled={writingLang !== null} onClick={() => setAsking(true)} className={mainButton}>
                {writingThis ? <Spinner className="size-4" /> : <Sparkles className="size-5" />} {writingThis ? "Writing your guide…" : "Write my full guide"}
              </button>
              {!writingThis && flightFrom && <p className={note}>Entry and plug notes are for travellers from {flightFrom}, from your flight.</p>}
            </>
          )}
          {current && confirm && !makingThis && (
            <div className="mt-3 grid gap-2 border-t border-line pt-3">
              <button type="button" disabled={writingLang !== null} onClick={() => setAsking(true)} className="flex h-11 items-center justify-center gap-2 text-sm font-bold text-forest disabled:opacity-60">
                {writingThis ? <Spinner className="size-4" /> : <RefreshCw className="size-4" />} {writingThis ? "Writing new text…" : "Rewrite with AI"}
              </button>
              {!writingThis && <p className={note}>Only if you want new text, for example after changing your plan. Uses 1 more AI edit and replaces this {language.label} guide.</p>}
            </div>
          )}
          {writingThis && <p className={note}>This can take a minute or two. Keep this page open, and the PDF appears here when it&apos;s ready.</p>}
          {kind === "full" && writingLang && !writingThis && <p className={note}>Your {GUIDE_LANGS.find((l) => l.id === writingLang)!.label} guide is still being written.</p>}

          {kind === "full" && !current && !confirm && !notSetUp && (
            <p className="rounded-xl bg-mist p-3 text-sm text-mute ring-1 ring-line">
              {owner ? "Claude isn't connected right now, so the full guide can't be written." : `The trip's owner hasn't written the ${language.english} guide yet.`}
            </p>
          )}
          {kind === "full" && notSetUp && <p className="rounded-xl bg-mist p-3 text-sm text-mute ring-1 ring-line">{notSetUp}</p>}
          {errors[key] && (
            <p role="alert" className="text-sm font-semibold text-coral-text">
              {errors[key]}
            </p>
          )}
        </div>
        <p className="mt-4 text-xs text-mute">The guide shows your hotel and ticket times, so share it with people you trust. Photos come from Wikimedia Commons, so small places may have none.</p>
      </section>

      {pdf && url && (
        <aside className="hidden xl:block">
          <iframe src={`${url}#toolbar=0&view=FitH`} title="Guide preview" className="h-[75dvh] w-full rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]" />
        </aside>
      )}

      {asking && confirm && (
        <ConfirmSheet
          title={confirm.title}
          detail={confirm.detail}
          footnote="Making and downloading the PDF afterwards is free. If writing fails, it is not counted."
          allowed={confirm.allowed}
          pending={writingLang !== null}
          onCancel={() => setAsking(false)}
          onConfirm={write}
        >
          <p className="mt-2 rounded-xl bg-mist p-3 text-sm font-semibold ring-1 ring-line">
            {current ? "Rewrite" : "Write"} the guide in {language.english}
          </p>
        </ConfirmSheet>
      )}
    </div>
  );
}
