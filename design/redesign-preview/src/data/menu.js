import { Banknote, Camera, ClipboardCheck, ClipboardList, Home, Image, LayoutGrid, Megaphone, MessageCircle, MessageSquarePlus, Package, PackageCheck, Receipt, ScanLine, Send, Settings, ShoppingBag, Ticket, Truck, Undo2, Upload, UserPlus, Users, Warehouse } from 'lucide-react';
import { lane, waiting } from './shop.js';

const todoOrders = (s) => lane(s, 'confirm') + lane(s, 'book');
/* Every place, and the sections inside it. The phone header, the laptop rail
   and the Menu page all read this one list. `n` is a live count. */
export const PLACES = {
  chats: { label: 'Chats', icon: MessageCircle, hint: 'WhatsApp, Instagram, Messenger, calls, team', sections: [
    { id: 'chats', label: 'Chats', menu: 'Customers', n: waiting },
    { id: 'teamchat', label: 'Team', title: 'Team chat', n: 3 },
    { id: 'comments', label: 'Comments', n: 5 },
    { id: 'calls', label: 'Calls', n: 1 },
    { id: 'contacts', label: 'Contacts' },
  ] },
  orders: { label: 'Orders', icon: Package, hint: 'Confirm, book, dispatch, returns, stock', sections: [
    { id: 'orders', label: 'Orders', menu: 'All orders', n: todoOrders },
    { id: 'pack', label: 'Pack', n: (s) => s.toPack },
    { id: 'returns', label: 'Returns' },
    { id: 'tickets', label: 'Tickets', n: 6 },
    { id: 'stock', label: 'Stock', n: 4 },
    { id: 'abandoned', label: 'Carts', title: 'Abandoned carts', n: 14 },
    { id: 'replacements', label: 'Replacements' },
  ] },
  money: { label: 'Money', icon: Banknote, hint: 'Courier cash, profit, expenses, reports', sections: [
    { id: 'money', label: 'Money', menu: 'Overview' },
    { id: 'courier-cash', label: 'Couriers', title: 'Cash with couriers' },
    { id: 'card-payouts', label: 'Cards', title: 'Card payouts' },
    { id: 'pnl', label: 'Profit', title: 'Profit and loss' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'sales-report', label: 'Reports' },
    { id: 'plan', label: 'Plan', title: 'Your CodesApp plan' },
  ] },
  marketing: { label: 'Marketing', icon: Megaphone, hint: 'Ads, Growth Lab, broadcasts, content, PR', sections: [
    { id: 'ads', label: 'Ads' },
    { id: 'lab', label: 'Lab', title: 'Growth Lab', n: 3 },
    { id: 'broadcasts', label: 'Broadcasts' },
    { id: 'content', label: 'Content' },
    { id: 'posts', label: 'Posts' },
    { id: 'pr', label: 'PR' },
    { id: 'templates', label: 'Templates' },
  ] },
  team: { label: 'Team', icon: Users, hint: 'People, attendance, payroll, performance', sections: [
    { id: 'team-today', label: 'Today', title: 'Team today' },
    { id: 'requests', label: 'Requests', n: (s) => s.requests.length },
    { id: 'payroll', label: 'Payroll' },
    { id: 'performance', label: 'Performance' },
    { id: 'commissions', label: 'Commissions' },
    { id: 'people', label: 'People' },
    { id: 'roles', label: 'Roles' },
  ] },
  setup: { label: 'Settings', icon: Settings, hint: 'Channels, stores, couriers, AI, your account', sections: [{ id: 'setup', label: 'Settings' }] },
};
const ALL = ['chats', 'orders', 'money', 'marketing', 'team', 'setup'];
const M = { tab: 'menu', to: 'menu', label: 'Menu', icon: LayoutGrid };
const C = {
  order: { label: 'Order', hint: 'For any customer', icon: ShoppingBag, to: 'new-order' },
  scan: { label: 'Scan', hint: 'Find a parcel', icon: ScanLine, to: 'search', p: { scan: true } },
  chat: { label: 'Chat', hint: 'Message a number', icon: MessageSquarePlus, to: 'chat-new' },
  ticket: { label: 'Ticket', hint: 'Log a problem', icon: Ticket, to: 'ticket-new' },
  broadcast: { label: 'Broadcast', hint: 'Message many', icon: Send, to: 'broadcast-new' },
  expense: { label: 'Expense', hint: 'Add a bill', icon: Receipt, to: 'expenses', p: { add: true } },
  person: { label: 'Person', hint: 'Add to the team', icon: UserPlus, to: 'person', p: { id: 'new' } },
  statement: { label: 'Statement', hint: 'From a courier', icon: Upload, to: 'statement-upload' },
  content: { label: 'Upload', hint: 'Photo or video', icon: Image, to: 'content-item' },
  post: { label: 'Post', hint: 'Facebook, Instagram', icon: Camera, to: 'post-new' },
};
const std = (home) => [
  { tab: 'today', to: home, label: 'Today', icon: Home },
  { tab: 'chats', to: 'chats', label: 'Chats', icon: MessageCircle, n: waiting },
  { mid: 'plus', label: 'New' },
  { tab: 'orders', to: 'orders', label: 'Orders', icon: Package, n: todoOrders },
  M,
];
const team = { tab: 'teamchat', to: 'teamchat', label: 'Team', icon: MessageCircle, n: 3 };
/* Who you are decides the first screen and the five slots at the bottom. */
export const ROLES = {
  owner: { label: 'Owner', who: 'Hina', id: 'hina', home: 'today-owner', bar: std('today-owner'), places: ALL, create: [C.order, C.scan, C.chat, C.broadcast, C.expense, C.person] },
  agent: { label: 'Sales agent', who: 'Sana', id: 'sana', home: 'today-agent', bar: std('today-agent'), places: ['chats', 'orders', 'marketing', 'team', 'setup'], create: [C.order, C.chat, C.ticket, C.scan],
    only: ['chats', 'teamchat', 'comments', 'calls', 'contacts', 'orders', 'tickets', 'abandoned', 'broadcasts', 'templates', 'performance', 'setup'] },
  desk: { label: 'Order desk', who: 'Bilal', id: 'bilal', home: 'today-desk', places: ['orders', 'chats', 'setup'], create: [C.order, C.scan, C.ticket],
    only: ['orders', 'tickets', 'replacements', 'teamchat', 'calls', 'setup'],
    bar: [{ tab: 'today', to: 'today-desk', label: 'Today', icon: Home }, { tab: 'orders', to: 'orders', label: 'Orders', icon: Package, n: todoOrders }, { mid: 'plus', label: 'New' }, { tab: 'tickets', to: 'tickets', label: 'Tickets', icon: Ticket, n: 6 }, M] },
  dispatch: { label: 'Dispatch lead', who: 'Adeel', id: 'adeel', home: 'today-dispatch', places: ['orders', 'chats', 'setup'], create: [C.scan, C.ticket],
    only: ['orders', 'pack', 'returns', 'replacements', 'stock', 'teamchat', 'setup'],
    bar: [{ tab: 'today', to: 'today-dispatch', label: 'Today', icon: Home }, { tab: 'orders', to: 'orders', label: 'Orders', icon: Truck, n: (s) => lane(s, 'dispatch') }, { mid: 'scan', to: 'returns-scan', label: 'Scan' }, { tab: 'returns', to: 'returns', label: 'Returns', icon: Undo2 }, M] },
  packer: { label: 'Packer', who: 'Usman', id: 'usman', home: 'pack', places: ['orders', 'chats', 'setup'], create: [C.scan], only: ['pack', 'stock', 'teamchat', 'setup'],
    bar: [{ tab: 'pack', to: 'pack', label: 'Pack', icon: PackageCheck, n: (s) => s.toPack }, { tab: 'stock', to: 'counts', label: 'Stock', icon: Warehouse }, { mid: 'scan', to: 'pack', label: 'Scan' }, team, M] },
  finance: { label: 'Finance', who: 'Farah', id: 'farah', home: 'today-finance', places: ['money', 'chats', 'setup'], create: [C.statement, C.expense, C.scan],
    only: ['money', 'courier-cash', 'card-payouts', 'expenses', 'teamchat', 'setup'],
    bar: [{ tab: 'today', to: 'today-finance', label: 'Today', icon: Home }, { tab: 'money', to: 'courier-cash', label: 'Payouts', icon: Banknote, n: 3 }, { mid: 'plus', label: 'New' }, team, M] },
  hr: { label: 'HR', who: 'Kamran', id: 'kamran', home: 'team-today', places: ['team', 'chats', 'setup'], create: [C.person],
    only: ['team-today', 'requests', 'payroll', 'performance', 'commissions', 'people', 'teamchat', 'setup'],
    bar: [{ tab: 'team', to: 'team-today', label: 'Today', icon: Home }, { tab: 'requests', to: 'requests', label: 'Requests', icon: ClipboardCheck, n: (s) => s.requests.length }, { mid: 'plus', label: 'New' }, team, M] },
  content: { label: 'Content', who: 'Zoya', id: 'zoya', home: 'today-content', places: ['marketing', 'chats', 'setup'], create: [C.content, C.post], only: ['content', 'posts', 'pr', 'teamchat', 'setup'],
    bar: [{ tab: 'today', to: 'today-content', label: 'Today', icon: Home }, { tab: 'content', to: 'content', label: 'Board', icon: ClipboardList, n: 4 }, { mid: 'plus', label: 'New' }, team, M] },
};
export const sectionsFor = (place, role) => {
  const only = ROLES[role]?.only;
  return (PLACES[place]?.sections || []).filter((x) => !only || only.includes(x.id)).map((x) => (x.id === 'stock' && (role === 'dispatch' || role === 'packer') ? { ...x, n: 0 } : x));
};
