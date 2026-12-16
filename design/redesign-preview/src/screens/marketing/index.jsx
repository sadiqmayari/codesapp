import './marketing.css';
import { Broadcast, BroadcastNew, Broadcasts, TemplateEdit, Templates } from './write.jsx';
import { Content, ContentCalendar, ContentItem, PostNew, Posts } from './content.jsx';
import { Pr, PrCampaigns, PrOrders, PrPerson } from './pr.jsx';
import { MessageReport } from './report.jsx';

const E = (id, section, title, C, x) => ({ id, place: 'marketing', section, tab: 'menu', title, C, roles: ['owner'], ...x });
const who = ['content', 'owner'];
export default [
  E('broadcasts', 'broadcasts', 'Broadcasts', Broadcasts, { roles: ['owner', 'agent'], route: ['/broadcasts'], was: 'A list where every message shows six numbers and up to six small buttons.', now: 'What your messages brought in, what goes out next, and one line per message that says if it was worth it.' }),
  E('broadcast-new', 'broadcasts', 'New broadcast', BroadcastNew, { demo: { seg: 'vip' }, bar: false, route: ['/broadcasts/new'], was: 'A four-step form as wide as a laptop. The preview sits under the fields on a phone.', now: 'One question per page: who, what, the blanks, when. The button counts the people, the last page says what it costs.' }),
  E('broadcast', 'broadcasts', 'One broadcast', Broadcast, { demo: { id: 'b1' }, route: ['/broadcasts'], was: 'A pop-up with five numbers.', now: 'A story from sent to ordered, why some did not get it, and who answered and still waits.' }),
  E('templates', 'templates', 'Messages Meta approved', Templates, { roles: ['owner', 'agent'], route: ['/templates'], was: 'A table of names like order_confirm_v3.', now: 'The messages as customers see them. A refused one comes first, with the reason and the fix.' }),
  E('template-edit', 'templates', 'Write a message', TemplateEdit, { bar: false, route: ['/templates'], was: 'A wide form with {{1}} and {{2}}, the preview far below.', now: 'The preview stays on top while you write. Blanks have names. It warns you before Meta refuses.' }),
  E('content', 'content', 'Content', Content, { tab: 'content', roles: who, route: ['/content'], was: 'Four tiles, eight filters and folded lists before the first picture.', now: 'The path a picture takes: idea, shoot, check, ready, out. You land where something waits for you.' }),
  E('content-item', 'content', 'One picture or video', ContentItem, { tab: 'content', roles: who, demo: { id: 'k1' }, bar: false, route: ['/content/[id]'], was: 'Picture and example fill two screens, the Approve button comes after a third.', now: 'The video fills the screen, the example sits in its corner, Approve is under your thumb. Then the next one comes.' }),
  E('content-calendar', 'content', 'Content calendar', ContentCalendar, { tab: 'content', roles: who, route: ['/content/calendar'], was: 'A month grid where titles are cut to two letters.', now: 'Dots for the month, a list for the days. Days with nothing planned are named.' }),
  E('posts', 'posts', 'Posts', Posts, { roles: who, route: ['/content/posts'], was: 'A list of lines with small buttons that wrap.', now: 'What failed and how to fix it, what goes out next, and how the others did, with their pictures.' }),
  E('post-new', 'posts', 'New post', PostNew, { roles: who, bar: false, demo: { id: 'p2' }, route: ['/content/posts'], was: 'A wide pop-up with the preview below the form.', now: 'The post itself is the form. You see it as Instagram and as Facebook while you write.' }),
  E('pr', 'pr', 'Creators', Pr, { roles: who, route: ['/pr'], was: 'Four tabs. The people who ask are cards with the reason folded away and tiny yes and no marks.', now: 'Who asks, what they want, what it costs you, yes or no. Then who still owes you a video.' }),
  E('pr-person', 'pr', 'One creator', PrPerson, { roles: who, demo: { id: 'huma' }, route: ['/pr'], was: 'A pop-up with a form and a list of links.', now: 'What they got, what they promised, empty frames for the videos that are missing, and one button to ask.' }),
  E('pr-orders', 'pr', 'Parcels to creators', PrOrders, { roles: who, route: ['/pr'], was: 'A table that scrolls sideways.', now: 'The same slips as your orders, with your cost, and the videos under the tear line.' }),
  E('pr-campaigns', 'pr', 'Campaigns and forms', PrCampaigns, { roles: who, route: ['/pr'], was: 'A list with a small copy icon.', now: 'One card per idea: the link, how many asked, how many videos came.' }),
  E('message-report', 'broadcasts', 'Chats and messages', MessageReport, { route: ['/analytics'], was: 'Ten tiles before the first chart, and a heat map that shows its numbers only to a mouse.', now: 'How fast you answer and when you are slow, when people write, and what Meta charges.' }),
];
