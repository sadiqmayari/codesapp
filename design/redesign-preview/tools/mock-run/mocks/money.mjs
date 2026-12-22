// Mock API data for the Money screens (invented shop "Meher Lane").
// export default (u, ctx) => data inside the {success,data} envelope, or undefined.
const CUR = 'PKR';
const iso = (d) => `${d}T09:30:00.000Z`;
const aging = (a, b, c, d) => ({ d0_15: a, d16_30: b, d31_60: c, d60plus: d });

const COURIERS = [
  { courier: 'leopards', receivable: 486200, receivableCount: 212, inTransitCount: 148, inTransitExpected: 341500, aging: aging(301400, 122300, 48900, 13600), oldestDays: 71, currency: CUR },
  { courier: 'postex', receivable: 318750, receivableCount: 139, inTransitCount: 96, inTransitExpected: 224800, aging: aging(244100, 61250, 13400, 0), oldestDays: 38, currency: CUR },
  { courier: 'trax', receivable: 142300, receivableCount: 61, inTransitCount: 44, inTransitExpected: 98700, aging: aging(118900, 23400, 0, 0), oldestDays: 22, currency: CUR },
  { courier: 'tcs', receivable: 64900, receivableCount: 27, inTransitCount: 19, inTransitExpected: 41200, aging: aging(64900, 0, 0, 0), oldestDays: 9, currency: CUR },
];
const sum = (k) => COURIERS.reduce((a, c) => a + c[k], 0);
const pending = {
  couriers: COURIERS,
  totals: {
    receivable: sum('receivable'), receivableCount: sum('receivableCount'), inTransitCount: sum('inTransitCount'), inTransitExpected: sum('inTransitExpected'),
    aging: aging(729300, 206950, 62300, 13600), oldestDays: 71,
  },
  unstampedCount: 14,
  currency: CUR,
};

const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Faisalabad', 'Multan', 'Sialkot', 'Peshawar', 'Hyderabad'];
const PREFIX = { leopards: 'LE7', postex: 'PX2', trax: 'TX4', tcs: 'TC9' };
function pendingRows(courier, bucket) {
  const list = courier ? [courier] : COURIERS.map((c) => c.courier);
  const rows = [];
  for (let i = 0; i < 12; i++) {
    const c = list[i % list.length];
    const day = String(20 - i).padStart(2, '0');
    rows.push({
      shipmentId: 9100 + i, orderName: `#${48210 + i * 7}`, courier: c, city: CITIES[i % CITIES.length],
      status: bucket === 'transit' ? (i % 3 === 0 ? 'out_for_delivery' : 'in_transit') : 'delivered',
      phone: `92300555${String(1000 + i * 13)}`, receivable: 1850 + ((i * 640) % 4200), currency: CUR,
      deliveredAt: bucket === 'transit' ? null : iso(`2026-12-${day}`), bookedAt: iso(`2026-12-${String(Math.max(1, 17 - i)).padStart(2, '0')}`),
      tracking: `${PREFIX[c] ?? 'CN'}${5500123 + i * 31}`,
    });
  }
  return { rows, total: rows.length, page: 1, pageSize: 50 };
}

