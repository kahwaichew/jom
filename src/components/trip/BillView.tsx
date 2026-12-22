"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, BedDouble, Bus, Plus, Receipt, Settings2, ShoppingBag, Ticket, Utensils } from "lucide-react";
import { inBase, summarise, type Transfer } from "@/lib/bills/balances";
import { formatMoney } from "@/lib/bills/money";
import type { Bill, Category, Expense } from "@/lib/bills/types";
import { shortDate } from "@/lib/format";
import type { Role } from "@/lib/groups/types";
import { browserSupabase } from "@/lib/supabase/browser";
import { BillSettings, ExpenseSheet, PaymentSheet, RATES_CREDIT } from "./BillSheets";

const LOOK: Record<Category, { label: string; icon: typeof Bus; bar: string; tile: string }> = {
  stay: { label: "Stay", icon: BedDouble, bar: "bg-forest", tile: "bg-lime-soft text-forest" },
  food: { label: "Food", icon: Utensils, bar: "bg-coral", tile: "bg-coral-soft text-coral-text" },
  transport: { label: "Transport", icon: Bus, bar: "bg-day-4", tile: "bg-day-4/15 text-day-4" },
  tickets: { label: "Tickets", icon: Ticket, bar: "bg-day-2", tile: "bg-day-2/10 text-day-2" },
  shopping: { label: "Shopping", icon: ShoppingBag, bar: "bg-day-3", tile: "bg-day-3/10 text-day-3" },
  other: { label: "Other", icon: Receipt, bar: "bg-mute", tile: "bg-mist text-mute" },
};

type Open = { sheet: "expense"; expense?: Expense } | { sheet: "payment"; transfer: Transfer; payment?: Expense } | { sheet: "settings" } | null;

