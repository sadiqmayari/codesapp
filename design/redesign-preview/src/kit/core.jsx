import { createContext, createPortal } from 'react';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Plus, ScanLine, X } from 'lucide-react';
import { PLACES, ROLES, sectionsFor } from '../data/menu.js';
import { Mark } from './art.jsx';

/* ------------------------------------------------------------------ store */
export function createStore(init) {
  let s = init();
  const subs = new Set();
  return {
    get: () => s,
    set: (f) => { s = { ...s, ...(typeof f === 'function' ? f(s) : f) }; subs.forEach((x) => x()); },
    sub: (f) => { subs.add(f); return () => subs.delete(f); },
    reset: () => { s = init(); subs.forEach((x) => x()); },
  };
}
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);
/** Read the sample shop. Re-renders on every change: the shop is small. */
export function useShop(sel = (x) => x) {
  const { store } = useApp();
  const [, tick] = useState(0);
  useEffect(() => store.sub(() => tick((t) => t + 1)), [store]);
  return sel(store.get());
}

/* -------------------------------------------------------------------- app */
/** One running copy of the app. The stage mounts one; the wall mounts many. */
export function App({ registry, store, start, params, role = 'owner', theme: given = '', still, onNav, navRef, top }) {
  /* Settings can change light and dark for this copy; the stage's own switch wins again when it moves. */
  const [own, setOwn] = useState(null);
  useEffect(() => { setOwn(null); }, [given]);
  const theme = own ?? given;
  const root = useRef(null);
  const layer = useRef(null);
  const home = ROLES[role].home;
  const [stack, setStack] = useState([{ id: start || home, p: params || {} }]);
  const [anim, setAnim] = useState('');
  const [w, setW] = useState(0);
  const [layerEl, setLayerEl] = useState(null);
  const [toast, setToast] = useState(null);
  const [sheet, setSheet] = useState(null);
  const tRef = useRef(0);
  const tEl = useRef(null);

  useLayoutEffect(() => {
    const el = root.current;
    const read = () => setW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const keepScroll = () => {
    const b = root.current?.querySelector('[data-scroll]');
    return b ? b.scrollTop : 0;
  };
  const roots = useMemo(() => {
    const s = new Set([...ROLES[role].bar.map((b) => b.to), home, 'menu']);
    Object.values(PLACES).forEach((p) => p.sections.forEach((x) => s.add(x.id)));
    return s;
  }, [role]);

  const go = useCallback((id, p = {}, o = {}) => {
    if (id === 'home') id = home;
    const y = keepScroll();
    setSheet(null);
    setStack((st) => {
      const here = st[st.length - 1];
      if (o.replace) return [...st.slice(0, -1), { id, p }];
      const saved = [...st.slice(0, -1), { ...here, y }];
      if (roots.has(id) && !o.push) return [{ id, p }];
      return [...saved, { id, p }];
    });
    setAnim(o.replace ? '' : roots.has(id) && !o.push ? 'in-tab' : 'in-push');
  }, [roots, home]);
  const back = useCallback(() => {
    setSheet(null);
    setStack((st) => (st.length > 1 ? st.slice(0, -1) : [{ id: home, p: {} }]));
    setAnim('in-back');
  }, [home]);

  const cur = stack[stack.length - 1];
  const def = registry[cur.id] || registry['not-found'];
  useEffect(() => { onNav?.(cur.id, cur.p, stack.length); }, [cur.id, cur.p]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setStack([{ id: start || home, p: params || {} }]); setAnim(''); setSheet(null);
  }, [start, role]);
  useLayoutEffect(() => {
    const b = root.current?.querySelector('[data-scroll]');
    if (b && anim === 'in-back') b.scrollTop = cur.y || 0;
  }, [cur]);

  /* A notice never covers the main action: it sits right above it. */
  useLayoutEffect(() => {
    const t = tEl.current;
    if (!t || root.current.clientWidth >= 900) return;
    const box = root.current.getBoundingClientRect();
    const f = root.current.querySelector('.scr .ft, .scr .cmp') || root.current.querySelector('.bar');
    t.style.bottom = `${Math.round(f ? box.bottom - f.getBoundingClientRect().top : 4) + 10}px`;
  });

  const say = useCallback((text, o = {}) => {
    clearTimeout(tRef.current);
    setToast({ text, ...o, k: Math.floor(performance.now()) });
    tRef.current = setTimeout(() => setToast(null), o.undo ? 7000 : 3200);
  }, []);

  const api = {
    store, role, me: ROLES[role], theme, setTheme: setOwn, still, registry, def, id: cur.id, p: cur.p, anim,
    wide: w >= 900, w, go, back, deep: stack.length > 1, layer: layerEl,
    toast: say, note: (t) => say(t ? `${t}: shown in the real app` : 'Shown in the real app'),
    open: (x) => { setToast(null); setSheet(x); }, close: () => setSheet(null), home, depth: stack.length, sheet: !!sheet,
  };
  if (navRef) navRef.current = api;
  const C = def.C;
  const frame = def.frame || 'app';
  const bar = frame === 'app' && def.bar !== false;

  return (
    <AppCtx.Provider value={api}>
      <div ref={root} className={`app ${theme ? `t-${theme}` : ''}`} data-frame={frame}>
        {top}
        <div className={`app-in ${bar ? 'has-bar' : ''}`}>
          {w > 0 && frame === 'app' && api.wide && <Rail />}
          {w > 0 && <C key={def.keep || `${cur.id}:${cur.p?.id ?? ''}:${stack.length}`} {...def.props} {...cur.p} />}
          {w > 0 && bar && !api.wide && <Bar />}
        </div>
        <div className="layers" ref={(el) => { layer.current = el; if (el && el !== layerEl) setLayerEl(el); }}>
          {sheet}
          {toast && (
            <div className="toast" role="status" key={toast.k} ref={tEl}>
              <span className="grow">{toast.text}</span>
              {toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Undo</button>}
              {toast.to && <button onClick={() => { go(toast.to, toast.p); setToast(null); }}>{toast.toLabel || 'Open'}</button>}
            </div>
          )}
        </div>
      </div>
    </AppCtx.Provider>
  );
}

/* ------------------------------------------------------------- bottom bar */
const count = (s, k) => (typeof k === 'function' ? k(s) : k);
function Bar() {
  const app = useApp();
  const s = useShop();
  const bar = app.me.bar;
  const tab = app.def.tab || app.def.place;
  let at = bar.findIndex((b) => b.tab === tab || b.to === app.id);
  if (at < 0) at = bar.findIndex((b) => b.tab === (app.def.place === 'stock' ? 'orders' : app.def.place));
  if (at < 0) at = 4;
  return (
    <nav className="bar" aria-label="Main">
      <span className="bar-stop" style={{ left: `${at * 20 + 10}%` }} />
      {bar.map((b, i) => {
        if (b.mid) {
          const I = b.mid === 'scan' ? ScanLine : Plus;
          return (
            <button key={i} className="mid" aria-label={b.label} onClick={() => (b.mid === 'scan' ? app.go(b.to) : app.open(<CreateSheet />))}>
              <i><I size={27} strokeWidth={2.4} /></i>
            </button>
          );
        }
        const I = b.icon;
        const n = count(s, b.n);
        return (
          <button key={i} aria-current={i === at ? 'page' : undefined} onClick={() => app.go(b.to)}>
            <I size={23} strokeWidth={i === at ? 2.5 : 2} />
            <span>{b.label}</span>
            {n ? <em>{n > 99 ? '99+' : n}</em> : null}
          </button>
        );
      })}
    </nav>
  );
}

/** The + button. Filled by data/menu.js so every role gets its own list. */
export function CreateSheet() {
  const app = useApp();
  return (
    <Sheet title="New">
      <div className="grid2">
        {app.me.create.map((c) => (
          <button key={c.label} className="opt" style={{ minHeight: 76 }} onClick={() => app.go(c.to, c.p)}>
            <c.icon size={25} />
            <span className="col"><b className="b7" style={{ fontSize: 16, lineHeight: 1.2 }}>{c.label}</b><span className="t-sm muted">{c.hint}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ laptop rail */
function Rail() {
  const app = useApp();
  const s = useShop();
  const places = app.me.places;
  return (
    <aside className="rail" aria-label="Main">
      <div className="rail-logo"><Mark size={30} /><b style={{ font: '800 19px Manrope', letterSpacing: '-.03em' }}>codes<span style={{ color: 'var(--go)' }}>app</span></b></div>
      <button className="btn sm rail-new" onClick={() => app.open(<CreateSheet />)}><Plus size={19} /> New</button>
      <button className="rl" aria-current={app.id === app.home ? 'page' : undefined} onClick={() => app.go('home')}>
        {(() => { const I = app.me.bar[0].icon; return <I size={20} />; })()} {app.me.bar[0].label}
      </button>
      {places.map((k) => {
        const p = PLACES[k];
        const list = sectionsFor(k, app.role);
        if (!list.length) return null;
        const on = app.def.place === k || (k === 'orders' && app.def.place === 'stock');
        const n = k === 'orders' || k === 'chats' ? count(s, list[0].n) : list.reduce((a, x) => a + (count(s, x.n) || 0), 0);
        return (
          <div key={k}>
            <button className="rl" aria-current={on && list.length === 1 ? 'page' : undefined} onClick={() => app.go(list[0].id)}>
              <p.icon size={20} /> {p.label}{!on && n ? <span className="n">{n > 99 ? '99+' : n}</span> : null}
            </button>
            {on && list.length > 1 && list.map((x) => (
              <button key={x.id} className="rl sub" aria-current={(app.def.section || app.id) === x.id ? 'page' : undefined} onClick={() => app.go(x.id)}>
                {x.label}{count(s, x.n) ? <span className="n">{count(s, x.n)}</span> : null}
              </button>
            ))}
          </div>
        );
      })}
      <div className="me">
        <button className="rl" onClick={() => app.go('my-day')}>
          <span className="av s" style={{ background: 'var(--night-line)', color: 'var(--on-night)' }}>{app.me.who[0]}</span>
          <span className="col" style={{ lineHeight: 1.2 }}><span style={{ color: 'var(--on-night)' }}>{app.me.who}</span><span className="t-sm">{app.me.label}</span></span>
        </button>
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------------- screen */
/** Page frame. `head` = a place id: the header becomes that place's section
 *  switch. Otherwise give `title` (and `sub`), which shows a back arrow.
 *  `foot` is pinned under the page: put the one main action there.
 *  `aside` stands beside the page on a laptop (a detail pane). */
export function Screen({ head, title, sub, actions, foot, stub, children, flush, paper, root, under, back, className = '', onHead, aside, lead }) {
  const app = useApp();
  const main = (
    <>
      <div className={`bd ${flush ? 'flush' : ''} ${paper ? 'paper' : ''}`} data-scroll>{children}</div>
      {foot && <div className={`ft ${stub ? 'stub' : ''}`}>{foot}</div>}
    </>
  );
  return (
    <section className={`scr ${app.still ? '' : app.anim} ${className}`}>
      {head ? <HeadTabs place={head}>{actions}</HeadTabs> : title != null && (
        <header className={`hd ${root ? '' : 'sub'}`}>
          {!root && <button className="ib" aria-label="Back" onClick={back || app.back}><ChevronLeft size={27} /></button>}
          {lead}
          {sub || !root
            ? <div className="hd-t" onClick={onHead}><b>{title}</b>{sub && <span>{sub}</span>}</div>
            : <h1>{title}</h1>}
          {actions}
        </header>
      )}
      {under}
      {aside ? <div className="panes"><div className="pane">{main}</div>{aside}</div> : main}
    </section>
  );
}

/** Header that names where you are and lets you step sideways in one tap. */
export function HeadTabs({ place, children }) {
  const app = useApp();
  const s = useShop();
  const list = sectionsFor(place, app.role);
  const on = app.def.section || app.id;
  const ref = useRef(null);
  const fade = () => ref.current?.classList.toggle('mv', ref.current.scrollLeft > 6);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('[aria-current=page]');
    if (el && ref.current) { ref.current.scrollLeft = el.offsetLeft - 16; fade(); }
  }, [on]);
  if (app.wide) {
    const x = list.find((i) => i.id === on);
    return <header className="hd"><h1>{app.def.headTitle || x?.title || x?.label || app.def.title}</h1>{children}</header>;
  }
  return (
    <header className="hd ht">
      <div className="ht-l" ref={ref} role="tablist" onScroll={fade}>
        {list.map((x) => (
          <button key={x.id} role="tab" aria-current={x.id === on ? 'page' : undefined} onClick={() => app.go(x.id)}>
            {x.label}{x.id !== on && count(s, x.n) ? <sup>{count(s, x.n)}</sup> : null}
          </button>
        ))}
      </div>
      {children}
    </header>
  );
}

/* ----------------------------------------------------------------- sheets */
/** Opens from the bottom on a phone, as a dialog on a laptop.
 *  `side="right"` makes it a side panel on a laptop. */
export function Sheet({ title, sub, children, foot, onClose, flush, full, size, side, lead }) {
  const app = useApp();
  const close = onClose || app.close;
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const body = (
    <>
      <div className="scrim" onClick={close} />
      <div className={`sheet ${full ? 'full' : ''} ${size || ''} ${side || ''}`} role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="sheet-h">
          {lead}
          <div className="grow"><b>{title}</b>{sub && <div className="t-sm muted">{sub}</div>}</div>
          <button className="ib" aria-label="Close" onClick={close}><X size={24} /></button>
        </div>
        <div className={`sheet-b ${flush ? 'flush' : ''}`}>{children}</div>
        {foot && <div className="sheet-f">{foot}</div>}
      </div>
    </>
  );
  return app.layer ? createPortal(body, app.layer) : null;
}

/** Press and hold. Spread the result on the element; a tap still works. */
export function useHold(fn, ms = 430) {
  const t = useRef(0); const done = useRef(false); const at = useRef([0, 0]);
  const stop = () => clearTimeout(t.current);
  return {
    onPointerDown: (e) => { done.current = false; at.current = [e.clientX, e.clientY]; stop(); t.current = setTimeout(() => { done.current = true; fn(); }, ms); },
    onPointerMove: (e) => { if (Math.hypot(e.clientX - at.current[0], e.clientY - at.current[1]) > 8) stop(); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClickCapture: (e) => { if (done.current) { e.stopPropagation(); e.preventDefault(); done.current = false; } },
    onContextMenu: (e) => { if (done.current) e.preventDefault(); },
  };
}
/** A list row with actions behind its right edge. Every action must also
 *  exist as a button somewhere you can see: a swipe is only the fast way. */
export function SwipeRow({ children, actions }) {
  const ref = useRef(null);
  return (
    <div className="swr" ref={ref}>
      <div className="swr-in">{children}</div>
      <div className="swr-a">{actions.map((a) => <button type="button" key={a.label} tabIndex={-1} className={a.tone || ''} onClick={() => { ref.current?.scrollTo({ left: 0, behavior: 'smooth' }); a.onClick(); }}><a.icon size={21} />{a.label}</button>)}</div>
    </div>
  );
}
