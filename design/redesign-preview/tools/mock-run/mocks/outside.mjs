// Public pages: landing prices and the bare parcel lookup. Invented data.
// Signed-out photos: mockshot shot option out:true (auth calls answer 401).
const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const plan = (id, plan_name, monthly_price, users, contacts, o = {}) => ({ id, plan_name, tagline: o.t ?? null, currency: 'PKR', billing_period: 'month', monthly_price, setup_fee: o.fee ?? 0, is_highlighted: !!o.top, cta_label: null, features: [], limits: { contacts, templates: 50, users, stores: o.s ?? 1, numbers: 1 }, included: o.inc ?? ['Webhooks'] });
export const PLANS = [plan(1, 'starter', 6500, 3, 2000, { t: 'For one person who sells and ships' }), plan(2, 'growth', 15000, 10, 10000, { t: 'For a small team', top: 1, fee: 5000, inc: ['AI agent', 'Broadcasts', 'Couriers', 'Tickets', 'Inventory', 'Growth', 'Attendance', 'Payroll', 'Commissions', 'Pack station'] }), plan(3, 'pro', 45000, 25, 50000, { s: 3, inc: ['AI agent', 'Broadcasts', 'Couriers', 'Tickets', 'Inventory'] })];
const res = (status, scans) => ({ brand: { name: 'Meher Lane', logo_url: null }, courier: 'leopards', city: 'Lahore', booked_at: iso(60), delivery: { courier_name: 'Leopards', status, tracking_number: 'LE7520194312', courier_url: 'https://example.com', checkpoints: scans } });
const SCANS = [{ status: 'Shipment booked', detail: 'Karachi', at: iso(60) }, { status: 'Picked up from shipper', detail: 'Karachi', at: iso(50) }, { status: 'Arrived at Lahore hub', detail: 'Lahore', at: iso(9) }];
export default (u) => {
  const p = u.pathname;
  if (p === '/api/public/pricing') return PLANS;
  if (p === '/api/public/track/ads') return { ads: null };
  if (p === '/api/public/track/lookup') {
    const tn = u.searchParams.get('tn'); const st = { MOVE1: 'in_transit', BACK1: 'failed', TRY01: 'attempted', DONE1: 'delivered', RIDER: 'out_for_delivery' }[tn];
    const links = ['tcs', 'leopards', 'mnp', 'postex', 'trax', 'rocket'].map((c) => ({ courier: c, name: c.toUpperCase(), url: 'https://example.com/' + c }));
    return { tracking_number: tn, results: st ? [res(st, SCANS)] : [], ads: null, courierLinks: links };
  }
  return undefined;
};
