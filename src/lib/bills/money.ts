/**
 * Money as whole minor units (cents, or whole yen), never floats. Digits and
 * symbols are fixed here rather than read from Intl, so the server and every
 * browser round and print the same way.
 */
const NO_DECIMALS = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "PYG", "UGX", "XAF", "XOF", "XPF"]);
const THREE_DECIMALS = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

export const digitsOf = (currency: string) => (NO_DECIMALS.has(currency) ? 0 : THREE_DECIMALS.has(currency) ? 3 : 2);

const SYMBOLS: Record<string, string> = {
  AUD: "A$", CAD: "C$", CNY: "¥", EUR: "€", GBP: "£", HKD: "HK$", INR: "₹", JPY: "¥", KRW: "₩",
  MYR: "RM", NZD: "NZ$", PHP: "₱", SGD: "S$", THB: "฿", TWD: "NT$", USD: "US$", VND: "₫",
};

/** Currencies in the picker, common travel ones for Jom's users first. */
export const CURRENCIES = [
  "SGD", "MYR", "CNY", "JPY", "KRW", "THB", "IDR", "VND", "TWD", "HKD", "PHP", "USD", "EUR", "GBP", "AUD", "NZD", "CAD", "CHF",
  "AED", "BDT", "BHD", "BND", "BRL", "CLP", "CZK", "DKK", "EGP", "FJD", "GEL", "HUF", "ILS", "INR", "ISK", "JOD", "KES", "KHR", "KWD",
  "KZT", "LAK", "LKR", "MAD", "MMK", "MNT", "MOP", "MVR", "MXN", "NOK", "NPR", "OMR", "PEN", "PKR", "PLN", "QAR", "RON", "SAR", "SEK",
  "TRY", "TZS", "UZS", "XPF", "ZAR",
] as const;
const KNOWN = new Set<string>(CURRENCIES);
export const isCurrency = (c: string) => KNOWN.has(c);

const COUNTRY_CURRENCY: Record<string, string> = {
  AE: "AED", AU: "AUD", BD: "BDT", BH: "BHD", BN: "BND", BR: "BRL", CA: "CAD", CH: "CHF", CL: "CLP", CN: "CNY", CZ: "CZK", DK: "DKK",
  EG: "EGP", FJ: "FJD", GB: "GBP", GE: "GEL", HK: "HKD", HU: "HUF", ID: "IDR", IL: "ILS", IN: "INR", IS: "ISK", JO: "JOD", JP: "JPY",
  KE: "KES", KH: "KHR", KR: "KRW", KW: "KWD", KZ: "KZT", LA: "LAK", LK: "LKR", LI: "CHF", MA: "MAD", MM: "MMK", MN: "MNT", MO: "MOP",
  MV: "MVR", MX: "MXN", MY: "MYR", NC: "XPF", NO: "NOK", NP: "NPR", NZ: "NZD", OM: "OMR", PE: "PEN", PF: "XPF", PH: "PHP", PK: "PKR",
  PL: "PLN", QA: "QAR", RO: "RON", SA: "SAR", SE: "SEK", SG: "SGD", TH: "THB", TR: "TRY", TW: "TWD", TZ: "TZS", US: "USD", UZ: "UZS",
  VN: "VND", ZA: "ZAR",
};
for (const c of ["AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MC", "ME", "MT", "NL", "PT", "SI", "SK", "SM", "VA"])
  COUNTRY_CURRENCY[c] = "EUR";

/** The currency a new bill starts in: the trip's (first) country, or US dollars when unknown. */
export const currencyOf = (country: string) => COUNTRY_CURRENCY[country.toUpperCase()] ?? "USD";

/** "S$12.50", "¥2,400", "IDR 50,000". Whole amounts drop ".00". `code` prints "1,200 JPY", clearer next to another currency. */
export function formatMoney(minor: number, currency: string, { code = false } = {}): string {
  const digits = digitsOf(currency);
  const abs = Math.abs(minor);
  const unit = 10 ** digits;
  const whole = String(Math.floor(abs / unit)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = abs % unit;
  const number = rest ? `${whole}.${String(rest).padStart(digits, "0")}` : whole;
  const sign = minor < 0 ? "-" : "";
  if (code) return `${sign}${number} ${currency}`;
  return `${sign}${SYMBOLS[currency] ?? `${currency} `}${number}`;
}

/** The plain number for an input: "12.50", "2400". */
export const toInput = (minor: number, currency: string) => formatMoney(minor, currency, { code: true }).split(" ")[0].replace(/,/g, "");

/** Reads what someone typed into minor units, or null. Accepts "1,234.5" and a comma decimal ("12,50"). */
export function parseMoney(text: string, currency: string): number | null {
  let s = text.trim().replace(/\s/g, "");
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || !(m[1] || m[2])) return null;
  const digits = digitsOf(currency);
  const frac = (m[2] ?? "").replace(/0+$/, "");
  if (frac.length > digits) return null;
  const minor = Number(m[1] || "0") * 10 ** digits + Number(frac.padEnd(digits, "0") || "0");
  return minor <= MAX_AMOUNT ? minor : null;
}

/** Reads "33.33" or "50%" into hundredths of a percent, or null. */
export function parsePercent(text: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?%?$/.exec(text.trim());
  const n = m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null;
  return n !== null && n <= 10_000 ? n : null;
}

/** 3333 -> "33.33", 5000 -> "50". */
export const formatPercent = (hundredths: number) => String(hundredths / 100);

/** Mirrors the check on expenses.amount. */
export const MAX_AMOUNT = 1_000_000_000_000;

/** Minor units of `from` in minor units of `to`; rate is 1 unit of `from` in `to`. */
export function convert(minor: number, from: string, to: string, rate: number): number {
  if (from === to) return minor;
  return Math.round((minor * rate * 10 ** digitsOf(to)) / 10 ** digitsOf(from));
}

/** Splits a total in proportion to weights so the parts always add up to it (largest remainder, ties to the first). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const parts = weights.map((w) => {
    const n = BigInt(total) * BigInt(w);
    return { base: Number(n / BigInt(sum)), rest: n % BigInt(sum) };
  });
  let left = total - parts.reduce((a, p) => a + p.base, 0);
  const order = parts.map((_, i) => i).sort((a, b) => (parts[a].rest === parts[b].rest ? a - b : parts[a].rest > parts[b].rest ? -1 : 1));
  for (const i of order) {
    if (left <= 0) break;
    parts[i].base += 1;
    left -= 1;
  }
  return parts.map((p) => p.base);
}