const SHORT = [
  { invoiceId: 311, courier: 'leopards', invoiceNumber: 'LCS-882140', statementDate: '2026-12-15', orderName: '#47902', trackingNumber: 'LE75400812', expectedCod: 4250, paidCod: 3250, shortfall: 1000 },
  { invoiceId: 311, courier: 'leopards', invoiceNumber: 'LCS-882140', statementDate: '2026-12-15', orderName: '#47955', trackingNumber: 'LE75400901', expectedCod: 2990, paidCod: 0, shortfall: 2990 },
  { invoiceId: 308, courier: 'leopards', invoiceNumber: 'LCS-880377', statementDate: '2026-12-08', orderName: '#47611', trackingNumber: 'LE75398844', expectedCod: 6100, paidCod: 5600, shortfall: 500 },
  { invoiceId: 312, courier: 'postex', invoiceNumber: 'PEX-20261216', statementDate: '2026-12-16', orderName: '#47988', trackingNumber: 'PX22210457', expectedCod: 3450, paidCod: 2450, shortfall: 1000 },
  { invoiceId: 312, courier: 'postex', invoiceNumber: 'PEX-20261216', statementDate: '2026-12-16', orderName: '#48012', trackingNumber: 'PX22210533', expectedCod: 1890, paidCod: 1590, shortfall: 300 },
  { invoiceId: 309, courier: 'trax', invoiceNumber: 'TRX-55410', statementDate: '2026-12-10', orderName: '#47720', trackingNumber: 'TX44019920', expectedCod: 5200, paidCod: 4700, shortfall: 500 },
].map((x) => ({ ...x, currency: CUR, resolution: null, resolvedAt: null, note: null }));
const SHORT_DONE = [
  { invoiceId: 305, courier: 'postex', invoiceNumber: 'PEX-20261202', statementDate: '2026-12-02', orderName: '#47410', trackingNumber: 'PX22208810', expectedCod: 2750, paidCod: 2250, shortfall: 500, currency: CUR, resolution: 'recovered', resolvedAt: iso('2026-12-11'), note: 'Added to the next transfer' },
];
function shortfalls(all) {
  const items = all ? [...SHORT, ...SHORT_DONE] : SHORT;
  const by = {};
  for (const i of SHORT) { by[i.courier] ??= { courier: i.courier, count: 0, total: 0 }; by[i.courier].count++; by[i.courier].total += i.shortfall; }
  return { items, truncated: false, resolvedHidden: all ? 0 : SHORT_DONE.length, couriers: Object.values(by), totals: { count: SHORT.length, total: SHORT.reduce((a, i) => a + i.shortfall, 0) }, currency: CUR };
}

const NAME = { leopards: 'Leopards', postex: 'PostEx', trax: 'Trax', tcs: 'TCS' };
const inv = (id, c, no, date, rows, cod, ded, extra = {}) => ({
  id, courierType: c, courierName: NAME[c], invoiceNumber: no, chequeNumber: null, excludedOtherAccount: null, reportDate: date, currency: CUR,
  sourceFileUrl: null, pdfUrl: null, status: 'applied', totalRows: rows, paidRows: rows - 3, codCollected: cod, deductions: ded, netPayable: cod - ded,
  appliedAt: iso(date), erpPostedAt: null, erpPostedBy: null, createdAt: iso(date), isRollup: false, period: null, sourceInvoiceIds: [], ...extra,
});
const INVOICES = [
  inv(313, 'tcs', 'TCS-13Dec-19Dec-2026', '2026-12-21', 41, 96400, 11850),
  inv(312, 'postex', 'PEX-20261216', '2026-12-16', 118, 268300, 29740),
  inv(311, 'leopards', 'LCS-882140', '2026-12-15', 164, 372850, 41920, { erpPostedAt: iso('2026-12-17'), erpPostedBy: 'Hira Baig' }),
  inv(309, 'trax', 'TRX-55410', '2026-12-10', 57, 131200, 14380, { erpPostedAt: iso('2026-12-12'), erpPostedBy: 'Hira Baig' }),
  inv(308, 'leopards', 'LCS-880377', '2026-12-08', 151, 344100, 38610, { erpPostedAt: iso('2026-12-09'), erpPostedBy: 'Hira Baig' }),
  inv(305, 'postex', 'PEX-20261202', '2026-12-02', 102, 229500, 25480, { erpPostedAt: iso('2026-12-04'), erpPostedBy: 'Hira Baig' }),
  inv(301, 'leopards', 'LCS-Nov-2026', '2026-11-30', 612, 1398200, 156340, { isRollup: true, period: '2026-11', sourceInvoiceIds: [281, 286, 290, 296], erpPostedAt: iso('2026-12-01'), erpPostedBy: 'Hira Baig' }),
];
const PEOPLE = ['Areeba Khan', 'Bilal Sheikh', 'Sana Tariq', 'Usman Farooq', 'Maham Raza', 'Hamza Qureshi', 'Iqra Nadeem', 'Zain Mirza'];
function invoiceDetail(id) {
  const b = INVOICES.find((x) => x.id === id) ?? INVOICES[2];
  const ded = b.deductions;
  const shipping = Math.round(ded * 0.72), fuel = Math.round(ded * 0.08), tax = ded - shipping - fuel;
  const gst = Math.round(tax * 0.7), wht = tax - gst;
  const lines = Array.from({ length: 8 }, (_, i) => {
    const cod = 1890 + ((i * 730) % 4100);
    const ship = 240, fu = 26, g = 38;
    return {
      trackingNumber: `${PREFIX[b.courierType]}${5400800 + i * 17}`, clientOrderId: `#${47900 + i * 9}`, status: 'Delivered', paid: true, codAmount: cod,
      shippingCharge: ship, fuelSurcharge: fu, gst: g, sst: 0, wht: 0, netTotal: cod - ship - fu - g, city: CITIES[i % CITIES.length],
      customerName: PEOPLE[i], qty: 1 + (i % 2), createdAt: iso('2026-12-09'), matchedBy: 'tracking', shipmentId: 8800 + i, orderName: `#${47900 + i * 9}`, ourStatus: 'delivered',
      expectedCod: i === 1 ? cod + 1000 : cod, codMismatch: i === 1, willPromote: false, alreadySettled: true,
    };
  });
  return {
    ...b,
    summary: {
      excludedOtherAccount: null, totalRows: b.totalRows, paidRows: b.paidRows, matched: b.totalRows - 1, unmatched: 1, toPromote: 0, toSettle: 0,
      alreadySettled: b.paidRows, codMismatches: 2, unmatchedTracking: [`${PREFIX[b.courierType]}5409999`],
      codMismatchSamples: [{ trackingNumber: lines[1].trackingNumber, orderName: lines[1].orderName, invoiceCod: lines[1].codAmount, expectedCod: lines[1].expectedCod, advanceOvercharge: null }],
      advanceOvercharged: 0, promoteSamples: [], prepaidSettled: 0, deliveredUnpaid: 0, deliveredUnpaidSamples: [], heldConflicts: [], shortPaidKeptOpen: 2,
      progress: { processed: b.totalRows, total: b.totalRows, promoted: 6, settled: b.paidRows, markedPaid: b.paidRows - 4, archived: b.paidRows - 4, failed: 0, finished: true, errors: [] },
    },
    lines,
    totals: { rows: b.totalRows, paidRows: b.paidRows, codCollected: b.codCollected, shipping, fuel, tax, deductions: ded, netPayable: b.netPayable - 1500 },
    taxBreakdown: [
      { label: 'Delivery charges', amount: shipping, group: 'charges' },
      { label: 'Fuel surcharge', amount: fuel, group: 'charges' },
      { label: 'Sales tax on services', sublabel: 'GST', amount: gst, group: 'taxes' },
      { label: 'Withholding tax', amount: wht, group: 'taxes' },
    ],
    adjustment: { label: 'Flyer charges', amount: -1500 },
  };
}

