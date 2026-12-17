/* Creators: who asks for a parcel, who owes a video, what it brings. */
import { useState } from 'react';
import { Ban, Check, Copy, ExternalLink, Link2, MessageCircle, MoreVertical, Package, Phone, Plus, Share2, Star, Trash2, X } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Chips, City, Code, ConfirmSheet, Courier, Empty, Field, IconBtn, Link, Money, Note, Pic, Route, Row, Screen, Search, Sheet, Slip, Stepper, Tag, Thumb, Tools, WaBubble, fmt, short, useApp } from '../../kit/index.jsx';
import { CITY, PRODUCTS, prod } from '../../data/shop.js';
import { CREATORS } from '../../data/facts.js';
import { FORMS } from './data.js';

const cx = (...a) => a.filter(Boolean).join(' ');
const byName = (t) => PRODUCTS.find((p) => p.title === t.trim());
const items = (c) => (c.want || c.got || '').split(',').map(byName).filter(Boolean);
const worth = (l) => l.reduce((a, p) => a + p.cost, 0);
const SHIP = 275;
const PITCH = { nimra: 'I cook in clay and film on the stove. Your mug would be in every tea video this winter.', sehar: 'I travel every week and wear one piece for the whole trip.', ayan: 'Building videos with my son. He is four and knocks everything over.' };
const SENT = [
  { id: 'huma', o: '61390', courier: 'leopards', at: 4, t: 'Delivered 9 Dec' }, { id: 'areej', o: '61102', courier: 'leopards', at: 4, t: 'Delivered 2 Dec' }, { id: 'maha', o: '61588', courier: 'tcs', at: 3, t: 'Arrives today' },
];
const cost = (c) => worth(items(c)) + SHIP;

