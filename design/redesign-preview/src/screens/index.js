/* Every screen of the preview. Each area exports a list of entries:
   { id, place, section, tab, title, roles, route, was, now, frame, bar, props, demo, C } */
import today from './today/index.jsx';
import orders from './orders/index.jsx';
import chats from './chats/index.jsx';
import people from './people/index.jsx';
import help from './help/index.jsx';
import stock from './stock/index.jsx';
import money from './money/index.jsx';
import profit from './profit/index.jsx';
import ads from './ads/index.jsx';
import lab from './lab/index.jsx';
import marketing from './marketing/index.jsx';
import team from './team/index.jsx';
import perf from './perf/index.jsx';
import setup from './setup/index.jsx';
import ai from './ai/index.jsx';
import outside from './outside/index.jsx';
import admin from './admin/index.jsx';

export const GROUPS = { today: 'Today', chats: 'Chats', orders: 'Orders', stock: 'Stock', money: 'Money', marketing: 'Marketing', team: 'Team', setup: 'Settings', public: 'Outside the app', partner: 'Partner portal', admin: 'CodesApp admin' };
const AREAS = { today, chats, people, orders, help, stock, money, profit, ads, lab, marketing, team, perf, setup, ai, outside, admin };
export const screens = Object.values(AREAS).flat();
export const areaOf = (id) => Object.keys(AREAS).find((a) => AREAS[a].some((x) => x.id === id));
export const registry = Object.fromEntries(screens.map((x) => [x.id, x]));
export const groups = Object.keys(GROUPS).map((g) => [g, screens.filter((s) => (s.group || s.place) === g)]).filter((x) => x[1].length);

/** Ten everyday jobs that work from the first tap to the last. */
export const JOBS = [
  { id: 'sell', title: 'Answer a chat, create its order', role: 'agent', at: 'today-agent', say: 'Open the next customer and create the order.', steps: ['Open the customer who waited longest', 'Use the suggested answer', 'Tap + and choose New order', 'Check what was read from the chat', 'Create the order'] },
  { id: 'book', title: 'Confirm and book', role: 'desk', at: 'orders-confirm', say: 'Confirm an order, then book it.', steps: ['Confirm the first order: the stub tears off', 'Tap Book in the route line', 'Change the courier if you like', 'Book it'] },
  { id: 'bulk', title: 'Book everything at once', role: 'owner', at: 'orders', say: 'Use the green button at the bottom.', steps: ['Tap the green button at the bottom', 'See which courier gets what', 'Book them all and keep working'] },
  { id: 'sheet', title: 'Make a load sheet', role: 'dispatch', at: 'dispatch', say: 'Make the sheet for Leopards.', steps: ['Pick a courier', 'Make the load sheet', 'Print the papers'] },
  { id: 'pack', title: 'Scan and pack', role: 'packer', at: 'pack', say: 'Tap the camera picture to scan.', steps: ['Tap the camera picture', 'Tick what you put in the box', 'Tap Packed, scan the next one'] },
  { id: 'return', title: 'Scan returns', role: 'dispatch', at: 'returns-scan', say: 'Tap the camera picture a few times.', steps: ['Tap the camera picture for each parcel', 'See one that is not a return', 'Receive them all'] },
  { id: 'advice', title: 'Answer a courier', role: 'desk', at: 'orders-problems', say: 'Tap Try again on the first parcel.', steps: ['Read what the courier says', 'Tap Try again or Return', 'Send the answer'] },
  { id: 'statement', title: 'Check a courier statement', role: 'finance', at: 'today-finance', say: 'Open the new TCS statement.', steps: ['Open the new statement', 'Look at what does not match', 'Apply it'] },
  { id: 'profit', title: 'Read profit and loss', role: 'owner', at: 'pnl', say: 'Tap any line to see what is inside.', steps: ['Read the first sentence', 'Tap a line to see what is inside', 'Switch to the cash view'] },
  { id: 'hr', title: 'Add a person, approve leave and pay', role: 'hr', at: 'team-today', say: 'Open Requests, then Payroll.', steps: ['Approve a request', 'Add a person', 'Approve the payroll'] },
];
