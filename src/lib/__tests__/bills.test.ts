import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { balances, inBase, notReady, settleUp, summarise } from "@/lib/bills/balances";
import { allocate, convert, CURRENCIES, currencyOf, formatMoney, isCurrency, parseMoney, parsePercent, toInput } from "@/lib/bills/money";
import { splitReceipt, toScanned, type ReceiptLine } from "@/lib/bills/receipt";
import { AnthropicReceiptReader, DemoReceiptReader, getReceiptReader } from "@/lib/llm/receipt-reader";
import { canScanReceipts } from "@/lib/quota/quota";
import { exchangeRate } from "@/lib/bills/rates";
import { MemoryBillStore, rowToExpense } from "@/lib/bills/store";
import { buildShares, percentInputs } from "@/lib/bills/split";
import { type Expense, ExpenseInput } from "@/lib/bills/types";

const exp = (paidBy: string, amount: number, shares: Record<string, number>, over: Partial<Expense> = {}): Expense => ({
  id: crypto.randomUUID(), kind: "expense", title: "x", category: "food", amount, currency: "CNY", rate: 1, paidBy, split: "exact", spentOn: "2027-03-14",
  createdBy: null, createdAt: "", shares: Object.entries(shares).map(([personId, a]) => ({ personId, amount: a })), ...over,
});

describe("money", () => {
  it("prints whole minor units with the right decimals", () => {
    expect(formatMoney(240000, "CNY")).toBe("¥2,400");
    expect(formatMoney(1205, "SGD")).toBe("S$12.05");
    expect(formatMoney(1200, "JPY", { code: true })).toBe("1,200 JPY");
    expect(formatMoney(-1234567, "KWD")).toBe("-KWD 1,234.567");
    expect(toInput(123450, "SGD")).toBe("1234.50");
  });
  it("reads typed amounts, and refuses what it can't read", () => {
    expect(parseMoney("1,234.5", "SGD")).toBe(123450);
    expect(parseMoney("12,50", "EUR")).toBe(1250);
    expect(parseMoney("1,234", "JPY")).toBe(1234);
    expect(parseMoney("1200.00", "JPY")).toBe(1200);
    expect(parseMoney(".5", "SGD")).toBe(50);
    for (const bad of ["", ".", "abc", "-5", "1.234", "12,3456", "1e9", "99999999999999"]) expect(parseMoney(bad, "SGD")).toBeNull();
    expect(parseMoney("12.5", "JPY")).toBeNull();
  });
  it("converts between currencies with different decimals", () => {
    expect(convert(1000, "JPY", "SGD", 0.0088)).toBe(880);
    expect(convert(880, "SGD", "JPY", 113.6)).toBe(1000);
  });
  it("splits so the parts always add up", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(allocate(1_000_000_000_000, [999_999_999_999, 1])).toEqual([999_999_999_999, 1]);
    expect(allocate(10, [0, 0])).toEqual([0, 0]);
  });
  it("every country's currency is in the picker", () => {
    expect([currencyOf("CN"), currencyOf("it"), currencyOf("ZZ")]).toEqual(["CNY", "EUR", "USD"]);
    for (let i = 0; i < 676; i++) expect(isCurrency(currencyOf(String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))))).toBe(true);
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
  });
});

