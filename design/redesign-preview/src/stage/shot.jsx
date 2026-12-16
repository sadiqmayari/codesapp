import { useMemo } from 'react';
import { App, createStore } from '../kit/index.jsx';
import { initShop } from '../data/shop.js';
import { areaOf, registry, screens } from '../screens/index.js';

/* For check.mjs: what there is to look at. */
window.__screens = screens.map((x) => ({ id: x.id, title: x.title, roles: x.roles, demo: x.demo, route: x.route, area: areaOf(x.id) }));

/** Capture mode. ?shot=orders,order&role=owner&theme=light&w=390&h=844&live=1
 *  One id fills the window; several are laid side by side. */
export function Shot({ q }) {
  const ids = q.get('shot').split(',').filter(Boolean);
  const role = q.get('role') || 'owner';
  const theme = q.get('theme') || 'light';
  const live = q.get('live');
  const w = +(q.get('w') || 0); const h = +(q.get('h') || 844);
  const p = q.get('p') ? JSON.parse(q.get('p')) : undefined;
  if (ids.length === 1 && !w) return <One id={ids[0]} {...{ role, theme, live, p }} nav />;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, background: '#0B1420' }}>
      {ids.map((id) => {
        const [k, r, ps] = id.split('@');
        return (
          <div key={id} data-shot={id} style={{ width: w || 390 }}>
            <div style={{ color: '#A9B8C8', font: '600 14px system-ui', padding: '0 0 6px' }}>{id}</div>
            <div style={{ height: h }}><One id={k} role={r || role} theme={theme} p={ps ? JSON.parse(atob(ps)) : p} live={live} /></div>
          </div>
        );
      })}
    </div>
  );
}
function One({ id, role, theme, live, p, nav }) {
  const store = useMemo(() => createStore(initShop), []);
  const ref = useMemo(() => ({ current: null }), []);
  if (nav) window.__app = ref;
  return <App registry={registry} store={store} start={id} params={p} role={role} theme={theme} still={!live} navRef={ref} />;
}
