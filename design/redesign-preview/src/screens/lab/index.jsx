import './lab.css';
import { Brand, Creative, Memory, Rival, Rivals, Studio } from './make.jsx';
import { Approvals, Lab, LabSettings } from './team.jsx';

const E = (id, title, C, x) => ({ id, place: 'marketing', section: 'lab', tab: 'menu', title, C, roles: ['owner'], ...x });
export default [
  E('lab', 'Growth Lab', Lab, { route: ['/growth-lab'],
    was: 'Five tiles, a progress bar and a task table behind eight tabs.', now: 'A diary of the week: done, today, planned. What waits for your yes comes first.' }),
  E('lab-approvals', 'For your yes', Approvals, { bar: false, route: ['/growth-lab?tab=approvals'],
    was: 'A list of cards that show raw code for an ad change.', now: 'One letter at a time: what, why, what it costs, what can go wrong.' }),
  E('lab-studio', 'Make something', Studio, { bar: false, route: ['/growth-lab?tab=studio'],
    was: 'A form with five lists and a wall of huge pictures.', now: 'Pick what, about what, and what to say. Then watch it being made.' }),
  E('lab-creative', 'What works', Creative, { route: ['/growth-lab?tab=lab'],
    was: 'A table with ten columns.', now: 'A recipe in four sentences, then the ranking behind it.' }),
  E('lab-rivals', 'Rivals', Rivals, { route: ['/growth-lab?tab=competitors'],
    was: 'Rows with three buttons each.', now: 'Two lines about the week, then one sentence per shop.' }),
  E('lab-rival', 'One rival', Rival, { demo: { id: 'bano' }, route: ['/growth-lab?tab=competitors'],
    was: 'A side panel with lists.', now: 'Their ads, their price, and what we can learn.' }),
  E('lab-memory', 'Memory', Memory, { route: ['/growth-lab?tab=memory'],
    was: 'Entries with tiny pin and delete icons.', now: 'Sentences with their proof. Strike out what is not true.' }),
  E('lab-brand', 'Your style', Brand, { route: ['/growth-lab?tab=brand'],
    was: 'Fourteen text fields.', now: 'You hear the result while you choose.' }),
  E('lab-settings', 'Limits', LabSettings, { route: ['/growth-lab?tab=settings'],
    was: 'Six cards of numbers, the save button at the very end.', now: 'Stop all on top, then how free each one is and where the money ends.' }),
];