describe("balances", () => {
  it("matches the approved design: one payment settles it", () => {
    const net = balances([exp("mei", 36000, { mei: 12000, you: 12000, alex: 12000 }), exp("you", 4000, { mei: 4000 }), exp("alex", 12000, { alex: 12000 })], "CNY");
    expect(Object.fromEntries(net)).toEqual({ mei: 20000, you: -8000, alex: -12000 });
    expect(settleUp(net)).toEqual([{ from: "alex", to: "mei", amount: 12000 }, { from: "you", to: "mei", amount: 8000 }]);
  });
  it("converted shares still add up to the converted total", () => {
    const e = exp("a", 1000, { a: 334, b: 333, c: 333 }, { currency: "JPY", rate: 0.0088, category: "stay" });
    const { total, shares } = inBase(e, "SGD");
    expect(total).toBe(880);
    expect(shares.reduce((x, s) => x + s.amount, 0)).toBe(880);
  });
  it("finds fewer payments than greedy when groups cancel out", () => {
    // Largest-to-largest alone needs 4 payments here; {a,d} and {b,c,e} settle separately in 3.
    const net = new Map([["a", 6], ["b", 5], ["c", 4], ["d", -6], ["e", -9]]);
    expect(settleUp(net)).toHaveLength(3);
    const tricky = new Map([["a", 7], ["b", 5], ["c", 3], ["d", -8], ["e", -7]]);
    expect(settleUp(tricky)).toHaveLength(3);
  });
  it("always settles to zero, never using more than people minus one", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 60; round++) {
      const n = 2 + rnd(round % 10 === 0 ? 18 : 8);
      const net = new Map<string, number>();
      let sum = 0;
      for (let i = 1; i < n; i++) {
        const v = rnd(21) - 10;
        net.set(`p${i}`, v);
        sum += v;
      }
      net.set("p0", -sum);
      const open = [...net.values()].filter(Boolean).length;
      const t = settleUp(net);
      for (const x of t) {
        expect(x.amount).toBeGreaterThan(0);
        net.set(x.from, net.get(x.from)! + x.amount);
        net.set(x.to, net.get(x.to)! - x.amount);
      }
      expect([...net.values()].every((v) => v === 0)).toBe(true);
      expect(t.length).toBeLessThanOrEqual(Math.max(0, open - 1));
    }
  });
  it("payments clear debts but aren't spending", () => {
    const dinner = exp("mei", 100, { mei: 50, you: 50 });
    const s = summarise({ currency: "CNY", people: [], expenses: [dinner, exp("you", 50, { mei: 50 }, { kind: "payment" })] }, "CNY");
    expect(s.total).toBe(100);
    expect(s.transfers).toEqual([]);
    expect(s.spent.get("you")).toBe(50);
  });
});

describe("splitting", () => {
  it("equal: only the people ticked, down to the last cent", () => {
    expect(buildShares("equal", 100, "SGD", ["c", "a", "b"], {})).toEqual({ gap: 0, shares: [{ personId: "a", amount: 34 }, { personId: "b", amount: 33 }, { personId: "c", amount: 33 }] });
    expect(buildShares("equal", 100, "SGD", [], {}).shares).toEqual([]);
  });
  it("percent: starts even, adds up to 100%, and says what's left", () => {
    const even = percentInputs(["a", "b", "c"]);
    expect(even).toEqual({ a: "33.34", b: "33.33", c: "33.33" });
    const three = buildShares("percent", 1000, "SGD", ["a", "b", "c"], even);
    expect(three.gap).toBe(0);
    expect(three.shares.reduce((x, s) => x + s.amount, 0)).toBe(1000);
    expect(buildShares("percent", 1000, "SGD", ["a", "b"], { a: "60", b: "30,5" })).toMatchObject({ gap: 950, shares: [{ amount: 600, percent: 6000 }, { amount: 305, percent: 3050 }] });
    expect(buildShares("percent", 1000, "SGD", ["a"], { a: "abc" }).gap).toBeNull();
    expect([parsePercent("50%"), parsePercent("100"), parsePercent("100.01"), parsePercent("33.333")]).toEqual([5000, 10000, null, null]);
  });
  it("exact: ignores people who are unticked or left at zero", () => {
    expect(buildShares("exact", 1000, "SGD", ["a", "b"], { a: "7", b: "", c: "3" })).toEqual({ gap: 300, shares: [{ personId: "a", amount: 700 }] });
  });
});

describe("expense input", () => {
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  const ok = { id: crypto.randomUUID(), title: "Dinner", amount: 100, currency: "CNY", base: "CNY", rate: 1, paidBy: a, spentOn: "2027-03-14", shares: [{ personId: a, amount: 50 }, { personId: b, amount: 50 }] };
  it("refuses sums that don't add up, repeats, odd rates and payments to yourself", () => {
    expect(ExpenseInput.safeParse(ok).success).toBe(true);
    expect(ExpenseInput.safeParse({ ...ok, amount: 101 }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, shares: [ok.shares[0], ok.shares[0]] }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, rate: 2 }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, currency: "XXX" }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, kind: "payment", shares: [{ personId: a, amount: 100 }] }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, split: "percent" }).success).toBe(false);
    expect(ExpenseInput.safeParse({ ...ok, split: "percent", shares: ok.shares.map((s) => ({ ...s, percent: 5000 })) }).success).toBe(true);
  });
});

