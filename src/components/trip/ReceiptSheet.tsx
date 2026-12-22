"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, Plus } from "lucide-react";
import { getRate } from "@/app/bill-actions";
import { scanReceipt } from "@/app/receipt-actions";
import { RemoveButton } from "@/components/form/fields";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { CURRENCIES, formatMoney } from "@/lib/bills/money";
import { MAX_RECEIPT_PHOTOS, parseSigned, type ReceiptLine, type ScannedReceipt, splitReceipt } from "@/lib/bills/receipt";
import type { Person, Share } from "@/lib/bills/types";
import { shrinkImage } from "@/lib/images/shrink";

export type ScanCopy = { title: string; detail: string; allowed: boolean };
/** A scanned receipt as an expense that hasn't been saved yet. */
export type ExpenseDraft = { title: string; amount: number; currency: string; rate: number | null; date: string | null; shares: Share[] };

/** Photo, cost sheet, then "who had what". Ends in the normal expense form, where it can still be changed. */
export function ReceiptSheet({
  tripId,
  base,
  people,
  nameOf,
  confirm,
  onClose,
  onDone,
}: {
  tripId: string;
  base: string;
  people: Person[];
  nameOf: (id: string) => string;
  confirm: ScanCopy;
  onClose: () => void;
  onDone: (draft: ExpenseDraft) => void;
}) {
  const [photos, setPhotos] = useState<File[]>([]);
  const [asking, setAsking] = useState(false);
  const [receipt, setReceipt] = useState<ScannedReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const addPhotos = (list: FileList | null) => {
    // Copy now: clearing the input below empties the live FileList.
    const picked = Array.from(list ?? []);
    setPhotos((cur) => [...cur, ...picked].slice(0, MAX_RECEIPT_PHOTOS));
    if (fileRef.current) fileRef.current.value = "";
  };
  const scan = () =>
    start(async () => {
      setError(null);
      const form = new FormData();
      // Bigger than for posts: receipts have small print.
      for (const f of await Promise.all(photos.map((p) => shrinkImage(p, 2000)))) form.append("photos", f);
      const r = await scanReceipt(tripId, form).catch(() => ({ ok: false as const, error: "The scan didn't go through. Check your connection and try again." }));
      setAsking(false);
      if (r.ok) setReceipt(r.receipt);
      else setError(r.error);
    });

  if (receipt) return <WhoHadWhat receipt={receipt} base={base} people={people} nameOf={nameOf} onClose={onClose} onDone={onDone} />;
  return (
    <>
      <Sheet title="Scan a receipt" onClose={onClose}>
        <p className="mt-1 text-sm text-mute">Jom reads each item and its price, then you tick who had what. Long receipt? Add up to {MAX_RECEIPT_PHOTOS} photos, top to bottom.</p>
        <ul className="mt-3 divide-y divide-line">
          {photos.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 py-1.5 text-sm font-semibold">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <RemoveButton label={`Remove ${f.name}`} onClick={() => setPhotos((cur) => cur.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ul>
        {photos.length < MAX_RECEIPT_PHOTOS && (
          <button type="button" disabled={pending} onClick={() => fileRef.current?.click()} className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] text-sm font-extrabold text-forest ring-[1.5px] ring-line">
            <Camera className="size-5" /> {photos.length ? "Add another photo" : "Take or choose a photo"}
          </button>
        )}
        <input ref={fileRef} type="file" aria-label="Receipt photos" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
        {error && (
          <p role="alert" className="mt-3 text-xs font-semibold text-coral-text">
            {error}
          </p>
        )}
        <button type="button" disabled={photos.length === 0 || pending} onClick={() => setAsking(true)} className="mt-4 h-12 w-full rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-50">
          Read the receipt
        </button>
        <p className="mt-2 text-center text-xs text-mute">Photos are read once and not kept.</p>
      </Sheet>
      {asking && <ConfirmSheet title={confirm.title} detail={confirm.detail} footnote="If nothing can be read, it isn't counted." allowed={confirm.allowed} pending={pending} onCancel={() => setAsking(false)} onConfirm={scan} />}
    </>
  );
}

