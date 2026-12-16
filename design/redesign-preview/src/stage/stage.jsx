import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, LayoutGrid, Monitor, Moon, Palette, Play, RotateCcw, Search, Smartphone, Sun, X } from 'lucide-react';
import { App, Mark, createStore } from '../kit/index.jsx';
import { initShop } from '../data/shop.js';
import { ROLES } from '../data/menu.js';
import { GROUPS, JOBS as ALL_JOBS, groups, registry, screens } from '../screens/index.js';
import { Style } from './style.jsx';

const mem = {
  get: (k, d) => { try { return localStorage.getItem(`ca-preview-${k}`) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`ca-preview-${k}`, v); } catch { /* private window */ } },
};
const VIEWS = { 'view-laptop': 'laptop', 'view-all': 'all', 'view-style': 'style' };
const fromHash = () => { const h = location.hash.slice(1); return VIEWS[h] ? { view: VIEWS[h] } : registry[h] ? { id: h } : {}; };
const setHash = (h, push) => { try { history[push ? 'pushState' : 'replaceState'](null, '', `#${h}`); } catch { /* not allowed in this frame */ } };

const JOBS = ALL_JOBS.filter((j) => registry[j.at]);
const ABOUT = {
  owner: 'Money today, then what is stuck', agent: 'The next customer to answer', desk: 'Orders to confirm and book', dispatch: 'Load sheets and returns',
  packer: 'Camera ready to scan', finance: 'Payouts to check', hr: 'Who is in and who is late', content: 'The content board',
};

