"use client";

import { useState, useTransition } from "react";
import { Minus, Plus, Sparkles, X } from "lucide-react";
import { createTrip } from "@/app/actions";
import type { Budget, Focus, Pace } from "@/lib/domain/schemas";
import { coverageFor, notCoveredMessage, type CoverageInfo } from "@/lib/maps/coverage";
import type { Destination } from "@/lib/maps/destinations";

type LegDraft = { key: number; destination: Destination | null; days: number };
type StayDraft = { key: number; name: string; checkIn: string; checkOut: string };
type TicketDraft = { key: number; mode: "train" | "flight" | "bus" | "ferry"; from: string; to: string; departAt: string; arriveAt: string };
import { DestinationSearch } from "./DestinationSearch";
import { BUDGETS, DIETARY, FOCUSES, PACES } from "./options";

type Props = {
  confirm: { title: string; detail: string; allowed: boolean };
  defaultStartDate: string;
  minDate: string;
  coverage: CoverageInfo;
};

export function NewTripForm({ confirm, defaultStartDate, minDate, coverage }: Props) {
  const [legs, setLegs] = useState<LegDraft[]>([{ key: 0, destination: null, days: 4 }]);
  const destination = legs[0].destination;
  const city = destination?.city ?? "";
  const country = destination?.country ?? "";
  const [startDate, setStartDate] = useState(defaultStartDate);
  const days = legs.reduce((n, l) => n + l.days, 0);
  const [stays, setStays] = useState<StayDraft[]>([]);
  const [tickets, setTickets] = useState<TicketDraft[]>([]);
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();

  const uncovered = legs.find((l) => l.destination && coverageFor(l.destination.city, l.destination.country, coverage) === "none")?.destination ?? null;
  const notCovered = uncovered !== null;
  const allPicked = legs.every((l) => l.destination);
  const setLeg = (key: number, patch: Partial<LegDraft>) => setLegs((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const toggleFocus = (f: Focus) =>
    setFocus((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : cur.length >= 4 ? cur : [...cur, f]));

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await createTrip({
        city, country, startDate, days, adults, elders, infants, pace, focus, budget, allergies, dietary,
        legs: legs.length > 1 ? legs.map((l) => ({ city: l.destination?.city ?? "", country: l.destination?.country ?? "", days: l.days })) : [],
        bookedStays: stays.filter((b) => b.name.trim() && b.checkIn && b.checkOut).map(({ name, checkIn, checkOut }) => ({ name, checkIn, checkOut })),
        tickets: tickets
          .filter((t) => t.from.trim() && t.to.trim() && t.departAt)
          .map(({ mode, from, to, departAt, arriveAt }) => ({ mode, from, to, departAt, arriveAt: arriveAt || undefined })),
      });
      // createTrip redirects on success, so reaching here means it returned an error.
      if (res?.error) {
        setError(res.error);
        setFieldErrors(res.fieldErrors ?? {});
        setSheetOpen(false);
      }
    });
  };

  return (
    <form
      className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!allPicked || notCovered) return;
        setSheetOpen(true);
      }}
    >
      <Card title="Where and when">
        <ol className="grid gap-3">
          {legs.map((leg, i) => (
            <li key={leg.key} className={legs.length > 1 ? "rounded-2xl p-3 ring-1 ring-line" : ""}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">{legs.length > 1 ? `City ${i + 1}` : "Where to?"}</span>
                {legs.length > 1 && (
                  <button type="button" className="text-xs font-bold text-mute hover:text-ink" onClick={() => setLegs((cur) => cur.filter((l) => l.key !== leg.key))}>
                    Remove
                  </button>
                )}
              </div>
              <DestinationSearch
                value={leg.destination}
                onChange={(d) => setLeg(leg.key, { destination: d })}
                invalid={(i === 0 && (!!fieldErrors.city || !!fieldErrors.country)) || (leg.destination !== null && leg.destination === uncovered)}
                describedBy={leg.destination === uncovered ? "city-coverage" : undefined}
              />
              {legs.length > 1 && (
                <div className="mt-2">
                  <Stepper label="Days here" value={leg.days} min={1} max={7} onChange={(n) => setLeg(leg.key, { days: n })} />
                </div>
              )}
            </li>
          ))}
        </ol>
        {uncovered && (
          <p id="city-coverage" role="status" className="mt-1.5 text-sm font-semibold text-coral-text">
            {notCoveredMessage(uncovered.city, coverage)}
          </p>
        )}
        {legs.length < 5 && (
          <button
            type="button"
            className="mt-2 flex items-center gap-1.5 text-sm font-bold text-lime-text"
            onClick={() => setLegs((cur) => [...cur, { key: Math.max(...cur.map((l) => l.key)) + 1, destination: null, days: 2 }])}
          >
            <Plus className="size-4" /> Add another city
          </button>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm font-bold">First day</span>
            <input
              type="date"
              required
              min={minDate}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 h-12 w-full rounded-xl bg-mist px-3 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
            />
          </label>
          {legs.length === 1 ? (
            <Stepper label="Days" value={days} min={1} max={7} onChange={(n) => setLeg(legs[0].key, { days: n })} hint="Free plan: up to 7" />
          ) : (
            <div>
              <span className="text-sm font-bold">Days</span>
              <p className={`mt-1 flex h-12 items-center px-1 font-extrabold ${days > 7 ? "text-coral-text" : ""}`}>{days} in total</p>
              <span className="block text-[11px] text-mute">Free plan: up to 7</span>
            </div>
          )}
        </div>
        {fieldErrors.legs && <p className="mt-1 text-sm text-coral-text">{fieldErrors.legs[0]}</p>}
      </Card>

      <Card title="Already booked? (optional)">
        <p className="-mt-2 mb-3 text-sm text-mute">Jom plans around your hotel and tickets.</p>
        <span className="text-sm font-bold">Stays</span>
        <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2">
          {stays.map((b) => (
            <li key={b.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl p-2 ring-1 ring-line">
              <div className="flex gap-2">
                <input
                  value={b.name}
                  onChange={(e) => setStays((cur) => cur.map((x) => (x.key === b.key ? { ...x, name: e.target.value } : x)))}
                  placeholder="Hotel name or Airbnb address"
                  aria-label="Hotel name or address"
                  className="h-11 min-w-0 flex-1 rounded-lg bg-mist px-3 outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
                />
                <RemoveButton label="Remove stay" onClick={() => setStays((cur) => cur.filter((x) => x.key !== b.key))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <DateField label="Check-in" value={b.checkIn} min={startDate} onChange={(v) => setStays((cur) => cur.map((x) => (x.key === b.key ? { ...x, checkIn: v } : x)))} />
                <DateField label="Check-out" value={b.checkOut} min={b.checkIn || startDate} onChange={(v) => setStays((cur) => cur.map((x) => (x.key === b.key ? { ...x, checkOut: v } : x)))} />
              </div>
            </li>
          ))}
        </ul>
        <button type="button" className="mt-2 flex items-center gap-1.5 text-sm font-bold text-lime-text" onClick={() => setStays((cur) => [...cur, { key: Date.now(), name: "", checkIn: startDate, checkOut: "" }])}>
          <Plus className="size-4" /> Add a booked stay
        </button>

        <span className="mt-4 block text-sm font-bold">Trains, flights, buses</span>
        <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2">
          {tickets.map((t) => {
            const set = (patch: Partial<TicketDraft>) => setTickets((cur) => cur.map((x) => (x.key === t.key ? { ...x, ...patch } : x)));
            return (
              <li key={t.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl p-2 ring-1 ring-line">
                <div className="flex gap-2">
                  <select
                    value={t.mode}
                    style={{ minWidth: 0 }}
                    onChange={(e) => set({ mode: e.target.value as TicketDraft["mode"] })}
                    aria-label="Type"
                    className="h-11 rounded-lg bg-mist px-2 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
                  >
                    <option value="train">Train</option>
                    <option value="flight">Flight</option>
                    <option value="bus">Bus</option>
                    <option value="ferry">Ferry</option>
                  </select>
                  <input value={t.from} onChange={(e) => set({ from: e.target.value })} placeholder="From" aria-label="From" className="h-11 min-w-0 flex-1 rounded-lg bg-mist px-3 outline-none ring-1 ring-line focus:ring-2 focus:ring-forest" />
                  <input value={t.to} onChange={(e) => set({ to: e.target.value })} placeholder="To" aria-label="To" className="h-11 min-w-0 flex-1 rounded-lg bg-mist px-3 outline-none ring-1 ring-line focus:ring-2 focus:ring-forest" />
                  <RemoveButton label="Remove ticket" onClick={() => setTickets((cur) => cur.filter((x) => x.key !== t.key))} />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                  <DateField type="datetime-local" label="Departs" value={t.departAt} min={`${startDate}T00:00`} onChange={(v) => set({ departAt: v })} />
                  <DateField type="datetime-local" label="Arrives (optional)" value={t.arriveAt} min={t.departAt || `${startDate}T00:00`} onChange={(v) => set({ arriveAt: v })} />
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="mt-2 flex items-center gap-1.5 text-sm font-bold text-lime-text" onClick={() => setTickets((cur) => [...cur, { key: Date.now(), mode: "train", from: "", to: "", departAt: "", arriveAt: "" }])}>
          <Plus className="size-4" /> Add a ticket
        </button>
        {(fieldErrors.bookedStays || fieldErrors.tickets) && <p className="mt-2 text-sm text-coral-text">Check the dates of your bookings.</p>}
      </Card>

      <Card title="Who's going">
        <div className="grid grid-cols-3 gap-3">
          <Stepper label="Adults" value={adults} min={1} max={20} onChange={setAdults} />
          <Stepper label="Elders" value={elders} min={0} max={20} onChange={setElders} hint="Slower pace" />
          <Stepper label="Infants" value={infants} min={0} max={20} onChange={setInfants} hint="Kid-friendly" />
        </div>
        <label className="mt-4 block">
          <span className="text-sm font-bold">Allergies</span>
          <input
            value={allergies}
            onChange={(e) => setAllergies(e.target.value)}
            placeholder="e.g. peanuts, shellfish"
            className="mt-1 h-12 w-full rounded-xl bg-mist px-3 outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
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
              <Chip key={f.value} on={focus.includes(f.value)} onClick={() => toggleFocus(f.value)}>
                {f.label}
              </Chip>
            ))}
          </div>
          {fieldErrors.focus && <p className="mt-1 text-sm text-coral-text">Pick at least one focus.</p>}
        </fieldset>
        <fieldset className="mt-4">
          <legend className="text-sm font-bold">Budget</legend>
          <Segmented options={BUDGETS} value={budget} onChange={setBudget} />
        </fieldset>
      </Card>

      <div className="flex flex-col justify-end gap-3 lg:col-start-2">
        {error && <p className="rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">{error}</p>}
        <button
          type="submit"
          className="flex h-13 items-center justify-center gap-2 rounded-[14px] bg-lime text-base font-extrabold text-forest disabled:opacity-60"
          disabled={pending || notCovered || !allPicked || days > 7}
        >
          <Sparkles className="size-5" /> Generate plan
        </button>
        <p className="text-center text-xs text-mute">You can add saved RedNote or Instagram links later. Jom fills the gaps with real, well-rated places.</p>
      </div>

      {sheetOpen && (
        <ConfirmSheet
          title={confirm.title}
          detail={confirm.detail}
          allowed={confirm.allowed}
          pending={pending}
          onCancel={() => setSheetOpen(false)}
          onConfirm={submit}
        />
      )}
    </form>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] md:p-5">
      <h2 className="mb-3 text-base font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full px-3.5 py-2 text-sm font-semibold capitalize ${on ? "bg-forest text-lime" : "bg-mist text-ink ring-1 ring-line"}`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="mt-1 flex gap-1 rounded-[14px] bg-mist p-1 ring-1 ring-line">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-[10px] px-2 py-2 text-sm font-bold ${value === o.value ? "bg-forest text-lime" : "text-mute"}`}
        >
          {o.label}
          {o.hint && <span className={`block text-[11px] font-medium ${value === o.value ? "text-lime/80" : "text-mute"}`}>{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <span className="text-sm font-bold">{label}</span>
      <div className="mt-1 flex h-12 items-center justify-between rounded-xl bg-mist px-1 ring-1 ring-line">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} className="grid size-10 place-items-center rounded-lg disabled:opacity-30" disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus className="size-4" />
        </button>
        <span className="font-extrabold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} className="grid size-10 place-items-center rounded-lg disabled:opacity-30" disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus className="size-4" />
        </button>
      </div>
      {hint && <span className="mt-1 block text-[11px] text-mute">{hint}</span>}
    </div>
  );
}

/** Chew's rule: anything that spends AI shows its cost and waits for a tap. */
function ConfirmSheet({
  title,
  detail,
  allowed,
  pending,
  onCancel,
  onConfirm,
}: {
  title: string;
  detail: string;
  allowed: boolean;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="w-full max-w-md rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between">
          <h2 id="confirm-title" className="flex items-center gap-2 text-lg font-extrabold">
            <Sparkles className="size-5 text-lime-text" /> {title}
          </h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid size-9 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-mute">{detail}</p>
        <p className="mt-1 text-xs text-mute">If planning fails, the plan is not counted.</p>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onCancel} className="h-12 flex-1 rounded-[14px] font-bold text-forest ring-[1.5px] ring-line">
            Not now
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!allowed || pending}
            className="h-12 flex-1 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-50"
          >
            {pending ? "Starting…" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

function DateField({ label, value, min, onChange, type = "date" }: { label: string; value: string; min?: string; onChange: (v: string) => void; type?: "date" | "datetime-local" }) {
  return (
    <label className="block min-w-0">
      <span className="text-xs font-bold text-mute">{label}</span>
      <input
        type={type}
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 h-11 w-full min-w-0 rounded-lg bg-mist px-2 text-sm font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
      />
    </label>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-lg text-mute ring-1 ring-line hover:text-ink">
      <X className="size-4" />
    </button>
  );
}
