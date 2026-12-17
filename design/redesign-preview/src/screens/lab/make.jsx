/* Growth Lab: make something, what works, rivals, memory, style. */
import { useEffect, useState } from 'react';
import { Check, Plus, RotateCcw, X } from 'lucide-react';
import { ActionSheet, Btn, Card, Chip, Choose, Empty, Field, Link, Meter, Money, Note, Pic, Row, Screen, Seg, Sheet, Spark, Tag, WaBubble, fmt, useApp } from '../../kit/index.jsx';
import { PRODUCTS, prod } from '../../data/shop.js';
import { cx, setLab, useLab } from './team.jsx';

/* ------------------------------------------------------- make something */
const KIND = [{ id: 'video', label: 'A video', sub: '15 to 20 seconds' }, { id: 'post', label: 'A post', sub: 'Picture and text', steps: ['Picks a photo', 'Writes the text', 'Checks price and words'] }, { id: 'msg', label: 'A message', sub: 'For WhatsApp', steps: ['Picks the people', 'Fills an approved text', 'Checks who said STOP'] }, { id: 'text', label: 'A product text', sub: 'For your shop', steps: ['Reads the product', 'Writes the text', 'Checks every fact'] }];
/* Who speaks in a video decides what it costs and what has to be done. */
const WHO = [
  { id: 'none', label: 'No one, only music', cost: 600, steps: ['Picks the music', 'Moves your photo', 'Puts the words on it', 'Checks price and sound'] },
  { id: 'voice', label: 'A voice', cost: 900, steps: ['Writes what is said', 'Speaks it', 'Moves your photo', 'Puts the words on it', 'Checks price and sound'] },
  { id: 'face', label: 'A presenter', cost: 1900, steps: ['Writes what is said', 'Speaks it', 'Lets the presenter say it', 'Puts the words on it', 'Checks price and sound'] },
];
const SPEAK = [{ id: 'calm', label: 'Calm woman' }, { id: 'young', label: 'Young woman' }, { id: 'warm', label: 'Warm man' }];
const ANGLE = [{ id: 'made', label: 'How it is made' }, { id: 'use', label: 'How you use it' }, { id: 'gift', label: 'As a gift' }, { id: 'price', label: 'What it costs' }];
const LINE = { made: ['Every line is pressed by hand.', 'Har lakeer haath se chhapi jati hai.'], use: ['One piece, five ways to use it.', 'Aik cheez, paanch tareeqe.'], gift: ['For the one who has everything.', 'Us ke liye jis ke paas sab kuch hai.'], price: ['Good things do not have to cost much.', 'Achi cheez mehngi nahi hoti.'] };
export function Studio() {
  const app = useApp(); const lab = useLab(); const [k, setK] = useState('video'); const [p, setP] = useState('mug'); const [a, setA] = useState('use'); const [step, setStep] = useState(-1); const [take, setTake] = useState(0); const [who, setWho] = useState('voice'); const [voice, setVoice] = useState('calm'); const W = WHO.find((y) => y.id === who); const vid = k === 'video'; const face = vid && who === 'face'; const kind = { ...KIND.find((y) => y.id === k), ...(vid && { steps: W.steps }) }; const x = prod(p); const run = step >= 0 && step < kind.steps.length; const ready = step >= kind.steps.length;
  useEffect(() => { if (!run) return undefined; const t = setTimeout(() => setStep(step + 1), 650); return () => clearTimeout(t); }, [step, run]);
  const line = LINE[a][take % 2]; const use = { video: face ? ['Put it up for your yes', 'ad'] : ['Use it in an ad', 'ad'], post: ['Put it on Friday', 'post'], msg: ['Put it up for your yes', 'msg'], text: ['Put it in the shop', 'text'] }[k];
  /* A person on screen always waits for a yes, so it becomes a letter there. */
  const ask = () => {
    const id = `vid${lab.more.length}`; const w = { id, kind: 'vid', p, line, who: 'Pictures and video', short: `A presenter shows ${x.title.toLowerCase()}`, t: `Use the presenter for ${x.title.toLowerCase()}`, why: ['You asked for it just now.', 'A made person speaks, not somebody from your team.'], cost: `Rs ${fmt(W.cost)}, already made`, risk: 'Some people do not like made faces. Look at the first comments.', ok: ['The price is the one in your shop', 'No word from your “never” list'], yes: 'Yes, it may be used', did: 'The video is in your library' };
    setLab(app, { more: [...lab.more, w] }); app.toast('It waits under “For your yes”', { undo: () => setLab(app, { more: lab.more }) }); app.go('lab-approvals', {}, { push: true });
  };
  const made = (
    <Card title="Made before" pad={false} link={<Link to="content">All</Link>}><div className="lb-grid">{[['shawl', 'Hands on cloth', 18, 1], ['kurta', 'Try-on, window light', 15, 1], ['cushion', 'Three rooms', 0], ['throw', 'Slow zoom', 12, 1]].map(([id, t, d, v]) => <button type="button" key={t} onClick={() => app.open(<Sheet title={t} sub={prod(id).title} foot={<Btn kind="ink" full to="campaign-new">Use it in an ad</Btn>}><Pic p={prod(id)} ratio="4/5" play={!!v} dur={d ? `0:${d}` : undefined} /></Sheet>)}><Pic p={prod(id)} ratio="4/5" play={!!v} dur={d ? `0:${d}` : undefined} /><small>{t}</small></button>)}</div></Card>
  );
  const result = (
    <section className="card lb-res">
      {k === 'video' && <Pic p={x} ratio="4/5" play dur="0:18" text={line} />}
      {k === 'post' && <><Pic p={x} ratio="4/3" /><p>{line} {x.title}, Rs {fmt(x.price)}. Delivery all over Pakistan, pay at the door.</p></>}
      {k === 'msg' && <div className="lb-wa"><WaBubble pic={x} body={`Salam Ayesha. ${line} ${x.title}, Rs ${fmt(x.price)}. Shall we keep one for you?`} buttons={['Show me', 'Stop messages']} /></div>}
      {k === 'text' && <div className="lb-txt"><b>{x.title}, {x.variant.toLowerCase()}</b><p>{line} Made in small numbers and checked by hand before it leaves our table.</p><p className="muted">Rs {fmt(x.price)}. Delivery in 2 to 4 days. Change it within 7 days.</p></div>}
      <div className="lb-chk"><Check size={17} strokeWidth={3} />{vid && who !== 'none' ? `${SPEAK.find((y) => y.id === voice).label}${face ? ', on screen' : ''}. ` : ''}Price is the one in your shop. No word you never use.</div>
    </section>
  );
  return (
    <Screen title={ready ? 'Here it is' : run ? 'Being made' : 'Make something'} sub={ready || run ? `${kind.label}, ${x.title.toLowerCase()}` : 'You say what, it does the work'} back={ready || run ? () => setStep(-1) : undefined}
      foot={ready ? <><Btn icon={RotateCcw} onClick={() => { setTake(take + 1); setStep(0); }}>Another one</Btn><Btn kind="go" grow onClick={() => { setStep(-1); if (face) return ask(); app.toast(k === 'text' ? 'The new text is in your shop' : k === 'video' ? 'The video is in your library' : 'It waits under “For your yes”', { undo: () => {} }); if (k === 'video') app.go('campaign-new', {}, { push: true }); }}>{use[0]}</Btn></> : run ? <Btn full onClick={() => setStep(-1)}>Stop</Btn> : <Btn kind="go" full onClick={() => setStep(0)}>Make {kind.label.toLowerCase()}{vid ? `, about Rs ${fmt(W.cost)}` : ''}</Btn>}>
      {run ? <section className="card lb-run"><Pic p={x} ratio="4/3" /><ol>{kind.steps.map((t, i) => <li key={t} className={i < step ? 'd' : i === step ? 'now' : ''}><i>{i < step && <Check size={14} strokeWidth={4} />}</i>{t}</li>)}</ol><p className="t-sm muted">{k === 'video' ? 'In the real app this takes about 6 minutes. You can leave the page.' : 'A few seconds.'}</p></section>
        : ready ? <div className={app.wide ? 'w2' : 'stack'}>{result}{app.wide && made}</div>
          : <div className={app.wide ? 'w21' : 'stack'}><section className="card lb-form">
            <div className="lb-kinds" role="radiogroup">{KIND.map((o) => <button type="button" key={o.id} role="radio" aria-checked={o.id === k} onClick={() => setK(o.id)}><b>{o.label}</b><small>{o.sub}</small></button>)}</div>
            <span className="lbl">About</span><div className="side lb-ps">{PRODUCTS.filter((o) => o.on > 0).slice(0, 8).map((o) => <button type="button" key={o.id} aria-pressed={o.id === p} onClick={() => setP(o.id)}><Pic p={o} ratio="1/1" /><small>{o.title}</small></button>)}</div>
            <span className="lbl mt16">Say</span><div className="row g8 wrap">{ANGLE.map((o) => <button type="button" key={o.id} className="chip" aria-pressed={o.id === a} onClick={() => setA(o.id)}>{o.label}</button>)}</div>
            {vid && <><span className="lbl mt16">Who speaks?</span><div className="row g8 wrap">{WHO.map((o) => <Chip key={o.id} on={o.id === who} onClick={() => setWho(o.id)}>{o.label}</Chip>)}</div>
              {who !== 'none' && <><span className="lbl mt16">With which voice?</span><div className="row g8 wrap">{SPEAK.map((o) => <Chip key={o.id} on={o.id === voice} onClick={() => setVoice(o.id)}>{o.label}</Chip>)}</div></>}{face && <p className="t-sm muted mt8">A person on screen always needs your yes before anybody sees it.</p>}</>}
            {p === 'shawl' && a === 'made' && <Note tone="wait">You used this idea on 9 December. People get tired of the same one within 3 weeks.</Note>}</section>{made}</div>}
    </Screen>
  );
}

