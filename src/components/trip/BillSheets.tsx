"use client";

import { useState, useTransition } from "react";
import { ArrowRight, ChevronDown, Lock, ScanLine, Trash2, UserPlus } from "lucide-react";
import { addGuest, changeBillCurrency, deleteExpense, getRate, removeGuest, saveExpense } from "@/app/bill-actions";
import { Chip, DateField, RemoveButton } from "@/components/form/fields";
import type { ExpenseDraft } from "./ReceiptSheet";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import type { Transfer } from "@/lib/bills/balances";
import { convert, CURRENCIES, formatMoney, formatPercent, parseMoney, toInput } from "@/lib/bills/money";
import { buildShares, percentInputs } from "@/lib/bills/split";
import { type Bill, CATEGORIES, type Category, type Expense, type Person, type Split, TITLE_MAX } from "@/lib/bills/types";

export const RATES_CREDIT = { label: "Rates By Exchange Rate API", href: "https://www.exchangerate-api.com" };

const RATE_UNKNOWN = "Couldn't get today's rate. Type the one your bank or money changer gave you.";

/** Today where the traveller is, as YYYY-MM-DD. */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const input = "h-11 w-full min-w-0 rounded-[12px] bg-mist px-3 text-base ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest disabled:opacity-70";
const label = "text-xs font-bold text-mute";
const primary = "mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-50";

function ErrorLine({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="mt-3 text-xs font-semibold text-coral-text">
      {children}
    </p>
  ) : null;
}

function DeleteButton({ pending, onDelete }: { pending: boolean; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => (sure ? onDelete() : setSure(true))}
      className="mt-2 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-[14px] text-sm font-bold text-coral-text disabled:opacity-50"
    >
      <Trash2 className="size-4" /> {sure ? "Tap again to delete for everyone" : "Delete"}
    </button>
  );
}

