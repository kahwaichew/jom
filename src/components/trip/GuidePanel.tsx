"use client";

import { useEffect, useState, useTransition } from "react";
import { Download, FileText, RefreshCw, Share2, Sparkles } from "lucide-react";
import { writeGuide } from "@/app/guide-actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { Spinner } from "@/components/ui/Spinner";
import { GUIDE_LANGS, type GuideLang } from "@/lib/guide/types";

type Made = { lang: GuideLang; version: string; file: File; photosBusy: boolean };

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
 * The Guide tab: pick a language, have Claude write the guide (1 AI edit, after
 * the cost sheet), which makes the PDF right away. Making it again is free.
 */
export function GuidePanel({
  tripId,
  owner,
  confirm,
  notSetUp,
  flightFrom,
  from: savedFrom,
  written,
  version,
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
  /** Changes with the plan or the guide's text. A PDF made from an earlier version is dropped. */
  version: string;
}) {
  const [lang, setLang] = useState<GuideLang>(GUIDE_LANGS.find((l) => written[l.id])?.id ?? "en");
  const [from, setFrom] = useState(savedFrom);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [writing, startWriting] = useTransition();
  const [making, startMaking] = useTransition();

  const current = written[lang];
  const language = GUIDE_LANGS.find((l) => l.id === lang)!;
  const busy = writing || making;
  const pdf = made?.lang === lang && made.version === version ? made : null;
  const url = useFileUrl(pdf?.file);
  // Without Claude's text the guide holds the plan's own notes, which are in English.
  const canMake = Boolean(current) || lang === "en";

  const make = async () => {
    setError(null);
    try {
      const res = await fetch(`/trips/${tripId}/guide/pdf?lang=${lang}`);
      if (!res.ok || !res.headers.get("Content-Type")?.includes("pdf")) throw new Error();
      // The server's name and version, not this render's: right after writing, both are newer there.
      const name = decodeURIComponent(res.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''(\S+)/)?.[1] ?? "Jom%20guide.pdf");
      const file = new File([await res.blob()], name, { type: "application/pdf" });
      setMade({ lang, version: res.headers.get("X-Guide-Version") ?? "", file, photosBusy: res.headers.get("X-Photos-Busy") === "1" });
    } catch {
      setError(navigator.onLine ? "Jom couldn't make the PDF. Please try again." : "You seem to be offline. The PDF needs a connection the first time.");
    }
  };
  const write = () => {
    setAsking(false);
    setError(null);
    startWriting(async () => {
      try {
        const r = await writeGuide(tripId, lang, from);
        if (!r.ok) return setError(r.error);
        startMaking(make);
      } catch {
        setError("The connection dropped while writing. Reload this page to see if the guide is ready.");
      }
    });
  };
  const share = async () => {
    if (!pdf) return;
    try {
      await navigator.share({ files: [pdf.file], title: pdf.file.name.replace(/\.pdf$/, "") });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Sharing didn't work here. Download the PDF instead.");
    }
  };

  return (
    <div className="mt-4 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <section className="rounded-[18px] bg-card p-5 shadow-[0_0_0_1px_var(--color-line)]">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <FileText className="size-5 text-lime-text" /> PDF travel guide
        </h2>
        <p className="mt-1 text-sm text-mute">One long page to save or send: what to prepare, each day&apos;s timetable, and every place with an introduction, photos and tips.</p>

        <fieldset className="mt-5" disabled={busy}>
          <legend className="text-sm font-bold">Guide language</legend>
          <div className="mt-2 flex gap-2">
            {GUIDE_LANGS.map((l) => (
              <label
                key={l.id}
                className={`flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${lang === l.id ? "bg-forest text-lime" : "text-forest ring-[1.5px] ring-line"}`}
              >
                <input type="radio" name="guide-lang" value={l.id} checked={lang === l.id} onChange={() => { setLang(l.id); setError(null); }} className="sr-only" />
                <span lang={l.id}>{l.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {confirm && !flightFrom && (
          <label className="mt-4 block text-sm font-bold">
            Where are you travelling from? <span className="font-medium text-mute">(optional)</span>
            <input
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              maxLength={60}
              disabled={busy}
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
              The plan has changed since this guide was written. The new parts show the plan&apos;s own notes{owner ? " until you write it again" : ""}.
            </p>
          )}
          {!current && confirm && (
            <div className={pdf ? "order-1 mt-3 grid gap-2 border-t border-line pt-4" : "mb-3 grid gap-2"}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setAsking(true)}
                className={`flex h-12 items-center justify-center gap-2 rounded-[14px] font-extrabold disabled:opacity-60 ${pdf ? "bg-forest text-lime" : "bg-lime text-forest"}`}
              >
                {writing ? <Spinner className="size-4" /> : <Sparkles className="size-5" />} {writing ? "Writing your guide…" : "Write my full guide"}
              </button>
              {!writing && (
                <p className="text-center text-xs text-mute">
                  {pdf && "The PDF above is the basic one. "}Uses AI. Adds what to prepare, an introduction to every place and tips, in {language.label}.
                  {flightFrom && ` Entry and plug notes are for travellers from ${flightFrom}, from your flight.`}
                </p>
              )}
            </div>
          )}
          {pdf ? (
            <>
              <a href={url} download={pdf.file.name} className="flex h-12 items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest">
                <Download className="size-5" /> Download PDF
              </a>
              {"canShare" in navigator && navigator.canShare({ files: [pdf.file] }) && (
                <button type="button" onClick={share} className="flex h-12 items-center justify-center gap-2 rounded-[14px] font-bold text-forest ring-[1.5px] ring-line">
                  <Share2 className="size-4" /> Share or save to phone
                </button>
              )}
              {pdf.photosBusy && (
                <p className="text-sm text-mute">
                  The photo library was busy, so some photos are missing.{" "}
                  <button type="button" disabled={making} onClick={() => startMaking(make)} className="font-bold text-forest underline disabled:opacity-60">
                    {making ? "Trying again…" : "Try again"}
                  </button>
                </p>
              )}
            </>
          ) : (
            <>
              {canMake && !(writing && !current) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => startMaking(make)}
                  className={`flex h-12 items-center justify-center gap-2 rounded-[14px] disabled:opacity-60 ${current ? "bg-lime font-extrabold text-forest" : "font-bold text-forest ring-[1.5px] ring-line"}`}
                >
                  {making && <Spinner className="size-4" />} {making ? "Finding photos and making the PDF…" : current ? "Get my PDF guide" : "Make a basic PDF, free"}
                </button>
              )}
              {current && !busy && <p className="text-center text-xs text-mute">Your {language.label} guide is written. This makes the PDF from your latest plan, free.</p>}
              {canMake && !current && !writing && <p className="text-center text-xs text-mute">No AI. Your timetable, photos and the short notes already in your plan, in English.</p>}
            </>
          )}
          {writing && <p className="order-1 text-center text-xs text-mute">This can take a minute or two. Keep this page open, and the PDF appears here when it&apos;s ready.</p>}
          {current && confirm && !making && (
            <div className="mt-3 grid gap-2 border-t border-line pt-3">
              <button type="button" disabled={busy} onClick={() => setAsking(true)} className="flex h-11 items-center justify-center gap-2 text-sm font-bold text-forest disabled:opacity-60">
                {writing ? <Spinner className="size-4" /> : <RefreshCw className="size-4" />} {writing ? "Writing new text…" : "Rewrite with AI"}
              </button>
              {!writing && <p className="text-center text-xs text-mute">Only if you want new text, for example after changing your plan. Uses 1 more AI edit and replaces this {language.label} guide.</p>}
            </div>
          )}
          {!current && !confirm && !notSetUp && (
            <p className="rounded-xl bg-mist p-3 text-sm text-mute ring-1 ring-line">
              {owner ? "Claude isn't connected right now, so the full guide can't be written." : `The trip's owner hasn't written the ${language.english} guide yet.`}
            </p>
          )}
          {notSetUp && <p className="rounded-xl bg-mist p-3 text-sm text-mute ring-1 ring-line">{notSetUp}</p>}
          {error && (
            <p role="alert" className="order-1 text-sm font-semibold text-coral-text">
              {error}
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
          pending={writing}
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
