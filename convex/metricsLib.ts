/**
 * metricsLib.ts — rules behind validated portfolio numbers (PRD R-08, R-14).
 *
 * Every number that reaches a report passes a maker-checker step: one person
 * enters it, a different person validates it. This module holds the rules
 * that decide that, plus the conservative parser that turns extraction output
 * ("NGN 12.4m", "$1.2k", "1,200,000") into numbers worth proposing.
 *
 * Pure module: no server imports, so the rules are unit-tested directly.
 */

/** The standard metric keys, in display order. Anything else is a custom key. */
export const CORE_METRICS = [
  { key: "revenue", label: "Revenue" },
  { key: "burn", label: "Burn" },
  { key: "cash", label: "Cash" },
  { key: "runway_months", label: "Runway (months)" },
  { key: "headcount", label: "Headcount" },
  { key: "customers", label: "Customers" },
  { key: "gmv", label: "GMV" },
] as const;

export const CORE_METRIC_KEYS: string[] = CORE_METRICS.map((m) => m.key);

export type MetricStatus = "entered" | "validated" | "rejected";

/** "YYYY-MM" — the only period shape metric rows are stored under. */
export function isPeriod(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Lower-case snake key for a metric name. Empty when nothing usable is left. */
export function slugMetric(name: string): string {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

/**
 * Map a metric name as written in a document to a metric key.
 *
 * Only the core metrics are recognised by synonym; returns null for anything
 * else, because a proposal under a guessed custom key ("gross_margin_ex_fx")
 * is noise a reviewer has to clean up rather than a number they can check.
 */
export function metricKeyFor(name: string): string | null {
  const n = String(name ?? "").toLowerCase().trim();
  if (!n) return null;
  if (/\bgmv\b|gross merchandise/.test(n)) return "gmv";
  if (/runway/.test(n)) return "runway_months";
  if (/burn/.test(n)) return "burn";
  if (/head ?count|employees|staff|\bfte/.test(n)) return "headcount";
  if (/customers?\b|clients?\b|active users|paying users/.test(n)) return "customers";
  if (/^(cash|cash balance|cash on hand|cash position|closing cash|bank balance)$/.test(n)) return "cash";
  if (/^(total |monthly |net |gross )?(revenue|revenues|sales|turnover)( \(.*\))?$/.test(n)) return "revenue";
  return null;
}

const CURRENCY_WORDS: Record<string, string> = {
  "₦": "NGN", ngn: "NGN", naira: "NGN",
  "$": "USD", usd: "USD", us$: "USD",
  "€": "EUR", eur: "EUR",
  "£": "GBP", gbp: "GBP",
  kes: "KES", ghs: "GHS", zar: "ZAR",
};

const MAGNITUDES: Record<string, number> = {
  k: 1e3, thousand: 1e3,
  m: 1e6, mn: 1e6, mm: 1e6, million: 1e6,
  b: 1e9, bn: 1e9, billion: 1e9,
};

export type ParsedValue = { value: number; unit?: string };

/**
 * Parse one value as written in a document, conservatively.
 *
 * Accepts a single plain number with optional thousands separators, an
 * optional currency (prefix or suffix: ₦ $ € £ NGN USD …), an optional
 * magnitude (k, m, bn, million …) and an optional %. Rejects anything that
 * needs judgement: ranges ("1-2m"), approximations ("~5m", "over 300"),
 * accounting negatives in brackets, several numbers, or prose. A number the
 * parser is unsure about is left for a person to type in.
 */
export function parseMetricValue(raw: unknown, unitHint?: string): ParsedValue | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? { value: raw, ...(unitHint ? { unit: unitHint } : {}) } : null;
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s || s.length > 40) return null;
  if (/[~≈<>()]|approx|about|over|under|circa|c\.|\bto\b|–|—|\/|\+/i.test(s)) return null;

  let currency: string | undefined;
  const takeCurrency = (token: string) => {
    const c = CURRENCY_WORDS[token.toLowerCase()];
    if (!c) return false;
    if (currency && currency !== c) return false;
    currency = c;
    return true;
  };

  // Leading currency symbol or code: "₦12.4m", "NGN 12.4m", "US$ 3k".
  const lead = s.match(/^(₦|\$|€|£|us\$|ngn|usd|eur|gbp|kes|ghs|zar)\s*/i);
  if (lead) { takeCurrency(lead[1]); s = s.slice(lead[0].length); }
  // Trailing currency code: "12.4m NGN".
  const trail = s.match(/\s*(ngn|usd|eur|gbp|kes|ghs|zar|naira)$/i);
  if (trail) {
    if (!takeCurrency(trail[1])) return null;
    s = s.slice(0, s.length - trail[0].length);
  }

  const m = s.match(/^(-)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(k|thousand|m|mn|mm|million|b|bn|billion)?\s*(%)?$/i);
  if (!m) return null;
  const [, neg, intPart, frac, mag, pct] = m;
  if (pct && mag) return null;
  let value = Number(`${intPart.replace(/,/g, "")}${frac ?? ""}`);
  if (!Number.isFinite(value)) return null;
  if (mag) value *= MAGNITUDES[mag.toLowerCase()];
  if (neg) value = -value;
  // Float noise from 12.4 * 1e6 and friends.
  value = Math.round(value * 1e6) / 1e6;

  let unit: string | undefined = pct ? "%" : currency;
  const hint = (unitHint ?? "").trim();
  if (!unit && hint) {
    const code = CURRENCY_WORDS[hint.toLowerCase()];
    const scaled = hint.match(/^(₦|\$|€|£|ngn|usd|eur|gbp)\s*(k|m|mn|bn|b|thousands?|millions?|billions?)$/i);
    if (code) unit = code;
    else if (scaled) {
      // "120" with unit "₦m" means 120 million — but scaling a number on the
      // strength of a unit label is a guess, so it is left for a person.
      if (!mag) return null;
      unit = CURRENCY_WORDS[scaled[1].toLowerCase()];
    } else if (hint.length <= 16) unit = hint;
  }
  return unit ? { value, unit } : { value };
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * Normalise a period string to "YYYY-MM". Recognises "2026-10", "2026/10",
 * "Oct 2026", "October 2026", "10/2026". Quarters and years are not a month,
 * so they return null rather than being pinned to an arbitrary one.
 */
export function normalizePeriod(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) return monthKey(Number(m[1]), Number(m[2]));
  m = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (m) return monthKey(Number(m[2]), Number(m[1]));
  m = s.match(/^([a-z]{3,9})\.?,?\s+(\d{4})$/);
  if (m) {
    const month = MONTHS[m[1].slice(0, 4)] ?? MONTHS[m[1].slice(0, 3)];
    return month ? monthKey(Number(m[2]), month) : null;
  }
  return null;
}

