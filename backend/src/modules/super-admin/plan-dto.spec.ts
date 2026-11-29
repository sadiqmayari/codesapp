import { normalizePlanInput } from './plan-input';

describe('normalizePlanInput', () => {
  it('accepts a valid create', () => {
    const r = normalizePlanInput(
      { plan_name: ' Growth ', contact_limit: 10000, template_limit: '50', user_limit: 10, monthly_price: '14999.5', currency: 'pkr', billing_period: 'Month', modules: ['couriers', 'bogus'], junk: 1 },
      false,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.plan_name).toBe('Growth');
    expect(r.data.template_limit).toBe(50);
    expect(r.data.monthly_price).toBe(14999.5);
    expect(r.data.setup_fee).toBe(0);
    expect(r.data.currency).toBe('PKR');
    expect(r.data.billing_period).toBe('month');
    expect(r.data.modules).toEqual(['couriers']);
    expect(r.data.junk).toBeUndefined();
  });
  it('rejects bad values with readable errors', () => {
    const r = normalizePlanInput({ plan_name: '', contact_limit: 'abc', template_limit: -1, user_limit: 1.5, setup_fee: -500, currency: 'XYZ' }, false);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'Plan name is required',
        'Contact limit must be a whole number',
        'Template limit must be between 0 and 10000000',
        'User limit must be a whole number',
        "Setup fee can't be below 0",
      ]),
    );
    expect(r.errors.some((e) => e.startsWith('Currency'))).toBe(true);
  });
  it('partial update only touches given keys', () => {
    const r = normalizePlanInput({ monthly_price: 0, tagline: null }, true);
    expect(r).toEqual({ ok: true, data: { monthly_price: 0, tagline: null } });
  });
  it('refuses nulling the plan name', () => {
    const r = normalizePlanInput({ plan_name: null }, true);
    expect(r.ok).toBe(false);
  });
});
