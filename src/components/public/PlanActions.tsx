"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { Flag, Heart, Luggage } from "lucide-react";
import { copyPlan, countPlanView, likePlan, reportPlan } from "@/app/public-actions";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import type { ReportReason } from "@/lib/public/types";
import { ShareLink } from "./ShareTrip";

export function PlanActions({ slug, title, likes, liked, mine }: { slug: string; title: string; likes: number; liked: boolean; mine: boolean }) {
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState({ likes, liked });
  const [shown, show] = useOptimistic(now);
  const [pending, start] = useTransition();
  const toggle = () =>
    start(async () => {
      const next = { liked: !now.liked, likes: now.likes + (now.liked ? -1 : 1) };
      show(next);
      const r = await likePlan(slug, next.liked);
      if (r.ok) setNow(next);
      setError(r.ok ? null : r.error);
    });
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setCopying(true)} className="inline-flex h-11 items-center gap-2 rounded-[14px] bg-lime px-4 text-sm font-extrabold text-forest">
          <Luggage className="size-4" /> Use this plan
        </button>
        <button
          type="button"
          onClick={toggle}
          disabled={mine || pending}
          aria-pressed={mine ? undefined : shown.liked}
          aria-label={mine ? `${shown.likes} likes. You can't like your own plan` : `Like, ${shown.likes} so far`}
          title={mine ? "You can't like your own plan" : undefined}
          className={`inline-flex h-11 items-center gap-2 rounded-[14px] px-4 text-sm font-bold ${
            mine ? "bg-line/60 text-mute" : shown.liked ? "bg-coral-soft text-coral-text ring-1 ring-coral" : "bg-card text-forest ring-1 ring-line"
          }`}
        >
          <Heart className={`size-4 ${shown.liked ? "fill-coral text-coral" : ""}`} /> {shown.likes}
        </button>
        <ShareLink slug={slug} title={title} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-coral-text">
          {error}
        </p>
      )}
      {copying && <CopySheet slug={slug} onClose={() => setCopying(false)} />}
    </div>
  );
}

function CopySheet({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [startDate, setStartDate] = useState("");
  const [adults, setAdults] = useState("2");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = "mt-1 h-12 w-full rounded-[14px] bg-mist px-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest";
  return (
    <Sheet title="Make this trip yours" onClose={onClose}>
      <p className="mt-1 text-sm text-mute">You get your own private copy to change. It&apos;s free and doesn&apos;t use up one of your AI plans.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await copyPlan(slug, { startDate, adults: Number(adults) });
            if (r && !r.ok) setError(r.error);
          });
        }}
      >
        <div className="mt-4 grid grid-cols-[2fr_1fr] gap-3">
          <label className="text-sm font-bold">
            First day
            <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
          </label>
          <label className="text-sm font-bold">
            Travellers
            <input type="number" required min={1} max={20} inputMode="numeric" value={adults} onChange={(e) => setAdults(e.target.value)} className={field} />
          </label>
        </div>
        <p className="mt-2 text-xs text-mute">Opening hours can differ on your dates, so check them before you go.</p>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-coral-text">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-60">
          {pending && <Spinner className="size-4" />} Add to my trips
        </button>
      </form>
    </Sheet>
  );
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "private", label: "Shows someone's private information" },
  { value: "offensive", label: "Offensive or hateful" },
  { value: "spam", label: "Spam or advertising" },
  { value: "unsafe", label: "Unsafe or illegal" },
];

export function ReportButton({ slug, commentId }: { slug: string; commentId?: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const what = commentId ? "comment" : "plan";
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMessage(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 text-xs font-semibold text-mute hover:text-ink"
      >
        <Flag className="size-3" /> Report<span className="sr-only"> this {what}</span>
      </button>
      {open && (
        <Sheet title={`Report this ${what}`} onClose={() => setOpen(false)}>
          {message ? (
            <p role="status" className="mt-3 text-sm">
              {message}
            </p>
          ) : (
            <div className="mt-3 grid gap-2">
              {REASONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await reportPlan(slug, r.value, commentId);
                      setMessage(res.ok ? "Thank you. Jom will take a look." : res.error);
                    })
                  }
                  className="rounded-[14px] bg-mist px-4 py-3 text-left text-sm font-bold ring-1 ring-line disabled:opacity-60"
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

/** Counts one view per browser session. Renders nothing. */
export function CountView({ slug }: { slug: string }) {
  useEffect(() => {
    const key = `jom-seen-${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return; // Storage blocked: not counting beats counting every reload.
    }
    void countPlanView(slug);
  }, [slug]);
  return null;
}