const bucket = (dc, dv, tc, tv) => ({ deliveredCount: dc, deliveredValue: dv, inTransitCount: tc, inTransitValue: tv, currency: CUR });
const prepaid = { bankDeposit: bucket(18, 61400, 7, 22900), cardPayments: bucket(46, 158300, 21, 73650) };
function prepaidRows(b) {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    shipmentId: 9400 + i, orderName: `#${48100 + i * 11}`, orderNumber: String(48100 + i * 11), courier: ['leopards', 'postex', 'trax'][i % 3], city: CITIES[i % CITIES.length],
    status: i < 6 ? 'delivered' : 'in_transit', phone: `92321444${String(2000 + i * 17)}`, gateway: b === 'bank' ? 'Bank Deposit' : 'PayFast', value: 2450 + ((i * 890) % 3900),
    currency: CUR, deliveredAt: i < 6 ? iso(`2026-12-${String(19 - i).padStart(2, '0')}`) : null, statementNumber: i < 3 ? 'LCS-882140' : null, statementDate: i < 3 ? '2026-12-15' : null,
  }));
  return { rows, total: rows.length, page: 1, pageSize: 50 };
}
const pf = (id, a, b, txns, gross, fees, wht, posted) => ({
  id, gateway: 'payfast', merchantId: '21077', periodStart: a, periodEnd: b, currency: CUR, sourceTxnUrl: null, sourceSummaryUrl: null, pdfUrl: null, status: 'applied',
  totalTxns: txns, matchedTxns: txns - 1, gross, fees, whtSt: wht, received: gross - fees - wht, appliedAt: iso(b), erpPostedAt: posted ? iso(b) : null, erpPostedBy: posted ? 'Hira Baig' : null, createdAt: iso(b),
});
const PAYFAST = [pf(42, '2026-12-08', '2026-12-14', 39, 134600, 3640, 1080, false), pf(41, '2026-12-01', '2026-12-07', 33, 112900, 3050, 900, true)];
function payfastDetail(id) {
  const s = PAYFAST.find((x) => x.id === id) ?? PAYFAST[0];
  const txn = (i) => ({ paymentId: `PF-${880100 + i}`, transactionId: `T${55120 + i}`, issuer: i % 2 ? 'VISA' : 'MASTERCARD', settlementDate: s.periodEnd, amount: 3450 + i * 300, merchantAmount: 3350 + i * 292, fee: 93 + i * 8, whtSt: 7, actualWht: 7, orderName: `#${48020 + i * 5}`, orderGid: `gid://shopify/Order/${6001200 + i}`, courierInvoiceNumber: null, alreadyReconciled: false });
  const txns = [0, 1, 2, 3].map(txn);
  return {
    ...s,
    batches: [{ settlementDate: s.periodEnd, bank: 'Card payout', rail: 'card', count: txns.length, gross: txns.reduce((a, t) => a + t.amount, 0), fees: txns.reduce((a, t) => a + t.fee, 0), whtSt: 28, adjustments: 0, refunds: [], received: txns.reduce((a, t) => a + t.merchantAmount, 0) - 28, summaryMatched: true, txns }],
    summary: { totalTxns: s.totalTxns, matchedTxns: s.matchedTxns, unmatchedTxns: 1, unmatchedSamples: [{ paymentId: 'PF-880990', amount: 2100, issuer: 'VISA' }], alreadyReconciledTxns: 0, alreadyReconciledSamples: [], batches: 1, grandGross: s.gross, grandFees: s.fees, grandMdr: Math.round(s.fees * 0.86), grandGst: Math.round(s.fees * 0.14), grandWhtSt: s.whtSt, grandReceived: s.received, grandAdjustments: 0, refundTxns: 0 },
  };
}

