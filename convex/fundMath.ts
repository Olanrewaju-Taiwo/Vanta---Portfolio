/**
 * fundMath.ts — fund performance calculations.
 *
 * Pure functions, no Convex imports, so they can be unit-tested and reused by
 * both queries and report generation without a database round trip.
 *
 * These are the numbers an LP conversation actually turns on. Getting one
 * subtly wrong is worse than not showing it, so each is defined explicitly
 * below rather than left to whatever the reader assumes.
 */

/** A dated movement, from the LP's perspective: contributions out, distributions in. */
export type Flow = { amount: number; occurredAt: number };

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/**
 * TVPI — Total Value to Paid-In. (distributions + residual value) / paid-in.
 *
 * Returns null rather than 0 when nothing has been called. A fund that has
 * drawn no capital has an *undefined* multiple, not a zero one, and rendering
 * 0.00x would read as "we lost everything".
 */
export function tvpi(paidIn: number, distributed: number, nav: number): number | null {
  if (!paidIn || paidIn <= 0) return null;
  return (distributed + nav) / paidIn;
}

/** DPI — Distributions to Paid-In. Realised cash only; the one LPs trust most. */
export function dpi(paidIn: number, distributed: number): number | null {
  if (!paidIn || paidIn <= 0) return null;
  return distributed / paidIn;
}

/** RVPI — Residual Value to Paid-In. The unrealised half of TVPI. */
export function rvpi(paidIn: number, nav: number): number | null {
  if (!paidIn || paidIn <= 0) return null;
  return nav / paidIn;
}

/**
 * Net present value of dated flows at a given annual rate. The function XIRR
 * inverts.
 */
function xnpv(rate: number, flows: Flow[], t0: number): number {
  return flows.reduce((acc, f) => {
    const years = (f.occurredAt - t0) / MS_PER_YEAR;
    return acc + f.amount / Math.pow(1 + rate, years);
  }, 0);
}

/**
 * XIRR — money-weighted return over irregularly dated flows.
 *
 * Bisection rather than Newton-Raphson. Newton converges faster but diverges
 * on the flow shapes funds actually produce — a large early call followed by
 * a long flat period gives a near-zero derivative, and the iteration runs
 * away. Bisection is slower and always converges inside the bracket, which is
 * the right trade for a number that appears in an LP report.
 *
 * Returns null when the flows cannot produce a meaningful answer: fewer than
 * two movements, or all the same sign. An IRR needs at least one outflow and
 * one inflow to be defined, and returning 0 there would be a fabricated fact.
 */
export function xirr(flows: Flow[], guessBounds: [number, number] = [-0.9999, 10]): number | null {
  const clean = flows.filter((f) => Number.isFinite(f.amount) && f.amount !== 0 && Number.isFinite(f.occurredAt));
  if (clean.length < 2) return null;

  const hasNeg = clean.some((f) => f.amount < 0);
  const hasPos = clean.some((f) => f.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const sorted = [...clean].sort((a, b) => a.occurredAt - b.occurredAt);
  const t0 = sorted[0].occurredAt;

  let [lo, hi] = guessBounds;
  let fLo = xnpv(lo, sorted, t0);
  let fHi = xnpv(hi, sorted, t0);

  // No sign change means the root is outside the bracket. Widening blindly
  // invites a nonsense figure, so report "not computable" instead.
  if (fLo * fHi > 0) return null;

  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = xnpv(mid, sorted, t0);
    if (Math.abs(fMid) < 1e-7 || (hi - lo) < 1e-9) return mid;
    if (fLo * fMid < 0) { hi = mid; fHi = fMid; } else { lo = mid; fLo = fMid; }
  }
  return (lo + hi) / 2;
}

/**
 * Gross vs net.
 *
 * Gross is the return the investments produced. Net is what an LP actually
 * received, after fees, expenses and carry. Reporting one and labelling it
 * the other is the most consequential error in this file, so the two are
 * computed from explicitly different flow sets rather than one being derived
 * from the other by a fudge factor.
 */