export function Stage() {
  const [w, setW] = useState(window.innerWidth);
  useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const init = useMemo(fromHash, []);
  const [role, setRoleRaw] = useState(() => { const r = mem.get('role', 'owner'); return ROLES[r] ? r : 'owner'; });
  const [theme, setThemeRaw] = useState(() => (mem.get('theme', 'light') === 'dark' ? 'dark' : 'light'));
  const [view, setView] = useState(init.view || 'phone');
  const [cur, setCur] = useState(init.id || ROLES[role].home);
  const [asked, setAsked] = useState(() => mem.get('asked', '') === '1' || !!init.id);
  const [job, setJob] = useState(null);
  const [run, setRun] = useState(0);
  const store = useMemo(() => createStore(initShop), [run]);
  const nav = useRef(null);
  const depth = useRef(1);
  const small = w < 1024;

  const setRole = (r) => { mem.set('role', r); setRoleRaw(r); setCur(ROLES[r].home); };
  const setTheme = (t) => { mem.set('theme', t); setThemeRaw(t); };
  const onNav = useCallback((id, p, d) => { setCur(id); setHash(id, d > depth.current); depth.current = d; }, []);
  useEffect(() => {
    /* The phone's own Back button steps back inside the app. */
    const f = () => {
      const h = fromHash();
      const a = nav.current;
      if (!a) return;
      if (a.sheet) { a.close(); setHash(a.id, true); } else if (a.depth > 1) a.back(); else if (h.id && h.id !== a.id) a.go(h.id);
    };
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  /* Open any screen from the index or the wall, as someone who may see it. */
  const show = (id) => {
    const d = registry[id];
    const who = d.roles && !d.roles.includes(role) ? d.roles[0] : role;
    if (who !== role) { mem.set('role', who); setRoleRaw(who); }
    setCur(id); setHash(id, false); depth.current = 1; setAsked(true);
    if (view === 'all' || view === 'style') setView('phone');
    if (nav.current && who === role && (view === 'phone' || view === 'laptop')) nav.current.go(id, d.demo || {}, { replace: true });
  };
  const startJob = (j) => { setRun((x) => x + 1); setJob(j); mem.set('role', j.role); setRoleRaw(j.role); setCur(j.at); setAsked(true); setHash(j.at, false); setView(view === 'laptop' ? 'laptop' : 'phone'); };
  const reset = () => { setRun((x) => x + 1); setJob(null); setCur(ROLES[role].home); };
  const pickView = (v) => { setView(v); const h = Object.keys(VIEWS).find((k) => VIEWS[k] === v); setHash(h || cur, false); };

  const app = (extra) => <Live key={`${run}-${role}-${view}`} store={store} start={cur} params={registry[cur]?.demo} role={role} theme={theme} onNav={onNav} navRef={nav} {...extra} />;

  /* ---------------------------------------------------------- on a phone */
  if (small) {
    return (
      <div className={`stage small t-${theme}`}>
        {view === 'all' ? <Wall small {...{ role, theme, show, w }} top={<SmallTop title="All screens" onClose={() => pickView('phone')} extra={<button className="sg-b" onClick={() => pickView('style')}><Palette size={19} /> Style</button>} />} />
          : view === 'style' ? <div className="sg-page"><SmallTop title="Style" onClose={() => pickView('phone')} /><Style theme={theme} /></div>
            : asked ? app({ top: <Strip {...{ role, theme, setTheme, job, setJob }} onWho={() => setAsked(false)} onAll={() => pickView('all')} /> })
              : <Who {...{ role, theme }} onPick={(r) => { mem.set('asked', '1'); setRole(r); setAsked(true); setRun((x) => x + 1); }} onJob={startJob} />}
      </div>
    );
  }
  /* --------------------------------------------------------- on a laptop */
  const def = registry[cur] || registry['not-found'];
  return (
    <div className="stage big">
      <header className="sg-top">
        <span className="row g8"><Mark size={30} /><b className="sg-name">Redesign preview</b><span className="sg-fake">Sample shop, invented numbers</span></span>
        <nav className="sg-seg" aria-label="View">
          {[['phone', 'Phone', Smartphone], ['laptop', 'Laptop', Monitor], ['all', 'All screens', LayoutGrid], ['style', 'Style', Palette]].map(([k, l, I]) => <button key={k} aria-current={view === k ? 'page' : undefined} onClick={() => pickView(k)}><I size={18} />{l}</button>)}
        </nav>
        <span className="row g8">
          <RolePick {...{ role, setRole }} />
          <button className="sg-i" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'} title="Light or dark">{theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}</button>
          <button className="sg-i" onClick={reset} aria-label="Start again" title="Start again"><RotateCcw size={19} /></button>
        </span>
      </header>
      {view === 'all' ? <Wall {...{ role, theme, show, w }} /> : view === 'style' ? <div className="sg-page"><Style theme={theme} /></div>
        : view === 'laptop' ? <div className="sg-lap"><div className="sg-win">{app()}</div></div>
          : (
            <div className="sg-main">
              <Index cur={cur} show={show} />
              <div className="sg-mid"><div className="sg-phone">{app()}</div></div>
              <Notes def={def} id={cur} job={job} onJob={startJob} onStop={() => setJob(null)} />
            </div>
          )}
    </div>
  );
}

/** The running app. Where it starts is read once; after that it steers itself. */
function Live({ start, params, ...x }) {
  const [s] = useState({ start, params });
  return <App registry={registry} start={s.start} params={s.params} {...x} />;
}

/* ------------------------------------------------------------------ parts */
function RolePick({ role, setRole }) {
  return (
    <label className="sg-role"><span className="sg-av">{ROLES[role].who[0]}</span>
      <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="See it as">
        {Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.who}, {r.label.toLowerCase()}</option>)}
      </select><ChevronDown size={17} /></label>
  );
}
function Strip({ role, theme, setTheme, onWho, onAll, job, setJob }) {
  return (
    <div className="sg-strip">
      {job ? <><Play size={15} /><span className="grow cut"><b>{job.title}.</b> {job.say}</span><button className="sg-i" aria-label="Stop this job" onClick={() => setJob(null)}><X size={19} /></button></>
        : <><button className="sg-b grow" onClick={onWho}><span className="sg-av">{ROLES[role].who[0]}</span><span className="cut">{ROLES[role].label}</span><ChevronDown size={16} /><span className="sg-fake">Preview</span></button>
          <button className="sg-i" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
          <button className="sg-i" onClick={onAll} aria-label="All screens"><LayoutGrid size={19} /></button></>}
    </div>
  );
}
function SmallTop({ title, onClose, extra }) {
  return <div className="sg-strip"><button className="sg-i" onClick={onClose} aria-label="Back to the app"><ArrowLeft size={21} /></button><b className="grow" style={{ fontSize: 17 }}>{title}</b>{extra}</div>;
}
/** First visit on a phone: the app opens differently for each person. */
function Who({ role, theme, onPick, onJob }) {
  return (
    <div className="sg-who">
      <div className="sg-who-h"><Mark size={46} /><h1>See the new CodesApp as…</h1><p>The first screen and the five buttons at the bottom change with the person. This is a sample shop: nothing you tap touches the real app.</p></div>
      <div className={`sg-who-l t-${theme}`}>
        {Object.entries(ROLES).map(([k, r]) => (
          <button key={k} className="li lead" onClick={() => onPick(k)} aria-current={k === role ? 'true' : undefined}>
            <span className="av" style={{ background: 'var(--night)', color: '#fff' }}>{r.who[0]}</span>
            <span className="grow"><span className="li-t" style={{ display: 'block' }}>{r.label}</span><span className="li-s" style={{ display: 'block' }}>{ABOUT[k]}</span></span>
          </button>
        ))}
        <div className="sg-who-j"><b className="h">Or try a job from start to finish</b>
          {JOBS.map((j) => <button key={j.id} className="li" onClick={() => onJob(j)}><Play size={18} /><span className="grow li-t">{j.title}</span></button>)}
        </div>
      </div>
    </div>
  );
}
function Index({ cur, show }) {
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useEffect(() => { const el = ref.current?.querySelector('[aria-current=page]'); if (el && (el.offsetTop < ref.current.scrollTop || el.offsetTop > ref.current.scrollTop + ref.current.clientHeight - 60)) ref.current.scrollTop = el.offsetTop - 120; }, [cur]);
  const hit = (s) => !q || `${s.title} ${s.id}`.toLowerCase().includes(q.toLowerCase());
  return (
    <aside className="sg-idx">
      <label className="sg-find"><Search size={17} /><input value={q} onInput={(e) => setQ(e.target.value)} placeholder={`Find one of ${screens.length} screens`} aria-label="Find a screen" /></label>
      <div ref={ref}>
        {groups.map(([g, list]) => { const l = list.filter(hit); return l.length ? (
          <section key={g}><h2>{GROUPS[g]} <span>{l.length}</span></h2>{l.map((s) => <button key={s.id} aria-current={s.id === cur ? 'page' : undefined} onClick={() => show(s.id)}>{s.title}</button>)}</section>
        ) : null; })}
      </div>
    </aside>
  );
}
function Notes({ def, id, job, onJob, onStop }) {
  return (
    <aside className="sg-notes">
      <h2>{def.title}</h2>
      {def.now && <><h3>New</h3><p>{def.now}</p></>}
      {def.was && <><h3>Today in the app</h3><p className="dim">{def.was}</p></>}
      {def.route?.length ? <p className="dim sg-rt">{def.route.join('  ')}</p> : null}
      <h3 style={{ marginTop: 26 }}>Jobs to try</h3>
      {job && <div className="sg-job"><b>{job.title}</b><ol>{job.steps.map((s) => <li key={s}>{s}</li>)}</ol><button className="sg-b" onClick={onStop}><X size={16} /> Stop</button></div>}
      <div className="sg-jobs">{JOBS.filter((j) => j.id !== job?.id).map((j) => <button key={j.id} onClick={() => onJob(j)}><Play size={15} /> {j.title}</button>)}</div>
    </aside>
  );
}

