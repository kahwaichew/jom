"use client";

import { useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, CircleHelp, FileText, Plus, Sparkles } from "lucide-react";
import { createTrip } from "@/app/actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import type { Budget, Focus, OtherBooking, Pace, TripDay } from "@/lib/domain/schemas";
import type { CoverageInfo } from "@/lib/maps/coverage";
import type { Destination } from "@/lib/maps/destinations";
import { addDays } from "@/lib/planner/time";
import { MONTHLY_IMPORTS } from "@/lib/saved/types";
import type { TripFill } from "@/lib/trips/fill";
import { blankDay, type DayDraft, newKey, outlineProblems, outlineToTrip, splitDays, withoutKey } from "@/lib/trips/outline";
import { DayEditor } from "./DayEditor";
import { DestinationSearch } from "./DestinationSearch";
import { Card, Chip, DateField, RemoveButton, Segmented, Stepper } from "./fields";
import { BUDGETS, DIETARY, FOCUSES, PACES } from "./options";
import { PastePlan } from "./PastePlan";

type Step = "start" | "paste" | "scratch" | "outline" | "details";
type StayDraft = { key: number; name: string; checkIn: string; checkOut: string };
type TicketDraft = { key: number; mode: "train" | "flight" | "bus" | "ferry"; from: string; to: string; departAt: string; arriveAt: string };
type BookingDraft = OtherBooking & { key: number };
type Question = TripFill["questions"][number] & { answer?: string };

type Props = {
  confirm: { title: string; detail: string; allowed: boolean };
  defaultStartDate: string;
  minDate: string;
  coverage: CoverageInfo;
  /** Longest trip this account can plan. */
  maxDays: number;
  maxDaysLabel: string;
};

const STEP_NUMBER: Record<Step, number> = { start: 1, paste: 2, scratch: 2, outline: 3, details: 4 };

const input = "h-11 min-w-0 flex-1 rounded-lg bg-mist px-3 text-base outline-none ring-1 ring-line focus:ring-2 focus:ring-forest md:text-sm";

/**
 * New trip, day by day (ADR 0023). Two ways in, one outline:
 * "I have a plan or bookings" reads the traveller's own plan into the outline,
 * "Start from scratch" asks where, when and who. Both end on the day-by-day
 * outline, then bookings and style, then Generate.
 */
