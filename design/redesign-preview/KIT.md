# CodesApp redesign: how to draw a screen

This folder is a clickable preview of the whole app, redrawn. It is not the app.
Nothing here is imported by `frontend/` or `backend/`.

CodesApp is an order desk for online shops in Pakistan: chats on WhatsApp become
orders, orders become parcels, couriers collect cash. The people who use it are busy,
mostly on a phone, often in a second language, with one thumb free.

The bar: every screen must feel like it was drawn by the best product designer you know.
If a screen looks like a generic admin page, it is not finished.

## 1. The look: "Parcel slip"

1. **Only orders and parcels are slips** (torn paper, `Slip`). Everything else is plain white
   paper with hairlines (`Card`, `Row`). Never draw a slip for a person, a product or an ad.
2. **The part under the tear line holds the one next step.** One green button per screen at most.
3. **The route line** (`Route`, five stops) shows where a parcel is. Use it everywhere a parcel shows up.
4. **City codes** (`City c="LHE"`), order numbers and money use the narrow label face (`code`, `Money`).
5. **Green means go, or money that arrived.** Nothing else is green. Cyan `move` = moving,
   amber `wait` = waiting, red `stop` = problem. Colour always comes with a word.
6. **AI is dotted**: `Tag ai`, `ai-box`, `sug`. No sparkles, no purple, no gradients, no glow.
7. Flat paper. No emoji, no stock art, no icon in a coloured circle for decoration, no card inside a card.
8. **One idea per screen.** The first thing you see is the answer, in one sentence or one number.
   The rest is there for people who want to know why.
9. Big numbers: one `hero` per screen at most. Do not make grids of equal tiles. If four figures
   belong together use one `Figures` sheet.
10. Vary the layout with the job. A list, a document, a timeline, a map, a calendar, a comparison and a
    form should not look the same. Find the one form that makes this page obvious.

## 2. Phone first

- Draw for 360 px wide, one thumb. Then 390. Then the laptop.
- The header names the page. Under it at most **one line** of controls that scrolls sideways (`Chips`, `Tools`, `side`).
  Content starts within the first 130 px.
- The main action is pinned at the bottom (`Screen foot`). Its label says what happens **with the number in it**:
  "Approve pay for 14 people", "Book 40 orders". If it cannot run, the same button says what is missing: "Pick a courier".
- Short tasks open from the bottom (`Sheet`). Long ones are a page. Never a sheet on a sheet.
- No "Are you sure?" for things that can be undone: do it, then `app.toast('…', { undo })`.
  `ConfirmSheet` only for what cannot be undone, with the result written on the button.
- Nothing may depend on hover. A swipe or a long press is only ever a shortcut for a button you can see.
- Every target at least 44 px, text at least 12 px, body 15 to 17 px.
- Tables become cards: what it is, the number that matters, one line of why. `DataList` does both.
- Show the current value on a row, so most questions need no tap.

**Laptop** (`app.wide`, 900 px and up): same order of importance, denser. Use `w2 w3 w21 w12` grids, real tables,
or a list with a detail pane. Never a phone column stretched to 1200 px, never text lines longer than about 80 characters.

## 3. Words

- Plain words a shopkeeper uses: "Came back" not "RTO", "Load sheet", "Paid short" not "shortfall",
  "Left their cart" not "abandoned checkout", "Back per rupee" not "ROAS" (put the trade word in small text
  once if people know it, for example "Back per rupee (ROAS)").
- Short sentences. Sentence case. No long dashes anywhere, use a comma, a colon or a new sentence. No exclamation marks in the interface.
- Buttons are verbs. Empty pages say what will appear and how to make it happen. Errors say what to do.
- Numbers in English digits, money as `Rs 4,250`. "2 of 268 do not match" beats "99.3% match".
- Customer messages in the samples may be Roman Urdu or Urdu, the interface is English.

## 4. Files

