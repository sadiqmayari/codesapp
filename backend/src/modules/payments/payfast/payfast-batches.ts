import { PayfastBatch, PayfastSummaryRow, ReconciledPayfastTxn } from './payfast-settlement.types';

const CARD_ISSUER = /visa|master|amex|card|debit|credit/i;
/** Schemes whose payout lot can't be told from the issuer name — e.g. PayFast
 *  settles UNIONPAY with the wallet/bank lot (HMB), not with the card lot. The
 *  summary split tries both lots for these before giving up. */
const AMBIGUOUS_ISSUER = /union|paypak|amex/i;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Batching ────────────────────────────────────────────────────────────────

function railOf(issuer: string): 'card' | 'wallet' {
  return CARD_ISSUER.test(issuer) ? 'card' : 'wallet';
}

function makeBatch(
  date: string | null,
  bank: string,
  txns: ReconciledPayfastTxn[],
  summaryMatched: boolean | null,
  batchWht = 0,
  adjustments = 0,
): PayfastBatch {
  const cardCount = txns.filter((t) => railOf(t.issuer) === 'card').length;
  // WHT applies to this batch only when the summary says so (batchWht > 0).
  // Each order's share is its file WHT scaled to the payout's REAL WHT (PayFast
  // rounds some lots to whole rupees), residual on the last order — so the order
  // rows always add up to the payout.
  const rawWht = txns.reduce((s, t) => s + t.whtSt, 0);
  let acc = 0;
  for (const t of txns) {
    t.actualWht = batchWht > 0 && rawWht > 0 ? round2((t.whtSt * batchWht) / rawWht) : 0;
    acc += t.actualWht;
  }
  if (batchWht > 0 && rawWht > 0 && txns.length) {
    const last = txns[txns.length - 1];
    last.actualWht = round2(last.actualWht + batchWht - acc);
  }
  const merchantSum = txns.reduce((s, t) => s + t.merchantAmount, 0);
  return {
    settlementDate: date,
    bank,
    rail: cardCount >= txns.length / 2 ? 'card' : 'wallet',
    count: txns.length,
    gross: round2(txns.reduce((s, t) => s + t.amount, 0)),
    fees: round2(txns.reduce((s, t) => s + t.fee, 0)),
    whtSt: round2(batchWht),
    adjustments: round2(adjustments),
    refunds: [],
    received: round2(merchantSum - batchWht - adjustments),
    summaryMatched,
    txns,
  };
}

/**
 * Put each refund row into the payout it was deducted from. With a summary file
 * the deduction amount comes from its Refund/Adj column: the refund goes to that
 * day's deducting payout (one → all of the day's refunds; several → match by
 * amount, else the largest). Without a summary, the refund is deducted from the
 * day's largest payout using its own merchant amount. A refund on a day whose
 * summary shows no deduction is left out (PayFast didn't take it from this
 * statement's payouts).
 */
export function attachRefunds(
  batches: PayfastBatch[],
  refunds: ReconciledPayfastTxn[],
  hasSummary: boolean,
): void {
  for (const r of refunds) {
    const day = batches.filter((b) => b.settlementDate === r.settlementDate);
    if (!day.length) continue;
    const deducting = day.filter((b) => (b.adjustments ?? 0) > 0);
    let target: PayfastBatch | undefined;
    if (deducting.length) {
      target =
        (deducting.length === 1 ? deducting[0] : undefined) ??
        deducting.find((b) => Math.abs((b.adjustments ?? 0) - r.merchantAmount) < 0.5) ??
        [...deducting].sort((a, b) => (b.adjustments ?? 0) - (a.adjustments ?? 0))[0];
    } else if (!hasSummary) {
      target = [...day].sort((a, b) => b.count - a.count)[0];
      target.adjustments = round2((target.adjustments ?? 0) + r.merchantAmount);
      target.received = round2(target.received - r.merchantAmount);
    }
    if (target) (target.refunds ??= []).push(r);
  }
}

