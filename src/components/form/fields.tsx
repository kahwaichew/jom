"use client";

import { Minus, Plus, X } from "lucide-react";

/** Small form pieces shared by the new-trip screens. */

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] md:p-5">
      <h2 className="mb-3 text-base font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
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

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  small,
  label,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Tighter labels, for five options on a phone. */
  small?: boolean;
  /** Accessible name for the group. */
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="mt-1 flex gap-1 rounded-[14px] bg-mist p-1 ring-1 ring-line">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-w-0 flex-1 rounded-[10px] py-2 font-bold ${small ? "px-1 text-xs" : "px-2 text-sm"} ${value === o.value ? "bg-forest text-lime" : "text-mute"}`}
        >
          {o.label}
          {o.hint && <span className={`block text-[11px] font-medium ${value === o.value ? "text-lime/80" : "text-mute"}`}>{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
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

export function DateField({ label, value, min, onChange, type = "date" }: { label: string; value: string; min?: string; onChange: (v: string) => void; type?: "date" | "datetime-local" }) {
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

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-lg text-mute ring-1 ring-line hover:text-ink">
      <X className="size-4" />
    </button>
  );
}

/** Free-text chips: type a name and press Enter or comma to add it. */
export function ChipsInput({ label, values, onChange, placeholder, max }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder: string; max: number }) {
  const add = (raw: string) => {
    const v = raw.trim().slice(0, 80);
    if (v && !values.includes(v) && values.length < max) onChange([...values, v]);
  };
  return (
    <div className="mt-1 flex min-h-12 flex-wrap items-center gap-1.5 rounded-xl bg-mist px-2 py-1.5 ring-1 ring-line focus-within:ring-2 focus-within:ring-forest">
      {values.map((v) => (
        <span key={v} className="flex items-center gap-1 rounded-full bg-forest py-1 pl-3 pr-1 text-sm font-semibold text-lime">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="grid size-6 place-items-center rounded-full hover:bg-white/15">
            <X className="size-3.5" />
          </button>
        </span>
      ))}
      {values.length < max && (
        <input
          aria-label={label}
          placeholder={values.length ? "Add another" : placeholder}
          className="h-9 min-w-[8rem] flex-1 bg-transparent px-1 text-base outline-none md:text-sm"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(e.currentTarget.value);
              e.currentTarget.value = "";
            } else if (e.key === "Backspace" && !e.currentTarget.value && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={(e) => {
            add(e.currentTarget.value);
            e.currentTarget.value = "";
          }}
        />
      )}
    </div>
  );
}
