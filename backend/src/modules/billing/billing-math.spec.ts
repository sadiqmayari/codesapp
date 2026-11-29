import { aiChargeInPlanCurrency, countsTowardSuspension, round2, shouldRaiseInvoice } from './billing-math';

describe('billing-math', () => {
  it('never raises a zero invoice', () => {
    expect(shouldRaiseInvoice(0)).toBe(false);
    expect(shouldRaiseInvoice(0.001)).toBe(false);
    expect(shouldRaiseInvoice(0.01)).toBe(true);
  });
  it('zero invoices never suspend', () => {
    expect(countsTowardSuspension('0.00')).toBe(false);
    expect(countsTowardSuspension(null)).toBe(false);
    expect(countsTowardSuspension(1)).toBe(true);
  });
  it('converts AI cents into the plan currency', () => {
    expect(aiChargeInPlanCurrency(250, 280)).toBe(700);
    expect(aiChargeInPlanCurrency(250, 1)).toBe(2.5);
    expect(aiChargeInPlanCurrency(0, 280)).toBe(0);
    expect(aiChargeInPlanCurrency(100, 0)).toBe(1);
    expect(round2(1.005 + 0)).toBeCloseTo(1, 1);
  });
});
