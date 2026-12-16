import { ChatPage, Chats } from './chats.jsx';
import { CustomerPage, NewOrder } from './customer.jsx';

const roles = ['agent', 'owner', 'desk'];
const E = (id, title, C, x) => ({ id, place: 'chats', section: 'chats', tab: 'chats', title, roles, C, ...x });
export default [
  E('chats', 'Chats', Chats, { headTitle: 'Chats', roles: ['owner', 'agent'], route: ['/inbox'], was: 'Two filter rows, small rows, actions hidden behind a menu you must know about.', now: 'Opens on the people who wait, longest first. Each row shows how long they wait and where their order is.' }),
  E('chat', 'Chat', ChatPage, { bar: false, demo: { id: 'ayesha' }, route: ['/inbox/[id]'], was: 'Header with nine icons that fold into a menu, the order hidden behind a chip.', now: 'The order strip with its next step stays under the name. The AI answer waits in a dotted box: send it, change it or hide it.' }),
  E('chat-closed', 'Chat after 24 hours', ChatPage, { bar: false, demo: { id: 'talha' }, route: ['/inbox/[id]'], now: 'Says in one line why you cannot type, and gives the one way to open the chat again.' }),
  E('customer', 'Customer', CustomerPage, { demo: { id: 'ayesha' }, route: ['/contacts/[id]'], was: 'A contact page and a separate chat panel with different content.', now: 'One customer page everywhere: orders, what they kept, what came back, notes and photos.' }),
  E('new-order', 'New order', NewOrder, { bar: false, demo: { chat: 'hania' }, route: ['/inbox/[id]'], was: 'A long pop-up with seven sections and the total in the middle.', now: 'Filled in from the chat. The button always says what the rider will collect.' }),
];
