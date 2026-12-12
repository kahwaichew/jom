"use client";

import { useState, useTransition } from "react";
import { Minus, Plus, Sparkles, X } from "lucide-react";
import { createTrip } from "@/app/actions";
import type { Budget, Focus, Pace } from "@/lib/domain/schemas";
import { coverageFor, notCoveredMessage, type CoverageInfo } from "@/lib/maps/coverage";
import { BUDGETS, COUNTRIES, DIETARY, FOCUSES, PACES } from "./options";

type Props = {
  confirm: { title: string; detail: string; allowed: boolean };
  defaultStartDate: string;
  minDate: string;
  coverage: CoverageInfo;
};

export function NewTripForm({ confirm, defaultStartDate, minDate, coverage }: Props) {
  const sampleCities = coverage.sampleCities;
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("JP");
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [days, setDays] = useState(4);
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

  const notCovered = city.trim() !== "" && coverageFor(city, country, coverage) === "none";

  const pickCity = (value: string) => {
    setCity(value);
    const match = sampleCities.find((c) => c.city.toLowerCase() === value.trim().toLowerCase());
    if (match) setCountry(match.country);
  };

  const toggleFocus = (f: Focus) =>
    setFocus((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : cur.length >= 4 ? cur : [...cur, f]));

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await createTrip({ city, country, startDate, days, adults, elders, infants, pace, focus, budget, allergies, dietary });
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
      className="mt-6 grid gap-5 lg:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (notCovered) return;
        setSheetOpen(true);
      }}
    >
      <Card title="Where and when">
        <label className="block">
          <span className="text-sm font-bold">City</span>
          <input
            required
            list="jom-cities"
            value={city}
            onChange={(e) => pickCity(e.target.value)}
            placeholder="Tokyo, Seoul, Shanghai…"
            className="mt-1 h-12 w-full rounded-xl bg-mist px-3 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
            aria-invalid={!!fieldErrors.city || notCovered}
            aria-describedby={notCovered ? "city-coverage" : undefined}
          />
          <datalist id="jom-cities">
            {sampleCities.map((c) => (
              <option key={c.city} value={c.city} />
            ))}
          </datalist>
          {notCovered && (
            <p id="city-coverage" role="status" className="mt-1.5 text-sm font-semibold text-coral-text">
              {notCoveredMessage(city, coverage)}
            </p>
          )}
        </label>
        <label className="mt-3 block">
          <span className="text-sm font-bold">Country</span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="mt-1 h-12 w-full rounded-xl bg-mist px-3 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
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
          <Stepper label="Days" value={days} min={1} max={7} onChange={setDays} hint="Free plan: up to 7" />
        </div>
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
          disabled={pending || notCovered}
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
