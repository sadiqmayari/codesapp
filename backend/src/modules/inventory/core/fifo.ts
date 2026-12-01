/**
 * Inventory v3: pure FIFO maths. Stock bought first is sold first; each unit
 * that leaves carries the cost of the batch it came from. No I/O; unit-tested
 * in fifo.spec.ts. InventoryBatchService is the only caller that writes.
 */

export interface BatchLite {
  id: number;
  receivedAt: Date | string;
  unitCost: number;
  qtyLeft: number;
  expiryOn?: Date | string | null;
}

export interface Take {
  batchId: number;
  qty: number;
  unitCost: number;
}

export interface ConsumeResult {
  takes: Take[];
  /** units with no batch left (sold without stock) */
  short: number;
  /** cost of the taken units + short units at the fallback cost */
  cost: number;
  /** the unit cost used for the short units */
  shortUnitCost: number | null;
}

const t = (d: Date | string) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

/** Oldest first; ties by id. */
export function fifoOrder<T extends BatchLite>(batches: T[]): T[] {
  return [...batches].sort((a, b) => t(a.receivedAt) - t(b.receivedAt) || a.id - b.id);
}

/**
 * Take `qty` units oldest-batch-first. Units nothing covers are "short":
 * costed at the newest batch's cost (else `fallbackCost`) and reported so a
 * person can add the missing purchase.
 */
export function consume(batches: BatchLite[], qty: number, fallbackCost: number | null): ConsumeResult {
  let need = Math.max(0, Math.trunc(qty));
  const takes: Take[] = [];
  let cost = 0;
  const ordered = fifoOrder(batches.filter((b) => b.qtyLeft > 0));
  for (const b of ordered) {
    if (!need) break;
    const n = Math.min(need, b.qtyLeft);
    takes.push({ batchId: b.id, qty: n, unitCost: b.unitCost });
    cost += n * b.unitCost;
    need -= n;
  }
  let shortUnitCost: number | null = null;
  if (need > 0) {
    const all = fifoOrder(batches);
    const newest = all.length ? all[all.length - 1].unitCost : null;
    shortUnitCost = newest ?? fallbackCost;
    if (shortUnitCost != null) cost += need * shortUnitCost;
  }
  return { takes, short: need, cost: round2(cost), shortUnitCost };
}

/**
 * Units coming back (cancelled booking / return): put them into the batches
 * they left, last-taken first. `moves` = what left (positive qty per batch).
 */
export function giveBack(moves: Take[], qty: number): { puts: Take[]; rest: number } {
  let left = Math.max(0, Math.trunc(qty));
  const puts: Take[] = [];
  for (let i = moves.length - 1; i >= 0 && left > 0; i--) {
    const n = Math.min(left, moves[i].qty);
    if (n > 0) puts.push({ batchId: moves[i].batchId, qty: n, unitCost: moves[i].unitCost });
    left -= n;
  }
  return { puts, rest: left };
}

/** Stock value = Σ qty left × that batch's cost. */
export function valuation(batches: Array<Pick<BatchLite, 'qtyLeft' | 'unitCost'>>): number {
  return round2(batches.reduce((a, b) => a + Math.max(0, b.qtyLeft) * b.unitCost, 0));
}

/** Weighted unit cost of what is left (for display / fallbacks). */
export function averageLeft(batches: Array<Pick<BatchLite, 'qtyLeft' | 'unitCost'>>): number | null {
  const q = batches.reduce((a, b) => a + Math.max(0, b.qtyLeft), 0);
  return q > 0 ? round4(valuation(batches) / q) : null;
}

/**
 * Dated cost: the newest change with effectiveAt ≤ `at`, else the earliest
 * known value before any change, else `current`.
 */
export function costAt(
  history: Array<{ effectiveAt: Date | string; oldCost: number | null; newCost: number | null }>,
  at: Date | string,
  current: number | null,
): number | null {
  const when = t(at);
  const sorted = [...history].sort((a, b) => t(a.effectiveAt) - t(b.effectiveAt));
  let found: number | null | undefined;
  for (const h of sorted) {
    if (t(h.effectiveAt) <= when) found = h.newCost;
    else break;
  }
  if (found !== undefined) return found ?? current;
  // before the first recorded change: the value it changed FROM
  if (sorted.length && sorted[0].oldCost != null) return sorted[0].oldCost;
  return current;
}

/** Age buckets of the stock left, by batch receive date. */
export function ageBuckets(batches: BatchLite[], now: Date = new Date()): { d0_30: number; d31_90: number; d90p: number } {
  const out = { d0_30: 0, d31_90: 0, d90p: 0 };
  for (const b of batches) {
    if (b.qtyLeft <= 0) continue;
    const days = (now.getTime() - t(b.receivedAt)) / 86_400_000;
    if (days <= 30) out.d0_30 += b.qtyLeft;
    else if (days <= 90) out.d31_90 += b.qtyLeft;
    else out.d90p += b.qtyLeft;
  }
  return out;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round4 = (n: number) => Math.round(n * 10000) / 10000;
