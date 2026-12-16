import './ads.css';
import { AdsConnect, AdsHistory, Campaign, CampaignNew, Campaigns, Creatives } from './manage.jsx';
import { AdCustomers, Ads, AdsChannels, AskAds, Attribution, Forecast, YouTube } from './read.jsx';

const E = (id, title, C, x) => ({ id, place: 'marketing', section: 'ads', tab: 'menu', title, C, roles: ['owner'], ...x });
export default [
  E('ads', 'Ads', Ads, { route: ['/growth', '/ad-report'], was: 'Ten tabs and eleven tiles before the first answer.', now: 'One number against one line: do you earn? Then the two things worth doing, each with a button.' }),
  E('ads-channels', 'Channels', AdsChannels, { route: ['/growth/channels'], was: 'A table with twelve columns.', now: 'What each place takes from your money and what it brings, as two bars you can compare.' }),
  E('campaigns', 'All ads', Campaigns, { route: ['/growth/campaigns'], was: 'A table 960 pixels wide, on a 390 pixel phone.', now: 'One card per ad with its switch and its money. Changes wait in a bar until you publish them together.' }),
  E('campaign', 'One ad', Campaign, { demo: { id: 'c3' }, route: ['/growth/campaigns'], was: 'A side panel with every field Meta has.', now: 'What it earned or cost you, and a slider that says what more or less money would do.' }),
  E('campaign-new', 'New ad', CampaignNew, { bar: false, route: ['/growth/campaigns/new'], was: 'Three levels in a tree, made for people who do this for a living.', now: 'Four questions. Cities where parcels come back are left out, and nothing is spent until you switch it on.' }),
  E('creatives', 'Pictures and videos', Creatives, { route: ['/growth/creatives'], was: 'Cards with six figures each.', now: 'A wall, best first, with the line cutting through it.' }),
  E('attribution', 'Where orders come from', Attribution, { route: ['/growth/attribution'], was: 'Six models with names like "position 40/20/40".', now: 'One real order told as a story, and who gets the credit for it.' }),
  E('ad-customers', 'Who buys', AdCustomers, { route: ['/growth/customers'], was: 'A cohort grid nobody explains.', now: 'What a new customer costs and what he brings, in one sentence.' }),
  E('forecast', 'Forecast', Forecast, { route: ['/growth/forecast'], was: 'Percentiles and curves.', now: 'Where December ends, and a slider for the money you put in.' }),
  E('youtube', 'YouTube', YouTube, { route: ['/growth/youtube'], was: 'Views, watch time and eight more tiles.', now: 'Which video sells, and which one should become an ad.' }),
  E('ads-history', 'What changed', AdsHistory, { route: ['/growth/activity'], was: 'A log with before and after values.', now: 'Who did what and what came of it, with Undo.' }),
  E('ads-connect', 'Ad accounts', AdsConnect, { route: ['/growth/connections', '/growth/connections/google', '/growth/connections/tiktok'], was: 'Token fields and account numbers.', now: 'Works, or does not, and the one button that repairs it.' }),
  E('ask-ads', 'Ask a question', AskAds, { route: ['/growth'], was: 'Hidden behind a shortcut on the keyboard.', now: 'Ask like you would ask a colleague. The answer shows where it looked.' }),
];