describe("demo bill store", () => {
  const setup = async () => {
    const members = [{ userId: "owner", name: "Chew", role: "owner" as const }, { userId: "mei", name: "Mei", role: "member" as const }, { userId: "alex", name: "Alex", role: "member" as const }];
    const store = new MemoryBillStore(async () => members);
    const people = (await store.get("t"))!.people;
    const pid = (u: string) => people.find((p) => p.userId === u)!.id;
    const dinner = ExpenseInput.parse({ id: crypto.randomUUID(), title: "Dinner", amount: 100, currency: "CNY", base: "CNY", rate: 1, paidBy: pid("mei"), spentOn: "2027-03-14", shares: [{ personId: pid("alex"), amount: 100 }] });
    return { store, members, pid, dinner };
  };
  it("a retry doesn't add twice; only the adder or owner changes it", async () => {
    const { store, dinner } = await setup();
    await store.save("t", dinner, "mei");
    await store.save("t", dinner, "mei");
    expect((await store.get("t"))!.expenses).toHaveLength(1);
    await expect(store.save("t", dinner, "alex")).rejects.toMatchObject({ code: "expense_not_yours" });
    await expect(store.remove("t", dinner.id, "stranger")).rejects.toMatchObject({ code: "not_a_member" });
    await store.remove("t", dinner.id, "owner");
    expect((await store.get("t"))!.expenses).toHaveLength(0);
  });
  it("changing currency converts rates, until a payment is recorded", async () => {
    const { store, dinner, pid } = await setup();
    await store.save("t", dinner, "mei");
    await expect(store.setCurrency("t", "CNY", "SGD", 0.19, "mei")).rejects.toMatchObject({ code: "owner_only" });
    await store.setCurrency("t", "CNY", "SGD", 0.19, "owner");
    expect((await store.get("t"))!.expenses[0].rate).toBe(0.19);
    await expect(store.save("t", { ...dinner, id: crypto.randomUUID() }, "mei")).rejects.toMatchObject({ code: "bill_currency_changed" });
    for (const u of ["owner", "mei", "alex"]) await store.setReady("t", pid(u), true, "owner");
    await store.save("t", { ...dinner, id: crypto.randomUUID(), kind: "payment", currency: "SGD", base: "SGD", paidBy: pid("alex"), shares: [{ personId: pid("mei"), amount: 100 }] }, "alex");
    await expect(store.setCurrency("t", "SGD", "CNY", 5, "owner")).rejects.toMatchObject({ code: "bill_settling" });
  });
  it("payments wait until every member is ready, and changing the bill takes yours back", async () => {
    const { store, dinner, pid } = await setup();
    await store.save("t", dinner, "mei");
    const pay = { ...dinner, id: crypto.randomUUID(), kind: "payment" as const, paidBy: pid("alex"), shares: [{ personId: pid("mei"), amount: 100 }] };
    const waiting = async () => notReady((await store.get("t"))!.people).map((p) => p.name);
    await store.addGuest("t", "Grandma", "mei");
    await expect(store.save("t", pay, "alex")).rejects.toMatchObject({ code: "not_everyone_ready" });
    await store.setReady("t", pid("alex"), true, "alex");
    await store.setReady("t", pid("mei"), true, "mei");
    await expect(store.setReady("t", pid("owner"), true, "mei")).rejects.toMatchObject({ code: "ready_not_yours" });
    expect(await waiting()).toEqual(["Chew"]);
    await store.setReady("t", pid("owner"), true, "owner");
    await store.save("t", pay, "alex");
    expect(await waiting()).toEqual([]);
    // Mei taps Settled for the same money.
    await expect(store.save("t", { ...pay, id: crypto.randomUUID() }, "mei")).rejects.toMatchObject({ code: "already_settled" });
    await expect(store.save("t", { ...pay, id: crypto.randomUUID() }, "alex")).rejects.toMatchObject({ code: "already_settled" });
    await store.save("t", { ...dinner, id: crypto.randomUUID() }, "mei");
    expect(await waiting()).toEqual(["Mei"]);
  });
  it("someone who leaves stays on the bill; guests go only when unused", async () => {
    const { store, members, dinner } = await setup();
    await store.save("t", dinner, "mei");
    members.splice(2, 1);
    expect((await store.get("t"))!.people.find((p) => p.name === "Alex")!.removed).toBe(true);
    const g = await store.addGuest("t", "Grandma", "mei");
    await expect(store.addGuest("t", "grandma", "mei")).rejects.toMatchObject({ code: "guest_name_taken" });
    await store.save("t", { ...dinner, id: crypto.randomUUID(), paidBy: g }, "mei");
    await expect(store.removeGuest("t", g, "mei")).rejects.toMatchObject({ code: "guest_in_use" });
  });
});