// ---------------------------------------------------------------- P&L
const SETTINGS = { adTax: { enabled: true, rates: { meta: 16, google: 16, tiktok: 16, snap: 16 } }, perOrderCosts: [{ categoryId: 3, rates: [{ from: '2026-10', rate: 45 }] }] };
const CATS = ['Rent', 'Utilities', 'Packaging', 'Software', 'PR & gifts', 'Office', 'Bank charges', 'Other'].map((name, i) => ({ id: i + 1, name, group: 'Running costs', is_system: true, archived_at: null }));
const monthName = (m) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0'); };

function report(month, mode) {
  const withU = mode === 'with_unfulfilled';
  const shipped = 4862000, unf = withU ? 412000 : 0, disc = withU ? 498000 : 461000, ret = 612000;
  const net = shipped + unf - disc - ret;
  const cogs = withU ? 1492000 : 1361000, ad = 742000, adTax = 118720, del = 438000, fees = 26400, pay = 386000, exp = 214350;
  const gp = net - cogs, contrib = gp - ad - adTax - del - fees, np = contrib - pay - exp;
  const pct = (v) => Math.round((v / net) * 1000) / 10;
  const prev = { shipped_gross: 4410000, discounts: 402000, returns: 655000, net_sales: 3353000, cogs: 1214000, gross_profit: 2139000, ad_spend: 698000, ad_tax: 111680, delivery: 402000, payment_fees: 22100, contribution: 905220, payroll: 372000, expenses: 198400, net_profit: 334820 };
  const L = (key, label, amount, kind, parts) => { const p = prev[key] ?? null; return { key, label, amount, pct: pct(amount), kind, ...(parts ? { parts } : {}), previous: p, change: p ? Math.round(((amount - p) / Math.abs(p)) * 1000) / 10 : null }; };
  const lines = [
    L('shipped_gross', 'Shipped sales', shipped, 'revenue'),
    ...(withU ? [L('unfulfilled_gross', 'Unfulfilled orders', unf, 'revenue'), L('sales_total', 'Sales incl. unfulfilled', shipped + unf, 'subtotal')] : []),
    L('discounts', 'Discounts', disc, 'deduction', withU ? { Shipped: 461000, Unfulfilled: 37000 } : undefined),
    L('returns', 'Returns received', ret, 'deduction'),
    L('net_sales', 'Net sales', net, 'subtotal'),
    L('cogs', 'Product cost', cogs, 'cost'),
    L('gross_profit', 'Gross profit', gp, 'subtotal'),
    L('ad_spend', 'Ad spend', ad, 'cost', { meta: 512000, tiktok: 164000, google: 66000 }),
    L('ad_tax', 'Tax on ad spend', adTax, 'cost', { meta: 81920, tiktok: 26240, google: 10560 }),
    L('delivery', 'Delivery charges', del, 'cost'),
    L('payment_fees', 'Payment fees', fees, 'cost'),
    L('contribution', 'Contribution profit', contrib, 'subtotal'),
    L('payroll', 'Payroll', pay, 'cost'),
    L('expenses', 'Expenses', exp, 'cost', { Rent: 85000, Packaging: 70650, Software: 24200, Utilities: 21500, Other: 13000 }),
    L('net_profit', 'Net profit', np, 'total'),
  ];
  const pm = prevMonth(month);
  return {
    period: { label: monthName(month), from: `${month}-01`, to: `${month}-${lastDay(month)}`, month, current: month === '2026-12' },
    mode: withU ? 'with_unfulfilled' : 'shipped', currency: CUR, settings: SETTINGS,
    statement: { lines, netSales: net, grossProfit: gp, contribution: contrib, netProfit: np, totalCosts: ad + adTax + del + fees + pay + exp, margins: { gross: pct(gp), contribution: pct(contrib), net: pct(np) } },
    previous: { label: `${pm}-01`, netProfit: prev.net_profit, netSales: prev.net_sales },
    perOrder: [{ categoryId: 3, category: 'Packaging', rate: 45, parcels: 1570, amount: 70650, bills: 64200 }],
    counts: { shippedOrders: 1570, ...(withU ? { unfulfilledOrders: 138 } : {}), returnsParcels: 196, units: 2410, deliveryStatements: 6, payfastPayouts: 2, payrollPeople: 9, expenses: 9 },
    coverage: { unitsNoCost: 34, payrollApproved: false, payrollMonthly: true, noExpenses: false, notShipped: { unfulfilled: { orders: 138, value: 412000 }, cancelledBeforeShipping: { orders: 61, value: 174300 } }, costsToCheck: { high: 2, missing: 3 } },
  };
}
function cashReport(month) {
  return {
    period: { label: monthName(month), from: `${month}-01`, to: `${month}-${lastDay(month)}`, month }, currency: CUR,
    in: { courier: { cod: 1442350, charges: 161980, paid: 1280370, statements: 6 }, payfast: { payouts: 2, gross: 247500, fees: 6690, tax: 1980, received: 238830 }, total: 1519200 },
    out: { adSpend: 742000, adSpendBy: { meta: 512000, tiktok: 164000, google: 66000 }, adTax: 118720, payroll: 372000, payrollRuns: ['2026-11'], expenses: 163700, expensesBy: { Rent: 85000, Packaging: 64200, Software: 14500 }, total: 1396420 },
    net: 122780,
    couriers: [
      { courier: 'leopards', name: 'Leopards', statements: 2, cod: 716950, charges: 80530, paid: 636420 },
      { courier: 'postex', name: 'PostEx', statements: 2, cod: 497800, charges: 55220, paid: 442580 },
      { courier: 'trax', name: 'Trax', statements: 1, cod: 131200, charges: 14380, paid: 116820 },
      { courier: 'tcs', name: 'TCS', statements: 1, cod: 96400, charges: 11850, paid: 84550 },
    ],
  };
}
function months(month) {
  const base = [
    [2610000, 1590000, 561000, 89760, 318000, 351000, 172000],
    [2890000, 1781000, 604000, 96640, 349000, 351000, 181500],
    [3120000, 1934000, 655000, 104800, 371000, 364000, 186200],
    [3040000, 1870000, 671000, 107360, 366000, 372000, 190100],
    [3353000, 2139000, 698000, 111680, 402000, 372000, 198400],
    [3789000, 2428000, 742000, 118720, 438000, 386000, 214350],
  ];
  let m = month; const keys = [];
  for (let i = 0; i < 6; i++) { keys.unshift(m); m = prevMonth(m); }
  return {
    currency: CUR,
    months: keys.map((k, i) => { const [ns, gp, ad, tax, del, pay, exp] = base[i]; const fees = 22000 + i * 900; const np = gp - ad - tax - del - fees - pay - exp; return { month: k, netSales: ns, grossProfit: gp, adSpend: ad, adTax: tax, delivery: del, payroll: pay, expenses: exp, netProfit: np, margin: Math.round((np / ns) * 1000) / 10, current: k === '2026-12' }; }),
  };
}
const costsToCheck = { total: 5, high: 2, missing: 3, items: [
  { variantId: 7101, name: 'Linen Co-ord Set / Sage / M', price: 5490, cost: 5100, pct: 92.9 },
  { variantId: 7102, name: 'Embroidered Kurta / Ivory / L', price: 3990, cost: 3620, pct: 90.7 },
  { variantId: 7103, name: 'Silk Scarf / Rust', price: 1490, cost: 0, pct: null },
  { variantId: 7104, name: 'Canvas Tote / Natural', price: 1290, cost: 0, pct: null },
  { variantId: 7105, name: 'Gift Box / Large', price: 690, cost: 0, pct: null },
] };
function expenses(month) {
  const e = (id, cat, amount, day, paid, vendor, note, rec) => ({ id, categoryId: CATS.find((c) => c.name === cat).id, category: cat, storeId: null, amount, currency: CUR, incurredOn: `${month}-${day}`, paidOn: paid ? `${month}-${paid}` : null, vendor, note, receiptUrl: null, recurringId: rec ?? null, createdAt: iso(`${month}-${day}`) });
  const rows = [
    e(501, 'Packaging', 38200, '20', null, 'Crescent Packaging', 'Mailer bags and tape'),
    e(502, 'Utilities', 21500, '18', null, 'LESCO', 'Electricity, warehouse'),
    e(503, 'Software', 9700, '15', null, 'Shopify', 'Monthly plan', 12),
    e(504, 'Packaging', 26000, '11', '12', 'Crescent Packaging', 'Printed boxes'),
    e(505, 'Software', 14500, '08', '08', 'CodesApp', 'Growth plan', 11),
    e(506, 'PR & gifts', 8400, '06', '06', null, 'Creator parcels'),
    e(507, 'Bank charges', 2050, '05', '05', 'Meezan Bank', null),
    e(508, 'Office', 9000, '03', '03', 'Al-Noor Traders', 'Shelves for the stock room'),
    e(509, 'Rent', 85000, '01', '02', 'Gulberg Plaza', 'Office and warehouse', 10),
  ];
  return { rows, total: rows.length, page: 1, limit: 200, sum: rows.reduce((a, r) => a + r.amount, 0) };
}
const RECURRING = [
  { id: 10, categoryId: 1, category: 'Rent', amount: 85000, dayOfMonth: 1, startsOn: '2026-07-01', endsOn: null, vendor: 'Gulberg Plaza', note: 'Office and warehouse', storeId: null, autoPaid: false, active: true, lastGeneratedMonth: '2026-12' },
  { id: 11, categoryId: 4, category: 'Software', amount: 14500, dayOfMonth: 8, startsOn: '2026-09-08', endsOn: null, vendor: 'CodesApp', note: 'Growth plan', storeId: null, autoPaid: true, active: true, lastGeneratedMonth: '2026-12' },
  { id: 12, categoryId: 4, category: 'Software', amount: 9700, dayOfMonth: 15, startsOn: '2026-08-15', endsOn: null, vendor: 'Shopify', note: 'Monthly plan', storeId: null, autoPaid: false, active: true, lastGeneratedMonth: '2026-12' },
  { id: 13, categoryId: 2, category: 'Utilities', amount: 6500, dayOfMonth: 22, startsOn: '2026-06-22', endsOn: '2026-11-22', vendor: 'StormFiber', note: 'Internet', storeId: null, autoPaid: false, active: false, lastGeneratedMonth: '2026-11' },
];

