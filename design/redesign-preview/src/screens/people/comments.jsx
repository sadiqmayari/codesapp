import { useState } from 'react';
import { CheckCheck, EyeOff, Filter, MessageCircle, MoreVertical, RefreshCw, SendHorizontal, Ticket } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Channel, Chip, Empty, IconBtn, Link, Pic, Screen, Sheet, Tag, useApp } from '../../kit/index.jsx';
import { prod } from '../../data/shop.js';
import { ADS } from '../../data/facts.js';
import { ago } from '../chats/chats.jsx';
import { COMMENTS, COMMENTS_DONE } from './data.js';

const CHN = { fb: 'Facebook', ig: 'Instagram', tt: 'TikTok', yt: 'YouTube' };
const RATIO = { tt: '9/16', yt: '16/9' };
/* a complaint first, then questions, each by how long they wait */
const rank = (a, b) => (b.kind === 'bad') - (a.kind === 'bad') || b.ago - a.ago;
/* TikTok and YouTube have no private messages for shops */
const priv = (c) => c.ch === 'fb' || c.ch === 'ig';

/** The post the comment is under, as you would see it in the feed. */
function Post({ c, all, open }) {
  const ad = ADS.campaigns.find((x) => x.p === c.p && c.ad);
  const same = all.filter((x) => x.p === c.p && x.id !== c.id);
  return (
    <div className="stack">
      <div className="pp-post"><Pic p={prod(c.p)} ratio={RATIO[c.ch] || '4/5'} play={!!c.dur} dur={c.dur} text={c.post} /></div>
      <div><b className="b7">{c.ad ? 'Ad' : 'Post'} on {CHN[c.ch]}</b><p className="t-sm muted">{c.ad && ad ? `Brings back Rs ${ad.per} for every rupee this month` : 'Not an ad'}</p></div>
      {same.length > 0 && <div><span className="t-sm muted b6">Also under this one</span>{same.map((x) => <button type="button" key={x.id} className="pp-also" onClick={() => open(x)}><Channel k={x.ch} size={18} /><span className="grow cut">{x.t}</span></button>)}</div>}
    </div>
  );
}

function Comment({ c, on, focus, answer, hide, post }) {
  const app = useApp();
  const [v, setV] = useState(null);
  const wait = !c.re && !c.hidden;
  const text = v ?? c.ai ?? '';
  const more = () => app.open(<ActionSheet title={c.who} sub={`On “${c.post}”`} items={[
    priv(c) && { label: 'Answer in private', sub: 'Opens a chat with them', icon: MessageCircle, to: 'chat', p: { id: 'rabail' } },
    { label: 'Open a ticket', icon: Ticket, to: 'ticket-new' },
    { label: c.hidden ? 'Show it again' : 'Hide the comment', sub: 'Only they and their friends still see it', icon: EyeOff, onClick: () => hide(c) },
  ]} />);
  return (
    <article className={`card pp-cm ${on ? 'on' : ''}`}>
      <div className="row top g12">
        <button type="button" className="pp-cm-p" aria-label={`Open the post ${c.post}`} onClick={() => post(c)}><Pic p={prod(c.p)} ratio="4/5" round={6} /><span className="chn"><Channel k={c.ch} size={21} /></span></button>
        <button type="button" className="grow pp-cm-t" onClick={() => focus(c.id)}>
          <span className="row g8"><b className="b7 cut">{c.who}</b>{c.kind === 'bad' && <Tag tone="stop">Complaint</Tag>}{wait ? <span className={`wt end ${c.ago >= 45 ? 'stop' : c.ago >= 15 ? 'wait' : ''}`}>{ago(c.ago)}</span> : <span className="t-sm muted end nw">{ago(c.ago)}</span>}</span>
          <span className="pp-cm-w">{c.t}</span>
          <span className="t-sm muted cut" style={{ display: 'block' }}>{c.ad ? 'On your ad' : 'On your post'} {c.post}</span>
        </button>
      </div>
      {c.re && <div className="pp-re"><span className="t-sm muted b6">{c.by} answered</span>{c.re}</div>}
      {c.hidden && <div className="row between pp-re"><span className="muted">Hidden by AI, looked like spam</span><Link onClick={() => hide(c)}>Show it</Link></div>}
      {wait && on && (
        <div className="pp-ansbox">
          <div className="row g8">{c.ai ? <><Tag ai>AI</Tag><span className="t-sm muted grow">Suggested answer, everyone can read it</span></> : <span className="t-sm muted grow">AI does not know this one. Answer once, and it remembers.</span>}</div>
          <textarea rows={app.wide ? 2 : 3} value={text} aria-label={`Answer to ${c.who}`} placeholder="Write an answer everyone can read" onInput={(e) => setV(e.target.value)} />
          <div className="row g8">
            <Btn kind="ink" grow icon={SendHorizontal} disabled={!text.trim()} onClick={() => answer(c, text)}>Answer</Btn>
            {priv(c) ? <Btn icon={MessageCircle} to="chat" p={{ id: 'rabail' }}>In private</Btn> : c.kind === 'bad' ? <Btn icon={Ticket} to="ticket-new">Ticket</Btn> : null}
            <IconBtn icon={MoreVertical} label="More" paper onClick={more} />
          </div>
        </div>
      )}
    </article>
  );
}

