import '../setup/setup.css';
import './ai.css';
import { Bot, Bots, Knowledge, Results, TryIt } from './learn.jsx';
import { Handoff, Persona, SetAi, Skills } from './main.jsx';

const E = (id, title, C, x) => ({ id, place: 'setup', section: 'setup', tab: 'menu', title, C, roles: ['owner'], ...x });
export default [
  E('set-ai', 'AI assistant', SetAi, { route: ['/settings/ai'],
    was: 'Switches, limits and prices mixed on one page.', now: 'One switch, what it did today, and a picture of who answers at which hour.' }),
  E('set-ai-persona', 'Name and voice', Persona, { route: ['/settings/ai-profile'],
    was: 'A form. You find out how it sounds when a customer writes.', now: 'The sample chat changes while you choose.' }),
  E('set-ai-skills', 'What it may do', Skills, { route: ['/settings/ai-skills'],
    was: 'A list of technical skill names.', now: 'A job description, with how often it did each job today.' }),
  E('set-ai-handoff', 'When a person takes over', Handoff, { route: ['/settings/ai-handoff'],
    was: 'Numbers without a sentence.', now: 'Five rules you can read out loud. Tap a word to change it.' }),
  E('set-knowledge', 'What it knows', Knowledge, { roles: ['owner', 'agent'], route: ['/settings/knowledge'],
    was: 'Text boxes and sync buttons.', now: 'The questions it could not answer come first. Answer them right there.' }),
  E('set-ai-test', 'Try it', TryIt, { bar: false, route: ['/settings/ai-playground'],
    was: 'A chat beside a technical log.', now: 'Write like a customer. Every answer says what it looked up and which rule it followed.' }),
  E('set-ai-results', 'How it does', Results, { route: ['/settings/ai-performance'],
    was: 'A table of percentages.', now: 'How many chats need nobody, and three wrong answers to correct.' }),
  E('bots', 'Keyword replies', Bots, { route: ['/bots'],
    was: 'Cards with trigger types and action lists.', now: 'Each rule is one sentence.' }),
  E('bot', 'One reply', Bot, { bar: false, demo: { id: 'price' }, route: ['/bots'],
    was: 'A form in a pop-up, no way to try it.', now: 'Build the sentence, add “and then”, try it below.' }),
];