You own one folder: `src/screens/<area>/`. Add as many files as you like there, and one `index.jsx`
that exports the list of screens. **Do not edit** `src/kit`, `src/kit.css`, `src/data`, `src/stage`,
`src/screens/index.js` or any other area. If the kit misses something, build it inside your folder.
Area-only styles go in `src/screens/<area>/<area>.css`, imported from your `index.jsx`, every class with your prefix.
Use colour variables only (`var(--ink)` …), never hex, so dark mode works by itself.

```jsx
// src/screens/stock/index.jsx
import './stock.css';
import { StockBoard, StockItem } from './board.jsx';
const all = ['owner', 'agent', 'desk', 'packer'];
const E = (id, title, C, x) => ({ id, place: 'stock', section: 'stock', tab: 'orders', title, C, roles: ['owner'], ...x });
export default [
  E('stock', 'Stock', StockBoard, { roles: all, route: ['/inventory'],
    was: 'A table with 15 columns. On a phone you see two of them.',
    now: 'Each product says how many days it lasts. What runs out comes first.' }),
  E('stock-item', 'Product', StockItem, { demo: { id: 'tote' }, route: ['/inventory/[id]'], was: '…', now: '…' }),
];
```

| key | meaning |
|---|---|
| `id` | fixed, see the list in section 9. Other screens already link to it |
| `place` | `chats orders stock money marketing team setup` : which part of the menu lights up |
| `section` | the entry in `src/data/menu.js` this page belongs to (a sub-page names its parent) |
| `tab` | bottom bar tab: `chats`, `orders`, or `menu` for everything else. `tickets`, `returns`, `pack`, `requests`, `content`, `money`, `teamchat` exist for roles that have that tab |
| `title` | name in the index and on the wall |
| `roles` | who may see it, first one is used for photos: `owner agent desk dispatch packer finance hr content` |
| `route` | array of real app routes it replaces (exactly as given in your brief, for the completeness check) |
| `was`, `now` | one short sentence each, plain words: what was wrong, what is better. Shown next to the phone |
| `frame` | leave out, or `public`, `partner`, `admin`: those get no app menu, draw your own frame |
| `bar: false` | hides the bottom bar (full-screen tasks, forms with their own pinned button) |
| `demo` | params used on the wall and in the checks. The screen must also work with no params |
| `props`, `keep` | fixed props; `keep` = same key for screens that are one component |

A screen:

```jsx
import { useState } from 'react';
import { Bell, Boxes, Plus } from 'lucide-react';
import { Btn, Card, Chips, IconBtn, Money, Row, Screen, Thumb, Tools, useApp, useShop } from '../../kit/index.jsx';
import { PRODUCTS } from '../../data/shop.js';

export function StockBoard() {
  const app = useApp();          // go, back, toast, open, close, wide, role, me, id, p …
  const s = useShop();           // live sample shop, re-renders on change
  const [f, setF] = useState('all');
  return (
    <Screen head="orders" actions={<IconBtn icon={Plus} label="New product" to="product-new" />}
      foot={<Btn kind="go" full to="reorder">Order 4 products again</Btn>}>
      <Tools items={[{ to: 'stock-alerts', label: 'Alerts', icon: Bell, n: 4, tone: 'stop' }, { to: 'reorder', label: 'Reorder', icon: Boxes, n: 4 }]} />
      <Card pad={false}>{PRODUCTS.map((p) => <Row key={p.id} lead={<Thumb p={p} />} title={p.title} sub={p.variant} trail={<Money v={p.price} />} to="stock-item" p={{ id: p.id }} />)}</Card>
    </Screen>
  );
}
```

## 5. The kit (`../../kit/index.jsx`)

**Frame**
- `Screen({ head | title, sub, actions, foot, under, aside, flush, paper, root, back, lead, stub, className })`
  - first page of a menu section: `head="money"` (the place id). Phone: the header becomes the section switch. Laptop: an h1.
  - any other page: `title` + `sub`, shows a back arrow.
  - `foot` pinned under the page · `under` stays under the header · `aside` right pane on a laptop · `paper flush` = white page without padding, for lists.
