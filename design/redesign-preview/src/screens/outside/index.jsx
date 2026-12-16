import './outside.css';
import { Landing } from './landing.jsx';
import { Forgot, Login, PartnerLogin, Register, Reset, Verify } from './auth.jsx';
import { Track, TrackOrder } from './track.jsx';
import { LegalPage } from './legal.jsx';
import { PartnerApply, PrApply } from './apply.jsx';
import { Partner, PartnerClient, PartnerMoney, PartnerTeam } from './partner.jsx';

const P = (id, title, C, x) => ({ id, place: 'outside', group: 'public', frame: 'public', title, C, ...x });

export default [
  P('landing', 'Website', Landing, { route: ['/'],
    was: 'Seven lists of features under a headline. The product itself is hard to find.',
    now: 'One order travels from a WhatsApp message to the bank while you scroll.' }),
  P('track-order', 'The shop’s parcel page', TrackOrder, { route: ['/track/[slug]/[orderId]'], demo: { id: '61598' },
    was: 'A list of status boxes. The day and the cash to have ready are easy to miss.',
    now: 'The day first, then the cash, down to which notes to have ready. Changing the day is one message to the shop.' }),
  P('track', 'Track any parcel', Track, { route: ['/track'], demo: { tn: '779014461907' },
    was: 'A small form, advertisements above the answer, courier words like “In transit”.',
    now: 'One big box. The answer is a sentence, and each word is explained beside it.' }),
  P('login', 'Sign in', Login, { route: ['/login'],
    was: 'A wrong password, a closed shop and a wait for approval all look like the same red line.',
    now: 'Each reason has its own page that says when you can get in, or what to do now.' }),
  P('register', 'Create your shop', Register, { route: ['/register'],
    was: 'Seven things to fill in, and no word about the wait after it.',
    now: 'Four fields. The button says what is missing, and the next steps are on the page.' }),
  P('forgot', 'Forgot password', Forgot, { route: ['/forgot-password'],
    was: 'One grey line after sending.', now: 'It shows the email to look for, and how to send it again.' }),
  P('reset', 'New password', Reset, { route: ['/reset-password'],
    was: 'The same password typed twice, blind.', now: 'Typed once, with an eye to check it. An old link leads to a new one.' }),
  P('verify', 'Confirm your email', Verify, { route: ['/verify-email'],
    was: 'A green tick, then silence until we write.', now: 'What is done, what we do now, and what to have ready.' }),
  P('pr-apply', 'Creator form', PrApply, { route: ['/pr-apply/[token]', '/pr-apply/s/[tenant]/[campaign]'],
    was: 'More than twenty boxes on one long page, with the address near the top.',
    now: 'What you get comes first, then five short steps. You pick products by picture, the address comes late.' }),
  P('privacy', 'Privacy', LegalPage, { route: ['/privacy'], props: { page: 'privacy' },
    was: 'One long text.', now: 'Each part starts with one plain sentence. A list takes you to the part you want.' }),
  P('terms', 'Terms', LegalPage, { route: ['/terms'], props: { page: 'terms' },
    was: 'One long text.', now: 'The same rules, with a short sentence before each part.' }),
  P('data-deletion', 'Delete my data', LegalPage, { route: ['/data-deletion'], props: { page: 'data-deletion' },
    was: 'You had to write the email yourself.', now: 'It writes the email with you, and shows what happens by which day.' }),
  P('partner-login', 'Agency sign in', PartnerLogin, { group: 'partner', frame: 'partner', route: ['/partner/login'],
    was: 'Looks like the shop sign in, so people mix them up.', now: 'It says who it is for, and has a way to the other one.' }),
  P('partner-apply', 'Apply as an agency', PartnerApply, { group: 'partner', frame: 'partner', route: ['/partner/apply'],
    was: 'Nine boxes before you know what the deal is.', now: 'How it works in four lines, then five fields.' }),
  P('partner', 'Agency: shops', Partner, { group: 'partner', frame: 'partner', route: ['/partner'],
    was: 'A table of plans and limits. A client without WhatsApp looks like all the others.', now: 'Who needs you comes first, with the reason and the next step.' }),
  P('partner-client', 'Agency: one shop', PartnerClient, { group: 'partner', frame: 'partner', route: ['/partner/clients/[id]'], demo: { id: 'kettle' },
    was: 'Numbers without a verdict.', now: 'One sentence about the shop, then orders, connections, plan and bills.' }),
  P('partner-money', 'Agency: earnings', PartnerMoney, { group: 'partner', frame: 'partner', route: ['/partner/commissions'],
    was: 'A long table of commissions.', now: 'What you are owed in one number, then month by month and shop by shop.' }),
  P('partner-team', 'Agency: people', PartnerTeam, { group: 'partner', frame: 'partner', route: ['/partner/team'],
    was: 'A table and a hidden password box.', now: 'Add a person in two fields and copy their sign in once.' }),
];
