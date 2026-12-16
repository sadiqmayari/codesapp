import './team.css';
import { PersonDay } from './day.jsx';
import { AttendanceGrid, AttendanceSummary } from './month.jsx';
import { Payroll, Payslip } from './payroll.jsx';
import { Requests } from './requests.jsx';
import { TeamRules } from './rules.jsx';
import { TeamToday } from './today.jsx';

const everybody = ['agent', 'desk', 'dispatch', 'packer', 'finance', 'content'];
const E = (id, title, C, x) => ({ id, place: 'team', section: 'team-today', tab: 'team', title, C, roles: ['hr', 'owner'], ...x });
export default [
  E('team-today', 'Team today', TeamToday, { route: ['/team-chat?view=attendance&tab=today'],
    was: 'Five lanes of cards. On a phone the people who are missing come last, four screens down.',
    now: 'One sentence says who is missing. Under it the whole day is one picture, and a sick note is answered right there.' }),
  E('person-day', 'One day of a person', PersonDay, { demo: { id: 'nida', d: 16 }, roles: ['hr', 'owner', ...everybody], route: ['/team-chat?view=attendance&tab=today'],
    was: 'A small pop-up with a status list and two time fields.',
    now: 'When, where and what is odd, in words. Step through the days with your thumb.' }),
  E('attendance-grid', 'The month', AttendanceGrid, { route: ['/team-chat?view=attendance&tab=grid'],
    was: 'A table with 30 columns inside three boxes that all scroll.',
    now: 'Fifteen people and 31 days on one phone screen. Late days stand out by shape, a tap opens the calendar of that person.' }),
  E('attendance-summary', 'Month in numbers', AttendanceSummary, { route: ['/team-chat?view=attendance&tab=summary'],
    was: 'Eleven columns. On a phone you see three.',
    now: 'It says who needs a talk and why. Hours are a bar against the plan.' }),
  E('requests', 'Requests', Requests, { section: 'requests', tab: 'requests', roles: ['hr', 'owner', ...everybody], route: ['/team-chat?view=attendance&tab=requests'],
    was: 'A list of names and dates. To answer you open the calendar, the leave balance and the day in three other places.',
    now: 'Each one is a question with what you need to answer it: days left, who covers, what the day looked like.' }),
  E('payroll', 'Payroll', Payroll, { section: 'payroll', route: ['/team-chat?view=attendance&tab=payroll'],
    was: 'A table with ten columns. You check every row because nothing says which one is odd.',
    now: 'One sum, why it changed, and only the people who need a look. Then one button.' }),
  E('payslip', 'Payslip', Payslip, { section: 'payroll', demo: { id: 'sana' }, roles: ['agent', ...everybody.slice(1), 'hr', 'owner'], route: ['/team-chat?view=attendance&tab=payroll'],
    was: 'A pop-up only the admin opens. People ask HR for their own numbers.',
    now: 'A paper everybody has on the phone: earned, taken off, paid.' }),
  E('team-rules', 'Attendance rules', TeamRules, { route: ['/team-chat?view=attendance&tab=settings'],
    was: 'Forty fields in seven boxes. You have to know what a field does before you can change it.',
    now: 'The rules read like sentences. Tap a value to change it, the picture follows.' }),
];
