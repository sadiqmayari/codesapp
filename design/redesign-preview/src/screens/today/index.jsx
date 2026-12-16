import { TodayAgent, TodayContent, TodayDesk, TodayDispatch, TodayFinance, TodayOwner } from './today.jsx';
import { Alerts, BillingStop, Locked, MenuPage, MyDay, NotEnabled, NotFound, Offline, SearchPage } from './more.jsx';

const E = (id, title, C, x) => ({ id, place: 'today', tab: 'today', title, C, ...x });
const was = 'One dashboard with nine equal cards. On a phone you scroll four screens before the first thing you can do.';
export default [
  E('today-owner', 'Today, owner', TodayOwner, { roles: ['owner'], route: ['/dashboard'], was, now: 'One number, one sentence, then what waits for you in order of urgency. Every line opens the place where you fix it.' }),
  E('today-agent', 'Today, sales agent', TodayAgent, { roles: ['agent'], route: ['/dashboard'], was, now: 'The customer who should not wait longer, then the orders to confirm, then your own month.' }),
  E('today-desk', 'Today, order desk', TodayDesk, { roles: ['desk'], route: ['/dashboard'], was: 'The order desk lands on a table made for a laptop.', now: 'Who to call first, and one button to book the rest.' }),
  E('today-dispatch', 'Today, dispatch', TodayDispatch, { roles: ['dispatch'], route: ['/orders/fulfillment'], was: 'No first screen of its own.', now: 'Time to the next pickup and what still needs a load sheet.' }),
  E('today-finance', 'Today, finance', TodayFinance, { roles: ['finance'], route: ['/finance'], was: 'Opens on a search box and three tabs.', now: 'Payouts to check first, then what was paid short.' }),
  E('today-content', 'Today, content', TodayContent, { roles: ['content'], route: ['/content'], was: 'Opens on a board with nothing marked as urgent.', now: 'What waits for a yes, what to shoot and what goes out today.' }),
  E('alerts', 'Alerts', Alerts, { route: [], was: 'A bell with two tabs. The second one is rebuilt each time you open it.', now: 'One list, most urgent first. Swipe or tap to clear.' }),
  E('search', 'Search and scan', SearchPage, { bar: false, route: [], was: 'A pop-up made for a keyboard.', now: 'One box finds orders, people, products and pages. The camera is one tap away.' }),
  E('menu', 'Menu', MenuPage, { tab: 'menu', route: [], was: 'A side drawer with 30 links in seven groups.', now: 'Four places with their pages in plain view. Two taps to anything.' }),
  E('my-day', 'My day', MyDay, { tab: 'menu', route: ['/team-chat?view=attendance'], was: 'A small clock in the header and a tab inside Team chat.', now: 'Check in and out, leave, payslips and your account in one page.' }),
  E('locked', 'Outside working hours', Locked, { bar: false, route: ['/login'], now: 'Says when the app opens again and who can help.' }),
  E('billing-stop', 'Bill not paid', BillingStop, { bar: false, roles: ['owner'], route: ['/dashboard'], now: 'What to pay, where, and that nothing is lost.' }),
  E('not-enabled', 'Part not switched on', NotEnabled, { route: [], now: 'Says what the part does and how to get it.' }),
  E('offline', 'No internet', Offline, { route: [] }),
  E('not-found', 'Page not found', NotFound, { route: [] }),
];