// ------------------------------------------------------------- billing
const USAGE = { messagesSent: 18420, contactsStored: 8640, templatesUsed: 14, webhookCalls: 2310, conversationsOpened: 3970 };
const LIMITS = { contactLimit: 10000, templateLimit: 25, userLimit: 12 };
const subscription = {
  plan: 'growth', planId: 2, monthlyPrice: 14500, setupFee: 0, currency: CUR, billingPeriod: 'month',
  features: { webhookEnabled: true, broadcastsEnabled: true, aiEnabled: true, contentEnabled: true, prEnabled: false },
  limits: LIMITS, planLimits: LIMITS, period: '2026-12', usage: USAGE,
  aiUsage: { billedCents: 2315, cycleStart: iso('2026-12-08'), nextInvoiceDate: iso('2027-01-07') },
};
const snap = (extra = {}) => ({ plan_name: 'growth', monthly_price: '14500', currency: CUR, ...extra });
const bill = (id, no, period, amount, status, due, paid, plan) => ({ id, company_id: 7, amount, status, due_date: iso(due), paid_at: paid ? iso(paid) : null, invoice_number: no, period, description: `CodesApp Growth plan, 30 days up to ${due}`, plan_snapshot: plan, created_at: iso(due) });
const INV = [
  bill(96, 'INV-7-20261208', '2026-12', '17240.00', 'pending', '2026-12-15', null, snap({ cycle_index: 5, ai_usage: { billed_cents: 980, amount: '2740.00', currency: CUR, fx_rate: 279.6 } })),
  bill(88, 'INV-7-20261108', '2026-11', '16310.00', 'paid', '2026-11-15', '2026-11-13', snap({ cycle_index: 4, ai_usage: { billed_cents: 648, amount: '1810.00', currency: CUR, fx_rate: 279.3 } })),
  bill(79, 'INV-7-20261009', '2026-10', '14500.00', 'paid', '2026-10-16', '2026-10-15', snap({ cycle_index: 3 })),
];
const pricing = [
  { id: 1, plan_name: 'starter', tagline: 'One inbox for a small team', currency: CUR, billing_period: 'month', monthly_price: 0, is_default: true, limits: { contact_limit: 1000, template_limit: 5, user_limit: 3 }, included: ['Shared inbox'] },
  { id: 2, plan_name: 'growth', tagline: 'Orders, couriers and broadcasts', currency: CUR, billing_period: 'month', monthly_price: 14500, is_default: false, limits: { contact_limit: 10000, template_limit: 25, user_limit: 12 }, included: ['Broadcasts', 'AI assistant', 'Couriers'] },
  { id: 3, plan_name: 'scale', tagline: 'Every module, no limits', currency: CUR, billing_period: 'month', monthly_price: 32000, is_default: false, limits: { contact_limit: 0, template_limit: 0, user_limit: 0 }, included: ['Everything in Growth', 'Growth analytics', 'Profit and loss'] },
];