export function NewTripFlow({ confirm, defaultStartDate, minDate, coverage, maxDays, maxDaysLabel }: Props) {
  const [step, setStep] = useState<Step>("start");
  const [from, setFrom] = useState<"paste" | "scratch">("paste");
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [days, setDays] = useState<DayDraft[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [places, setPlaces] = useState<{ key: number; destination: Destination | null }[]>([{ key: newKey(), destination: null }]);
  const [length, setLength] = useState(5);
  const [stays, setStays] = useState<StayDraft[]>([]);
  const [tickets, setTickets] = useState<TicketDraft[]>([]);
  const [bookings, setBookings] = useState<BookingDraft[]>([]);
  const [notes, setNotes] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [importsLeft, setImportsLeft] = useState<number | undefined>();
  const [adults, setAdults] = useState(2);
  const [elders, setElders] = useState(0);
  const [infants, setInfants] = useState(0);
  const [pace, setPace] = useState<Pace>("normal");
  const [focus, setFocus] = useState<Focus[]>(["food", "sights"]);
  const [budget, setBudget] = useState<Budget>("mid");
  const [allergies, setAllergies] = useState("");
  const [dietary, setDietary] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const problems = outlineProblems(days, coverage, maxDays, maxDaysLabel);
  const dateOf = (i: number) => addDays(startDate, i);
  const go = (next: Step) => {
    setStep(next);
    setError(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  /** What an import read: the outline, bookings and notes, questions and assumptions. */
  const applyFill = (f: TripFill, left?: number) => {
    const key = newKey() * 1000;
    if (f.itinerary.length) setDays(f.itinerary.map((d) => ({ ...d, key: newKey() })));
    else if (f.legs.length) setDays(f.legs.flatMap((l) => splitDays([l], l.days)));
    else setDays((cur) => (cur.length ? cur : [blankDay(), blankDay(), blankDay()]));
    if (f.startDate) setStartDate(f.startDate);
    setStays(f.stays.map((s, i) => ({ key: key + i, ...s })));
    setTickets(f.tickets.map((t, i) => ({ key: key + 100 + i, ...t })));
    setBookings(f.otherBookings.map((b, i) => ({ key: key + 200 + i, ...b })));
    if (f.travellerNotes) setNotes(f.travellerNotes);
    if (f.adults !== undefined) setAdults(f.adults);
    if (f.elders !== undefined) setElders(f.elders);
    if (f.infants !== undefined) setInfants(f.infants);
    if (f.pace) setPace(f.pace);
    if (f.focus) setFocus(f.focus);
    if (f.budget) setBudget(f.budget);
    if (f.dietary) setDietary(f.dietary);
    if (f.allergies) setAllergies(f.allergies);
    setQuestions(f.questions);
    setAssumptions([...f.notes, ...f.assumptions]);
    setImportsLeft(left);
    go("outline");
  };

  const answer = (i: number, a: string) => {
    setQuestions((cur) => cur.map((q, j) => (j === i ? { ...q, answer: a } : q)));
    setNotes((cur) => `${cur.trim()}\n${questions[i].question} ${a}`.trim().slice(0, 4000));
  };

  const startScratch = () => {
    const picked = places.flatMap((p) => (p.destination ? [{ city: p.destination.city, country: p.destination.country }] : []));
    setDays(splitDays(picked, length));
    setQuestions([]);
    setAssumptions([]);
    go("outline");
  };

  const setDay = (key: number, patch: Partial<DayDraft>) => setDays((cur) => cur.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await createTrip({
        ...outlineToTrip(days),
        startDate,
        adults, elders, infants, pace, focus, budget, allergies, dietary,
        bookedStays: stays.filter((b) => b.name.trim() && b.checkIn && b.checkOut).map(({ name, checkIn, checkOut }) => ({ name, checkIn, checkOut })),
        tickets: tickets
          .filter((t) => t.from.trim() && t.to.trim() && t.departAt)
          .map(({ mode, from, to, departAt, arriveAt }) => ({ mode, from, to, departAt, arriveAt: arriveAt || undefined })),
        otherBookings: bookings.filter((b) => b.title.trim().length >= 2).map(withoutKey),
        travellerNotes: notes,
      });
      // createTrip redirects on success, so reaching here means it returned an error.
      if (res?.error) {
        setError(res.error);
        setSheetOpen(false);
      }
    });
  };

  const back = { paste: "start", scratch: "start", outline: from, details: "outline", start: "start" } as const;

  return (
    <div className="mx-auto mt-4 max-w-2xl lg:max-w-4xl">
      {step !== "start" && (
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => go(back[step])} aria-label="Back" className="grid size-10 shrink-0 place-items-center rounded-full bg-card ring-1 ring-line">
            <ChevronLeft className="size-5" />
          </button>
          <ol className="flex flex-1 gap-1.5" aria-label={`Step ${STEP_NUMBER[step]} of 4`}>
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className={`h-1.5 flex-1 rounded-full ${n <= STEP_NUMBER[step] ? "bg-forest" : "bg-line"}`} />
            ))}
          </ol>
        </div>
      )}

      {step === "start" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Door
            dark
            icon={<FileText className="size-5" />}
            title="I have a plan or bookings"
            text="Paste your itinerary, booking emails or notes, or add screenshots. Jom lays it out day by day."
            action="Paste my plan"
            onClick={() => {
              setFrom("paste");
              go("paste");
            }}
          />
          <Door
            icon={<Sparkles className="size-5" />}
            title="Start from scratch"
            text="Tell Jom where, when and who. Jom plans the rest."
            action="Ask me 3 questions"
            onClick={() => {
              setFrom("scratch");
              go("scratch");
            }}
          />
          <p className="text-center text-sm text-mute md:col-span-2">Both end on the same day-by-day outline, which you can change before generating.</p>
        </div>
      )}

      {step === "paste" && (
        <section>
          <StepTitle title="Paste your plan" sub="Text, booking emails, screenshots or PDFs. Nothing gets lost." />
          <PastePlan
            onFill={applyFill}
            onSkip={() => {
              setDays((cur) => (cur.length ? cur : [blankDay(), blankDay(), blankDay()]));
              go("outline");
            }}
          />
        </section>
      )}

      {step === "scratch" && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <StepTitle title="Start from scratch" sub="Three quick questions." />
          <Card title="Where to?">
            <ul className="grid gap-2">
              {places.map((p, i) => (
                <li key={p.key} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <DestinationSearch value={p.destination} onChange={(d) => setPlaces((cur) => cur.map((x) => (x.key === p.key ? { ...x, destination: d } : x)))} />
                  </div>
                  {i > 0 && <RemoveButton label="Remove place" onClick={() => setPlaces((cur) => cur.filter((x) => x.key !== p.key))} />}
                </li>
              ))}
            </ul>
            {places.length < 5 && (
              <button type="button" className="mt-2 flex items-center gap-1.5 text-sm font-bold text-lime-text" onClick={() => setPlaces((cur) => [...cur, { key: newKey(), destination: null }])}>
                <Plus className="size-4" /> Add another place
              </button>
            )}
            <p className="mt-1 text-xs text-mute">In the order you want to go. You can change each day next.</p>
          </Card>
          <Card title="When?">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-bold">First day</span>
                <input
                  type="date"
                  min={minDate}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 h-12 w-full rounded-xl bg-mist px-3 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
                />
              </label>
              <Stepper label="Days" value={length} min={1} max={maxDays} onChange={setLength} hint={maxDaysLabel} />
            </div>
          </Card>
          <Card title="Who's going?">
            <Travellers {...{ adults, setAdults, elders, setElders, infants, setInfants }} />
          </Card>
          <button
            type="button"
            disabled={!places.some((p) => p.destination)}
            onClick={startScratch}
            className="flex h-13 items-center justify-center gap-2 rounded-[14px] bg-forest text-base font-extrabold text-lime disabled:opacity-50"
          >
            Next <ChevronRight className="size-5" />
          </button>
        </section>
      )}

      {step === "outline" && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <StepTitle
            title="Your trip, day by day"
            sub={days.length ? `${days.length} ${days.length === 1 ? "day" : "days"} · ${shortDate(startDate)} to ${shortDate(dateOf(days.length - 1))}` : "Add your days"}
          />
          {questions.map((q, i) => (
            <div key={q.question} className="rounded-2xl bg-lime-soft p-3.5">
              <p className="flex items-start gap-2 text-sm font-bold text-forest">
                <CircleHelp className="mt-0.5 size-4 shrink-0" /> {q.question}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {q.options.map((o) => (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={q.answer === o}
                    disabled={q.answer !== undefined}
                    onClick={() => answer(i, o)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ${q.answer === o ? "bg-forest text-lime" : "bg-card text-forest ring-1 ring-line disabled:opacity-50"}`}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3 ring-1 ring-line">
            <span className="text-sm font-bold">First day</span>
            <input
              type="date"
              min={minDate}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-11 rounded-lg bg-mist px-3 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
            />
          </label>
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {days.map((d, i) => (
              <li key={d.key}>
                <DayRow day={d} number={i + 1} date={dateOf(i)} onOpen={() => setEditing(d.key)} />
              </li>
            ))}
          </ol>
          {days.length < maxDays && (
            <button
              type="button"
              className="flex items-center gap-1.5 justify-self-start text-sm font-bold text-lime-text"
              onClick={() => {
                const added = blankDay(days.at(-1)?.sleepIn ?? null);
                setDays((cur) => [...cur, added]);
                setEditing(added.key);
              }}
            >
              <Plus className="size-4" /> Add a day
            </button>
          )}
          {assumptions.length > 0 && <p className="text-xs text-mute">Jom assumed: {assumptions.join(" · ")}</p>}
          {importsLeft !== undefined && <p className="text-xs text-mute">{importsLeft} of {MONTHLY_IMPORTS} free imports left this month.</p>}
          {problems.length > 0 && days.length > 0 && (
            <ul role="status" className="grid gap-1 rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={problems.length > 0}
            onClick={() => go("details")}
            className="flex h-13 items-center justify-center gap-2 rounded-[14px] bg-forest text-base font-extrabold text-lime disabled:opacity-50"
          >
            Next: bookings and style <ChevronRight className="size-5" />
          </button>
        </section>
      )}

      {step === "details" && (
        <form
          className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (problems.length === 0) setSheetOpen(true);
          }}
        >
          <div className="lg:col-span-2">
            <StepTitle title="Bookings and style" sub="Jom plans around everything here." />
          </div>
          <Card title="Already booked? (optional)">
            <Bookings {...{ startDate, stays, setStays, tickets, setTickets, bookings, setBookings }} />
          </Card>
          <div className="grid min-w-0 content-start gap-4">
            <Card title="Your notes">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={notes ? 6 : 3}
                maxLength={4000}
                aria-label="Your notes"
                placeholder="Your own plan or wishes, for example: back to the hotel every night, sunrise at Seceda, no long hikes."
                className="w-full rounded-xl bg-mist px-3 py-2.5 text-base outline-none ring-1 ring-line focus:ring-2 focus:ring-forest md:text-sm"
              />
              <p className="mt-1 text-xs text-mute">Jom follows your plan and fills only the gaps.</p>
            </Card>
            <Card title="Who's going">
              <Travellers {...{ adults, setAdults, elders, setElders, infants, setInfants }} />
              <label className="mt-4 block">
                <span className="text-sm font-bold">Allergies</span>
                <input value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="e.g. peanuts, shellfish" className={`mt-1 h-12 w-full ${input}`} />
              </label>
              <fieldset className="mt-3">
                <legend className="text-sm font-bold">Diet</legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {DIETARY.map((d) => (
                    <Chip key={d} on={dietary.includes(d)} onClick={() => setDietary((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))}>
                      {d.replace("-", " ")}
                    </Chip>
                  ))}
                </div>
              </fieldset>
            </Card>
            <Card title="Your style">
              <fieldset>
                <legend className="text-sm font-bold">Pace</legend>
                <Segmented options={PACES.map((p) => ({ value: p.value, label: p.label, hint: p.hint }))} value={pace} onChange={setPace} />
              </fieldset>
              <fieldset className="mt-4">
                <legend className="text-sm font-bold">
                  Focus <span className="font-medium text-mute">(pick up to 4)</span>
                </legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {FOCUSES.map((f) => (
                    <Chip key={f.value} on={focus.includes(f.value)} onClick={() => setFocus((cur) => (cur.includes(f.value) ? cur.filter((x) => x !== f.value) : cur.length >= 4 ? cur : [...cur, f.value]))}>
                      {f.label}
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <fieldset className="mt-4">
                <legend className="text-sm font-bold">Budget</legend>
                <Segmented options={BUDGETS} value={budget} onChange={setBudget} />
              </fieldset>
            </Card>
          </div>
          <div className="grid gap-3 lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-md">
            {error && <p className="rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">{error}</p>}
            <button type="submit" disabled={pending || focus.length === 0} className="flex h-13 items-center justify-center gap-2 rounded-[14px] bg-lime text-base font-extrabold text-forest disabled:opacity-60">
              <Sparkles className="size-5" /> Generate plan
            </button>
            <p className="text-center text-xs text-mute">You can add saved RedNote or Instagram links later. Jom fills the gaps with real, well-rated places.</p>
          </div>
          {sheetOpen && (
            <ConfirmSheet
              title={confirm.title}
              detail={confirm.detail}
              allowed={confirm.allowed}
              footnote="If planning fails, the plan is not counted."
              pending={pending}
              onCancel={() => setSheetOpen(false)}
              onConfirm={submit}
            />
          )}
        </form>
      )}

      {editing !== null &&
        (() => {
          const i = days.findIndex((d) => d.key === editing);
          if (i < 0) return null;
          return (
            <DayEditor
              day={days[i]}
              number={i + 1}
              dateLabel={shortDate(dateOf(i), true)}
              canRemove={days.length > 1}
              onChange={(patch) => setDay(editing, patch)}
              onRemove={() => {
                setDays((cur) => cur.filter((d) => d.key !== editing));
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          );
        })()}
    </div>
  );
}

const shortDate = (iso: string, weekday = false) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { ...(weekday ? { weekday: "short" as const } : {}), day: "numeric", month: "short", timeZone: "UTC" });

function StepTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-1">
      <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
      <p className="text-sm text-mute">{sub}</p>
    </div>
  );
}

function Door({ dark, icon, title, text, action, onClick }: { dark?: boolean; icon: React.ReactNode; title: string; text: string; action: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-start gap-2 rounded-[22px] p-5 text-left ${dark ? "bg-forest text-white" : "bg-card ring-1 ring-line"}`}
    >
      <span className="grid size-11 place-items-center rounded-xl bg-lime text-forest">{icon}</span>
      <span className="text-lg font-extrabold leading-tight">{title}</span>
      <span className={`text-sm ${dark ? "text-white/80" : "text-mute"}`}>{text}</span>
      <span className={`mt-1 rounded-xl px-3.5 py-2 text-sm font-extrabold ${dark ? "bg-lime text-forest" : "bg-forest text-lime"}`}>{action}</span>
    </button>
  );
}

const KIND_TAG: Record<TripDay["kind"], { label: string; className: string }> = {
  explore: { label: "Explore", className: "bg-lime-soft text-lime-text" },
  day_trip: { label: "Day trip", className: "bg-[#FFF1D6] text-[#8A5A00]" },
  travel: { label: "Travel day", className: "bg-[#E6EEF9] text-[#24508F]" },
  auto: { label: "Jom decides", className: "bg-mist text-mute ring-1 ring-line" },
};
const AROUND: Record<TripDay["getAround"], string> = { any: "", car: "by car", transit: "by public transport", walk: "on foot", taxi: "by taxi" };

function DayRow({ day, number, date, onOpen }: { day: DayDraft; number: number; date: string; onOpen: () => void }) {
  const tag = KIND_TAG[day.kind];
  const base = day.sleepIn?.city;
  const places = day.goingTo.join(", ");
  const title = day.kind === "day_trip" ? places || "Day trip" : day.kind === "travel" ? (base ? `To ${base}` : "Travel day") : places || base || "Jom decides";
  const detail = [
    day.kind === "day_trip" && base ? `from ${base}` : "",
    day.kind === "travel" && places ? places : "",
    day.passingThrough.length ? `via ${day.passingThrough.join(", ")}` : "",
    day.kind !== "day_trip" && base && title !== base && day.kind !== "travel" ? `sleep in ${base}` : "",
    AROUND[day.getAround],
    day.note,
  ].filter(Boolean);
  const [weekday, rest] = [shortDateParts(date).weekday, shortDateParts(date).day];
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left ring-1 ring-line hover:ring-forest">
      <span className="grid w-12 shrink-0 place-items-center rounded-xl bg-mist py-1.5 leading-tight">
        <span className="text-lg font-extrabold">{number}</span>
        <span className="text-[11px] font-semibold text-mute">{weekday}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-extrabold">{title}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tag.className}`}>{tag.label}</span>
        </span>
        <span className="block truncate text-sm text-mute">{[rest, ...detail].join(" · ")}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-mute" />
    </button>
  );
}

const shortDateParts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return {
    weekday: d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
    day: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
  };
};

function Travellers(p: { adults: number; setAdults: (n: number) => void; elders: number; setElders: (n: number) => void; infants: number; setInfants: (n: number) => void }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <Stepper label="Adults" value={p.adults} min={1} max={20} onChange={p.setAdults} />
      <Stepper label="Elders" value={p.elders} min={0} max={20} onChange={p.setElders} hint="Slower pace" />
      <Stepper label="Infants" value={p.infants} min={0} max={20} onChange={p.setInfants} hint="Kid-friendly" />
    </div>
  );
}

const BOOKING_KINDS: { value: OtherBooking["kind"]; label: string }[] = [
  { value: "car_rental", label: "Car rental" },
  { value: "activity", label: "Tour or ticket" },
  { value: "restaurant", label: "Restaurant" },
  { value: "other", label: "Other" },
];

function Bookings({
  startDate,
  stays,
  setStays,
  tickets,
  setTickets,
  bookings,
  setBookings,
}: {
  startDate: string;
  stays: StayDraft[];
  setStays: React.Dispatch<React.SetStateAction<StayDraft[]>>;
  tickets: TicketDraft[];
  setTickets: React.Dispatch<React.SetStateAction<TicketDraft[]>>;
  bookings: BookingDraft[];
  setBookings: React.Dispatch<React.SetStateAction<BookingDraft[]>>;
}) {
  const addLink = "mt-2 flex items-center gap-1.5 text-sm font-bold text-lime-text";
  const box = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl p-2 ring-1 ring-line";
  return (
    <>
      <span className="text-sm font-bold">Stays</span>
      <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2">
        {stays.map((b) => {
          const set = (patch: Partial<StayDraft>) => setStays((cur) => cur.map((x) => (x.key === b.key ? { ...x, ...patch } : x)));
          return (
            <li key={b.key} className={box}>
              <div className="flex gap-2">
                <input value={b.name} onChange={(e) => set({ name: e.target.value })} placeholder="Hotel name or Airbnb address" aria-label="Hotel name or address" className={input} />
                <RemoveButton label="Remove stay" onClick={() => setStays((cur) => cur.filter((x) => x.key !== b.key))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <DateField label="Check-in" value={b.checkIn} min={startDate} onChange={(v) => set({ checkIn: v })} />
                <DateField label="Check-out" value={b.checkOut} min={b.checkIn || startDate} onChange={(v) => set({ checkOut: v })} />
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className={addLink} onClick={() => setStays((cur) => [...cur, { key: newKey(), name: "", checkIn: startDate, checkOut: "" }])}>
        <Plus className="size-4" /> Add a stay
      </button>

      <span className="mt-4 block text-sm font-bold">Trains, flights, buses, ferries</span>
      <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2">
        {tickets.map((t) => {
          const set = (patch: Partial<TicketDraft>) => setTickets((cur) => cur.map((x) => (x.key === t.key ? { ...x, ...patch } : x)));
          return (
            <li key={t.key} className={box}>
              <div className="flex gap-2">
                <select
                  value={t.mode}
                  onChange={(e) => set({ mode: e.target.value as TicketDraft["mode"] })}
                  aria-label="Type"
                  className="h-11 min-w-0 rounded-lg bg-mist px-2 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
                >
                  <option value="train">Train</option>
                  <option value="flight">Flight</option>
                  <option value="bus">Bus</option>
                  <option value="ferry">Ferry</option>
                </select>
                <input value={t.from} onChange={(e) => set({ from: e.target.value })} placeholder="From" aria-label="From" className={input} />
                <input value={t.to} onChange={(e) => set({ to: e.target.value })} placeholder="To" aria-label="To" className={input} />
                <RemoveButton label="Remove ticket" onClick={() => setTickets((cur) => cur.filter((x) => x.key !== t.key))} />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <DateField type="datetime-local" label="Departs" value={t.departAt} min={`${addDays(startDate, -1)}T00:00`} onChange={(v) => set({ departAt: v })} />
                <DateField type="datetime-local" label="Arrives (optional)" value={t.arriveAt} min={t.departAt || `${startDate}T00:00`} onChange={(v) => set({ arriveAt: v })} />
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className={addLink} onClick={() => setTickets((cur) => [...cur, { key: newKey(), mode: "train", from: "", to: "", departAt: "", arriveAt: "" }])}>
        <Plus className="size-4" /> Add a ticket
      </button>

      <span className="mt-4 block text-sm font-bold">Car rentals, tours and anything else</span>
      <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2">
        {bookings.map((b) => {
          const set = (patch: Partial<BookingDraft>) => setBookings((cur) => cur.map((x) => (x.key === b.key ? { ...x, ...patch } : x)));
          const isCar = b.kind === "car_rental";
          return (
            <li key={b.key} className={box}>
              <div className="flex gap-2">
                <select
                  value={b.kind}
                  onChange={(e) => set({ kind: e.target.value as OtherBooking["kind"] })}
                  aria-label="Kind of booking"
                  className="h-11 min-w-0 rounded-lg bg-mist px-2 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
                >
                  {BOOKING_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <input value={b.title} onChange={(e) => set({ title: e.target.value })} placeholder={isCar ? "e.g. Hertz car rental" : "Name"} aria-label="Booking name" className={input} />
                <RemoveButton label={`Remove ${b.title || "booking"}`} onClick={() => setBookings((cur) => cur.filter((x) => x.key !== b.key))} />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <DateField type="datetime-local" label={isCar ? "Pick-up" : "Starts"} value={withTime(b.startAt)} onChange={(v) => set({ startAt: v })} />
                <DateField type="datetime-local" label={isCar ? "Drop-off" : "Ends (optional)"} value={withTime(b.endAt)} onChange={(v) => set({ endAt: v })} />
              </div>
              {isCar && (
                <div className="flex gap-2">
                  <input value={b.from} onChange={(e) => set({ from: e.target.value })} placeholder="Pick-up place" aria-label="Pick-up place" className={input} />
                  <input value={b.to} onChange={(e) => set({ to: e.target.value })} placeholder="Drop-off place" aria-label="Drop-off place" className={input} />
                </div>
              )}
              <input value={b.details} maxLength={300} onChange={(e) => set({ details: e.target.value })} placeholder="Details (optional)" aria-label="Details" className={input} />
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={addLink}
        onClick={() => setBookings((cur) => [...cur, { key: newKey(), kind: "car_rental", title: "", startAt: "", endAt: "", from: "", to: "", details: "" }])}
      >
        <Plus className="size-4" /> Add a car rental, tour or other booking
      </button>
    </>
  );
}

/** A date-only booking time shown in a date-and-time field: midnight until the traveller sets a time. */
const withTime = (at: string) => (/^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T00:00` : at);
