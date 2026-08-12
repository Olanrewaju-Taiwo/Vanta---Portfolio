/**
 * funds/format.js — display helpers for fund figures.
 *
 * These exist rather than reusing utils.fmt() because that helper hardcodes
 * the naira symbol. A fund carries its own currency, and printing ₦ against a
 * dollar-denominated fund is not a cosmetic slip — it misstates the number.
 *
 * The other job here is rendering *absence*. The maths layer returns null for
 * metrics that are genuinely undefined (a fund that has called no capital has
 * no multiple), and that null has to survive all the way to the screen as an
 * em-dash. Letting it fall through to 0.00x would read as a total loss.
 */

const SYMBOLS = { NGN: "₦", USD: "$", GBP: "£", EUR: "€", ZAR: "R", KES: "KSh", GHS: "₵" };

export function symbolFor(currency) {
  return SYMBOLS[currency] ?? "";
}

/** Compact money in the fund's own currency. Unknown currencies get a code prefix. */
export function money(n, currency = "NGN") {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sym = SYMBOLS[currency] ?? `${currency} `;
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}bn`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}m`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}k`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

/** Full precision, for tables where the exact figure matters. */
export function moneyExact(n, currency = "NGN") {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sym = SYMBOLS[currency] ?? `${currency} `;
  return `${n < 0 ? "−" : ""}${sym}${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

/** A multiple such as TVPI. null means undefined, never zero. */
export function multiple(x) {
  return x === null || x === undefined || !Number.isFinite(x) ? "—" : `${x.toFixed(2)}x`;
}

/** A rate held as a fraction (0.1837 → 18.4%). */
export function rate(x) {
  return x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x * 100).toFixed(1)}%`;
}

/** A value already held as a percentage (20 → 20%). */
export function pct(x) {
  return x === null || x === undefined || !Number.isFinite(x) ? "—" : `${x}%`;
}

/**
 * Why a metric is blank. Shown on hover so an em-dash never looks like a bug —
 * the reader can tell "no data yet" apart from "this cannot be computed".
 */
export function whyBlank(metric, { paidIn, flowCount } = {}) {
  if (!paidIn || paidIn <= 0) return `No ${metric} yet — no capital has been called on this basis.`;
  if ((flowCount ?? 0) < 2) return `${metric} needs at least two dated movements.`;
  return `${metric} is not computable from the movements recorded so far — it needs both an outflow and an inflow.`;
}

export const DATE_FMT = { day: "2-digit", month: "short", year: "numeric" };

export function shortDate(ts) {
  return ts ? new Date(ts).toLocaleDateString(undefined, DATE_FMT) : "—";
}

/** <input type="date"> wants yyyy-mm-dd; the ledger stores epoch millis. */
export function toDateInput(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fromDateInput(s) {
  if (!s) return undefined;
  const t = new Date(`${s}T12:00:00`).getTime(); // midday, so a timezone shift cannot roll the date back a day
  return Number.isFinite(t) ? t : undefined;
}

/**
 * Cash-flow kinds.
 *
 * `ledger` is the crucial column. Net (LP-facing) and gross (investment-level)
 * performance are computed from two different sets of rows, and fees sit in
 * neither because they are already funded out of called capital. Surfacing
 * that in the picker means whoever records a movement can see which number
 * they are about to move.
 */
export const CASHFLOW_KINDS = [
  { id: "capital_call", label: "Capital call",  dir: "out", ledger: "lp",    hint: "LP → fund. Drives net paid-in, net IRR and unfunded commitment." },
  { id: "distribution", label: "Distribution",  dir: "in",  ledger: "lp",    hint: "Fund → LP. Drives DPI and net IRR." },
  { id: "investment",   label: "Investment",    dir: "out", ledger: "gross", hint: "Fund → company. Drives gross multiple and gross IRR." },
  { id: "realisation",  label: "Realisation",   dir: "in",  ledger: "gross", hint: "Company → fund on exit. Drives gross return." },
  { id: "fee",          label: "Management fee", dir: "out", ledger: "cost", hint: "Recorded for transparency. Excluded from both IRRs — it is already inside the capital calls." },
  { id: "expense",      label: "Fund expense",  dir: "out", ledger: "cost",  hint: "Recorded for transparency. Excluded from both IRRs — already inside the capital calls." },
];

export function kindById(id) {
  return CASHFLOW_KINDS.find((k) => k.id === id) ?? null;
}