/* ------------------------------------------------------------- what works */
const RANK = [['shawl', 'Hands on cloth', 3.5, 214000, 'Works', 41, 22], ['throw', 'Slow zoom', 3.4, 126000, 'Works', 38, 19], ['pyjama', 'Kids jump on bed', 2.6, 92000, 'Works', 44, 15], ['mug', 'Unboxing', 2.4, 104000, 'Gets tired', 33, 12], ['kurta', 'Try-on, mirror', 1.9, 64000, 'Too early to say', 29, 11], ['lamp', 'Lamp on table', 1.6, 98000, 'Does not work', 14, 4]];
const TONE = { Works: 'go', 'Gets tired': 'wait', 'Does not work': 'stop' };
export function Creative() {
  const app = useApp(); const [open, setOpen] = useState(null);
  return (
    <Screen title="What works" sub="From 21 ads since October" foot={<Btn kind="go" full to="lab-studio">Make one like this</Btn>}>
      <div className={app.wide ? 'w12' : 'stack'}>
        <section className="card lb-rec"><small>Your recipe</small><ol><li><b>Start with the hands.</b> 41 of 100 people stay longer than 3 seconds, with a product alone 14.</li><li><b>Show the price after 3 seconds,</b> not at the start.</li><li><b>Real light from a window.</b> Studio pictures lost every time.</li><li><b>Stay under 18 seconds.</b></li></ol><p className="t-sm muted">Written again every night. Last change: Sunday, the price rule.</p></section>
        <Card title="Best first" pad={false}>{RANK.map(([p, t, v, sp, w, hook, hold], i) => <div key={t} className="lb-rk"><button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><span className="lb-n">{i + 1}</span><span className="lb-pic"><Pic p={prod(p)} ratio="1/1" play={p !== 'lamp'} /></span><span className="grow"><b>{t}</b><span className="t-sm">{TONE[w] ? <span className={`c-${TONE[w]} b6`}>{w}</span> : <span className="muted">{w}</span>}</span></span><span className="lb-per"><b className="code">{v.toFixed(1)}</b><small>back per rupee</small></span></button>
          {open === i && <div className="lb-det"><span><small>Stay 3 seconds</small><b className="code">{hook}%</b></span><span><small>See all of it</small><b className="code">{hold}%</b></span><span><small>Spent</small><Money v={sp} size={21} /></span></div>}</div>)}</Card>
      </div>
    </Screen>
  );
}

