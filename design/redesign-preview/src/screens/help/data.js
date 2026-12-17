import { Ban, Banknote, Clock, Frown, HelpCircle, PackageMinus, Repeat, Shuffle, Unplug } from 'lucide-react';
import { prod, who } from '../../data/shop.js';

/** What can be wrong. `want` is the answer most people need for it. */
export const KINDS = [
  { id: 'missing', label: 'Missing item', icon: PackageMinus, want: 'send', say: 'One item was not in the box' },
  { id: 'broken', label: 'Broken', icon: Unplug, want: 'swap', say: 'It came broken' },
  { id: 'wrong', label: 'Wrong item', icon: Shuffle, want: 'swap', say: 'We sent something else' },
  { id: 'exchange', label: 'Exchange', icon: Repeat, want: 'swap', say: 'Another size or colour, please' },
  { id: 'refund', label: 'Money back', icon: Banknote, want: 'money', say: 'They want the money back' },
  { id: 'late', label: 'Late', icon: Clock, want: 'tell', say: 'The parcel takes too long' },
  { id: 'angry', label: 'Complaint', icon: Frown, want: 'tell', say: 'Not happy with us or the courier' },
  { id: 'other', label: 'Something else', icon: HelpCircle, want: 'tell', say: 'Write what happened' },
];
export const kind = (id) => KINDS.find((k) => k.id === id) || KINDS[7];
export const WANT = { send: 'Send the missing item', swap: 'New one out, old one back', money: 'Give the money back', tell: 'Answer them' };
export const ENDS = [
  { id: 'sent', label: 'Sent the missing item' }, { id: 'swap', label: 'Swapped for a new one' }, { id: 'money', label: 'Gave the money back' }, { id: 'told', label: 'Answered, nothing to send' }, { id: 'no', label: 'Said no, with a reason', icon: Ban },
];
const old = (id, name, city, area, items, courier) => ({ id, name, city, area, street: who(name).street, items, courier, mode: 'cod', lane: 'done', scan: 'Delivered', phone: who(name).phone, shop: 'lane', age: '', total: items.reduce((a, [p, n]) => a + prod(p).price * n, 250) });
/** Orders older than the board shows. */
export const OLD = [
  old('61402', 'Samreen I.', 'FSD', 'Madina Town', [['mug', 2]], 'trax'), old('61355', 'Waleed K.', 'GRW', 'Satellite Town', [['throw', 1]], 'leopards'),
  old('61366', 'Hafsa J.', 'KHI', 'PECHS Block 2', [['mug', 4]], 'trax'), old('61420', 'Noreen B.', 'PEW', 'Hayatabad Phase 3', [['kurta', 1]], 'tcs'), old('61433', 'Danish P.', 'KHI', 'North Nazimabad', [['cushion', 4]], 'postex'),
];
export const orderOf = (s, id) => (id ? s.orders.find((o) => o.id === id) || OLD.find((o) => o.id === id) : null);

export const TICKETS = [
  { id: '318', kind: 'missing', o: '61479', name: 'Mariam T.', city: 'LHE', said: 'Soap ke 2 set mangwaye thay, box me sirf aik nikla', item: 'soap', photo: ['soap'], at: 'Yesterday 10:40', left: -2, who: 'Sana', by: 'AI', st: 'open', high: true, ch: 'wa',
    promised: 'Sana wrote “We check and answer today” yesterday at 11:05.',
    log: [['Sana wrote “We check and answer today”', 'Yesterday 11:05'], ['Photo from Mariam', 'Yesterday 10:42'], ['AI opened the ticket from the chat', 'Yesterday 10:40']] },
  { id: '317', kind: 'wrong', o: '61471', name: 'Babar K.', city: 'RWP', said: '4 to 5 years ka size bola tha, 6 to 7 aa gaya hai', item: 'pyjama', photo: ['pyjama'], at: 'Today 08:20', left: 5, who: null, by: 'AI', st: 'open', ch: 'wa', log: [['Photo from Babar', 'Today 08:21'], ['AI opened the ticket from the chat', 'Today 08:20']] },
  { id: '316', kind: 'late', o: '61577', name: 'Saima V.', city: 'BHV', said: '3 din se Bahawalpur me ruka hua hai, kab milega?', at: 'Today 09:55', left: 9, who: 'Bilal', by: 'Sana', st: 'doing', ch: 'wa', promised: 'Bilal told her it comes today before 18:00.', log: [['Bilal called PostEx: it goes out today', 'Today 10:30'], ['Given to Bilal', 'Today 10:02'], ['Sana opened the ticket', 'Today 09:55']] },
  { id: '312', kind: 'refund', o: '61355', name: 'Waleed K.', city: 'GRW', said: 'Throw wapas bhej diya hai, paise kab milen ge?', item: 'throw', at: 'Monday 16:10', left: 12, who: 'Hina', by: 'Nida', st: 'doing', back: 3850, ch: 'wa', promised: 'Nida promised the money one day after the throw is back. It came back today at 10:20.', log: [['The throw is back on shelf B4', 'Today 10:20'], ['Nida agreed to give the money back', 'Monday 16:40'], ['Nida opened the ticket', 'Monday 16:10']] },
  { id: '315', kind: 'angry', o: '61533', name: 'Kashif U.', city: 'SKZ', said: 'Rider ne call hi nahi ki aur likh diya darwaza band tha', at: 'Today 11:15', left: 20, who: 'Nida', by: 'Nida', st: 'open', ch: 'ig', log: [['Nida opened the ticket', 'Today 11:15']] },
  { id: '314', kind: 'broken', o: '61402', name: 'Samreen I.', city: 'FSD', said: 'Mug ka handle toota hua hai', item: 'mug', at: 'Yesterday 17:05', left: 22, who: 'Hamza', by: 'Hamza', st: 'wait', ch: 'wa', promised: 'Hamza asked for a photo yesterday at 17:10. No answer yet.', log: [['Hamza asked for a photo', 'Yesterday 17:10'], ['Hamza opened the ticket', 'Yesterday 17:05']] },
  { id: '311', kind: 'exchange', o: '61420', name: 'Noreen B.', city: 'PEW', said: 'Kurta thora tight hai, L mil sakta hai?', item: 'kurta', at: 'Friday 12:30', left: 0, who: 'Sana', by: 'Sana', st: 'done', end: 'swap', took: '3 h', ch: 'wa', log: [['Ended: swapped for a new one', 'Friday 15:40'], ['Sana opened the ticket', 'Friday 12:30']] },
  { id: '309', kind: 'missing', o: '61433', name: 'Danish P.', city: 'KHI', said: 'Aik cushion kam hai', item: 'cushion', at: 'Thursday 10:10', left: 0, who: 'Nida', by: 'AI', st: 'done', end: 'sent', took: '1 h', ch: 'wa', log: [['Ended: sent the missing item', 'Thursday 11:12'], ['AI opened the ticket from the chat', 'Thursday 10:10']] },
];
export const tix = (s) => s.tickets || TICKETS;
export const patchTix = (store, id, x) => store.set((s) => ({ tickets: tix(s).map((t) => (t.id === id ? { ...t, ...x } : t)) }));
export const isOpen = (t) => t.st !== 'done' && t.st !== 'no';
export const leftText = (t) => (t.st === 'done' ? `Done in ${t.took || '1 h'}` : t.st === 'no' ? 'Said no' : t.st === 'wait' ? 'Waits for them' : t.left < 0 ? `${-t.left} h late` : `${t.left} h left`);