- `Tools({ items: [{ to, p, label, icon, n, tone }] })` the other pages of a section, as one line on its first page.
- `Wizard({ title, steps: [{ title, body, ok, why, next }], finish, onFinish })` long forms in steps. Laptop: step list on the left.
- `Sheet({ title, sub, foot, flush, full, size:'wide', side:'right' })` open with `app.open(<MySheet />)`, close with `app.close()`.
- `ActionSheet({ title, items: [{ label, icon, sub, to, p, onClick, tone }] })`, `PickSheet`, `ConfirmSheet({ title, yes, onYes, kind })`.
- `useStamp()` → `[stamp, hit]`; render `{stamp}` first inside `Screen`, call `hit('Applied', next)`. Only when something becomes final.
- `useApp()` → `go(id, params, { push, replace })`, `back()`, `toast(text, { undo, to, p, toLabel })`, `note('Camera')` (says "shown in the real app"), `open`, `close`, `wide`, `w`, `role`, `me`, `store`, `id`, `p`.
  Pages in the menu replace the stack; use `{ push: true }` to keep the back arrow.

**Controls**: `Btn({ kind: 'go|ink|line|soft|quiet|stop|stopf', size:'sm', full, grow, icon, to, p, onClick, busy, disabled })`,
`IconBtn({ icon, label, n, to })`, `Link`, `Chip({ on, n, icon })`, `Chips({ items:[{id,label,n}], value, onChange, lead, tail })`,
`Seg({ items, value, onChange })` (2 to 4 views), `Tabs`, `Pick({ label, value, options, onChange })` (filter chip that shows its value),
`Period({ value, onChange, only })` (the one date filter for every report), `Field({ label, value, onChange, hint, unit, lead, trail, area, ai, mode })`,
`Choose({ label, value, options, onChange, hint })`, `Options({ options:[{id,label,sub,lead,trail}], value, onChange, cols })`, `Toggle({ title, sub, on, set, lead })` (whole row),
`Switch`, `Tick`, `Stepper({ v, set, min, max })`, `Slider({ label, v, set, min, max, step, fmt, hint })`, `Search`, `Drop({ title, sub, icon, sample, onPick })` (file), `SaveBar({ dirty, onSave, onDrop })` (in `foot`).

**Showing things**: `Card({ title, sub, link, pad, ai, ink })`, `Sec`, `Row({ lead, title, sub, val, trail, to, p, onClick, wrap, tone, still })` (`still` = not a button),
`DataList({ cols:[{id,label,r,cell}], rows, card, onOpen, title, foot, raw })`, `KV({ rows:[[label,value]] })`, `Timeline({ items:[{t,s,tone}] })`, `Checks({ items:[{t,s,done,now,action}] })`,
`Figures({ items:[{label,value,sub,to}], cols })`, `Figure`, `Money({ v, size, sh, sign, tone })`, `Delta({ v, good:'up|down', vs })`, `Tag({ tone, ai, icon })`, `N`, `Note({ tone, action })`,
`Meter({ v, tone, parts })`, `Empty({ icon, title, action })`, `MonthGrid({ cell:(day)=>node, value, onPick, tall })`, `Doc({ title, no, lead })` (paper document, white in both themes),
`Pic({ p, ratio, play, dur, text })` (a photo or video), `Thumb({ p, size })` (product), `Avatar({ name, size:'xs|s|l', ch:'wa|ig|fb|tt|yt|gg' })`, `Channel({ k })`, `Courier({ k, big })`, `Logo`, `Mark`,
`MapStamp`, `Viewfinder({ state, label, onScan })`, `WaBubble({ head, pic, body, foot, buttons })` (a WhatsApp message as the customer sees it).