// ----------------------------------------------------------- analytics
const messageCost = {
  charged: 6240, free: 11180, freeAllowance: 9860, freeAdWindow: 1320, costUsd: 214.87,
  byCategory: [
    { category: 'marketing', charged: 3810, free: 620, rate: 0.0473, costUsd: 180.21 },
    { category: 'utility', charged: 2310, free: 4140, rate: 0.015, costUsd: 34.65 },
    { category: 'service', charged: 0, free: 6420, rate: 0.015, costUsd: 0 },
    { category: 'authentication', charged: 0, free: 0, rate: 0.015, costUsd: 0 },
  ],
  untracked: 1000, trackedSince: iso('2026-12-20'), rates: { marketing: 0.0473, utility: 0.015, authentication: 0.015, service: 0.015 },
  local: { currency: CUR, rate: 279.6, cost: 60078 }, note: 'Estimate from Meta free or charged flags and the Pakistan rate card.',
};
function dashboard(u) {
  const to = u.searchParams.get('to') ?? iso('2026-12-23'), from = u.searchParams.get('from') ?? iso('2026-11-24');
  const k = (value, prev) => ({ value, prev, deltaPct: prev ? Math.round(((value - prev) / prev) * 1000) / 10 : null });
  const trend = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.UTC(2026, 10, 24 + i)); const sent = 520 + ((i * 97) % 260) + (i % 7 === 5 ? 180 : 0); const received = 410 + ((i * 61) % 210); return { bucket: d.toISOString().slice(0, 10), sent, received, delivered: Math.round(sent * 0.96), read: Math.round(sent * 0.81) }; });
  const heat = [];
  for (let dow = 0; dow < 7; dow++) for (let hour = 0; hour < 24; hour++) heat.push({ dow, hour, count: hour < 8 ? (hour * dow) % 4 : Math.round(18 + 30 * Math.exp(-((hour - 15) ** 2) / 18) + ((dow * 7 + hour) % 9)) });
  return {
    range: { from, to, prevFrom: iso('2026-10-25'), prevTo: iso('2026-11-23'), granularity: 'day', spanDays: 30 },
    kpis: { messagesSent: k(18420, 16980), messagesReceived: k(14310, 13640), activeConversations: k(3970, 3610), uniqueContactsEngaged: k(3240, 3015), newContacts: k(1126, 984), deliveryRate: k(96.2, 95.4), readRate: k(81.3, 79.8), replyRate: k(44.6, 46.1), avgFirstResponseSec: k(412, 505), botHandledPct: k(31.5, 27.2) },
    trend, funnel: { sent: 18420, delivered: 17720, read: 14975, replied: 8215 }, statusBreakdown: { open: 284, pending: 96, resolved: 3590 }, hourlyHeatmap: heat,
    agents: [
      { userId: 21, name: 'Hira Baig', sent: 4210, conversations: 912, avgResponseSec: 298, orders: 214, orderValue: 742300, currency: CUR },
      { userId: 22, name: 'Daniyal Akhtar', sent: 3655, conversations: 801, avgResponseSec: 355, orders: 187, orderValue: 631900, currency: CUR },
      { userId: 23, name: 'Mishal Rauf', sent: 3120, conversations: 688, avgResponseSec: 471, orders: 142, orderValue: 468200, currency: CUR },
      { userId: 24, name: 'Taimoor Javed', sent: 1980, conversations: 402, avgResponseSec: 644, orders: 77, orderValue: 251400, currency: CUR },
    ],
    topContacts: PEOPLE.slice(0, 5).map((name, i) => ({ contactId: 3101 + i, name, phone: `92300555${1042 + i * 211}`, messages: 86 - i * 9, lastSeenAt: iso(`2026-12-${22 - i}`) })),
    cost: messageCost,
    usage: { period: '2026-12', usage: USAGE, limits: LIMITS },
  };
}

