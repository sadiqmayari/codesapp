import './stock.css';
import { StockAlerts, StockBoard, StockHistory, StockItem, StockReport } from './board.jsx';
import { Po, PoNew, Pos, Reorder, Suppliers } from './buy.jsx';
import { Count, Counts, ProductNew, Transfers } from './floor.jsx';

const floor = ['owner', 'dispatch', 'packer'];
const E = (id, title, C, x) => ({ id, place: 'stock', section: 'stock', tab: 'orders', title, C, roles: ['owner'], ...x });
export default [
  E('stock', 'Stock', StockBoard, { roles: ['owner', 'agent', 'desk', 'dispatch'], route: ['/inventory'], was: 'A table with 15 columns. On a phone you see two of them.', now: 'Each product says until which day it lasts. What runs out comes first.' }),
  E('stock-item', 'One product', StockItem, { roles: ['owner', 'agent', 'desk', 'dispatch'], demo: { id: 'tote' }, route: ['/inventory/[id]'], was: 'A side panel with four tabs of fields.', now: 'When it is gone, where it lies, what is on the way and what it earns, on one page.' }),
  E('stock-alerts', 'Stock alerts', StockAlerts, { roles: ['owner', 'dispatch'], route: ['/inventory/alerts'], was: 'A list that says "low" and leaves the rest to you.', now: 'Each one says what happens if you do nothing, and has the one button that solves it.' }),
  E('reorder', 'Order again', Reorder, { route: ['/inventory/reorder'], was: 'A wide table with a formula you have to trust.', now: 'What to order, how many, and until when it lasts then. One button makes all orders.' }),
  E('pos', 'Purchase orders', Pos, { roles: floor, route: ['/inventory/purchase-orders'], was: 'A table with status words.', now: 'Each order walks a short path. What stands at the door and what is late come first.' }),
  E('po-new', 'New purchase order', PoNew, { bar: false, route: ['/inventory/purchase-orders/new'], was: 'An empty form with a row per product.', now: 'Pick who makes it, what runs out is already filled in, and it goes out on WhatsApp.' }),
  E('po', 'One purchase order', Po, { roles: floor, demo: { id: '1042' }, route: ['/inventory/purchase-orders/[id]'], was: 'Seven columns to fill in while you hold a box.', now: 'Scan, or tap good and broken. It tells you what to pay less.' }),
  E('counts', 'Counts', Counts, { roles: ['packer', 'owner', 'dispatch'], tab: 'stock', route: ['/inventory/counts'], was: 'A list of sessions with codes.', now: 'Go on where you stopped, and see what past counts found in pieces and rupees.' }),
  E('count', 'Counting', Count, { roles: ['packer', 'owner', 'dispatch'], tab: 'stock', bar: false, demo: { id: 'c1' }, route: ['/inventory/counts/[id]'], was: 'A table made for a desk, used in front of a shelf.', now: 'One hand: scan adds one, big buttons add ten, and the differences come at the end.' }),
  E('transfers', 'Between places', Transfers, { roles: floor, tab: 'stock', route: ['/inventory/transfers'], was: 'A form with two drop-downs and a table.', now: 'From here to there, drawn as that. One tap says it left, one says it is here.' }),
  E('stock-history', 'Stock history', StockHistory, { roles: ['owner', 'dispatch'], route: ['/inventory/ledger'], was: 'Codes like "adjustment" and "sale" in a nine-column table.', now: 'Reads like a bank account: what happened, who did it, what is left.' }),
  E('suppliers', 'Suppliers', Suppliers, { route: ['/inventory/suppliers'], was: 'An address book.', now: 'How long they really take, what they make and what you owe them.' }),
  E('stock-report', 'What earns the money', StockReport, { route: ['/inventory/analytics'], was: 'Twelve tiles and a scatter plot nobody reads on a phone.', now: 'Four groups: stars, steady, small, asleep. Each says what to do.' }),
  E('product-new', 'New product', ProductNew, { bar: false, route: ['/inventory/products/new'], was: 'A desktop form with a table of variants.', now: 'Start with a photo. Tap sizes and colours, count them, put it in both shops.' }),
];