/** Fallback grouping (no summary uploaded): (settlement date + rail). */
export function batchesByRail(recon: ReconciledPayfastTxn[]): PayfastBatch[] {
  const groups = new Map<string, ReconciledPayfastTxn[]>();
  for (const t of recon) {
    const key = `${t.settlementDate ?? 'unknown'}|${railOf(t.issuer)}`;
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }
  return [...groups.entries()].map(([key, txns]) =>
    makeBatch(txns[0].settlementDate, key.endsWith('card') ? 'Cards' : 'Wallets / Bank', txns, null),
  );
}

/**
 * Reproduce PayFast's exact payout batches from the summary: one batch per
 * summary row, its transactions the subset of that day's transactions whose
 * count + amount match the row. The largest-count row of each day takes the
 * remainder, so only the smaller lots need a bounded subset search.
 */
export function batchesFromSummary(
  recon: ReconciledPayfastTxn[],
  summaryRows: PayfastSummaryRow[],
): { batches: PayfastBatch[]; repeatedPayouts: PayfastSummaryRow[] } {
  const byDate = new Map<string, ReconciledPayfastTxn[]>();
  for (const t of recon) {
    const d = t.settlementDate ?? 'unknown';
    const g = byDate.get(d);
    if (g) g.push(t);
    else byDate.set(d, [t]);
  }
  const sumByDate = new Map<string, PayfastSummaryRow[]>();
  for (const s of summaryRows) {
    const d = s.settlementDate ?? 'unknown';
    const g = sumByDate.get(d);
    if (g) g.push(s);
    else sumByDate.set(d, [s]);
  }

  const out: PayfastBatch[] = [];
  const repeatedPayouts: PayfastSummaryRow[] = [];
  for (const [date, txns] of byDate) {
    const rows = sumByDate.get(date) ?? [];
    const assigned = rows.length ? assignWithoutRepeats(txns, rows) : null;
    if (assigned) {
      out.push(...assigned.batches);
      repeatedPayouts.push(...assigned.repeated);
    }
    // No summary rows for this day, or the split couldn't be resolved → the
    // day still reconciles as (date + rail) lots so nothing is dropped.
    else out.push(...railBatchesForDate(txns, rows));
  }
  return { batches: out, repeatedPayouts };
}

/**
 * PayFast sometimes lists the same payout twice in the summary while the
 * transaction file has its payments once. The rows are tried as they are first,
 * so two REAL payouts that happen to be identical both stay. Only when the day
 * can't be split that way are exact copies of an earlier row left out, as few as
 * possible, and returned so the preview can say so.
 */