**Parcels**: `Slip({ stub, tone, onOpen, torn, gone })`, `useTear()`, `Collect({ v, mode:'cod|paid|adv|got', big })`, `Route({ at:0-4, tone, back, labels, times })`, `City({ c, size })`, `Code({ size })`, `Barcode({ code })`.
Ready-made from `../orders/board.jsx`: `OrderSlip`, `standing(o)` (props for `Route`), `TrackSheet`, `LabelSheet`, `AdviceSheet`; from `../orders/order.jsx`: `ProductSheet({ onPick })`.

**Charts** (say the finding in one sentence first, the chart proves it): `Columns({ data:[{l,v,w}], was, hi, ticks, fmt })`, `Lines({ series:[{name,c,pts,dash}], labels, target, area, fmt })`,
`Ranked({ rows:[{label,v,sub,lead}], fmt, max, onPick })`, `Split({ parts:[{label,v,c}] })`, `Walk({ rows:[{label,v}|{label,total}], onPick })` (from one sum to another), `Heat({ rows, cols, v })`, `Spark`, `Ring({ v, size })`.
Rules: at most 3 series, one axis, colours in order `var(--c1)`…`var(--c5)`, the period before is `var(--c-quiet)`, text never in a series colour, something ordered (age, strength) = one colour from light to dark, never red and green for good and bad lines.

**Numbers**: `fmt(1234)` → `1,234`, `short(4120000)` → `4.12m`, `fmtRs`.

**Useful classes** (`src/kit.css`): `row col grow between wrap base top g4 g8 g12 g16 grid2 grid3 stack side w2 w3 w21 w12 only-wide only-phone` · `t-sm t-lg t-xl b6 b7 b8 muted c-go c-move c-wait c-stop cut cut2 nw r c code money hero h num` · `card card-h card-b li lead av dot sec tbl r wt wait stop alr mt8 mt12 mt16 p16 sug ai-box inl`.
Read `src/kit.css` once. Re-use before you invent.

## 6. One story

All screens show one shop on one moment: **Meher Lane and Meher Kids, Wednesday 16 December 2026, 12:40**, seen by Hina (owner)
unless the role says otherwise. Import figures, never retype them:
`src/data/shop.js` (PRODUCTS, COURIERS, RATES, CITY, PEOPLE, F, orders, chats, `act`) and
`src/data/facts.js` (SALES, MONTHS, ADS, PAY, ATT, CONTACTS, SEGMENTS, CONTENT, CREATORS, SUPPLIERS, PACE, PLAN).
Sums must add up, also between screens. If you need more sample data, put it in your own folder and make it agree.

Everything is invented. Never use a real person, shop, phone number, address or price from the real app or its database.
First name and one letter ("Ayesha K."), phones masked (`0301 ••• 4418`). No made-up praise, customer logos or market claims about CodesApp.

## 7. Work in the real way

Things that can be done are done: approve removes the row, a filter filters, a switch switches, the totals follow.
Keep state in `useState`; use the store (`app.store.set`) only for `requests`, `payroll`, `statement`, `orders`, `chats`.
What a web page cannot do (camera, call, download, print, sending) ends in a `toast` or `app.note('Print')`.
No `alert`, no downloads, no network, no `localStorage`, no timers that run forever, no `position: fixed` (the wall shows a hundred screens at once).
Every button does something.

## 8. Build, look, fix

From `design/redesign-preview` (Bash):

```bash
D="$SCRATCH/dist-<area>"                                   # your own build folder, outside the repo
node build.mjs --dev --only=<area> --out="$D"              # other areas are left out, so nobody breaks your build
node tools/shoot.mjs "stock,stock-item,reorder" --dist="$D" --out="$SCRATCH/shots/<area>-1.png"          # phones side by side
node tools/shoot.mjs "stock" --w=1280 --h=800 --dist="$D" --out="…"                                       # laptop
node tools/shoot.mjs "stock" --w=360 --theme=dark --dist="$D" --out="…"                                   # small, dark
node tools/shoot.mjs "stock@owner" --live --js="document.querySelector('.btn.go').click()" --dist="$D" --out="…"   # after a tap
node check.mjs --area=<area> --dist="$D"                   # all widths, both themes. Must end with "All good"
```