describe("rows and rates", () => {
  it("reads numeric columns that arrive as text", () => {
    const e = rowToExpense({ id: "e", kind: "expense", title: "x", category: "food", amount: 100, currency: "JPY", rate: "0.0088", paid_by: "a", split: "equal", spent_on: "2027-03-14", created_by: null, created_at: "", expense_shares: [{ person_id: "b", amount: 50 }, { person_id: "a", amount: 50 }] });
    expect(e.rate).toBe(0.0088);
    expect(e.shares.map((s) => s.personId)).toEqual(["a", "b"]);
  });
  it("gets a rate, caches it, reads tiny pairs the precise way round, and gives null when the service is down", async () => {
    const answers: Record<string, unknown> = {
      SGD: { result: "success", rates: { JPY: 113.6, IDR: 12500 } },
      IDR: { result: "success", rates: { SGD: 0.00008 } },
    };
    const calls: string[] = [];
    const fake = (async (url: string) => {
      const base = url.split("/").pop()!;
      calls.push(base);
      return { ok: Boolean(answers[base]), json: async () => answers[base] };
    }) as unknown as typeof fetch;
    expect(await exchangeRate("SGD", "SGD", fake)).toBe(1);
    expect(await exchangeRate("JPY", "SGD", fake)).toBe(0.00880282);
    await exchangeRate("JPY", "SGD", fake);
    expect(calls).toEqual(["SGD"]);
    expect(await exchangeRate("SGD", "IDR", fake)).toBe(12500);
    expect(await exchangeRate("SGD", "THB", fake)).toBeNull();
  });
});

describe("receipts", () => {
  const line = (amount: string, who: string[] = [], extra = false): ReceiptLine => ({ id: 0, name: "x", original: "", amount, extra, who });
  const sum = (r: ReturnType<typeof splitReceipt>) => r!.shares.reduce((x, s) => x + s.amount, 0);
  it("each pays for what they had, and service follows in proportion", () => {
    const r = splitReceipt([line("60", ["a"]), line("30", ["b"]), line("10"), line("10", [], true)], ["a", "b"], "SGD");
    expect(r).toEqual({ amount: 11000, shares: [{ personId: "a", amount: 7150 }, { personId: "b", amount: 3850 }] });
  });
  it("discounts reduce shares in proportion, and odd cents still add up", () => {
    const r = splitReceipt([line("10", ["a", "b", "c"]), line("0.01", ["c"]), line("-3.33", [], true)], ["a", "b", "c"], "SGD");
    expect(r!.amount).toBe(668);
    expect(sum(r)).toBe(668);
    // A full discount leaves nothing to split.
    expect(splitReceipt([line("10"), line("-10", [], true)], ["a"], "SGD")).toBeNull();
  });
  it("waits for readable prices, and leaves out people who had nothing", () => {
    expect(splitReceipt([line("abc")], ["a"], "SGD")).toBeNull();
    expect(splitReceipt([line("1200")], [], "JPY")).toBeNull();
    expect(splitReceipt([line("1200", ["a"])], ["a", "b"], "JPY")!.shares).toEqual([{ personId: "a", amount: 1200 }]);
  });
  it("drops currencies and dates it can't trust", async () => {
    const { output } = await new DemoReceiptReader().read();
    expect(toScanned(output)).toMatchObject({ currency: "CNY", date: "2027-03-15" });
    expect(toScanned({ ...output, currency: "??", date: "2027-13-40" })).toMatchObject({ currency: null, date: null });
    const r = splitReceipt(toScanned(output).lines, ["a", "b", "c"], "CNY");
    expect(r!.amount).toBe(33000);
  });
  it("sends the photos to Haiku and reports the cost; stays off without a key", async () => {
    const { output } = await new DemoReceiptReader().read();
    const stream = vi.fn(() => ({ finalMessage: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(output) }], usage: { input_tokens: 3000, output_tokens: 1000 } }) }));
    const reader = new AnthropicReceiptReader("k", undefined, { messages: { stream } } as never);
    const r = await reader.read([{ mediaType: "image/jpeg", base64: "AA==" }]);
    expect(r.output.items).toHaveLength(4);
    expect(r.usage.costUsd).toBeCloseTo(0.0008);
    expect(stream).toHaveBeenCalledWith(expect.objectContaining({ model: "claude-haiku-5-5" }));
    expect(getReceiptReader({})).toBeNull();
    expect([canScanReceipts("free"), canScanReceipts("tester"), canScanReceipts("plus")]).toEqual([false, true, true]);
  });
});