/* ----------------------------------------------------------------- rivals */
export const RIV = [
  { id: 'bano', n: 'Bano Weaves', s: 'Shawls and throws', ads: 14, fresh: 2, say: 'Two new shawl ads today, both with the price in the first second', long: ['Shawl on a chair', 47], down: ['Wool shawl', 3200, 2690], pts: [3200, 3200, 3200, 2950, 2950, 2690], up: 1 },
  { id: 'indus', n: 'Indus Table', s: 'Mugs and plates', ads: 6, fresh: 0, say: 'Sells mugs in sets of four now, Rs 3,900', long: ['Four mugs, one tray', 33], down: ['Mug, single', 1250, 1250], pts: [1250, 1250, 1250, 1250, 1250, 1250] },
  { id: 'nanhay', n: 'Nanhay Log', s: 'Clothes for kids', ads: 9, fresh: 1, say: 'Pyjamas for Rs 1,190 since Monday, yours cost Rs 1,290', long: ['Two brothers', 61], down: ['Pyjama set', 1450, 1190], pts: [1450, 1450, 1390, 1390, 1190, 1190] },
];
export function Rivals() {
  const app = useApp(); const [l, setL] = useState(RIV); const [read, setRead] = useState(false);
  const add = (n) => { const x = { id: `r${l.length}`, n, s: 'Reading their page', ads: 0, fresh: 0, say: 'First news tomorrow morning', long: ['·', 0], down: ['·', 0, 0], pts: [1, 1] }; setL([...l, x]); app.toast(`${n} is on the list`, { undo: () => setL(l) }); };
  return (
    <Screen title="Rivals" sub={`${l.length} shops, read today at 7:00`} foot={<Btn kind="ink" full icon={Plus} onClick={() => app.open(<AddRival add={add} />)}>Watch another shop</Btn>}>
      <section className="card lb-brief"><small>This week in two lines</small><p>Shawls got cheaper at <b>Bano Weaves</b>, by Rs 510. They push hard: 14 ads at once. Nobody shows how the cloth is made, that is still yours.</p></section>
      <div className={app.wide ? 'w3' : 'stack'}>{l.map((r) => <button type="button" key={r.id} className="card lb-rv" onClick={() => app.go('lab-rival', { id: r.id }, { push: true })}><span className="row between"><b>{r.n}</b>{r.fresh > 0 && !read && <Tag tone="move">{r.fresh} new</Tag>}</span><small>{r.s}</small><p>{r.say}</p><span className="lb-rf"><span><b className="code">{r.ads}</b> ads running</span>{r.down[1] > r.down[2] && <span><b className="code">−Rs {fmt(r.down[1] - r.down[2])}</b> {r.down[0].toLowerCase()}</span>}</span></button>)}</div>
      <p className="t-sm muted" style={{ padding: '0 4px' }}>Only things everybody can see: their shop and their public ads. Nothing is copied.</p>
    </Screen>
  );
}
function AddRival({ add }) { const app = useApp(); const [t, setT] = useState(''); return <Sheet title="Watch a shop" foot={<Btn kind="go" full disabled={!t.trim()} onClick={() => { app.close(); add(t.trim()); }}>{t.trim() ? `Watch ${t.trim()}` : 'Write a name first'}</Btn>}><Field label="Name or website" value={t} onChange={setT} placeholder="shopname.example" hint="Up to 15 shops. You hear about new ads and lower prices." /></Sheet>; }
export function Rival() {
  const app = useApp(); const r = RIV.find((x) => x.id === app.p.id) || RIV[0]; const my = { bano: ['shawl', 'throw', 'shawl'], indus: ['mug', 'mug', 'mug'], nanhay: ['pyjama', 'pyjama', 'blocks'] }[r.id];
  const more = () => app.open(<ActionSheet title={r.n} items={[{ label: 'Read it again now', onClick: () => app.toast('Reading, about a minute') }, { label: 'Stop watching', tone: 'stop', onClick: () => { app.back(); app.toast(`${r.n} is off the list`, { undo: () => {} }); } }]} />);
  return (
    <Screen title={r.n} sub={r.s} actions={<Btn size="sm" onClick={more}>More</Btn>}>
      <div className={app.wide ? 'w21' : 'stack'}>
        <Card title={`${r.ads} ads are running`} pad={false}><div className="lb-grid three">{[[r.long[0], r.long[1], 1], ['Price first', r.fresh ? 1 : 12, 1], ['Two for one', 9, 0]].map(([t, d, v], i) => <button type="button" key={t} onClick={() => app.note('Their ad in the public ad library')}><Pic p={prod(my[i])} ratio="4/5" play={!!v} /><b>{t}</b><small>{d === 1 ? 'Since today' : `For ${d} days`}</small></button>)}</div><p className="lb-foot">“{r.long[0]}” runs the longest. An ad nobody stops for {r.long[1]} days usually earns.</p></Card>
        <div className="stack">
          <Card title={r.down[0]}><div className="row between"><span>{r.down[1] !== r.down[2] && <s className="muted">Rs {fmt(r.down[1])}</s>}<br /><Money v={r.down[2]} size={38} /></span><Spark pts={r.pts[0] === r.pts[5] ? [1, 1, 1, 1, 1, 1.001] : r.pts} w={130} h={54} /></div><p className="muted mt8">{r.down[1] === r.down[2] ? 'The same price for six weeks.' : 'Two steps down in six weeks.'} Yours costs Rs {fmt(prod(my[0]).price)}.</p></Card>
          <Card ai title="What we can learn"><p style={{ lineHeight: 1.45, marginBottom: 12 }}>{{ bano: 'They talk about the price only. Keep your price and show the hand that prints: your best ad does that already.', indus: 'Sets lift the order. Two mugs with a free box would cost you Rs 60 and bring the order above Rs 2,300.', nanhay: 'Do not follow the price, you would lose Rs 100 on each. Their ads never show sizes, and 9 of your tickets are about size.' }[r.id]}</p><Btn size="sm" to="lab-studio">Make something from this</Btn></Card>
        </div>
      </div>
    </Screen>
  );
}