function CurrencySelect({ value, onChange, name, disabled }: { value: string; onChange: (c: string) => void; name: string; disabled?: boolean }) {
  return (
    <select aria-label={name} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={`${input} font-bold`}>
      {CURRENCIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

/** A choice inside a sentence: "Paid by [you] and split [equally]". */
function InlineSelect({ label: name, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <span className="relative inline-flex max-w-full">
      <select
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 max-w-44 [field-sizing:content] appearance-none truncate rounded-full bg-lime-soft pl-3.5 pr-8 text-sm font-extrabold text-forest ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest disabled:opacity-70"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-forest" aria-hidden="true" />
    </span>
  );
}

type SheetProps = { tripId: string; base: string; nameOf: (id: string) => string; onClose: () => void; onSaved: () => void };

/** Add or change an expense: what, how much, who paid, and who it was for. */
export function ExpenseSheet({ tripId, base: liveBase, nameOf, people, me, meReady, expense, draft, scan, canEdit, onClose, onSaved }: SheetProps & { people: Person[]; me: string | undefined; /** Saving takes this back, so say so first. */ meReady: boolean; expense?: Expense; /** From a scanned receipt. */ draft?: ExpenseDraft; /** Starts a scan; "locked" shows it as a paid feature; undefined hides it. */ scan?: (() => void) | "locked"; canEdit: boolean }) {
  // The bill's currency when the sheet opened. If the owner changes it meanwhile, the save is
  // refused rather than sent with a rate that was worked out for the old currency.
  const [base] = useState(liveBase);
  // Made once per sheet, so tapping Save twice on a bad connection can't add it twice.
  const [id] = useState(() => expense?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(expense?.title ?? draft?.title ?? "");
  const [category, setCategory] = useState<Category>(expense?.category ?? "food");
  const [currency, setCurrency] = useState(expense?.currency ?? draft?.currency ?? base);
  const [amountText, setAmountText] = useState(expense ? toInput(expense.amount, expense.currency) : draft ? toInput(draft.amount, draft.currency) : "");
  const [rateText, setRateText] = useState(expense ? String(Number(expense.rate.toPrecision(6))) : draft ? String(draft.rate ?? "") : "1");
  // An untouched rate is sent back exactly as it was stored.
  const [rateTouched, setRateTouched] = useState(!expense);
  const [rateNote, setRateNote] = useState<string | null>(draft && draft.rate === null ? RATE_UNKNOWN : null);
  const [rateLoading, startRate] = useTransition();
  const [date, setDate] = useState(() => expense?.spentOn ?? draft?.date ?? today());
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me ?? people[0]?.id ?? "");
  const [split, setSplit] = useState<Split>(expense?.split ?? (draft ? "exact" : "equal"));
  const [chosen, setChosen] = useState(() => new Set((expense ?? draft) ? (expense ?? draft)!.shares.map((s) => s.personId) : people.map((p) => p.id)));
  const [exact, setExact] = useState<Record<string, string>>(() => {
    const from = expense ?? draft;
    return from ? Object.fromEntries(from.shares.map((s) => [s.personId, toInput(s.amount, from.currency)])) : {};
  });
  // Null until someone types a percentage: until then everyone ticked gets an even part.
  const [percents, setPercents] = useState<Record<string, string> | null>(() =>
    expense?.split === "percent" ? Object.fromEntries(expense.shares.map((s) => [s.personId, formatPercent(s.percent ?? 0)])) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const amount = parseMoney(amountText, currency);
  const rate = currency === base ? 1 : expense && !rateTouched ? expense.rate : Number(rateText.replace(",", "."));
  const rateOk = Number.isFinite(rate) && rate > 0;

  const ids = people.filter((p) => chosen.has(p.id)).map((p) => p.id);
  const typed = split === "percent" ? (percents ?? percentInputs(ids)) : exact;
  const { shares, gap } = buildShares(split, amount ?? 0, currency, ids, typed);
  const partOf = new Map(shares.map((s) => [s.personId, s.amount]));
  const type = (personId: string, value: string) => (split === "percent" ? setPercents({ ...typed, [personId]: value }) : setExact({ ...exact, [personId]: value }));
  const show = (minor: number) => formatMoney(minor, currency, { code: currency !== base });
  const gapText = (n: number) => (split === "percent" ? `${formatPercent(n)}%` : show(n));
  const ready = title.trim() && amount && rateOk && !rateLoading && paidBy && date && shares.length > 0 && gap === 0;

  const pickCurrency = (c: string) => {
    setCurrency(c);
    setRateNote(null);
    setRateTouched(true);
    setRateText(c === base ? "1" : "");
    if (c === base) return;
    startRate(async () => {
      const r = await getRate(c, base).catch(() => null);
      if (r) setRateText(String(r));
      else setRateNote(RATE_UNKNOWN);
    });
  };

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const r = await action().catch(() => ({ ok: false as const, error: "You seem to be offline. Nothing was saved." }));
      if (r.ok) onSaved();
      else setError(r.error);
    });
  const save = () =>
    run(() => saveExpense(tripId, { id, kind: "expense", title, category, amount: amount ?? 0, currency, base, rate, paidBy, split, spentOn: date, shares }));

  return (
    <Sheet title={expense ? (canEdit ? "Edit expense" : "Expense") : "Add expense"} onClose={onClose}>
      {!canEdit && <p className="mt-1 text-sm text-mute">Only the person who added this, or the trip&apos;s owner, can change it.</p>}
      {scan && (
        <button
          type="button"
          disabled={scan === "locked"}
          onClick={scan === "locked" ? undefined : scan}
          className="mt-3 flex w-full items-center gap-3 rounded-[14px] bg-lime-soft p-3 text-left ring-1 ring-line disabled:opacity-80"
        >
          <ScanLine className="size-5 shrink-0 text-forest" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold">Scan a receipt</span>
            <span className="block text-xs text-mute">{scan === "locked" ? "Coming with Jom Plus: read every item, then tick who had what" : "Read every item, then tick who had what"}</span>
          </span>
          {scan === "locked" && <Lock className="size-4 shrink-0 text-mute" aria-hidden="true" />}
        </button>
      )}
      <fieldset disabled={!canEdit || pending} className="min-w-0">
        <label className="mt-3 block">
          <span className={label}>What was it for?</span>
          <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner, Day 1" className={`mt-1 ${input}`} />
        </label>
        <div className="mt-3 grid grid-cols-[1fr_6rem] gap-2">
          <label className="block min-w-0">
            <span className={label}>Amount</span>
            <input value={amountText} inputMode="decimal" onChange={(e) => setAmountText(e.target.value)} placeholder="0" className={`mt-1 ${input} font-extrabold tabular-nums`} />
          </label>
          <div>
            <span className={label}>Currency</span>
            <div className="mt-1">
              <CurrencySelect name="Currency" value={currency} onChange={pickCurrency} />
            </div>
          </div>
        </div>
        {amountText.trim() && amount === null && <p className="mt-1 text-xs font-semibold text-coral-text">Enter an amount like {currency === "JPY" ? "1200" : "12.50"}.</p>}
        {currency !== base && (
          <div className="mt-2 rounded-[12px] bg-lime-soft p-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <span className="shrink-0">1 {currency} =</span>
              <input
                value={rateText}
                inputMode="decimal"
                aria-label={`1 ${currency} in ${base}`}
                onChange={(e) => {
                  setRateText(e.target.value);
                  setRateTouched(true);
                }}
                className="h-9 w-full min-w-0 rounded-[10px] bg-card px-2 text-base font-bold tabular-nums ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest"
              />
              <span className="shrink-0">{base}</span>
              {rateLoading && <Spinner className="size-4 shrink-0" />}
            </label>
            <p className="mt-1.5 text-xs text-mute" aria-live="polite">
              {rateNote ?? (amount && rateOk ? `Counts as ${formatMoney(convert(amount, currency, base, rate), base)}. Change the rate if your card charged a different one. ` : "Change the rate if your card charged a different one. ")}
              {!rateNote && (
                <a href={RATES_CREDIT.href} target="_blank" rel="noreferrer" className="underline">
                  {RATES_CREDIT.label}
                </a>
              )}
            </p>
          </div>
        )}
        <div className="mt-3">
          <span className={label}>Type</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <Chip key={c} on={category === c} onClick={() => setCategory(c)}>
                {c}
              </Chip>
            ))}
          </div>
        </div>
        <div className="mt-3 max-w-44">
          <DateField label="Date" value={date} onChange={setDate} />
        </div>
        <p className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm font-semibold">
          Paid by
          <InlineSelect label="Paid by" value={paidBy} onChange={setPaidBy} options={people.map((p) => ({ value: p.id, label: p.id === me ? "you" : nameOf(p.id) }))} />
          and split
          <InlineSelect
            label="Split"
            value={split}
            onChange={(v) => setSplit(v as Split)}
            options={[
              { value: "equal", label: "equally" },
              { value: "percent", label: "by percentage" },
              { value: "exact", label: "by exact amounts" },
            ]}
          />
        </p>
        <div className="mt-3 flex items-center justify-between">
          <span className={label}>Who&apos;s involved</span>
          {chosen.size < people.length && canEdit && (
            <button type="button" onClick={() => setChosen(new Set(people.map((p) => p.id)))} className="text-xs font-bold text-lime-text">
              Select everyone
            </button>
          )}
        </div>
        <ul className="divide-y divide-line">
          {people.map((p) => (
            <li key={p.id} className="flex min-h-12 items-center gap-2 py-1 text-sm font-semibold">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  checked={chosen.has(p.id)}
                  onChange={() =>
                    setChosen((cur) => {
                      const next = new Set(cur);
                      if (!next.delete(p.id)) next.add(p.id);
                      return next;
                    })
                  }
                  className="size-5 shrink-0 accent-forest"
                />
                <span className="truncate">{nameOf(p.id)}</span>
              </label>
              {chosen.has(p.id) && split !== "exact" && amount ? <span className="shrink-0 tabular-nums text-mute">{show(partOf.get(p.id) ?? 0)}</span> : null}
              {chosen.has(p.id) && split !== "equal" && (
                <span className="relative shrink-0">
                  <input
                    value={typed[p.id] ?? ""}
                    inputMode="decimal"
                    placeholder="0"
                    aria-label={split === "percent" ? `${nameOf(p.id)}, percent` : `${nameOf(p.id)}, amount`}
                    onChange={(e) => type(p.id, e.target.value)}
                    className={`h-10 rounded-[10px] bg-mist pl-2 text-right text-base font-bold tabular-nums ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest ${split === "percent" ? "w-24 pr-7" : "w-28 pr-2"}`}
                  />
                  {split === "percent" && <span className="pointer-events-none absolute inset-y-0 right-2 grid place-items-center text-mute">%</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
        {ids.length === 0 ? (
          <p className="mt-1 text-right text-xs font-bold text-coral-text">Tick at least one person</p>
        ) : (
          split !== "equal" &&
          amount !== null && (
            <p className={`mt-1 text-right text-xs font-bold ${gap === 0 ? "text-lime-text" : "text-coral-text"}`} aria-live="polite">
              {gap === null ? "Check the numbers above" : gap === 0 ? "Adds up" : gap > 0 ? `${gapText(gap)} left to split` : `${gapText(-gap)} too much`}
            </p>
          )
        )}
      </fieldset>
      <ErrorLine>{error}</ErrorLine>
      {canEdit && meReady && <p className="mt-3 text-xs text-mute">You said you&apos;re ready to settle. Saving a change takes that back, so tap Ready again afterwards.</p>}
      {canEdit && (
        <button type="button" disabled={!ready || pending} onClick={save} className={primary}>
          {pending && <Spinner className="size-4" />} Save
        </button>
      )}
      {canEdit && expense && <DeleteButton pending={pending} onDelete={() => run(() => deleteExpense(tripId, expense.id))} />}
    </Sheet>
  );
}

/** Records money handed over outside Jom, or shows one already recorded. */
export function PaymentSheet({ tripId, base: liveBase, nameOf, transfer, payment, canEdit, onClose, onSaved }: SheetProps & { transfer: Transfer; payment?: Expense; canEdit: boolean }) {
  const [base] = useState(liveBase);
  const [id] = useState(() => payment?.id ?? crypto.randomUUID());
  const [text, setText] = useState(() => toInput(transfer.amount, base));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const amount = parseMoney(text, base);
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const r = await action().catch(() => ({ ok: false as const, error: "You seem to be offline. Nothing was saved." }));
      if (r.ok) onSaved();
      else setError(r.error);
    });
  const save = () =>
    run(() =>
      saveExpense(tripId, {
        id,
        kind: "payment",
        title: "Payment",
        category: "other",
        amount: amount ?? 0,
        currency: base,
        base,
        rate: 1,
        paidBy: transfer.from,
        split: "exact",
        spentOn: today(),
        shares: [{ personId: transfer.to, amount: amount ?? 0 }],
      }),
    );
  return (
    <Sheet title={payment ? "Payment" : "Mark as settled"} onClose={onClose}>
      <p className="mt-3 flex items-center justify-center gap-2 text-center font-extrabold">
        <span className="min-w-0 truncate">{nameOf(transfer.from)}</span>
        <ArrowRight className="size-4 shrink-0 text-lime-text" aria-label="pays" />
        <span className="min-w-0 truncate">{nameOf(transfer.to)}</span>
      </p>
      {payment ? (
        <p className="mt-2 text-center text-3xl font-extrabold">{formatMoney(payment.amount, payment.currency)}</p>
      ) : (
        <>
          <label className="mt-3 block">
            <span className={label}>Amount paid ({base})</span>
            <input value={text} inputMode="decimal" onChange={(e) => setText(e.target.value)} className={`mt-1 ${input} text-center text-xl font-extrabold tabular-nums`} />
          </label>
          <p className="mt-2 text-xs text-mute">Jom doesn&apos;t move money. Pay by cash or bank transfer, then record it here so everyone&apos;s balance updates.</p>
        </>
      )}
      <ErrorLine>{error}</ErrorLine>
      {!payment && (
        <button type="button" disabled={!amount || pending} onClick={save} className={primary}>
          {pending && <Spinner className="size-4" />} Mark as settled
        </button>
      )}
      {payment && canEdit && <DeleteButton pending={pending} onDelete={() => run(() => deleteExpense(tripId, payment.id))} />}
    </Sheet>
  );
}

/** Who's on the bill (including people without Jom) and the currency it is settled in. */
export function BillSettings({ tripId, base, nameOf, bill, owner, onClose, onSaved }: SheetProps & { bill: Bill; owner: boolean }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const settling = bill.expenses.some((e) => e.kind === "payment");
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) =>
    start(async () => {
      setError(null);
      const r = await action().catch(() => ({ ok: false as const, error: "You seem to be offline. Nothing was saved." }));
      if (r.ok) {
        done?.();
        onSaved();
      } else setError(r.error);
    });
  return (
    <Sheet title="People and currency" onClose={onClose}>
      <p className={`mt-3 ${label}`}>Settle up in</p>
      <div className="mt-1 flex items-center gap-2">
        <div className="w-28">
          <CurrencySelect name="Settle up in" value={base} disabled={!owner || settling || pending} onChange={(c) => run(() => changeBillCurrency(tripId, base, c))} />
        </div>
        {pending && <Spinner className="size-4" />}
      </div>
      <p className="mt-1 text-xs text-mute">
        {settling
          ? "The currency is fixed once someone has recorded a payment."
          : owner
            ? "Pick your home currency if that's how you'll pay each other back. Everything is converted at today's rate."
            : "Only the trip's owner can change the currency."}
      </p>
      <p className={`mt-4 ${label}`}>On the bill</p>
      <ul className="mt-1 divide-y divide-line">
        {bill.people
          .filter((p) => !p.removed)
          .map((p) => (
            <li key={p.id} className="flex min-h-12 items-center gap-3 py-1 text-sm font-semibold">
              <span className="min-w-0 flex-1 truncate">
                {nameOf(p.id)} {p.guest && <span className="font-medium text-mute">· without Jom</span>}
              </span>
              {p.guest && <RemoveButton label={`Remove ${p.name}`} onClick={() => run(() => removeGuest(tripId, p.id))} />}
            </li>
          ))}
      </ul>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addGuest(tripId, name), () => setName(""));
        }}
      >
        <label className="block min-w-0 flex-1">
          <span className={label}>Add someone who doesn&apos;t use Jom</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Grandma" className={`mt-1 ${input}`} />
        </label>
        <button type="submit" disabled={pending || !name.trim()} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] bg-lime px-4 text-sm font-extrabold text-forest disabled:opacity-50">
          <UserPlus className="size-4" /> Add
        </button>
      </form>
      <ErrorLine>{error}</ErrorLine>
    </Sheet>
  );
}
