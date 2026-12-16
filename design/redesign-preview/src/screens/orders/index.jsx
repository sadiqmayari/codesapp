import './orders.css';
import { Board } from './board.jsx';
import { OrderEdit, OrderPage } from './order.jsx';
import { Dispatch, Pack, Returns, ReturnsScan } from './floor.jsx';

const all = ['owner', 'agent', 'desk', 'dispatch'];
const was = 'Six lanes in a side menu and tiny table rows that scroll sideways on a phone.';
const L = (id, title, lane, now) => ({ id, place: 'orders', section: 'orders', tab: 'orders', title, headTitle: 'Orders', roles: all, route: ['/orders', '/orders/fulfillment'], keep: 'board', props: { lane }, C: Board, was, now });
export default [
  L('orders-confirm', 'Orders to confirm', 'confirm', 'Each slip says why it waits: no reply, not on WhatsApp, wants to cancel. The stub holds the one thing to do.'),
  L('orders', 'Orders to book', 'book', 'The five stages are one route line. The stub shows the best courier for that city and the Book button. Booking tears the stub off.'),
  L('orders-dispatch', 'Orders to dispatch', 'dispatch', 'Booked parcels that still need a load sheet, with their label one tap away.'),
  L('orders-way', 'Orders on the way', 'way', 'The last courier scan in plain words, and the tracking link for the customer.'),
  L('orders-problems', 'Problem orders', 'problem', 'A red branch off the route line. The courier’s question is written out and answered with two buttons.'),
  L('orders-done', 'Delivered orders', 'done', 'Shows where the cash is now.'),
  { id: 'order', place: 'orders', section: 'orders', tab: 'orders', title: 'Order page', roles: all, route: ['/orders/[orderNo]'], demo: { id: '61676' }, C: OrderPage, was: 'A side drawer with eleven cards. The next step is the second card and scrolls away.', now: 'The whole page is one slip. Who, where and how much on top, the route line below, and the next step always on the stub at the bottom.' },
  { id: 'order-edit', place: 'orders', section: 'orders', tab: 'orders', title: 'Edit an order', roles: all, route: ['/orders/[orderNo]'], demo: { id: '61676' }, C: OrderEdit, was: 'Two editors in one pop-up, total hidden below the fold.', now: 'Big steppers, and the Save button says what the courier will collect.' },
  { id: 'dispatch', place: 'orders', section: 'orders', tab: 'orders', title: 'Load sheets', roles: ['owner', 'desk', 'dispatch'], route: ['/orders/fulfillment?view=dispatch'], C: Dispatch, was: 'Pick a courier card, tick parcels, then find the PDF in a second list.', now: 'One button per courier, one for all. Papers for each sheet in one place.' },
  { id: 'pack', place: 'orders', section: 'pack', tab: 'pack', title: 'Pack', roles: ['packer', 'owner', 'dispatch'], route: ['/orders/pack'], C: Pack, was: 'A text box for a scanner, made for a laptop.', now: 'The camera is the page. Items show big with their shelf, and the next parcel follows on its own.' },
  { id: 'returns', place: 'orders', section: 'returns', tab: 'returns', title: 'Returns', roles: ['dispatch', 'owner'], route: ['/orders/returns'], C: Returns, was: 'A list by day with PDF buttons.', now: 'First what is still missing and who holds it, then what came back.' },
  { id: 'returns-scan', place: 'orders', section: 'returns', tab: 'returns', title: 'Scan returns', roles: ['dispatch', 'owner'], route: ['/orders/fulfillment/receive'], bar: false, demo: { n: 6 }, C: ReturnsScan, was: 'Small camera box, messages in a list below the fold.', now: 'Each scan answers in colour and words: good, scanned twice, or not a return.' },
];
