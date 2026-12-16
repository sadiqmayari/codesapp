import './people.css';
import './contacts.css';
import { Call, Calls } from './calls.jsx';
import { Comments } from './comments.jsx';
import { TeamChat, TeamThread } from './team.jsx';
import { Contacts } from './contacts.jsx';
import { SegmentEdit, Segments } from './groups.jsx';
import { ChatNew, Duplicates, ImportContacts } from './clean.jsx';

const all = ['owner', 'agent', 'desk', 'dispatch', 'packer', 'finance', 'hr', 'content'];
const sell = ['agent', 'owner'];
const E = (id, title, C, x) => ({ id, place: 'chats', section: id, tab: 'chats', title, roles: sell, C, ...x });
export default [
  E('calls', 'Calls', Calls, { headTitle: 'Calls', roles: ['agent', 'owner', 'desk'], route: ['/inbox'],
    was: 'A second tab inside the chat list: arrows in two colours, and nobody knew whether a missed call was answered later.',
    now: 'The call nobody returned stands on top with its order. Every other call is one sentence.' }),
  E('call-in', 'Somebody calls', Call, { section: 'calls', roles: ['agent', 'owner', 'desk', 'dispatch'], bar: false, demo: { name: 'Imran S.', at: 'in' }, route: ['/inbox'], was: 'A small card with a number and two buttons.', now: 'You see who it is and what they ordered before you answer. No time now? Write instead.' }),
  E('call', 'A call', Call, { section: 'calls', roles: ['agent', 'owner', 'desk', 'dispatch'], bar: false, demo: { name: 'Shahid N.', o: '61701', at: 'talk' }, route: ['/inbox'],
    was: 'A small bar over the page with a name and a timer. You looked for the order yourself while the customer waited.',
    now: 'What you need to read out is on the screen while you talk. After it, one tap says what came out.' }),
  E('comments', 'Comments', Comments, { headTitle: 'Comments', route: ['/comments'],
    was: 'Four lines of explanation, then cards with three equal buttons. You answered without seeing the post.',
    now: 'Complaints and questions first, each beside the post it is on. The answer is already written in the dotted box.' }),
  E('teamchat', 'Team chat', TeamChat, { headTitle: 'Team chat', tab: 'teamchat', roles: all, route: ['/team-chat'],
    was: 'Attendance and chat shared one page, so a second row of tabs stood above every message.',
    now: 'The whole team first, then the people you wrote with. Who is here now is said in words.' }),
  E('team-thread', 'Team channel', TeamThread, { section: 'teamchat', tab: 'teamchat', roles: all, bar: false, demo: { id: 'all' }, route: ['/team-chat'],
    was: 'Replies only by a swipe you had to know. A shared order was a link.',
    now: 'Orders and chats are shared as what they are, and can be taken in one tap. You see who has read your message.' }),
  E('chat-new', 'Write to a number', ChatNew, { section: 'chats', roles: ['agent', 'owner', 'desk'], bar: false, demo: { n: 'Tahira J.' }, route: ['/inbox'],
    was: 'There was no way to start a chat from the chat list.',
    now: 'Paste a number and you see who it is. The message shows as they will get it, with the price on the button.' }),
  E('contacts', 'Contacts', Contacts, { headTitle: 'Contacts', roles: ['owner', 'agent'], route: ['/contacts'],
    was: 'Eleven filters before the first name, and seven columns that scroll sideways on a phone.',
    now: 'Groups worth writing to come first, each with the reason in one line. Then one search box and the people.' }),
  E('segments', 'Groups', Segments, { section: 'contacts', roles: ['owner', 'agent'], demo: { id: 'vip' }, route: ['/contacts'],
    was: 'A pop-up where each group had two buttons, an icon and two switches.',
    now: 'Opens with the group nobody has written to. Each one says why someone is in it and what they last got.' }),
  E('segment-edit', 'Make a group', SegmentEdit, { section: 'contacts', roles: ['owner', 'agent'], bar: false, route: ['/contacts'],
    was: 'A form with twenty fields, and no idea who would be in the group.',
    now: 'One sentence with words you tap to change. The number and five names follow at once.' }),
  E('duplicates', 'Saved twice', Duplicates, { section: 'contacts', roles: ['owner'], bar: false, route: ['/contacts/duplicates'],
    was: 'A wall of groups, and a merge button that did not say what is kept.',
    now: 'One pair at a time, side by side, with the result written out before you join them. Undo is there.' }),
  E('import-contacts', 'Bring in a list', ImportContacts, { section: 'contacts', roles: ['owner'], bar: false, demo: { file: true }, route: ['/contacts'],
    was: 'Four steps and a table that scrolls sideways to match the columns.',
    now: 'One page: how many are new, what each column becomes, and what happens to people you have already.' }),
];