`id@role@BASE64JSON` passes a role and params to one screen. `--h=1800` shows a long page in full. `--dpr=2` for fine detail.

Look at every screen with your own eyes (Read the png), phone and laptop. Ask: Would I know what to do in two seconds? Is the first thing the important thing?
Is anything cut, crowded, lonely, misaligned, repeated? Does it look like the others in the family, and still like itself? Fix, look again.

**Done means**: every screen of your list exists and works · `check.mjs` says "All good" · you looked at each one at 390 light, 360 dark and 1280 ·
everything from your audit's "must keep" list has a place (say where) · no dead button, no long dash, no lorem, no invented claim.

## 9. All screen ids

`today-owner today-agent today-desk today-dispatch today-finance today-content alerts search menu my-day locked billing-stop not-enabled offline`
**chats** `chats chat chat-closed customer new-order chat-new calls call comments teamchat team-thread contacts segments segment-edit duplicates import-contacts`
**orders** `orders-confirm orders orders-dispatch orders-way orders-problems orders-done order order-edit dispatch pack returns returns-scan replacements replacement-new abandoned tickets ticket ticket-new ticket-report`
**stock** `stock stock-item stock-alerts reorder pos po-new po counts count transfers stock-history suppliers stock-report product-new`
**money** `money courier-cash courier-parcels statement-upload statements statement short-paid card-payouts dispatch-lists review-orders pnl pnl-cash pnl-line expenses cost-rules sales-report courier-report ad-orders plan invoice`
**marketing** `ads ads-channels campaigns campaign campaign-new creatives attribution ad-customers forecast youtube ads-history ads-connect ask-ads lab lab-approvals lab-studio lab-creative lab-rivals lab-rival lab-memory lab-brand lab-settings broadcasts broadcast-new broadcast templates template-edit content content-item content-calendar posts post-new pr pr-person pr-orders pr-campaigns message-report`
**team** `team-today person-day attendance-grid attendance-summary requests payroll payslip commissions commission-plan performance my-performance contests contest-new person-profile people person roles role see-as team-rules`
**settings** `setup set-profile set-security set-notify set-business set-tracking set-competition set-whatsapp set-calling set-meta set-tickets set-stores set-store-connect set-confirm set-abandoned set-delivery set-couriers set-cities set-stock set-ai set-ai-persona set-ai-skills set-ai-handoff set-knowledge set-ai-test set-ai-results bots bot set-webhooks set-connections setup-guide onboarding`
**outside** `landing login register forgot reset verify privacy terms data-deletion track track-order pr-apply partner-login partner-apply partner partner-client partner-money partner-team`
**admin** `admin-login admin admin-clients admin-client admin-billing admin-plans admin-requests admin-usage admin-customers admin-commerce admin-audit admin-ai admin-sales admin-creative admin-lab admin-agencies admin-agency admin-settings`

Params other screens already send: `order {id:'61676'}` · `chat {id:'ayesha'}` · `customer {id:'ayesha'}` · `new-order {chat:'hania'}` · `statement {id:'tcs'|'mnp'}` · `call {name}` · `ticket-new {o:'61479'}` ·
`requests {add:true|'fix'}` · `expenses {add:true}` · `person {id:'nida'|'new'}` · `stock-item {id:'tote'}` · `courier-parcels {k:'leopards'}` · `pnl-line {id:'courier'}` · `campaign {id:'c3'}` · `broadcast-new {seg:'vip'}` · `content-item {id:'k1'}` (no id = new upload) · `pr-person {id:'huma'}` · `person-profile {id:'sana'}` · `person-day {id:'nida', d:16}` · `payslip {id:'sana'}` · `role {id:'sales'}` · `ticket {id}` · `po {id}` · `count {id}`.
A link to a screen that is not in your build shows "This screen comes next". That is fine.
