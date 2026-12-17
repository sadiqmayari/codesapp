/* November 2026, line by line. Every list adds up to its line in F.pnl. */
import { F, PEOPLE, person } from '../../data/shop.js';
import { PAY } from '../../data/facts.js';

const V = F.pnl;
const group = (f) => PAY.filter((x) => f(person(x.id)?.role || '')).reduce((a, x) => a + x.net, 0);
const pay = [
  ['Sales agents', group((r) => r === 'Sales agent'), '4 people'], ['Warehouse', group((r) => r === 'Dispatch lead' || r === 'Packer'), '4 people'],
  ['Office', group((r) => ['Finance', 'HR', 'Content lead'].includes(r)), '3 people'], ['Admin', group((r) => r === 'Admin'), '1 person'], ['Order desk', group((r) => r === 'Order desk'), '2 people'],
];
/* [label, rupees, small text] · was = October · per = rupees out of every 100 of net sales */
export const LINES = [
  { id: 'gross', label: 'Sold, before discounts', total: V.gross, was: 12390000, say: '2,986 orders left the house in November, 9% more than in October.', how: 'Every order counts in the month its parcel leaves, not when it is placed.',
    parts: [['Meher Lane', 10966000, '2,391 orders'], ['Meher Kids', 2516000, '595 orders']], go: ['See the orders by city', 'sales-report'] },
  { id: 'disc', label: 'Discounts', v: V.disc, was: -1052000, say: 'Half of it came from the winter week. Your agents gave Rs 341,000 by hand.', how: 'What customers paid less than the normal price.',
    parts: [['Winter week, 15% off', 618000, '9 to 15 November'], ['Given by agents', 341000, '212 orders'], ['Codes', 247000, 'WARM10, MEHER5']], go: ['Set a limit for discounts', 'role', { id: 'sales' }] },
  { id: 'returns', label: 'Came back', v: V.returns, was: -1764000, say: '431 parcels came back, 14 of every 100. Peshawar and Quetta bring back one in four.', how: 'Counted in the month the parcel is back in your hands.',
    parts: [['Refused at the door', 744000, '168 parcels'], ['Nobody answered', 612000, '139 parcels'], ['Ordered by mistake', 355000, '80 parcels'], ['Wrong address', 203000, '44 parcels']], go: ['See which courier does better', 'courier-report'] },
  { id: 'net', label: 'Net sales', total: V.net, was: 9574000 },
  { id: 'cogs', label: 'Products', v: V.cogs, was: -3671000, short: 'Products', say: 'What you paid for the things you sold. Shawls alone are a fifth of it.', how: 'The oldest pieces leave first, each at the price you paid for that delivery.',
    parts: [['Block-print shawl', 812000], ['Khaddar throw', 604000], ['Linen kurta', 571000], ['Stoneware mug', 498000], ['Brass table lamp', 402000], ['Ajrak cushion cover', 391000], ['Kids pyjama set', 287000], ['207 other products', 389000]], warn: ['3 products have no cost yet. They count as free.', 'Add the cost', 'stock'] },
  { id: 'courier', label: 'Couriers', v: V.courier, was: -801000, say: 'Rs 282 a parcel, with returns, fuel and tax. Trax is the most expensive at Rs 341.', how: 'Taken from the statements couriers send you.',
    parts: [['Leopards', 328000, '1,204 parcels', 'leopards'], ['TCS', 241000, '861 parcels', 'tcs'], ['PostEx', 139000, '497 parcels', 'postex'], ['Trax', 88000, '258 parcels', 'trax'], ['M&P', 46000, '166 parcels', 'mnp']], go: ['Open the statements', 'statements'] },
  { id: 'pack', label: 'Packing', v: V.pack, was: -139000, say: 'About Rs 50 for every parcel that leaves.', how: 'Counted per parcel, so a big order of boxes does not spoil one month.',
    parts: [['Boxes', 84000], ['Cards and ribbon', 42000], ['Tape and labels', 22000]], go: ['Change the rule', 'cost-rules'] },
  { id: 'fees', label: 'Card fees', v: V.fees, was: -58000, say: '2.4% of what customers paid by card.', how: 'Taken from each card payout.', parts: [['Fee of the card company', 52000], ['Tax on the fee', 9000]], go: ['Open card payouts', 'card-payouts'] },
  { id: 'ads', label: 'Ads', v: V.ads, was: -1496000, say: 'Every rupee on ads brought 2.6 rupees back. It pays from 1.9.', how: 'What Facebook, TikTok and Google say you spent.',
    parts: [['Facebook and Instagram', 1148000, '2.8 back per rupee'], ['TikTok', 322000, '2.2 back per rupee'], ['Google', 168000, '2.3 back per rupee']], go: ['Open ads', 'ads'] },
  { id: 'adtax', label: 'Tax on ads', v: V.adtax, was: -239000, say: 'The bank adds 16% when you pay a company abroad.', how: 'Added by a rule, because it is never on the ad bill.', parts: [['Facebook and Instagram', 184000], ['TikTok', 51000], ['Google', 27000]], go: ['Change the rule', 'cost-rules'] },
  { id: 'pay', label: 'Team pay', v: V.pay, was: -862400, draft: true, say: 'Rs 42,600 more than October: Mehwish started, and more overtime before the sale.', how: 'Pay with commission, overtime and deductions.', parts: pay, warn: ['November pay is still a draft. This number can change.', 'Open payroll', 'payroll'] },
  { id: 'rent', label: 'Rent and bills', v: V.rent, was: -433600, say: 'Rent is more than half. Electricity fell with the cooler weather.', how: 'The bills you add, and the ones that come every month.', parts: [['Office and studio', 224000], ['Store room', 96000], ['Electricity', 41500], ['Internet and phones', 34500], ['Software', 16000]], go: ['Open expenses', 'expenses'] },
  { id: 'profit', label: 'You kept', total: V.profit, was: 1874000 },
];
export const line = (id) => LINES.find((x) => x.id === id) || LINES.find((x) => x.id === 'courier');
export const per = (v) => (Math.abs(v) / V.net) * 100;
/* a hundred rupees of net sales, whole rupees, in the order of the statement */
export const HUNDRED = [
  { id: 'cogs', label: 'for the products', name: 'Products', n: 38 }, { id: 'ads', label: 'for ads and their tax', name: 'Ads and their tax', n: 18 }, { id: 'pay', label: 'for your team', name: 'Team', n: 9 }, { id: 'courier', label: 'for couriers', name: 'Couriers', n: 8 },
  { id: 'rent', label: 'for rent and bills', name: 'Rent and bills', n: 4 }, { id: 'pack', label: 'for packing and card fees', name: 'Packing and fees', n: 2 }, { id: 'profit', label: 'stay with you', name: 'Yours', n: 21, kept: true },
];
/* orders placed but not handed to a courier when the month closed */
export const UNSENT = { orders: 128, net: 428000, cost: 163000 };

