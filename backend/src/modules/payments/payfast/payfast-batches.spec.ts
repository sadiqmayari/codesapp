import { batchesFromSummary } from './payfast-batches';
import { PayfastSummaryRow, ReconciledPayfastTxn } from './payfast-settlement.types';

const DAY = '2026-12-21';
let n = 0;
const txn = (issuer: string, amount: number, rate = 0.96): ReconciledPayfastTxn => {
  const merchantAmount = Math.round(amount * rate * 100) / 100;
  const fee = Math.round((amount - merchantAmount) * 100) / 100;
  return {
    paymentId: `p${++n}`, transactionId: null, issuer, txnDate: null, settlementDate: DAY,
    amount, merchantAmount, fee, mdr: fee, gst: 0, whtSt: amount / 100,
    orderName: null, orderGid: null, actualWht: 0,
  };
};
const row = (bank: string, txns: ReconciledPayfastTxn[]): PayfastSummaryRow => {
  const sum = (f: (t: ReconciledPayfastTxn) => number) => txns.reduce((s, t) => s + f(t), 0);
  const merchant = Math.round(sum((t) => t.merchantAmount));
  const whtSt = Math.round(sum((t) => t.whtSt));
  return {
    settlementDate: DAY, bank, count: txns.length, gross: sum((t) => t.amount),
    merchant, whtSt, adjustments: 0, net: merchant - whtSt,
  };
};

describe('batchesFromSummary: payouts PayFast lists twice', () => {
  const cards = [txn('VISA', 4699), txn('MASTER', 3499), txn('VISA', 7198)];
  const bank = [txn('Meezan Bank', 3499, 0.97)];
  const raast = [txn('RAAST RTP JazzCash', 2499, 0.98), txn('RAAST QR JazzCash', 3999, 0.98)];
  const all = [...cards, ...bank, ...raast];
  const C = () => row('MEEZAN BANK LIMITED', cards);
  const B = () => row('HABIB METRO BANK', bank);
  const R = () => row('HABIB METRO BANK', raast);

  it('ignores the extra copies and keeps the exact split', () => {
    const { batches, repeatedPayouts } = batchesFromSummary(all, [B(), B(), C(), R(), R()]);
    expect(batches.map((b) => b.count).sort()).toEqual([1, 2, 3]);
    expect(batches.every((b) => b.summaryMatched)).toBe(true);
    expect(repeatedPayouts.map((r) => r.count).sort()).toEqual([1, 2]);
  });

  it('reports nothing for a clean summary', () => {
    const { batches, repeatedPayouts } = batchesFromSummary(all, [B(), C(), R()]);
    expect(batches).toHaveLength(3);
    expect(repeatedPayouts).toEqual([]);
  });

  it('keeps two real payouts that look the same', () => {
    const twin = txn('Meezan Bank', 3499, 0.97);
    const { batches, repeatedPayouts } = batchesFromSummary([...bank, twin], [B(), B()]);
    expect(batches.map((b) => b.count)).toEqual([1, 1]);
    expect(repeatedPayouts).toEqual([]);
  });

  it('drops only the third copy when two are real', () => {
    const twin = txn('Meezan Bank', 3499, 0.97);
    const { batches, repeatedPayouts } = batchesFromSummary([...bank, twin], [B(), B(), B()]);
    expect(batches).toHaveLength(2);
    expect(repeatedPayouts).toHaveLength(1);
  });

  it('still flags a day whose extra row is not a copy', () => {
    const { batches, repeatedPayouts } = batchesFromSummary(all, [B(), C(), R(), { ...R(), gross: 9999 }]);
    expect(batches.every((b) => b.summaryMatched === false)).toBe(true);
    expect(repeatedPayouts).toEqual([]);
  });
});