/* ----------------------------------------------------------------- memory */
const KNOW = [['Videos that start with hands keep people twice as long.', '9 of 11 ads', 'Until March'], ['Friday at 19:30 is the best hour for a post.', '7 weeks in a row', 'Until February'], ['Messages to Karachi work better in Roman Urdu.', '38 orders against 21', 'Until April'], ['Lamps do not sell from cold ads.', '3 ads, Rs 98,000 spent', 'Until May']];
export function Memory() {
  const app = useApp(); const [never, setNever] = useState(['Never promise a delivery day', 'Never show children’s faces', 'Do not write “best price”']); const [l, setL] = useState(KNOW); const [t, setT] = useState('');
  const add = () => { const x = t.trim(); if (!x) return; setNever([x, ...never]); setT(''); app.toast('It will never do this', { undo: () => setNever(never) }); };
  return (
    <Screen title="Memory" sub="What the team has learned about your shop">
      <div className={app.wide ? 'w2' : 'stack'}>
        <section className="card lb-nev"><h2>Never do this</h2><form onSubmit={(e) => { e.preventDefault(); add(); }}><input value={t} onInput={(e) => setT(e.target.value)} placeholder="Write a rule" aria-label="Write a rule" /><Btn kind="ink" disabled={!t.trim()} onClick={add}>Add</Btn></form>
          {never.map((x) => <div key={x} className="lb-nr"><X size={18} strokeWidth={3} /><span className="grow">{x}</span><button type="button" onClick={() => { setNever(never.filter((y) => y !== x)); app.toast('The rule is gone', { undo: () => setNever(never) }); }} aria-label={`Remove: ${x}`}>Remove</button></div>)}</section>
        <section className="card lb-mem"><h2>It found out</h2>{l.map(([a, proof, until]) => <div key={a}><p>{a}</p><div className="row between"><small>{proof}. {until}</small><button type="button" onClick={() => { setL(l.filter((y) => y[0] !== a)); app.toast('It forgets this', { undo: () => setL(l) }); }}>Not true</button></div></div>)}{!l.length && <Empty title="Nothing yet">New lessons come on Sunday evening.</Empty>}</section>
      </div>
    </Screen>
  );
}