/* ------------------------------------------------------------------- wall */
function Wall({ role, theme, show, w, small, top }) {
  const [wide, setWide] = useState(false);
  const [q, setQ] = useState('');
  const [g, setG] = useState(null);
  const store = useMemo(() => createStore(initShop), []);
  const root = useRef(null);
  const cols = small ? 2 : wide ? Math.max(2, Math.floor((w - 60) / 430)) : Math.max(4, Math.floor((w - 60) / 214));
  const cell = Math.floor((w - (small ? 24 : 56) - (cols - 1) * (small ? 12 : 22)) / cols);
  const fw = wide ? 1280 : 390; const fh = wide ? 800 : 844;
  const hit = (s) => !q || `${s.title} ${s.id}`.toLowerCase().includes(q.toLowerCase());
  return (
    <div className="sg-page" ref={root}>
      {top}
      <div className="sg-wall-h">
        <label className="sg-find"><Search size={17} /><input value={q} onInput={(e) => setQ(e.target.value)} placeholder={`Find one of ${screens.length} screens`} aria-label="Find a screen" /></label>
        {!small && <div className="sg-seg"><button aria-current={!wide ? 'page' : undefined} onClick={() => setWide(false)}>Phone</button><button aria-current={wide ? 'page' : undefined} onClick={() => setWide(true)}>Laptop</button></div>}
        <div className="sg-g">{groups.map(([k]) => <button key={k} aria-pressed={g === k} onClick={() => setG(g === k ? null : k)}>{GROUPS[k]}</button>)}</div>
      </div>
      {groups.filter(([k]) => !g || g === k).map(([k, list]) => { const l = list.filter(hit); return l.length ? (
        <section key={k} className="sg-sec"><h2>{GROUPS[k]}</h2>
          <div className="sg-grid" style={{ gridTemplateColumns: `repeat(${cols},${cell}px)` }}>
            {l.map((s) => <Thumb key={s.id} {...{ s, cell, fw, fh, theme, store, root }} role={s.roles && !s.roles.includes(role) ? s.roles[0] : role} onOpen={() => show(s.id)} />)}
          </div>
        </section>
      ) : null; })}
    </div>
  );
}
function Thumb({ s, cell, fw, fh, theme, store, role, onOpen, root }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver((e) => setOn(e[e.length - 1].isIntersecting), { root: root.current, rootMargin: '500px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  const k = cell / fw;
  return (
    <button ref={ref} className="sg-th" onClick={onOpen} aria-label={`Open ${s.title}`}>
      <span className="sg-tf" style={{ width: cell, height: Math.round(fh * k) }}>
        {on && <span inert style={{ width: fw, height: fh, transform: `scale(${k})` }}><App registry={registry} store={store} start={s.id} params={s.demo} role={role} theme={theme} still /></span>}
      </span>
      <span className="sg-tn">{s.title}</span>
    </button>
  );
}