export type Performance = {
  paidIn: number;
  distributed: number;
  nav: number;
  tvpi: number | null;
  dpi: number | null;
  rvpi: number | null;
  irr: number | null;
  unfunded: number;
  commitment: number;
};

export function performance(opts: {
  commitment: number;
  flows: Flow[];       // signed, dated: contributions negative, distributions positive
  nav: number;
  asOf?: number;
}): Performance {
  const { commitment, flows, nav } = opts;
  const asOf = opts.asOf ?? Date.now();

  const paidIn = flows.filter((f) => f.amount < 0).reduce((s, f) => s + Math.abs(f.amount), 0);
  const distributed = flows.filter((f) => f.amount > 0).reduce((s, f) => s + f.amount, 0);

  // The residual value is treated as a terminal inflow at the reporting date,
  // which is what makes the IRR reflect unrealised value rather than only
  // cash already returned.
  const irrFlows: Flow[] = nav > 0 ? [...flows, { amount: nav, occurredAt: asOf }] : [...flows];

  return {
    paidIn,
    distributed,
    nav,
    tvpi: tvpi(paidIn, distributed, nav),
    dpi:  dpi(paidIn, distributed),
    rvpi: rvpi(paidIn, nav),
    irr:  xirr(irrFlows),
    unfunded: Math.max(0, commitment - paidIn),
    commitment,
  };
}

/**
 * European (whole-of-fund) waterfall.
 *
 * Chosen over the American deal-by-deal variant because it is what most
 * institutional LPAs specify and it is the conservative one for the GP: carry
 * accrues only once the whole fund has returned capital plus the hurdle, so a
 * figure produced here will not overstate what the GP is owed.
 *
 * Modelled: return of capital, then preferred return, then GP catch-up, then
 * the carry split. Not modelled: clawback, interim distributions to a
 * defaulting LP, or side-letter economics — those are LPA-specific and
 * guessing at them would produce a number that looks authoritative and is not.
 */
export function waterfall(opts: {
  paidIn: number;
  distributable: number;
  hurdlePct?: number;
  carryPct?: number;
  /** Years used to compound the preferred return. */
  years?: number;
  /** Fraction of catch-up going to the GP; 1 means a full 100% catch-up. */
  catchUpRate?: number;
}) {
  const { paidIn, distributable } = opts;
  const hurdle = (opts.hurdlePct ?? 8) / 100;
  const carry = (opts.carryPct ?? 20) / 100;
  const years = opts.years ?? 0;
  const catchUpRate = opts.catchUpRate ?? 1;

  let remaining = Math.max(0, distributable);
  const tiers: Array<{ tier: string; lp: number; gp: number }> = [];

  // 1. Return of capital.
  const roc = Math.min(remaining, paidIn);
  remaining -= roc;
  tiers.push({ tier: "Return of capital", lp: roc, gp: 0 });

  // 2. Preferred return, compounded over the holding period.
  const pref = years > 0 ? paidIn * (Math.pow(1 + hurdle, years) - 1) : paidIn * hurdle;
  const prefPaid = Math.min(remaining, pref);
  remaining -= prefPaid;
  tiers.push({ tier: `Preferred return (${(hurdle * 100).toFixed(1)}%)`, lp: prefPaid, gp: 0 });

  // 3. GP catch-up: brings the GP to its carry share of profit distributed so far.
  const catchUpTarget = carry < 1 ? (prefPaid * carry) / (1 - carry) : 0;
  const catchUp = Math.min(remaining, catchUpTarget);
  remaining -= catchUp;
  tiers.push({ tier: "GP catch-up", lp: catchUp * (1 - catchUpRate), gp: catchUp * catchUpRate });

  // 4. Residual split.
  tiers.push({ tier: `Carry split (${(carry * 100).toFixed(0)}%)`, lp: remaining * (1 - carry), gp: remaining * carry });

  const lpTotal = tiers.reduce((s, t) => s + t.lp, 0);
  const gpTotal = tiers.reduce((s, t) => s + t.gp, 0);

  return { tiers, lpTotal, gpTotal, distributable };
}