export function Comments() {
  const app = useApp();
  const [rows, setRows] = useState([...COMMENTS, ...COMMENTS_DONE]);
  const [f, setF] = useState('wait'); const [ch, setCh] = useState(null);
  const [on, setOn] = useState('m1');
  const wait = rows.filter((c) => !c.re && !c.hidden);
  const list = [...({ wait, all: rows.filter((c) => !c.hidden), hidden: rows.filter((c) => c.hidden) }[f])].filter((c) => !ch || c.ch === ch).sort(f === 'wait' ? rank : (a, b) => a.ago - b.ago);
  const patch = (id, x) => setRows((r) => r.map((c) => (c.id === id ? { ...c, ...x } : c)));
  const next = (c) => { const q = wait.filter((x) => x.id !== c.id).sort(rank); if (q[0]) setOn(q[0].id); };
  const answer = (c, t) => { patch(c.id, { re: t, by: 'You' }); next(c); app.toast(`Answered ${c.who} on ${CHN[c.ch]}`, { undo: () => { patch(c.id, { re: undefined }); setOn(c.id); } }); };
  const hide = (c) => { patch(c.id, { hidden: !c.hidden }); if (!c.hidden) next(c); app.toast(c.hidden ? 'Everyone sees it again' : 'Comment hidden', { undo: () => patch(c.id, { hidden: c.hidden }) }); };
  const post = (c) => (app.wide ? setOn(c.id) : app.open(<Sheet title={c.post} sub={`${c.ad ? 'Ad' : 'Post'} on ${CHN[c.ch]}`}><Post c={c} all={rows} open={(x) => { app.close(); setF(x.re || x.hidden ? 'all' : 'wait'); setOn(x.id); }} /></Sheet>));
  const cur = list.find((c) => c.id === on) || list[0];
  const chan = () => app.open(<Sheet title="Show comments from" flush>{[null, 'fb', 'ig', 'tt', 'yt'].map((k) => <button type="button" key={k || 'all'} className="li li-sep" aria-selected={ch === k} onClick={() => { setCh(k); app.close(); }}>{k ? <Channel k={k} size={26} /> : <Filter size={24} />}<span className="grow li-t">{k ? CHN[k] : 'All of them'}</span><span className="code muted" style={{ fontSize: 20 }}>{wait.filter((c) => !k || c.ch === k).length}</span></button>)}</Sheet>);
  return (
    <Screen head="chats" actions={<IconBtn icon={RefreshCw} label="Look for new comments" onClick={() => app.toast('Nothing new since 12:34')} />}
      aside={app.wide && cur ? <aside className="pane ctx pp-aside"><Post c={cur} all={rows} open={(x) => setOn(x.id)} key={cur.p + cur.ch} /></aside> : null}>
      <div className="side">
        <Chip on={f === 'wait'} n={wait.length} onClick={() => setF('wait')}>Waiting</Chip><Chip on={f === 'all'} onClick={() => setF('all')}>All</Chip><Chip on={f === 'hidden'} onClick={() => setF('hidden')}>Hidden</Chip>
        <Chip icon={ch ? undefined : Filter} on={!!ch} onClick={chan}>{ch ? <><Channel k={ch} size={18} />{CHN[ch]}</> : 'From'}</Chip>
      </div>
      <div className="stack pp-cms">
        {list.map((c) => <Comment key={c.id} c={c} on={cur?.id === c.id} focus={setOn} answer={answer} hide={hide} post={post} />)}
      </div>
      {!list.length && <Empty icon={CheckCheck} title={f === 'hidden' ? 'Nothing hidden' : 'Everyone has an answer'}>New comments under your ads and posts land here.</Empty>}
    </Screen>
  );
}
