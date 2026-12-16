import './money.css';
import { MoneyHome } from './overview.jsx';
import { CourierCash, CourierParcels } from './couriers.jsx';
import { Statement } from './statement.jsx';
import { StatementUpload } from './upload.jsx';
import { CardPayouts, Statements } from './ledgers.jsx';
import { ReviewOrders, ShortPaid } from './short.jsx';
import { DispatchLists } from './lists.jsx';

const both = ['owner', 'finance']; const fin = ['finance', 'owner'];
const pay = ['/orders/fulfillment?view=payments', '/finance'];
const E = (id, title, C, x) => ({ id, place: 'money', section: 'money', tab: 'menu', title, C, roles: both, ...x });
export default [
  E('money', 'Money', MoneyHome, { route: [], was: 'There was no page for this. Courier money, card money and profit lived in three modules.', now: 'One stream shows where your money is, from the van to what is left over. Thicker means more.' }),
  E('courier-cash', 'Cash with couriers', CourierCash, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, was: 'A table 820 pixels wide. On a phone the buttons were off the screen.', now: 'Each courier says what they owe, how old it is and the one thing that matters. The oldest problem comes first.' }),
  E('courier-parcels', 'Parcels of one courier', CourierParcels, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, demo: { k: 'leopards' }, was: 'Seven columns, and a button bar that scrolled away.', now: 'Oldest first. Pick parcels, then ask the courier or mark them as paid with one button.' }),
  E('statement-upload', 'Add a statement', StatementUpload, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, was: 'A full-screen window with four stages and no word about what it does.', now: 'Pick the courier, add the file, and watch every parcel being matched.' }),
  E('statements', 'Statements', Statements, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, was: 'A row with five tiny buttons, wider than the phone.', now: 'A ledger by month. Tick a line when it is in your books.' }),
  E('statement', 'Check a statement', Statement, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, demo: { id: 'tcs' }, was: 'A long preview table where you had to find the mistakes yourself.', now: 'Everything that matches is out of the way. You decide about two parcels, then apply.' }),
  E('short-paid', 'Paid short', ShortPaid, { section: 'courier-cash', tab: 'money', roles: fin, route: pay, was: 'The action was in the last column, off the screen.', now: 'What is missing per courier, with a message that is ready to send.' }),
  E('card-payouts', 'Card payouts', CardPayouts, { section: 'card-payouts', tab: 'money', roles: fin, route: pay, was: 'Two cards and a table called Prepaid and gateway.', now: 'Each payout is a small sum you can follow: paid, minus fee, minus tax, in your bank.' }),
  E('dispatch-lists', 'Load sheets', DispatchLists, { section: 'money', roles: fin, route: ['/finance?tab=alist'], was: 'Called A-List, with rows that broke on a phone.', now: 'By day: the courier, how many parcels, and two papers you can open.' }),
  E('review-orders', 'To review', ReviewOrders, { section: 'money', roles: ['owner'], route: ['/orders/review'], was: 'Three wide tables with long explanations above them.', now: 'Each case is a short story: what one side says, what the other says, and the one fix.' }),
];