function assignWithoutRepeats(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
): { batches: PayfastBatch[]; repeated: PayfastSummaryRow[] } | null {
  const asListed = assignDate(txns, rows);
  if (asListed) return { batches: asListed, repeated: [] };

  const seen = new Set<string>();
  const copies = rows.filter((r) => {
    const key = JSON.stringify([
      r.settlementDate, r.bank.toLowerCase(), r.count, r.gross, r.merchant, r.whtSt, r.adjustments, r.net,
    ]);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
  if (!copies.length || copies.length > 8) return null;

  const drops: PayfastSummaryRow[][] = [];
  for (let mask = 1; mask < 1 << copies.length; mask++) {
    drops.push(copies.filter((_, i) => mask & (1 << i)));
  }
  drops.sort((a, b) => a.length - b.length);
  for (const repeated of drops) {
    const kept = rows.filter((r) => !repeated.includes(r));
    // Cheap check first: the kept rows must ask for exactly the day's payments.
    if (kept.reduce((s, r) => s + r.count, 0) !== txns.length) continue;
    const batches = assignDate(txns, kept);
    if (batches) return { batches, repeated };
  }
  return null;
}

/**
 * Last-resort lots for a day the summary split couldn't reproduce: (date + rail).
 * Still applies the day's withholding + refunds when the summary shows them
 * (approximate: file WHT per order; adjustments on the biggest lot) instead of
 * silently overstating net. Marked unmatched so the preview flags it.
 */
function railBatchesForDate(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[] = [],
): PayfastBatch[] {
  const dayHasWht = rows.some((r) => r.whtSt > 0);
  const dayAdj = round2(rows.reduce((s, r) => s + (r.adjustments ?? 0), 0));
  const lots = [
    { label: 'Cards', txns: txns.filter((t) => railOf(t.issuer) === 'card') },
    { label: 'Wallets / Bank', txns: txns.filter((t) => railOf(t.issuer) === 'wallet') },
  ].filter((l) => l.txns.length);
  let biggest = 0;
  lots.forEach((l, i) => {
    if (l.txns.length > lots[biggest].txns.length) biggest = i;
  });
  return lots.map((l, i) =>
    makeBatch(
      l.txns[0].settlementDate,
      l.label,
      l.txns,
      rows.length ? false : null,
      dayHasWht ? round2(l.txns.reduce((s, t) => s + t.whtSt, 0)) : 0,
      i === biggest ? dayAdj : 0,
    ),
  );
}

/**
 * Partition one day's transactions to match its summary rows. Splits by RAIL
 * first (cards settle to one bank, wallets/RAAST to another), assigns the day's
 * summary rows to each rail group by count+amount, then splits a rail group that
 * covers 2+ rows via a small subset search. This keeps every subset search tiny
 * (a rail group, not the whole day). Null on failure → caller falls back.
 */
function assignDate(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
): PayfastBatch[] | null {
  const first = assignDateWith(txns, rows, new Set());
  if (first) return first;
  // The rail split didn't line up: an ambiguous-scheme payment (UNIONPAY…) may
  // have settled with the other lot. Try moving those across (few per day).
  const amb = txns.filter((t) => AMBIGUOUS_ISSUER.test(t.issuer)).slice(0, 6);
  for (let mask = 1; mask < 1 << amb.length; mask++) {
    const flipped = new Set(amb.filter((_, i) => mask & (1 << i)));
    const res = assignDateWith(txns, rows, flipped);
    if (res) return res;
  }
  return null;
}

function assignDateWith(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
  flipped: Set<ReconciledPayfastTxn>,
): PayfastBatch[] | null {
  const lotOf = (t: ReconciledPayfastTxn) => {
    const r = railOf(t.issuer);
    return flipped.has(t) ? (r === 'card' ? 'wallet' : 'card') : r;
  };
  const railGroups = [
    txns.filter((t) => lotOf(t) === 'card'),
    txns.filter((t) => lotOf(t) === 'wallet'),
  ].filter((g) => g.length);

  let unassigned = [...rows];
  const result: PayfastBatch[] = [];
  for (const g of railGroups) {
    const gCount = g.length;
    const gSum = round2(g.reduce((s, t) => s + t.amount, 0));
    const rowSet = pickRowSubset(unassigned, gCount, gSum, 1.5);
    if (!rowSet) return null; // rail split doesn't line up with the summary
    unassigned = unassigned.filter((r) => !rowSet.includes(r));
    const sub = splitGroup(g, rowSet);
    if (!sub) return null;
    result.push(...sub);
  }
  if (unassigned.length) return null; // some summary row had no rail group
  return result;
}

/** Split one rail group's transactions into its (already-matched) summary rows. */
function splitGroup(
  txns: ReconciledPayfastTxn[],
  rows: PayfastSummaryRow[],
): PayfastBatch[] | null {
  if (rows.length === 1) {
    const matched =
      txns.length === rows[0].count &&
      Math.abs(round2(txns.reduce((s, t) => s + t.amount, 0)) - rows[0].gross) < 1.5;
    return [
      makeBatch(rows[0].settlementDate, rows[0].bank, txns, matched, rows[0].whtSt, rows[0].adjustments ?? 0),
    ];
  }
  // Peel the smaller-count lots via subset search; the largest takes the rest.
  const sorted = [...rows].sort((a, b) => a.count - b.count);
  const pool = txns.map((t) => ({ t, used: false }));
  const res: PayfastBatch[] = [];
  for (let r = 0; r < sorted.length - 1; r++) {
    const row = sorted[r];
    const avail = pool.filter((p) => !p.used);
    // Prefer a merchant-accurate split; if the row's merchant total can't be
    // satisfied (unreliable/missing), fall back to gross-only so we never lose a
    // match we'd have made before — worst case is the old, gross-only behaviour.
    // The summary's Merchant Amount is AFTER refunds; add them back so it compares
    // with the payments' own merchant amounts.
    const merchant = row.merchant > 0 ? round2(row.merchant + (row.adjustments ?? 0)) : 0;
    const list = avail.map((p) => p.t);
    // Exact first (card lots carry paisa-exact totals), then the rounded
    // tolerance (wallet lots are rounded to whole rupees), then gross-only.
    const pick =
      pickTxnSubsetExact(list, row.count, row.gross, merchant) ??
      pickTxnSubset(list, row.count, row.gross, merchant, 0.01, 0.05) ??
      pickTxnSubset(list, row.count, row.gross, merchant, 1.0) ??
      (merchant > 0 ? pickTxnSubset(list, row.count, row.gross, 0, 1.0) : null);
    if (!pick) return null;
    const chosen = pick.map((i) => avail[i]);
    chosen.forEach((c) => (c.used = true));
    res.push(
      makeBatch(row.settlementDate, row.bank, chosen.map((c) => c.t), true, row.whtSt, row.adjustments ?? 0),
    );
  }
  const rest = pool.filter((p) => !p.used).map((p) => p.t);
  const last = sorted[sorted.length - 1];
  const matched =
    rest.length === last.count &&
    Math.abs(round2(rest.reduce((s, t) => s + t.amount, 0)) - last.gross) < 1.0;
  res.push(makeBatch(last.settlementDate, last.bank, rest, matched, last.whtSt, last.adjustments ?? 0));
  return res;
}

/**
 * Choose the subset of summary `rows` whose counts sum to `targetCount` and
 * grosses sum to `targetGross` (± `tol`). Rows-per-day are few, so brute-force
 * over subsets is fine. Returns the chosen rows or null.
 */
function pickRowSubset(
  rows: PayfastSummaryRow[],
  targetCount: number,
  targetGross: number,
  tol: number,
): PayfastSummaryRow[] | null {
  const n = rows.length;
  if (n === 0 || n > 20) return null;
  for (let mask = 1; mask < 1 << n; mask++) {
    let c = 0;
    let g = 0;
    const picked: PayfastSummaryRow[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        c += rows[i].count;
        g += rows[i].gross;
        picked.push(rows[i]);
      }
    }
    if (c === targetCount && Math.abs(g - targetGross) <= tol) return picked;
  }
  return null;
}

/**
 * Choose exactly `k` transactions whose GROSS sums to `gross` and — when the
 * summary row carries a Merchant Amount — whose MERCHANT amounts also sum to
 * `merchant` (± tol). Matching gross alone is ambiguous: many orders share the
 * same gross (e.g. several 4499s) but were paid over different rails (RAAST QR /
 * EasyPaisa / RAAST RTP) whose MDR differs, so a gross-only pick can grab the
 * wrong specific orders and misstate a batch's net while the day total still
 * balances. The merchant sum disambiguates. Sorted-desc DFS with gross
 * reachability pruning + a node budget so a pathological day can't hang; returns
 * the chosen indices (into `txns`) or null. Falls back to gross-only when the
 * row has no merchant total (`merchant <= 0`).
 */
function pickTxnSubset(
  txns: ReconciledPayfastTxn[],
  k: number,
  gross: number,
  merchant: number,
  tol: number,
  merchantTol?: number,
): number[] | null {
  const n = txns.length;
  if (k < 0 || k > n) return null;
  const mTol = merchantTol ?? Math.max(tol, 1.5); // merchant totals are rounded in the summary
  const merchantOk = (rm: number) => merchant <= 0 || Math.abs(rm) <= mTol;
  if (k === 0) return Math.abs(gross) <= tol && merchantOk(merchant) ? [] : null;
  const idx = txns.map((_, i) => i).sort((x, y) => txns[y].amount - txns[x].amount);
  const g = idx.map((i) => txns[i].amount);
  const m = idx.map((i) => txns[i].merchantAmount);
  let budget = 500000;
  const chosen: number[] = [];
  const dfs = (start: number, need: number, rg: number, rm: number): boolean => {
    if (budget-- <= 0) return false;
    if (need === 0) return Math.abs(rg) <= tol && merchantOk(rm);
    if (need > n - start) return false;
    let maxReach = 0;
    for (let i = 0; i < need; i++) maxReach += g[start + i];
    if (maxReach < rg - tol) return false;
    let minReach = 0;
    for (let i = 0; i < need; i++) minReach += g[n - 1 - i];
    if (minReach > rg + tol) return false;
    chosen.push(idx[start]);
    if (dfs(start + 1, need - 1, rg - g[start], rm - m[start])) return true;
    chosen.pop();
    return dfs(start + 1, need, rg, rm);
  };
  return dfs(0, k, gross, merchant) ? [...chosen] : null;
}

/**
 * Exact split by dynamic programming over (count, gross in paisa): finds `k`
 * transactions whose gross equals the summary row EXACTLY and whose merchant
 * total is within ±5 paisa (the summary rounds per payout, the file per order).
 * The DFS below is fast but gives up on busy days with many equal amounts (e.g.
 * 17 of 57 card payments, several identical 4,499s) and then picks a split that
 * is Rs 0.50 off; this finds the true one. State-capped so a pathological day
 * falls through to the DFS instead of eating memory. Returns indices or null.
 */
function pickTxnSubsetExact(
  txns: ReconciledPayfastTxn[],
  k: number,
  gross: number,
  merchant: number,
): number[] | null {
  const n = txns.length;
  if (k <= 0 || k > n || n > 400) return null;
  const target = Math.round(gross * 100);
  const mTarget = merchant > 0 ? Math.round(merchant * 100) : null;
  // Largest first, so "can this still reach the target?" bounds are tight.
  const order = txns.map((_, i) => i).sort((a, b) => txns[b].amount - txns[a].amount);
  const g = order.map((i) => Math.round(txns[i].amount * 100));
  const m = order.map((i) => Math.round(txns[i].merchantAmount * 100));
  // suffix bounds: maxNext[i][r] / minNext[i][r] = biggest / smallest sum of r items from i on
  const maxFrom = (i: number, r: number) => {
    let s2 = 0;
    for (let j = i; j < i + r; j++) s2 += g[j];
    return s2;
  };
  const minFrom = (i: number, r: number) => {
    let s2 = 0;
    for (let j = n - r; j < n; j++) s2 += g[j];
    return s2;
  };
  const MAX_STATES = 1_200_000;
  const PER_CELL = 120; // distinct merchant sums kept per (count, gross)
  type Node = { i: number; parent: Node | null };
  // layer[c]: gross -> (merchant -> path node)
  const layers: Array<Map<number, Map<number, Node | null>>> = Array.from({ length: k + 1 }, () => new Map());
  layers[0].set(0, new Map([[0, null]]));
  let states = 1;
  for (let i = 0; i < n; i++) {
    for (let c = Math.min(k - 1, i); c >= 0; c--) {
      const from = layers[c];
      if (!from.size) continue;
      const to = layers[c + 1];
      for (const [s, cell] of from) {
        const ns = s + g[i];
        if (ns > target) continue;
        const need = k - c - 1; // items still to pick after this one
        if (need > n - i - 1) continue;
        if (need > 0 && (ns + maxFrom(i + 1, need) < target || ns + minFrom(i + 1, need) > target)) continue;
        if (need === 0 && ns !== target) continue;
        let toCell = to.get(ns);
        if (!toCell) {
          toCell = new Map();
          to.set(ns, toCell);
        }
        for (const [ms, node] of cell) {
          if (toCell.size >= PER_CELL) break;
          const nm = ms + m[i];
          if (toCell.has(nm)) continue;
          toCell.set(nm, { i, parent: node });
          if (++states > MAX_STATES) return null;
        }
      }
    }
  }
  const final = layers[k].get(target);
  if (!final) return null;
  let best: Node | null | undefined;
  let bestDiff = Infinity;
  for (const [ms, node] of final) {
    const diff = mTarget == null ? 0 : Math.abs(ms - mTarget);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = node;
    }
  }
  if (best === undefined || bestDiff > 5) return null;
  const out: number[] = [];
  for (let p: Node | null = best ?? null; p; p = p.parent) out.push(order[p.i]);
  return out.length === k ? out : null;
}