/* out = new parcel, 0 to 100 on its way. back = the old item, or null */
export const REPS = [
  { id: '61366-R1', o: '61366', name: 'Hafsa J.', city: 'KHI', kind: 'swap', give: [['mug', 1]], take: [['mug', 1]], courier: 'tcs', track: '779014459310', out: 100, outSay: 'Delivered 12 days ago', back: 0, backSay: 'The rider never picked it up', late: 12 },
  { id: '61420-R1', o: '61420', name: 'Noreen B.', city: 'PEW', kind: 'swap', give: [['kurta', 1]], take: [['kurta', 1]], courier: 'tcs', track: '779014462051', out: 100, outSay: 'Delivered today 11:10', back: 12, backSay: 'Picked up, with TCS in Peshawar' },
  { id: '61381-R1', o: '61381', name: 'Adnan Q.', city: 'ISB', kind: 'swap', give: [['lamp', 1]], take: [['lamp', 1]], courier: 'leopards', track: 'LE7740216990', out: 62, outSay: 'Arrived in Islamabad', back: 0, backSay: 'The rider takes it at the door' },
  { id: '61433-R1', o: '61433', name: 'Danish P.', city: 'KHI', kind: 'send', give: [['cushion', 1]], take: null, courier: 'tcs', track: '779014462210', out: 74, outSay: 'Out for delivery in Karachi' },
  { id: '61340-R1', o: '61340', name: 'Rehma D.', city: 'LHE', kind: 'swap', give: [['shawl', 1]], take: [['shawl', 1]], courier: 'leopards', track: 'LE7740216004', out: 100, outSay: 'Delivered 9 December', back: 100, backSay: 'Back on shelf A3, Monday', done: true },
];
export const reps = (s) => s.reps || REPS;

/* step = where they stopped, sent = reminders out of 3, next = when the next one goes */
export const CARTS = [
  { id: 'zoha', name: 'Zoha A.', city: 'LHE', items: [['throw', 1], ['mug', 1]], ago: '20 min', hot: true, step: 'Stopped at delivery cost', sent: 1, next: 'Next one at 18:20', read: true },
  { id: 'bilaly', name: 'Bilal Y.', city: 'ISB', items: [['blocks', 1]], ago: '1 h', hot: true, step: 'Stopped at the address', sent: 1, next: 'Next one at 17:30', read: true },
  { id: 'aleena', name: 'Aleena F.', city: 'KHI', items: [['lamp', 1]], ago: '3 h', step: 'Stopped at payment', sent: 1, next: 'Next one at 19:00', read: true },
  { id: 'junaid', name: 'Junaid S.', city: 'FSD', items: [['shawl', 1], ['cushion', 2]], ago: '5 h', step: 'Stopped at delivery cost', sent: 2, next: 'Last one tomorrow 10:00', read: true },
  { id: 'mahira', name: 'Mahira C.', city: 'KHI', items: [['kurta', 2]], ago: '6 h', step: 'Stopped at the address', sent: 2, next: 'Last one tomorrow 10:00' },
  { id: 'taha', name: 'Taha M.', city: 'LHE', items: [['wallet', 1]], ago: 'Yesterday', step: 'Stopped at payment', sent: 2, next: 'Last one at 18:00' },
  { id: 'iqra', name: 'Iqra N.', city: 'MUX', items: [['soap', 3]], ago: 'Yesterday', step: 'Stopped at delivery cost', sent: 3, next: 'All 3 sent, no answer', read: true },
  { id: 'furqan', name: 'Furqan L.', city: 'RWP', items: [['mug', 4]], ago: 'Yesterday', step: 'Stopped at payment', sent: 0, stop: true, next: 'Said STOP, gets no reminders' },
];
export const cartSum = (c) => c.items.reduce((a, [p, n]) => a + prod(p).price * n, 0);
