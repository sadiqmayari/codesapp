/* Every settings page uses SetScreen. On a phone it is one page with a back
   arrow. On a laptop the whole list of settings stays on the left. */
import { BadgeCheck, Bell, Bot, BookOpen, Boxes, Building2, CalendarClock, CreditCard, FlaskConical, Headphones, LifeBuoy, Lock, MapPin, MapPinned, MessageCircle, MessagesSquare, Phone, Plug, Send, ShieldCheck, ShoppingBag, ShoppingCart, TrendingUp, Trophy, Truck, UserRound, Users, Wand2, Webhook, Zap } from 'lucide-react';
import { Screen, Search, useApp } from '../../kit/index.jsx';

/* v = the value the row shows, so most answers need no tap at all. */
export const SETTINGS = [
  { label: 'You', items: [
    { id: 'set-profile', label: 'Profile', v: 'Hina M.', icon: UserRound },
    { id: 'set-security', label: 'Password and sign in', v: 'Code on', icon: Lock },
    { id: 'set-notify', label: 'Alerts and sounds', v: 'Urgent only after 20:00', icon: Bell },
  ] },
  { label: 'Business', items: [
    { id: 'set-business', label: 'Business', v: 'Meher Lane', icon: Building2 },
    { id: 'people', label: 'People', v: '15', icon: Users },
    { id: 'roles', label: 'Roles', v: '9', icon: ShieldCheck },
    { id: 'team-rules', label: 'Attendance and pay', v: '9:30 to 18:30', icon: CalendarClock },
    { id: 'set-competition', label: 'Points and prizes', v: 'On', icon: Trophy },
    { id: 'plan', label: 'Your CodesApp plan', v: 'Growth', icon: CreditCard },
  ] },
  { label: 'Talk to customers', items: [
    { id: 'set-whatsapp', label: 'WhatsApp', v: '2 numbers', icon: MessageCircle },
    { id: 'set-calling', label: 'WhatsApp calls', v: 'On', icon: Phone },
    { id: 'set-meta', label: 'Facebook and Instagram', v: '2 pages', icon: MessagesSquare },
    { id: 'set-tickets', label: 'Tickets', v: 'Answer in 48 h', icon: LifeBuoy },
  ] },
  { label: 'Orders', items: [
    { id: 'set-stores', label: 'Shops', v: '2', icon: ShoppingBag },
    { id: 'set-confirm', label: 'Order confirmation', v: 'On', icon: BadgeCheck },
    { id: 'set-delivery', label: 'Delivery messages', v: '5 of 7 on', icon: Send },
    { id: 'set-abandoned', label: 'Left carts', v: '3 messages', icon: ShoppingCart },
    { id: 'set-tracking', label: 'Tracking page', v: 'On', icon: MapPin },
    { id: 'set-couriers', label: 'Couriers', v: '4 of 5 on', icon: Truck },
    { id: 'set-cities', label: 'Courier per city', v: 'Best one first', icon: MapPinned },
    { id: 'set-stock', label: 'Stock rules', v: '2 places', icon: Boxes },
  ] },
  { label: 'AI assistant', items: [
    { id: 'set-ai', label: 'AI assistant', v: 'Answers alone', icon: Bot },
    { id: 'set-ai-persona', label: 'Name and voice', v: 'Meher, friendly', icon: UserRound },
    { id: 'set-ai-skills', label: 'What it may do', v: '6 of 8', icon: Wand2 },
    { id: 'set-ai-handoff', label: 'When a person takes over', v: '5 rules', icon: Headphones },
    { id: 'set-knowledge', label: 'What it knows', v: '214 facts', icon: BookOpen },
    { id: 'set-ai-test', label: 'Try it', v: '', icon: FlaskConical },
    { id: 'set-ai-results', label: 'How it does', v: '71% alone', icon: TrendingUp },
    { id: 'bots', label: 'Keyword replies', v: '4 on', icon: Zap },
  ] },
  { label: 'Connections', items: [
    { id: 'set-connections', label: 'Connected apps', v: '8', icon: Plug },
    { id: 'set-webhooks', label: 'Webhooks', v: '2', icon: Webhook },
  ] },
];
export const settingItem = (id) => SETTINGS.flatMap((g) => g.items).find((x) => x.id === id);

export function SetNav() {
  const app = useApp();
  return (
    <nav className="setn" aria-label="Settings">
      <h1>Settings</h1>
      {SETTINGS.map((g) => <div key={g.label}><h2>{g.label}</h2>{g.items.map((x) => <button type="button" key={x.id} className="sn" aria-current={x.id === app.id ? 'page' : undefined} onClick={() => app.go(x.id, {}, { push: true })}><x.icon size={19} />{x.label}</button>)}</div>)}
    </nav>
  );
}
/** Same props as Screen. Body is kept to a readable width on a laptop. */
export function SetScreen({ children, root, ...x }) {
  const app = useApp();
  if (!app.wide) return <Screen root={root} {...x}>{children}</Screen>;
  return <div className="setw"><SetNav /><Screen {...x} root><div className="setb">{children}</div></Screen></div>;
}