function WhoHadWhat({ receipt, base, people, nameOf, onClose, onDone }: { receipt: ScannedReceipt; base: string; people: Person[]; nameOf: (id: string) => string; onClose: () => void; onDone: (draft: ExpenseDraft) => void }) {
  const [lines, setLines] = useState(receipt.lines);
  const [currency, setCurrency] = useState(receipt.currency ?? base);
  const [pending, start] = useTransition();
  const ids = people.map((p) => p.id);
  const result = splitReceipt(lines, ids, currency);
  const printed = receipt.total ? parseSigned(receipt.total, currency) : null;
  const money = (n: number) => formatMoney(n, currency, { code: currency !== base });
  const change = (id: number, patch: Partial<ReceiptLine>) => setLines((cur) => cur.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const toggle = (l: ReceiptLine, person: string) => {
    const who = l.who.includes(person) ? l.who.filter((x) => x !== person) : [...l.who, person];
    change(l.id, { who: who.length === ids.length ? [] : who });
  };
  const items = lines.filter((l) => !l.extra);
  const extras = lines.filter((l) => l.extra);
  const chip = (on: boolean) => `h-8 max-w-32 truncate rounded-full px-3 text-xs font-bold ${on ? "bg-forest text-lime" : "bg-mist text-ink ring-1 ring-line"}`;
  const amountInput = (l: ReceiptLine) => (
    <input
      value={l.amount}
      inputMode="decimal"
      aria-label={`${l.name || "Item"}, price`}
      onChange={(e) => change(l.id, { amount: e.target.value })}
      className={`h-10 w-24 shrink-0 rounded-[10px] bg-mist px-2 text-right text-base font-bold tabular-nums ring-1 focus:outline-none focus:ring-2 focus:ring-forest ${parseSigned(l.amount, currency) === null ? "ring-coral" : "ring-line"}`}
    />
  );
  const done = () =>
    start(async () => {
      if (!result) return;
      const rate = currency === base ? 1 : await getRate(currency, base).catch(() => null);
      onDone({ title: receipt.merchant || "Receipt", amount: result.amount, currency, rate, date: receipt.date, shares: result.shares });
    });
  return (
    <Sheet title="Who had what?" onClose={onClose}>
      <p className="mt-1 text-sm text-mute">Everything starts shared by everyone. Tap names on the items only some of you had, and fix any price that was misread.</p>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
        Prices in
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-9 rounded-full bg-lime-soft px-3 text-sm font-extrabold text-forest ring-[1.5px] ring-line">
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <ul className="mt-2 divide-y divide-line">
        {items.map((l) => (
          <li key={l.id} className="py-2.5">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <input
                  value={l.name}
                  maxLength={80}
                  placeholder="Item"
                  aria-label="Item name"
                  onChange={(e) => change(l.id, { name: e.target.value })}
                  className="w-full truncate bg-transparent text-base font-bold focus:outline-none md:text-sm"
                />
                {l.original && <span className="block truncate text-xs text-mute">{l.original}</span>}
              </span>
              {amountInput(l)}
              <RemoveButton label={`Remove ${l.name || "item"}`} onClick={() => setLines((cur) => cur.filter((x) => x.id !== l.id))} />
            </div>
            <div role="group" aria-label={`Who had ${l.name || "this"}`} className="mt-1.5 flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={l.who.length === 0} onClick={() => change(l.id, { who: [] })} className={chip(l.who.length === 0)}>
                Everyone
              </button>
              {people.map((p) => (
                <button key={p.id} type="button" aria-pressed={l.who.includes(p.id)} onClick={() => toggle(l, p.id)} className={chip(l.who.includes(p.id))}>
                  {nameOf(p.id)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setLines((cur) => [...cur, { id: Math.max(0, ...cur.map((l) => l.id)) + 1, name: "", original: "", amount: "", extra: false, who: [] }])}
        className="inline-flex items-center gap-1 text-sm font-bold text-lime-text"
      >
        <Plus className="size-4" /> Add an item
      </button>
      {extras.length > 0 && (
        <>
          <p className="mt-4 text-xs font-bold text-mute">Service, tax and discounts, split by what each person had</p>
          <ul>
            {extras.map((l) => (
              <li key={l.id} className="flex items-center gap-2 py-1.5 text-sm font-semibold">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {amountInput(l)}
                <RemoveButton label={`Remove ${l.name}`} onClick={() => setLines((cur) => cur.filter((x) => x.id !== l.id))} />
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-4 rounded-[14px] bg-lime-soft p-3 text-sm" aria-live="polite">
        {result ? (
          <>
            <p className="flex justify-between font-extrabold">
              <span>Total</span>
              <span className="tabular-nums">{money(result.amount)}</span>
            </p>
            {result.shares.map((s) => (
              <p key={s.personId} className="mt-1 flex justify-between gap-2">
                <span className="truncate">{nameOf(s.personId)}</span>
                <span className="tabular-nums">{money(s.amount)}</span>
              </p>
            ))}
            {printed !== null && printed !== result.amount && (
              <p className="mt-2 text-xs font-semibold text-coral-text">The receipt says {money(printed)}. Check for a missing or misread item.</p>
            )}
          </>
        ) : (
          <p className="font-semibold">Fill in every price to see the split.</p>
        )}
      </div>
      <button type="button" disabled={!result || pending} onClick={done} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-50">
        {pending && <Spinner className="size-4" />} Continue
      </button>
    </Sheet>
  );
}
