import './perf.css';
import { Performance } from './board.jsx';
import { ContestNew, Contests } from './contests.jsx';
import { Commissions } from './money.jsx';
import { People, Person } from './people.jsx';
import { MyPerformance, PersonProfile } from './person.jsx';
import { CommissionPlan } from './plan.jsx';
import { Role, Roles, SeeAs } from './roles.jsx';

const E = (id, title, C, x) => ({ id, place: 'team', section: 'performance', tab: 'menu', title, C, roles: ['owner', 'hr'], ...x });
const set = { section: 'people', roles: ['owner'] };
export default [
  E('performance', 'Performance', Performance, { roles: ['owner', 'hr', 'agent'], route: ['/performance', '/leaderboard', '/orders/agents'],
    was: 'A table 1,100 px wide with eleven columns. On a phone you see two.',
    now: 'A race. The space between two names is the distance between them.' }),
  E('my-performance', 'My results', MyPerformance, { roles: ['agent', 'packer'], route: ['/performance?tab=mine'],
    was: 'Level, points and streaks first. What you earn is further down.',
    now: 'What you earned, what is missing to your target, and why parcels came back.' }),
  E('person-profile', 'Results of a person', PersonProfile, { roles: ['owner', 'hr', 'agent'], demo: { id: 'hamza' }, route: ['/performance/agent/[id]', '/orders/agent'],
    was: 'Twelve tiles. You have to find the odd one yourself.',
    now: 'Made for a talk: the month as a line, the one city that goes wrong, your note.' }),
  E('contests', 'Contests', Contests, { roles: ['owner', 'hr', 'agent', 'packer'], route: ['/performance?tab=contests'],
    was: 'Cards with bars and small grey text.', now: 'Place, gap, prize, days left. Targets say how many a day are needed.' }),
  E('contest-new', 'New contest', ContestNew, { bar: false, route: ['/performance?tab=contests'],
    was: 'One long form with ten fields.', now: 'Three questions. Before you start it shows who would have won last week.' }),
  E('commissions', 'Commissions', Commissions, { section: 'commissions', roles: ['owner', 'hr', 'agent'], route: ['/team-chat?view=attendance&tab=commissions'],
    was: 'Plans as cards full of settings, earnings in another table.', now: 'One sum, who gets how much from what, and the rules as sentences.' }),
  E('commission-plan', 'Commission rule', CommissionPlan, { section: 'commissions', bar: false, demo: { id: 'sales' }, route: ['/team-chat?view=attendance&tab=commissions'],
    was: 'A form with 18 fields.', now: 'One sentence, for a person or the whole store. Tap a word, see at once what November would have cost.' }),
  E('people', 'People', People, { section: 'people', route: ['/settings/team'],
    was: 'A list with small icons for edit, reset and delete.', now: 'Who works here, who is in, and who has more rights than the job needs.' }),
  E('person', 'One person', Person, { section: 'people', bar: false, demo: { id: 'nida' }, route: ['/settings/team'],
    was: 'A long side panel where the role is one of thirty fields.', now: 'Name, phone, role. The rest is filled in from the role and can be changed.' }),
  E('roles', 'Roles', Roles, { ...set, section: 'roles', route: ['/settings/roles'],
    was: 'Cards with lists of technical rights.', now: 'Every job in one sentence, and questions when a role does not fit a person.' }),
  E('role', 'One role', Role, { ...set, section: 'roles', demo: { id: 'sales' }, route: ['/settings/roles'],
    was: 'A grid of switches.', now: 'May do, may not do, who has it.' }),
  E('see-as', 'See the app as', SeeAs, { ...set, section: 'roles', route: ['/settings/roles'],
    was: 'A list of menu names.', now: 'The phone of that person, with the numbers of right now.' }),
];
