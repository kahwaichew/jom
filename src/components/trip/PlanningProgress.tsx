"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { PlanStage } from "@/lib/domain/schemas";
import { loaderLines } from "@/lib/trips/loader-lines";
import { PackingScene } from "./PackingScene";

const ORDER: PlanStage[] = ["queued", "places", "planning", "checking", "finishing"];
/** After this long, say that it is slower than usual instead of repeating the same promise. */
const SLOW_AFTER_S = 5 * 60;
/** One line and one packed item. Keep in step with --jom-pack-beat in globals.css. */
const LINE_MS = 4_800;

/**
 * The wait while a plan is written: which step it is on, how long it has been,
 * and that leaving is fine. `stage` is what the job last reported; null when
 * it can't report (the steps are then listed without marks, not guessed).
 * The suitcase and its lines are for company only; the checklist is the truth.
 */
export function PlanningProgress({ city, stage, startedAt }: { city: string; stage: PlanStage | null; startedAt: string }) {
  const seconds = useSecondsSince(startedAt);
  const beat = useBeat(LINE_MS);
  const lines = loaderLines(stage, city);
  const line = lines[beat % lines.length];
  const slow = seconds !== null && seconds > SLOW_AFTER_S;
  const steps: { stage: PlanStage; label: string }[] = [
    { stage: "places", label: `Finding places worth your time in ${city}` },
    { stage: "planning", label: "Planning each day around your style" },
    { stage: "checking", label: "Checking opening hours and travel times" },
    { stage: "finishing", label: "Putting every stop on the map" },
  ];
  const at = stage ? ORDER.indexOf(stage) : -1;
  return (
    <section className="mx-auto mt-6 max-w-xl overflow-hidden rounded-[18px] bg-card text-center shadow-[0_0_0_1px_var(--color-line)]">
      <div className="grid justify-items-center gap-3 bg-lime px-4 pb-5 pt-4" aria-hidden="true">
        <PackingScene item={line.item} beat={beat} />
        <p key={line.text} className="jom-pack-line grid min-h-[2lh] max-w-[17rem] place-items-center text-balance text-xl font-extrabold leading-tight text-forest">
          {line.text}
        </p>
      </div>
      <div className="grid justify-items-center gap-5 p-5 md:p-8">
      <div>
        <h2 className="text-lg font-extrabold">Planning {city}</h2>
        <p className="mt-1 text-sm text-mute">
          {slow ? "This one is taking longer than usual, and we're still on it." : "This usually takes a few minutes."}
          <span className="block tabular-nums">{seconds !== null ? `${clock(seconds)} so far` : "\u00a0"}</span>
        </p>
      </div>
      <p className="max-w-sm rounded-[14px] bg-mist px-4 py-3 text-sm text-forest">
        <strong>You can close Jom or switch apps.</strong> Planning carries on, and your plan will be waiting in Your trips.
        {slow && " If it can't finish, we'll stop and give your plan credit back."}
      </p>
      <ol className="grid w-full max-w-xs gap-3 text-left text-sm">
        {steps.map((s) => {
          const i = ORDER.indexOf(s.stage);
          const done = at > i;
          const now = at === i;
          return (
            <li key={s.stage} aria-current={now ? "step" : undefined} className={`flex items-start gap-3 ${now ? "font-bold text-ink" : done ? "text-forest" : "text-mute"}`}>
              <span className={`mt-px grid size-5 shrink-0 place-items-center rounded-full ${done ? "bg-lime text-forest" : now ? "bg-lime-soft ring-2 ring-lime" : "ring-[1.5px] ring-line"}`}>
                {done && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span>
                {s.label}
                {done && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      </div>
    </section>
  );
}

/** Whole seconds since a time; null on the server, so the first paint matches. */
function useSecondsSince(iso: string): number | null {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000)));
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [iso]);
  return seconds;
}

/** Counts up once every `ms`, starting at 0 on the server too. */
function useBeat(ms: number): number {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setBeat((b) => b + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return beat;
}

function clock(s: number) {
  const m = Math.floor(s / 60);
  return m === 0 ? `${s} sec` : `${m} min ${s % 60} sec`;
}