function monthKey(year: number, month: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

// ── Maker-checker ────────────────────────────────────────────────────────────

const same = (a?: string | null, b?: string | null) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * Why `actor` may not validate or reject this row, or null if they may.
 * The person who entered a number can never be the one who checks it.
 */
export function checkerError(
  row: { status: MetricStatus; enteredBy: string },
  actor: string,
  action: "validate" | "reject",
): string | null {
  if (!actor || actor === "system") return "A signed-in reviewer is required.";
  if (same(row.enteredBy, actor)) {
    return `You entered this number, so someone else has to ${action} it (maker-checker).`;
  }
  if (action === "validate" && row.status === "validated") return "This number is already validated.";
  if (row.status === "rejected") return "This number was rejected; it has to be re-entered before it can be checked again.";
  return null;
}

// ── Period review ────────────────────────────────────────────────────────────

export const MIN_OVERRIDE_REASON = 15;

export type ReviewRow = { status: MetricStatus; enteredAt: number };
export type ReviewRecord = { status: "reviewed" | "overridden"; reviewedAt: number } | null;

/**
 * Whether a period counts as reviewed.
 *
 * A clean review holds while every number stays validated. An override holds
 * for the numbers it was given against; anything entered after it and not yet
 * validated makes the period un-reviewed again — an override is not a blank
 * cheque for numbers nobody has seen.
 */
export function computeReviewStatus(rows: ReviewRow[], review: ReviewRecord) {
  const unvalidated = rows.filter((r) => r.status !== "validated");
  const overridden = review?.status === "overridden";
  let reviewed = false;
  if (review) {
    if (unvalidated.length === 0) reviewed = true;
    else if (overridden) reviewed = unvalidated.every((r) => r.enteredAt <= review.reviewedAt);
  }
  return { reviewed, unvalidated: unvalidated.length, overridden: Boolean(reviewed && overridden) };
}

/** Why the period cannot be marked reviewed, or null if it can. */
export function markReviewedError(
  rows: { status: MetricStatus }[],
  overrideReason?: string,
): string | null {
  const unvalidated = rows.filter((r) => r.status !== "validated").length;
  const reason = overrideReason?.trim() ?? "";
  if (rows.length > 0 && unvalidated === 0) return null;
  if (!reason) {
    return rows.length === 0
      ? "There are no numbers for this period yet. Give an override reason to mark it reviewed anyway."
      : `${unvalidated} number${unvalidated === 1 ? " is" : "s are"} not validated yet. Validate them or give an override reason.`;
  }
  if (reason.length < MIN_OVERRIDE_REASON) return `The override reason must be at least ${MIN_OVERRIDE_REASON} characters.`;
  return null;
}

// ── Proposals from extraction ────────────────────────────────────────────────

export type ExtractedMetric = { name?: unknown; value?: unknown; unit?: unknown; period?: unknown; page?: unknown };
export type ExtractionDoc = {
  _id: string;
  name?: string;
  period?: string;
  extraction?: { period?: unknown; key_metrics?: unknown } | null;
};
export type Proposal = {
  documentId: string;
  page?: number;
  metric: string;
  value: number;
  unit?: string;
  note: string;
};

/**
 * Turn extraction output into metric rows for one period.
 *
 * A metric is proposed only when its period is the requested month (its own
 * period, else the document's), its name maps to a core metric, and its value
 * parses cleanly. `existing` holds metric keys already present for the
 * venture and period: those are never overwritten, and only the first
 * document to mention a metric wins.
 */
export function proposeFromDocuments(
  docs: ExtractionDoc[],
  period: string,
  existing: Iterable<string> = [],
): { proposals: Proposal[]; skipped: number } {
  const taken = new Set(existing);
  const proposals: Proposal[] = [];
  let skipped = 0;
  for (const doc of docs) {
    const metrics = doc.extraction?.key_metrics;
    if (!Array.isArray(metrics)) continue;
    const docPeriod = normalizePeriod(doc.period) ?? normalizePeriod(doc.extraction?.period);
    for (const item of metrics as ExtractedMetric[]) {
      const ownPeriod = typeof item?.period === "string" && item.period.trim() ? normalizePeriod(item.period) : undefined;
      // A metric with a period we cannot read (a quarter, a year) is not this month.
      const effective = ownPeriod === undefined ? docPeriod : ownPeriod;
      const key = metricKeyFor(String(item?.name ?? ""));
      const parsed = parseMetricValue(item?.value, typeof item?.unit === "string" ? item.unit : undefined);
      if (effective !== period || !key || !parsed || taken.has(key)) { skipped++; continue; }
      taken.add(key);
      const page = typeof item.page === "number" && item.page > 0 ? Math.floor(item.page) : undefined;
      proposals.push({
        documentId: doc._id,
        ...(page ? { page } : {}),
        metric: key,
        value: parsed.value,
        ...(parsed.unit ? { unit: parsed.unit } : {}),
        note: `From "${doc.name ?? "document"}": ${String(item.name)} = ${String(item.value)}${item.unit ? ` (${String(item.unit)})` : ""}`.slice(0, 300),
      });
    }
  }
  return { proposals, skipped };
}
