"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, Copy, EyeOff, Globe, Share2 } from "lucide-react";
import { publishTrip, takeDownPlan } from "@/app/public-actions";
import { Card } from "@/components/form/fields";
import { Spinner } from "@/components/ui/Spinner";
import { INTRO_MAX, type PublicPlan, TITLE_MAX } from "@/lib/public/types";
import { PublicPlanView } from "./PublicPlanView";

export type Published = { slug: string; upToDate: boolean };
type Details = { title: string; authorName: string; intro: string };

/** The owner's share page: what goes public, an exact preview, then Publish. */
export function ShareTrip({
  tripId,
  initial,
  tipsOn,
  travelOn,
  previews,
  published,
}: {
  tripId: string;
  initial: Details;
  tipsOn: boolean;
  travelOn: boolean;
  /** Made on the server by the same code that publishes, so the preview is exact. */
  previews: { tips: boolean; travel: boolean; plan: PublicPlan }[];
  published: Published | null;
}) {
  const [details, setDetails] = useState(initial);
  const [includeTips, setIncludeTips] = useState(tipsOn);
  const [includeTravel, setIncludeTravel] = useState(travelOn);
  const [saved, setSaved] = useState({ ...initial, includeTips: tipsOn, includeTravel: travelOn });
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Details>) => {
    setDetails((d) => ({ ...d, ...patch }));
    setWarning(null);
  };
  const changed = !published?.upToDate || includeTips !== saved.includeTips || includeTravel !== saved.includeTravel || (["title", "authorName", "intro"] as const).some((k) => details[k].trim() !== saved[k].trim());
  const publish = (confirmed: boolean) =>
    start(async () => {
      setError(null);
      setWarning(null);
      const input = { ...details, includeTips, includeTravel };
      const r = await publishTrip(tripId, input, confirmed);
      if (r.ok) setSaved(input);
      else if ("warn" in r) setWarning(r.error);
      else setError(r.error);
    });
  const takeDown = () =>
    start(async () => {
      const r = await takeDownPlan(tripId);
      setAsking(false);
      setError(r.ok ? null : r.error);
    });
  const preview = previews.find((p) => p.tips === includeTips && p.travel === includeTravel)!.plan;
  const withTravel = previews.find((p) => p.travel)!.plan;
  const stayNames = [...new Set(withTravel.stays.filter((s) => s.hotel).map((s) => s.areaName))];
  const hasTravel = Boolean(withTravel.transport) || stayNames.length > 0;
  const field = "mt-1 w-full rounded-[14px] bg-mist px-3 py-2.5 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest";

  return (
    <div className="mt-6 grid gap-6">
      {published && <PublicLink slug={published.slug} title={saved.title} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="How it looks">
          <div className="grid gap-3">
            <label className="text-sm font-bold">
              Title
              <input value={details.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} className={field} />
            </label>
            <label className="text-sm font-bold">
              Shown as
              <input value={details.authorName} maxLength={40} onChange={(e) => set({ authorName: e.target.value })} className={field} />
              <span className="mt-1 block text-xs font-medium text-mute">Everyone sees this name. It doesn&apos;t have to be your real one.</span>
            </label>
            <label className="text-sm font-bold">
              Introduction <span className="font-medium text-mute">(optional)</span>
              <textarea
                value={details.intro}
                rows={3}
                maxLength={INTRO_MAX}
                placeholder="What makes this trip good?"
                onChange={(e) => set({ intro: e.target.value })}
                className={`${field} resize-none`}
              />
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={includeTips} onChange={(e) => setIncludeTips(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-forest" />
              <span>
                <b>Include the tips on each stop</b>
                <span className="block text-xs text-mute">Tips that seem to mention bookings, health, family or dates are left out.</span>
              </span>
            </label>
            <label className={`flex items-start gap-3 text-sm ${hasTravel ? "" : "text-mute"}`}>
              <input
                type="checkbox"
                checked={includeTravel}
                disabled={!hasTravel && !includeTravel}
                onChange={(e) => setIncludeTravel(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-forest"
              />
              <span>
                <b>Include my stays and transport</b>
                <span className="block text-xs text-mute">
                  {hasTravel
                    ? "The names and map positions of your stays, and the route and time of day of flights, trains, buses, ferries and hired cars. Your dates stay private. If you haven't travelled yet, sharing after the trip is safer."
                    : "This trip has no booked stay, ticket or hired car that can be shared."}
                </span>
                {includeTravel && stayNames.length > 0 && (
                  <span className="mt-1 block text-xs font-semibold text-forest">
                    Everyone will see these stays exactly as you typed them. Untick the box if one is a private home: {stayNames.join(", ")}
                  </span>
                )}
              </span>
            </label>
          </div>
        </Card>
        <Card title="What goes public">
          <ul className="grid gap-3 text-sm">
            <li className="flex gap-3">
              <Globe className="mt-0.5 size-5 shrink-0 text-lime-text" />
              <span>
                <b>Anyone can see</b> the places, their order and times, how to get between them, and {includeTravel ? "where you stayed and how you travelled" : "areas Jom suggested to stay in"}. Search engines may show it too.
              </span>
            </li>
            <li className="flex gap-3">
              <EyeOff className="mt-0.5 size-5 shrink-0 text-coral-text" />
              <span>
                <b>Always left out:</b> your dates, who&apos;s going, {includeTravel ? "anything you paid" : "stays and tickets you booked"}, allergies and diet, day notes, chat, budget and guide.
              </span>
            </li>
          </ul>
          <p className="mt-3 text-xs text-mute">Later changes to your trip stay private until you update the public plan. Check the preview below before you publish.</p>
          {warning && (
            <div role="alert" className="mt-3 rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">
              {warning}
              <button type="button" disabled={pending} onClick={() => publish(true)} className="mt-2 block font-extrabold underline">
                It&apos;s fine, publish it
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={pending || !changed}
            onClick={() => publish(false)}
            className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-50"
          >
            {pending ? <Spinner className="size-4" /> : <Globe className="size-5" />}
            {!published ? "Publish" : changed ? "Update public plan" : "Public plan is up to date"}
          </button>
          {error && (
            <p role="alert" className="mt-2 text-sm font-semibold text-coral-text">
              {error}
            </p>
          )}
          {published &&
            (asking ? (
              <div role="alertdialog" aria-label="Stop sharing this plan?" className="mt-3 rounded-xl bg-coral-soft p-3 text-coral-text">
                <p className="font-extrabold">Stop sharing this plan?</p>
                <p className="mt-1 text-xs">The link stops working, and its likes and comments are deleted. Your trip stays, and so do copies people already made.</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={pending} onClick={() => setAsking(false)} className="h-9 flex-1 rounded-[10px] bg-card text-sm font-bold text-forest ring-1 ring-line">
                    Keep sharing
                  </button>
                  <button type="button" disabled={pending} onClick={takeDown} className="h-9 flex-1 rounded-[10px] bg-coral-text text-sm font-bold text-white">
                    Stop sharing
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setAsking(true)} className="mt-3 w-full text-center text-sm font-bold text-coral-text">
                Stop sharing
              </button>
            ))}
        </Card>
      </div>
      <section aria-label="Preview">
        <p className="text-xs font-bold uppercase tracking-wider text-mute">Preview: exactly what others see</p>
        <h2 className="mt-1 text-xl font-extrabold">{details.title || "Untitled plan"}</h2>
        <p className="text-sm text-mute">by {details.authorName || "…"}</p>
        {details.intro && <p className="mt-2 max-w-prose whitespace-pre-line text-sm">{details.intro}</p>}
        <PublicPlanView plan={preview} />
      </section>
    </div>
  );
}

function PublicLink({ slug, title }: { slug: string; title: string }) {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-[18px] bg-forest p-4 text-white">
      <Globe className="size-6 shrink-0 text-lime" />
      <p className="min-w-40 flex-1">
        <b className="block">This plan is public</b>
        <Link href={`/p/${slug}`} className="text-sm text-lime underline underline-offset-2">
          Open the public page
        </Link>
      </p>
      <ShareLink slug={slug} title={title} />
    </section>
  );
}

/** The phone's share menu where there is one, otherwise copies the link. */
export function ShareLink({ slug, title }: { slug: string; title: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const share = async () => {
    const url = `${window.location.origin}/p/${slug}`;
    if (typeof navigator.share === "function") {
      // Closing the share menu is not an error.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).then(
      () => setState("copied"),
      () => setState("failed"),
    );
  };
  return (
    <button type="button" onClick={share} className="inline-flex h-11 items-center gap-2 rounded-[14px] bg-card px-4 text-sm font-bold text-forest ring-1 ring-line">
      {state === "copied" ? <Check className="size-4" /> : state === "failed" ? <Copy className="size-4" /> : <Share2 className="size-4" />}
      <span aria-live="polite">{state === "copied" ? "Link copied" : state === "failed" ? "Copy it from the address bar" : "Share link"}</span>
    </button>
  );
}
