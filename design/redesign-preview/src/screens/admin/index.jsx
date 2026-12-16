import './admin.css';
import { Audit } from './audit.jsx';
import { Clients } from './shops.jsx';
import { Client } from './shop.jsx';
import { Billing, Plans, Requests } from './money.jsx';
import { Commerce, Usage } from './use.jsx';
import { Customers } from './buyers.jsx';
import { Agencies, Agency, Defaults } from './agencies.jsx';
import { Ai, VideoCosts } from './ai.jsx';
import { Sales } from './sales.jsx';
import { OurPosts } from './posts.jsx';
import { AdminHome, AdminLogin } from './home.jsx';

const E = (id, title, C, route, was, now, x) => ({ id, place: 'admin', group: 'admin', section: id, title, C, frame: 'admin', route, was, now, ...x });
export default [
  E('admin', 'Control room', AdminHome, ['/super-admin/dashboard'], 'Eight tiles with totals. What went wrong today stood below them.', 'First the shop that gets no messages, then what happens if you do nothing, with the hour it happens.'),
  E('admin-clients', 'Shops', Clients, ['/super-admin/clients'], 'A table with names and dates. You could not see which shop was in trouble.', 'Every shop has a pulse, one bar a day, and one sentence about how it is. Trouble stands on top.'),
  E('admin-client', 'One shop', Client, ['/super-admin/clients/[id]'], 'Twenty boxes under each other, the switch you needed was at the bottom.', 'Like a visit at the doctor: is it well, what is wrong, what can I do. The rest is sorted in six tabs.', { demo: { id: 'noor' }, section: 'admin-clients' }),
  E('admin-billing', 'Bills', Billing, ['/super-admin/billing', '/super-admin/billing/invoice/[id]/print'], 'A table of numbers, late ones mixed with paid ones.', 'A line of days with today in the middle: above it is late, below it comes next. Each bill opens as real paper.'),
  E('admin-plans', 'Plans', Plans, ['/super-admin/plans'], 'Twenty boxes to fill for each plan.', 'The plans stand the way a shop sees them, with the faces of the shops that have them.'),
  E('admin-requests', 'Plan changes', Requests, ['/super-admin/plan-requests'], 'A name, a plan and two buttons.', 'You see why they ask: 19 of 20 people now, 19 of 60 after. Yes or no in one tap.'),
  E('admin-usage', 'Use', Usage, ['/super-admin/usage'], 'A wide table with twelve number columns.', 'One line per shop. The further right a letter stands, the fuller it is.'),
  E('admin-commerce', 'Orders of all shops', Commerce, ['/super-admin/commerce'], 'Totals without a story.', 'The way of an order in bars, and each courier from its worst shop to its best.'),
  E('admin-customers', 'Buyers', Customers, ['/super-admin/customers'], 'A list of people, page after page.', 'Type a number and see what one person did in every shop.'),
  E('admin-agencies', 'Agencies', Agencies, ['/super-admin/agencies'], 'A table with codes and percents.', 'First who wants to join, in their own words. Then what you owe the others.'),
  E('admin-agency', 'One agency', Agency, ['/super-admin/agencies/[id]'], 'Four tables under each other.', 'Tick the bills, the button says what you pay.', { demo: { id: 'north' }, section: 'admin-agencies' }),
  E('admin-sales', 'New shops', Sales, ['/super-admin/sales'], 'A table of drafts with a tick in front of each.', 'One letter lies on the table. You read it, send it or leave it out, the next one comes up.'),
  E('admin-creative', 'Our own posts', OurPosts, ['/super-admin/creative', '/super-admin/creative/callback'], 'Text boxes for five channels under each other.', 'You see the post the way people will see it, one channel at a time, then say yes.'),
  E('admin-ai', 'AI', Ai, ['/super-admin/ai'], 'Seven tabs full of names of models.', 'A board with plugs: every job has one wire to one model, with what it costs.'),
  E('admin-lab', 'Video costs', VideoCosts, ['/super-admin/growth-lab'], 'Prices in millionths of a dollar.', 'What three shops made this month, in rupees, and one switch per kind.'),
  E('admin-audit', 'History', Audit, ['/super-admin/audit'], 'Codes, numbers and a column of raw data.', 'Sentences: Mina called Tiny Steps about the late bill. Tap one for the details.'),
  E('admin-settings', 'Defaults', Defaults, ['/super-admin/settings'], 'Short names of settings without a word about what they do.', 'Each rule starts with what happens: a bill is not paid, a plan is used up.'),
  E('admin-login', 'Sign in', AdminLogin, ['/super-admin/login'], 'A form like any other.', 'Dark and strict: two steps, and it says that everything is written down.'),
];