/* ------------------------------------------------------------------ style */
const VOICE = { calm: ['Calm', 'Printed by hand in Sindh. It gets softer with every wash.'], warm: ['Warm', 'We made this one for cold evenings and long chai. You will not want to take it off.'], crisp: ['Short', 'Hand printed. Warm. Rs 2,450.'] };
const Words = ({ l, set, hint }) => { const [t, setT] = useState(''); const add = () => { if (t.trim()) set([...l, t.trim()]); setT(''); }; return <div className="lb-words">{l.map((w) => <button type="button" key={w} aria-label={`Remove ${w}`} onClick={() => set(l.filter((x) => x !== w))}>{w}<X size={15} /></button>)}<form onSubmit={(e) => { e.preventDefault(); add(); }}><input value={t} onInput={(e) => setT(e.target.value)} onBlur={add} placeholder={hint} aria-label={hint} /></form></div>; };
export function Brand() {
  const app = useApp(); const [v, setV] = useState('calm'); const [yes, setYes] = useState(['by hand', 'block print', 'small numbers']); const [no, setNo] = useState(['cheap', 'hurry', 'luxury']); const [who, setWho] = useState('Women of 24 to 45 in big cities who like things made by people'); const [look, setLook] = useState('win'); const [touch, setTouch] = useState(false);
  const up = (f) => (x) => { f(x); setTouch(true); }; const say = VOICE[v][1];
  return (
    <Screen title="Your style" sub="Everything it makes follows this" foot={touch ? <Btn kind="go" full onClick={() => { setTouch(false); app.toast('Saved. New things follow it at once'); }}>Save your style</Btn> : null}>
      <div className={app.wide ? 'w12' : 'stack'}>
        <section className="card lb-sam"><Pic p={prod('shawl')} ratio={app.wide ? '4/5' : '4/3'} /><blockquote>{say}</blockquote><small className="muted">This is how it sounds now</small></section>
        <div className="stack">
          <Card title="Voice"><Seg value={v} onChange={up(setV)} items={Object.entries(VOICE).map(([id, [label]]) => ({ id, label }))} /><div className="mt16"><Field area label="Who you talk to" value={who} onChange={up(setWho)} /></div></Card>
          <Card title="Words you like"><Words l={yes} set={up(setYes)} hint="Add a word" /></Card>
          <Card title="Words you never use"><Words l={no} set={up(setNo)} hint="Add a word" /></Card>
          <Card title="Pictures"><div className="lb-look" role="radiogroup">{[['win', 'Window light', 'shawl'], ['plain', 'Plain wall', 'mug'], ['home', 'In a home', 'cushion']].map(([id, t, p]) => <button type="button" key={id} role="radio" aria-checked={look === id} onClick={() => up(setLook)(id)}><Pic p={prod(p)} ratio="1/1" /><small>{t}</small></button>)}</div></Card>
          <Card title="Is the shop new?" pad={false}><Row title="Start from zero with a plan" sub="Eight questions, then the first 30 days are planned" onClick={() => app.toast('Meher Lane sells already, so this is not needed')} wrap /></Card>
        </div>
      </div>
    </Screen>
  );
}
