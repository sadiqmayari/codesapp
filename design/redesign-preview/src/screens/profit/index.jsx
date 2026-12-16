import './profit.css';
import { Pnl, PnlLine } from './pnl.jsx';
import { CostRules, Expenses } from './bills.jsx';
import { AdOrders, CourierReport, SalesReport } from './reports.jsx';
import { Invoice, Plan } from './plan.jsx';

const E = (id, section, title, C, x) => ({ id, place: 'money', section, tab: 'menu', title, C, roles: ['owner'], ...x });
export default [
  E('pnl', 'pnl', 'Profit and loss', Pnl, { keep: 'pnl', props: { view: 'profit' }, headTitle: 'Profit and loss', route: ['/pnl'], was: 'Four tiles, a table and a chart of the same numbers. The profit itself is the last tile.', now: 'What you kept, then a hundred rupees drawn as a barcode: each bar is one rupee, the green ones stay. Tap any line to look inside.' }),
  E('pnl-cash', 'pnl', 'Profit and loss, cash', Pnl, { keep: 'pnl', props: { view: 'cash' }, headTitle: 'Profit and loss', route: ['/pnl?view=cash'], was: 'A second table that never says why it differs from the profit.', now: 'Two bars on one scale: what came in, what went out. And one short answer why this is not the profit.' }),
  E('pnl-line', 'pnl', 'One line of the profit', PnlLine, { demo: { id: 'courier' }, route: ['/pnl'], was: 'A side drawer with a raw table.', now: 'The number, why it changed, what is inside, and the one place where you can do something about it.' }),
  E('expenses', 'expenses', 'Expenses', Expenses, { roles: ['owner', 'finance'], route: ['/pnl/expenses'], was: 'A page with five cards. The bills themselves start on the third screen.', now: 'What you have to pay comes first, one tap when it is paid. A new bill takes an amount and a kind.' }),
  E('cost-rules', 'expenses', 'Costs that count by themselves', CostRules, { route: ['/pnl/expenses'], was: 'Tax boxes and rate tables with a Save button each.', now: 'Rules written as sentences. Tap the number, see at once what it does to the profit.' }),
  E('sales-report', 'sales-report', 'Sales report', SalesReport, { route: ['/orders/analytics'], was: 'Eight tiles, six cards and three tables, each with its own filter.', now: 'One number against last month, then one list you can turn: cities, products, who sold it.' }),
  E('courier-report', 'sales-report', 'Couriers by city', CourierReport, { route: ['/orders/fulfillment?view=performance'], was: 'A table of couriers and a second one of cities. What to change is up to you.', now: 'The whole country on one screen: best courier per city, the one you use, and the cities worth changing.' }),
  E('ad-orders', 'sales-report', 'Orders from ads', AdOrders, { route: ['/orders/attribution'], was: 'A wide table with one line per order and the ad name cut off.', now: 'Ads with their picture, how many orders each brought, and how far those orders came.' }),
  E('plan', 'plan', 'Your CodesApp plan', Plan, { route: ['/billing'], was: 'Limits as bars, modules as a list of keys, and a plan change hidden behind a form.', now: 'What you pay, how full it is and when it will be full, in words. Bills under it.' }),
  E('invoice', 'plan', 'One bill', Invoice, { demo: { id: '20261209' }, route: ['/billing/invoice/[id]/print'], was: 'A print page that does not fit on a phone.', now: 'The paper itself, readable on a phone, with Print and Save under your thumb.' }),
];