/* December: paid bills add up to Rent and bills in CASH.out (265,500) */
export const BILLS = [
  { id: 'b1', t: 'Rent, first half', to: 'Landlord', cat: 'Rent', v: 112000, on: 'Tue 1 Dec', rep: true, paid: true },
  { id: 'b2', t: 'Boxes, 400 pieces', to: 'Box maker', cat: 'Packing', v: 57300, on: 'Fri 4 Dec', paid: true, photo: true },
  { id: 'b3', t: 'Electricity', to: 'Power company', cat: 'Bills', v: 43800, on: 'Wed 9 Dec', rep: true, paid: true, photo: true },
  { id: 'b4', t: 'CodesApp', to: 'Growth plan and AI', cat: 'Software', v: 18900, on: 'Wed 9 Dec', rep: true, paid: true },
  { id: 'b5', t: 'Two studio lamps', to: 'Camera shop', cat: 'Content', v: 18500, on: 'Fri 11 Dec', paid: true, photo: true },
  { id: 'b6', t: 'Fuel for the van', to: 'Adeel', cat: 'Travel', v: 8600, on: 'Mon 14 Dec', paid: true },
  { id: 'b7', t: 'Tea, water, snacks', to: 'Corner shop', cat: 'Office', v: 6400, on: 'Tue 15 Dec', paid: true },
];
export const CATS = ['Rent', 'Bills', 'Packing', 'Software', 'Content', 'Travel', 'Office', 'Other'];
export const names = PEOPLE.map((p) => p.name);

/* the same 16 days of November, until 12:40 on the 16th. Adds up to 5,548,000. */
export const WAS = [318400, 341200, 301900, 322700, 338600, 271300, 257500, 316800, 391200, 409600, 412300, 398100, 382400, 404900, 431700, 249400];
/* which courier each city gets by itself today */
export const USED = { KHI: 'postex', LHE: 'leopards', ISB: 'tcs', RWP: 'leopards', FSD: 'trax', MUX: 'leopards', PEW: 'mnp', HDD: 'tcs', SKT: 'leopards', GRW: 'trax', UET: 'tcs' };
/* courier cost per parcel in November: cost of the line above by its parcels */
export const COST = { leopards: 272, tcs: 280, postex: 280, trax: 341, mnp: 277 };

/* CodesApp's own bills to the shop */
export const PLANS = [
  { id: 'start', name: 'Start', price: 6000, has: ['3,000 contacts', '5 people', '10 templates'], no: 'No ads, no payroll' },
  { id: 'growth', name: 'Growth', price: 15000, has: ['15,000 contacts', '20 people', '30 templates'], no: 'Ads, payroll, stock' },
  { id: 'scale', name: 'Scale', price: 32000, has: ['60,000 contacts', '60 people', '100 templates'], no: 'Everything, and Growth Lab' },
];
export const INVOICES = [
  { id: '20261209', month: 'December', from: '9 Dec', to: '8 Jan', plan: 15000, ai: 3900, answers: 1830, aiFor: '9 Nov to 8 Dec', paid: '9 Dec' },
  { id: '20261109', month: 'November', from: '9 Nov', to: '8 Dec', plan: 15000, ai: 1000, answers: 470, aiFor: '10 Oct to 8 Nov', paid: '10 Nov' },
  { id: '20261010', month: 'October', from: '10 Oct', to: '8 Nov', plan: 15000, ai: 0, answers: 0, aiFor: '', paid: '13 Oct' },
];