/* --------------------------------------------------------------- first page */
export function Pr() {
  const app = useApp();
  const [gone, setGone] = useState({}); const [q, setQ] = useState('');
  const asks = CREATORS.filter((c) => c.st === 'asks' && !gone[c.id]); const owe = CREATORS.filter((c) => c.st !== 'asks');
  const no = (c) => { setGone({ ...gone, [c.id]: 'no' }); app.toast(`${c.name} gets a friendly no`, { undo: () => setGone({ ...gone, [c.id]: undefined }) }); };
  const yes = (c) => app.open(<SendSheet c={c} onSend={() => { app.close(); setGone({ ...gone, [c.id]: 'yes' }); app.toast(`Order made for ${c.name}, Rs 0 to pay`, { to: 'pr-orders', toLabel: 'See it' }); }} />);
  const list = owe.concat(CREATORS.filter((c) => gone[c.id] === 'yes')).filter((c) => `${c.name} ${c.at}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Screen head="marketing" actions={<IconBtn icon={Plus} label="Add a person yourself" onClick={() => app.open(<AddSheet />)} />}>
      <Tools items={[{ to: 'pr-orders', label: 'Parcels', icon: Package }, { to: 'pr-campaigns', label: 'Campaigns and forms', icon: Link2 }]} />
      <div className="w2">
        <div className="stack"><div className="sec"><h2 className="h">{asks.length ? `${asks.length} ${asks.length === 1 ? 'person asks' : 'people ask'} for a parcel` : 'New asks'}</h2></div>
          {asks.map((c, i) => { const l = items(c); return (
            <article key={c.id} className="card mk-ask">
              <button type="button" className="mk-ah" onClick={() => app.go('pr-person', { id: c.id }, { push: true })}><Avatar name={c.name} size="l" ch="ig" /><span className="grow"><b>{c.name}</b><small>{c.at}, {CITY[c.city]}</small></span><span className="r"><span className="code">{short(c.fans)}</span><small>follow</small></span></button>
              <p>“{PITCH[c.id]}”</p>
              <div className="row g8 mk-want">{l.map((p) => <span key={p.id}><Thumb p={p} size={46} /></span>)}<span className="grow"><b>{c.of} {c.of === 1 ? 'video' : 'videos'}</b> for {l.map((p) => p.title.toLowerCase()).join(' and ')}<small>Costs you Rs {fmt(worth(l) + SHIP)} with delivery</small></span></div>
              <div className="row g8"><Btn grow icon={X} onClick={() => no(c)}>No</Btn><Btn grow kind={i ? 'line' : 'go'} icon={Check} onClick={() => yes(c)}>Send it</Btn></div>
            </article>); })}
          {!asks.length && <Empty icon={Star} title="Nobody waits" action={<Btn to="pr-campaigns">Share your form</Btn>}>New people show up here when they fill in your form.</Empty>}</div>
        <div className="stack"><div className="sec"><h2 className="h">They have a parcel</h2></div><Search placeholder="Name or @name" value={q} onChange={setQ} />
          <div className="card">{list.map((c) => <PersonRow key={c.id} c={c} fresh={gone[c.id] === 'yes'} />)}{!list.length && <Empty title="Nobody with this name">Try the name on Instagram.</Empty>}</div>
          <Card title="Was it worth it?"><p style={{ fontSize: 16 }}>Since October you sent 11 parcels for <b>Rs 14,900</b>. They brought 17 videos and <b>64 orders</b>.</p><div className="mt12"><Btn size="sm" to="pr-orders">See the parcels</Btn></div></Card></div>
      </div>
    </Screen>
  );
}
const Vids = ({ n, of }) => <span className="mk-v" aria-label={`${n} of ${of} videos`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</span>;
function PersonRow({ c, fresh }) {
  const say = fresh ? 'Order made just now' : c.videos === c.of ? 'All videos are there' : c.late ? `${c.par.replace('Delivered', 'Got it on')}, no video yet` : c.par;
  return <Row lead={<Avatar name={c.name} ch="ig" />} title={c.name} sub={say} trail={<span className="row g8">{c.late && <Tag tone="wait">Ask</Tag>}<Vids n={c.videos || 0} of={c.of} /></span>} to="pr-person" p={{ id: c.id }} />;
}
function SendSheet({ c, onSend }) {
  const [l, set] = useState(items(c).map((p) => ({ p, n: 1 }))); const [add, setAdd] = useState(false);
  const total = l.reduce((a, x) => a + x.p.cost * x.n, 0);
  return (
    <Sheet title={`A parcel for ${c.name}`} sub={`${CITY[c.city]}, with Leopards`} foot={<Btn kind="go" full disabled={!total} onClick={onSend}>{total ? 'Make the order, Rs 0 to pay' : 'Put something in'}</Btn>}>
      <div className="stack"><div className="card mk-plain">{l.map((x, i) => <div key={x.p.id} className="mk-li"><Thumb p={x.p} size={46} /><span className="grow"><b className="cut">{x.p.title}</b><small>Cost Rs {fmt(x.p.cost)}</small></span><Stepper v={x.n} set={(n) => set(l.map((y, j) => (j === i ? { ...y, n } : y)))} /></div>)}
        {add ? <div className="side" style={{ margin: 0, padding: 12 }}>{PRODUCTS.filter((p) => !l.some((x) => x.p.id === p.id)).slice(0, 7).map((p) => <button type="button" key={p.id} aria-label={`Add ${p.title}`} onClick={() => { set([...l, { p, n: 1 }]); setAdd(false); }}><Thumb p={p} size={62} /></button>)}</div> : <button type="button" className="lk" style={{ margin: '4px 8px 8px' }} onClick={() => setAdd(true)}><Plus size={18} />Add something</button>}</div>
        <Row title="Address" val={`House 8, Street 2, ${CITY[c.city]}`} still /><Note>The order is marked as paid and tagged PR. It does not count as a sale. It costs you about <b>Rs {fmt(total + SHIP)}</b>.</Note></div>
    </Sheet>
  );
}
function AddSheet() {
  const app = useApp(); const [n, setN] = useState('');
  return <Sheet title="Add a person" sub="Somebody you found yourself" foot={<Btn kind="go" full disabled={!n} onClick={() => { app.close(); app.toast(`${n} is on your list`); }}>{n ? 'Add to the list' : 'Type the name'}</Btn>}><div className="stack"><Field label="Name" value={n} onChange={setN} placeholder="Nadia M." /><Field label="Instagram or TikTok" placeholder="@name" /><Field label="Phone" mode="tel" placeholder="03xx xxxxxxx" /><Field label="City" placeholder="Lahore" /></div></Sheet>;
}

/* -------------------------------------------------------------- one person */
export function PrPerson({ id = 'huma' }) {
  const app = useApp();
  const c = CREATORS.find((x) => x.id === id) || CREATORS[0]; const ask = c.st === 'asks'; const l = items(c); const par = SENT.find((x) => x.id === c.id);
  const [vids, setVids] = useState(c.videos ? [{ p: l[0] || prod('mug'), t: '0:21', at: '12 Dec', views: 18400 }] : []); const [vip, setVip] = useState(c.id === 'huma'); const [off, setOff] = useState(false); const [asked, setAsked] = useState(false);
  const left = c.of - vids.length; const text = `Salam ${c.name.split(' ')[0]}! Did the parcel arrive well? We look forward to your ${left === 1 ? 'video' : `${left} videos`}.`;
  const addV = () => app.open(<Sheet title="Add a video" foot={<Btn kind="go" full onClick={() => { setVids([...vids, { p: l[1] || l[0] || prod('candle'), t: '0:17', at: 'Today', views: 0 }]); app.close(); app.toast('Video added'); }}>Add it</Btn>}><Field label="Link to the video" placeholder="instagram.com/reel/…" hint="Instagram, TikTok or YouTube" /></Sheet>);
  const more = <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={c.name} items={[{ label: vip ? 'No longer a favourite' : 'Make a favourite', icon: Star, onClick: () => setVip(!vip) }, { label: 'Add a video', icon: Plus, onClick: addV }, { label: 'Did not keep the promise', sub: 'Marks this parcel as lost', icon: X, onClick: () => app.toast('Marked. You see it next time they ask') }, { label: off ? 'Allow again' : 'Never again', icon: Ban, tone: 'stop', onClick: () => { setOff(!off); app.toast(off ? 'Allowed again' : `${c.name} cannot ask any more`); } }]} />)} />;
  const foot = ask ? <div className="row g8"><Btn grow icon={X} onClick={() => { app.back(); app.toast(`${c.name} gets a friendly no`); }}>No</Btn><Btn grow kind="go" icon={Check} onClick={() => app.open(<SendSheet c={c} onSend={() => { app.close(); app.back(); app.toast(`Order made for ${c.name}, Rs 0 to pay`); }} />)}>Send it</Btn></div>
    : left > 0 && par?.at === 4 ? <Btn kind="go" full icon={MessageCircle} disabled={asked} onClick={() => { setAsked(true); app.toast(`Asked ${c.name} on WhatsApp`); }}>{asked ? 'Asked just now' : `Ask for the ${left === 1 ? 'video' : 'videos'}`}</Btn> : null;
  return (
    <Screen title={c.name} sub={`${c.at}, ${CITY[c.city]}`} actions={more} foot={foot}>
      <div className="w2">
        <div className="stack">
          <section className="card mk-pp"><div className="row g16"><Avatar name={c.name} size="l" ch="ig" /><div className="grow"><span className="code" style={{ fontSize: 44 }}>{fmt(c.fans)}</span><span className="muted" style={{ display: 'block' }}>people follow</span></div>{vip && <Tag icon={Star}>Favourite</Tag>}{off && <Tag tone="stop">Never again</Tag>}</div>
            <div className="row g8 mt12"><Btn size="sm" grow icon={ExternalLink} onClick={() => app.note('Instagram')}>Instagram</Btn><Btn size="sm" grow icon={MessageCircle} onClick={() => app.toast('Opens the chat')}>WhatsApp</Btn><IconBtn icon={Phone} label="Call" to="call" p={{ name: c.name }} /></div></section>
          {ask ? <Card title="What they say"><p style={{ fontSize: 17 }}>“{PITCH[c.id]}”</p><p className="muted mt8">Wants {l.map((p) => p.title.toLowerCase()).join(' and ')}, promises {c.of} {c.of === 1 ? 'video' : 'videos'}. It costs you about Rs {fmt(cost(c))}.</p></Card>
            : <Card title={`${vids.length} of ${c.of} ${c.of === 1 ? 'video' : 'videos'}`} link={<Link onClick={addV}>Add</Link>}><div className="mk-vs">{vids.map((v, i) => <div key={i}><Pic p={v.p} ratio="9/16" play dur={v.t} /><small>{v.at}{v.views ? `, ${short(v.views)} views` : ''}</small></div>)}{Array.from({ length: Math.max(0, left) }, (_, i) => <div key={`l${i}`}><span className="mk-hole">{par?.at === 4 ? 'Still to come' : 'After the parcel arrives'}</span></div>)}</div></Card>}
        </div>
        <div className="stack">
          {par && <Slip solo onOpen={() => app.go('pr-orders', {}, { push: true })}><div className="row between"><Code size={26}>#{par.o}</Code><Courier k={par.courier} /></div><div className="row g12 mt8"><City c={c.city} size={34} /><span className="grow"><b>{c.got}</b><span className="muted t-sm" style={{ display: 'block' }}>{par.t}. Cost you Rs {fmt(cost(c))}</span></span></div><Route at={par.at} tone="move" style={{ marginTop: 14 }} /></Slip>}
          {!ask && !!vids.length && <Card title="What it brought"><p style={{ fontSize: 16.5 }}><b>{c.id === 'huma' ? '11 orders, Rs 24,600.' : 'Nothing yet.'}</b> Counted from the link in the video and the code HUMA10.</p></Card>}
          {!ask && left > 0 && par?.at === 4 && <div><div className="sec"><h2 className="h">This is what you send</h2></div><WaBubble body={text} /></div>}
          <Card title="Before"><p className="muted">{c.id === 'huma' ? '3 parcels since June, 5 of 6 videos. The last one brought 14 orders.' : ask ? 'First time they ask.' : 'First parcel.'}</p></Card>
        </div>
      </div>
    </Screen>
  );
}

/* ----------------------------------------------------------- parcels, forms */
export function PrOrders() {
  const app = useApp(); const [f, setF] = useState('all');
  const list = SENT.map((x) => ({ ...x, c: CREATORS.find((y) => y.id === x.id) })).filter((x) => f === 'all' || (f === 'way' ? x.at < 4 : x.at === 4)); const sum = SENT.reduce((a, x) => a + cost(CREATORS.find((y) => y.id === x.id)), 0);
  return (
    <Screen title="Parcels to creators" sub="December">
      <p className="t-xl b8 mk-say">3 parcels cost you Rs {fmt(sum)} this month. 1 of 5 videos is there.</p>
      <div className="mt12"><Chips items={[{ id: 'all', label: 'All', n: 3 }, { id: 'way', label: 'On the way', n: 1 }, { id: 'got', label: 'Arrived', n: 2 }]} value={f} onChange={setF} /></div>
      <div className="mk-slips">{list.map((x) => <Slip key={x.id} onOpen={() => app.go('pr-person', { id: x.id }, { push: true })} stub={<><Vids n={x.c.videos} of={x.c.of} /><span className="grow t-sm">{x.c.videos} of {x.c.of} {x.c.of === 1 ? 'video' : 'videos'}</span>{x.at === 4 && x.c.videos < x.c.of ? <Btn size="sm" onClick={() => app.toast(`Asked ${x.c.name} on WhatsApp`)}>Ask</Btn> : <Btn size="sm" kind="quiet" onClick={() => app.note('The tracking page')}>Track</Btn>}</>}>
        <div className="row between"><span className="row g8"><Code size={24}>#{x.o}</Code><Tag>PR</Tag></span><Courier k={x.courier} /></div>
        <div className="row g12 mt8"><City c={x.c.city} size={34} /><span className="grow"><b className="cut" style={{ display: 'block' }}>{x.c.name}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{x.c.got}</span></span><span className="r"><Money v={cost(x.c)} size={22} /><span className="t-sm muted" style={{ display: 'block' }}>your cost</span></span></div>
        <Route at={x.at} style={{ marginTop: 13 }} /><span className="t-sm muted" style={{ display: 'block', marginTop: 6 }}>{x.t}</span></Slip>)}</div>
    </Screen>
  );
}
export function PrCampaigns() {
  const app = useApp(); const [list, set] = useState(FORMS);
  const add = () => app.open(<NewForm onAdd={(t) => { set([{ id: `n${t}`, t, say: 'Tell us what you would show.', link: `meher-lane/${t.toLowerCase().replace(/[^a-z]+/g, '-')}`, asks: 0, yes: 0, videos: 0, since: 'today', on: true }, ...list]); app.close(); app.toast('The form is open. Copy the link'); }} />);
  const menu = (x) => app.open(<ActionSheet title={x.t} items={[{ label: 'See the form', icon: ExternalLink, to: 'pr-apply' }, { label: x.on ? 'Close the form' : 'Open it again', icon: x.on ? X : Check, onClick: () => set(list.map((y) => (y.id === x.id ? { ...y, on: !y.on } : y))) }, { label: 'Delete', icon: Trash2, tone: 'stop', onClick: () => app.open(<ConfirmSheet title={`Delete “${x.t}”?`} yes="Delete the form" onYes={() => { set(list.filter((y) => y.id !== x.id)); app.close(); app.toast('Deleted'); }}>The link stops working. People and parcels stay in your list.</ConfirmSheet>) }]} />);
  return (
    <Screen title="Campaigns and forms" sub="One link per idea. Put it in your bio" foot={<Btn kind="go" full icon={Plus} onClick={add}>New campaign</Btn>}>
      <div className="mk-forms">{list.map((x) => <section key={x.id} className={cx('card', !x.on && 'off')}>
        <div className="row between"><Tag tone={x.on ? 'go' : undefined}>{x.on ? 'Open' : 'Closed'}</Tag><IconBtn icon={MoreVertical} label={`More for ${x.t}`} onClick={() => menu(x)} /></div>
        <h2>{x.t}</h2><p className="muted">{x.say}</p>
        <div className="mk-three"><span><b className="code">{x.asks}</b>asked</span><span><b className="code">{x.yes}</b>got a parcel</span><span><b className="code">{x.videos}</b>videos</span></div>
        {x.on && <><div className="mk-link"><Link2 size={18} /><span className="cut">codesapp.pk/pr/{x.link}</span></div><div className="row g8"><Btn grow icon={Copy} onClick={() => app.toast('Link copied')}>Copy link</Btn><Btn grow icon={Share2} onClick={() => app.note('Share')}>Share</Btn></div></>}
      </section>)}</div>
    </Screen>
  );
}
function NewForm({ onAdd }) {
  const [t, setT] = useState(''); const q = ['Instagram or TikTok name', 'What would you show?', 'Which product?', 'Address for the parcel'];
  return <Sheet title="New campaign" foot={<Btn kind="go" full disabled={!t} onClick={() => onAdd(t)}>{t ? 'Open the form' : 'Give it a name'}</Btn>}><div className="stack"><Field label="Name" value={t} onChange={setT} placeholder="Spring lawn" /><Field label="What people read first" area={2} placeholder="Show one piece in one video. We send it for free." /><div><span className="lbl">The form asks for</span><ul className="mk-q">{q.map((x) => <li key={x}><Check size={17} className="c-go" />{x}</li>)}</ul></div></div></Sheet>;
}
