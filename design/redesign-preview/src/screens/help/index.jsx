import './help.css';
import { Ticket, TicketNew, TicketReport, Tickets } from './tickets.jsx';
import { Abandoned, ReplacementNew, Replacements } from './repair.jsx';

const E = (id, title, C, x) => ({ id, place: 'orders', section: 'tickets', tab: 'orders', title, C, ...x });
export default [
  E('tickets', 'Tickets', Tickets, { headTitle: 'Tickets', roles: ['owner', 'agent', 'desk'], route: ['/tickets'],
    was: 'A table with eight columns and five filters. You open a row to learn what the problem is.',
    now: 'The customer’s own words are the list. The latest one is on top, with hours left and the one thing to do.' }),
  E('ticket', 'One ticket', Ticket, { roles: ['owner', 'agent', 'desk'], bar: false, demo: { id: '318' }, route: ['/tickets'],
    was: 'A pop-up with a form on top, the chat in the middle and the parcel at the end.',
    now: 'What they said, the photo, what we promised and the parcel. The next step waits at your thumb.' }),
  E('ticket-new', 'New ticket', TicketNew, { roles: ['owner', 'agent', 'desk', 'dispatch'], bar: false, demo: { o: '61488' }, route: ['/tickets', '/inbox/[id]'],
    was: 'Type cards, order cards, issue, photos, person and priority, all asked at once.',
    now: 'Order, then one big word for what is wrong. Their last message and photo are filled in.' }),
  E('ticket-report', 'What goes wrong', TicketReport, { roles: ['owner'], route: ['/tickets?view=report'],
    was: 'Three tables of codes and counts.',
    now: 'One sentence says what to fix first, what it costs and which courier it came with.' }),
  E('replacements', 'Replacements', Replacements, { section: 'replacements', headTitle: 'Replacements', roles: ['owner', 'desk', 'dispatch'], route: ['/orders/fulfillment?view=replacements'],
    was: 'A list of parcels that did not say if the old item ever came back.',
    now: 'Two roads on one slip: the new item going out and the old one coming home. Red when it is missing.' }),
  E('replacement-new', 'Send a replacement', ReplacementNew, { section: 'replacements', roles: ['owner', 'agent', 'desk', 'dispatch'], bar: false, demo: { t: '317', kind: 'swap' }, route: ['/tickets'],
    was: 'A long form with two product searches, a courier grid and four cash options.',
    now: 'What goes out, what comes back, what to collect. The button repeats all three before you book.' }),
  E('abandoned', 'Left their cart', Abandoned, { section: 'abandoned', headTitle: 'Carts', roles: ['owner', 'agent'], route: ['/orders/abandoned'],
    was: 'Eight number tiles, then a wide table with message columns.',
    now: 'People who left in the last hour come first with a Call button. The rest show which reminder goes next.' }),
];