/** The Budget tab: what the trip cost, who owes whom, and every expense (ADR 0028). */
export function BillView({ tripId, viewerId, role, bill, base }: { tripId: string; viewerId: string; role: Role; bill: Bill; base: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);
  const sums = useMemo(() => summarise(bill, base), [bill, base]);
  const me = bill.people.find((p) => p.userId === viewerId)?.id;
  const byId = useMemo(() => new Map(bill.people.map((p) => [p.id, p])), [bill.people]);
  const nameOf = (id: string) => {
    const p = byId.get(id);
    if (!p) return "Someone";
    if (id === me) return "You";
    return p.removed && p.name !== "Former traveller" ? `${p.name} (left)` : p.name;
  };
  const canEdit = (e?: Expense) => !e || role === "owner" || e.createdBy === viewerId;

  // Someone else changed the bill: Realtime when Supabase is on, polling in demo mode.
  useEffect(() => {
    const supabase = browserSupabase();
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    if (!supabase) {
      const timer = setInterval(refresh, 5000);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
      };
    }
    let channel = supabase.channel(`trip-bill:${tripId}`);
    for (const table of ["expenses", "bill_people", "trip_bills"])
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${tripId}` }, refresh);
    channel.subscribe();
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      void supabase.removeChannel(channel);
    };
  }, [router, tripId]);

  const saved = () => {
    if (open?.sheet !== "settings") close();
    router.refresh();
  };
  // Mine first: that's what someone opens this tab to see.
  const mine = sums.transfers.filter((t) => t.from === me || t.to === me);
  const others = sums.transfers.filter((t) => t.from !== me && t.to !== me);
  const active = bill.people.filter((p) => !p.removed);
  const converted = bill.expenses.some((e) => e.currency !== base);
  const editing = open?.sheet === "expense" ? open.expense : undefined;
  // People who left still show on the expenses they were part of.
  const forSheet = bill.people.filter((p) => !p.removed || editing?.paidBy === p.id || editing?.shares.some((s) => s.personId === p.id));

  return (
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
      <div className="grid gap-4 lg:order-2">
        <section aria-label="Summary" className="rounded-[18px] bg-forest p-4 text-white md:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs opacity-80">Trip total</p>
              <p className="break-words text-3xl font-extrabold text-lime tabular-nums">{formatMoney(sums.total, base)}</p>
              {me && active.length > 1 && <p className="text-xs opacity-80">{formatMoney(sums.spent.get(me) ?? 0, base)} is your share</p>}
            </div>
            <button
              type="button"
              onClick={() => setOpen({ sheet: "settings" })}
              aria-label={`People and currency, now ${base}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-bold"
            >
              <Settings2 className="size-4" /> {base}
            </button>
          </div>
          {mine.length > 0 && (
            <ul className="mt-3 grid gap-2">
              {mine.map((t) => (
                <li key={`${t.from}${t.to}`} className="flex items-center gap-3 rounded-xl bg-white/10 p-2.5">
                  <p className="min-w-0 flex-1 text-sm font-bold">
                    {t.from === me ? `You owe ${nameOf(t.to)} ` : `${nameOf(t.from)} owes you `}
                    <span className="whitespace-nowrap tabular-nums text-lime">{formatMoney(t.amount, base)}</span>
                  </p>
                  <button type="button" onClick={() => setOpen({ sheet: "payment", transfer: t })} className="h-9 shrink-0 rounded-[10px] bg-lime px-3 text-xs font-extrabold text-forest">
                    {t.from === me ? "Settle" : "Got it back"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {bill.expenses.length > 0 && active.length > 1 && mine.length === 0 && <p className="mt-3 rounded-xl bg-white/10 p-2.5 text-sm font-bold">You&apos;re all settled up.</p>}
        </section>

        {others.length > 0 && (
          <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
            <h2 className="text-sm font-extrabold">Between the others</h2>
            <ul className="mt-1 divide-y divide-line">
              {others.map((t) => (
                <li key={`${t.from}${t.to}`} className="flex min-h-12 items-center gap-2 py-1 text-sm">
                  <span className="min-w-0 flex-1">
                    {nameOf(t.from)} owes {nameOf(t.to)} <b className="whitespace-nowrap tabular-nums">{formatMoney(t.amount, base)}</b>
                  </span>
                  <button type="button" onClick={() => setOpen({ sheet: "payment", transfer: t })} className="h-9 shrink-0 rounded-[10px] px-3 text-xs font-bold text-forest ring-[1.5px] ring-line">
                    Mark paid
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sums.categories.length > 0 && (
          <section className="hidden rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] lg:block">
            <Categories categories={sums.categories} total={sums.total} base={base} />
          </section>
        )}
      </div>

      <div className="grid min-w-0 gap-4">
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold">Expenses{bill.expenses.length > 0 && <span className="font-semibold text-mute"> · {bill.expenses.length}</span>}</h2>
            <button type="button" onClick={() => setOpen({ sheet: "expense" })} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-lime px-4 text-sm font-extrabold text-forest">
              <Plus className="size-4" /> Add expense
            </button>
          </div>
          {bill.expenses.length === 0 ? (
            <div className="mt-3 rounded-[18px] bg-card p-6 text-center shadow-[0_0_0_1px_var(--color-line)]">
              <p className="font-extrabold">Nothing on the bill yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-mute">
                {active.length > 1
                  ? "Add what you paid and who it was for. Jom works out who owes whom, with the fewest payments."
                  : "Add what you spend to see the trip's total. Travelling with others? Invite them, or add people who don't use Jom."}
              </p>
              {active.length === 1 && (
                <button type="button" onClick={() => setOpen({ sheet: "settings" })} className="mt-3 h-10 rounded-full px-4 text-sm font-bold text-forest ring-[1.5px] ring-line">
                  Add people
                </button>
              )}
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
              {bill.expenses.map((e) => (
                <li key={e.id}>
                  <Row
                    expense={e}
                    base={base}
                    nameOf={nameOf}
                    everyone={active.length > 1 && active.every((p) => e.shares.some((s) => s.personId === p.id))}
                    onOpen={() =>
                      setOpen(e.kind === "payment" ? { sheet: "payment", payment: e, transfer: { from: e.paidBy, to: e.shares[0]?.personId ?? "", amount: e.amount } } : { sheet: "expense", expense: e })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          {converted && (
            <p className="mt-2 text-xs text-mute">
              Other currencies are counted at the rate saved with each expense.{" "}
              <a href={RATES_CREDIT.href} target="_blank" rel="noreferrer" className="underline">
                {RATES_CREDIT.label}
              </a>
            </p>
          )}
        </section>
        {sums.categories.length > 0 && (
          <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] lg:hidden">
            <Categories categories={sums.categories} total={sums.total} base={base} />
          </section>
        )}
      </div>

      {open?.sheet === "expense" && (
        <ExpenseSheet tripId={tripId} base={base} nameOf={nameOf} people={forSheet} me={me} expense={open.expense} canEdit={canEdit(open.expense)} onClose={close} onSaved={saved} />
      )}
      {open?.sheet === "payment" && (
        <PaymentSheet tripId={tripId} base={base} nameOf={nameOf} transfer={open.transfer} payment={open.payment} canEdit={canEdit(open.payment)} onClose={close} onSaved={saved} />
      )}
      {open?.sheet === "settings" && <BillSettings tripId={tripId} base={base} nameOf={nameOf} bill={bill} owner={role === "owner"} onClose={close} onSaved={saved} />}
    </div>
  );
}

function Row({ expense: e, base, nameOf, everyone, onOpen }: { expense: Expense; base: string; nameOf: (id: string) => string; everyone: boolean; onOpen: () => void }) {
  const payment = e.kind === "payment";
  const Icon = payment ? ArrowLeftRight : LOOK[e.category].icon;
  const only = e.shares.length === 1 ? e.shares[0].personId : null;
  const who = everyone ? "everyone" : only ? (nameOf(only) === "You" ? "you" : nameOf(only)) : `${e.shares.length} people`;
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 p-3 text-left hover:bg-mist">
      <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${payment ? "bg-lime-soft text-lime-text" : LOOK[e.category].tile}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{payment ? `${nameOf(e.paidBy)} paid ${who} back` : e.title}</span>
        <span className="block truncate text-xs text-mute">
          {payment ? "" : `${nameOf(e.paidBy)} paid${e.shares.length === 1 && only === e.paidBy ? "" : ` · for ${who}`} · `}
          {shortDate(e.spentOn)}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-sm font-extrabold tabular-nums ${payment ? "text-lime-text" : ""}`}>{formatMoney(inBase(e, base).total, base)}</span>
        {e.currency !== base && <span className="block text-xs tabular-nums text-mute">{formatMoney(e.amount, e.currency, { code: true })}</span>}
      </span>
    </button>
  );
}

function Categories({ categories, total, base }: { categories: { category: Category; amount: number }[]; total: number; base: string }) {
  return (
    <>
      <h2 className="text-sm font-extrabold">By type</h2>
      <ul className="mt-2 grid gap-2.5">
        {categories.map(({ category, amount }) => (
          <li key={category}>
            <span className="flex justify-between gap-2 text-sm font-semibold">
              <span>{LOOK[category].label}</span>
              <span className="tabular-nums">{formatMoney(amount, base)}</span>
            </span>
            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-mist" aria-hidden="true">
              <span className={`block h-full rounded-full ${LOOK[category].bar}`} style={{ width: `${Math.max(2, (amount / total) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