export default function money(u, ctx) {
  if ((ctx?.method ?? 'GET') !== 'GET') return undefined;
  const p = u.pathname.replace(/^\/api/, '').replace(/\/$/, '');
  const q = u.searchParams;
  const month = /^\d{4}-\d{2}$/.test(q.get('month') ?? '') ? q.get('month') : '2026-12';
  let m;

  // courier cash
  if (p === '/shipments/pending-payments') return pending;
  if (p === '/shipments/pending-payments/list') return pendingRows(q.get('courierType'), q.get('bucket') ?? 'receivable');
  if (p === '/shipments/pending-payments/shortfalls') return shortfalls(q.get('includeResolved') === '1');
  if (p === '/shipments/courier-invoices') return INVOICES;
  if (p === '/shipments/courier-invoices/supported') return { couriers: ['trax', 'leopards', 'postex', 'rocket', 'mnp', 'tcs'] };
  if ((m = p.match(/^\/shipments\/courier-invoices\/(\d+)\/progress$/))) return invoiceDetail(Number(m[1])).summary.progress;
  if ((m = p.match(/^\/shipments\/courier-invoices\/(\d+)$/))) return invoiceDetail(Number(m[1]));
  if (p === '/shipments/prepaid-payments') return prepaid;
  if (p === '/shipments/prepaid-payments/list') return prepaidRows(q.get('bucket') ?? 'card');
  if (p === '/payfast/settlements') return PAYFAST;
  if ((m = p.match(/^\/payfast\/settlements\/(\d+)$/))) return payfastDetail(Number(m[1]));

  // profit and loss + bills
  if (p === '/pnl/report') return q.get('basis') === 'cash' ? cashReport(month) : report(month, q.get('mode'));
  if (p === '/pnl/report/months') return months(month);
  if ((m = p.match(/^\/pnl\/report\/line\/([a-z_]+)$/))) return { key: m[1], rows: [] };
  if (p === '/pnl/costs-to-check') return costsToCheck;
  if (p === '/pnl/settings') return SETTINGS;
  if (p === '/pnl/categories') return CATS;
  if (p === '/pnl/expenses') return expenses((q.get('from') ?? `${month}-01`).slice(0, 7));
  if (p === '/pnl/recurring') return RECURRING;

  // plan
  if (p === '/billing/subscription') return subscription;
  if (p === '/billing/invoices') { const st = q.get('status'); return st ? INV.filter((i) => i.status === st) : INV; }
  if ((m = p.match(/^\/billing\/invoices\/(\d+)$/))) return INV.find((i) => i.id === Number(m[1])) ?? INV[0];
  if (p === '/billing/plan-request') return { request: null };
  if (p === '/billing/usage-warnings') return [];
  if (p === '/public/pricing') return pricing;

  // reports
  if (p === '/analytics/dashboard') return dashboard(u);
  if (p === '/analytics/conversation-cost') return messageCost;
  if (p === '/analytics/usage') return { period: '2026-12', usage: USAGE, limits: LIMITS };
  if (p === '/analytics/ad-attribution') return [];

  return undefined;
}
