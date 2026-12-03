/**
 * Branded post images (satori element trees). Pure: spec in → element tree
 * out; StudioImageService renders it to PNG. One layout per template that
 * scales to every aspect (1:1, 4:5, 16:9, 9:16).
 */
import { ASPECT_SIZE, type Aspect } from './studio-math';

export const NAVY = '#0E1A2B';
export const NAVY_2 = '#1B2F47';
export const GREEN = '#12B76A';
export const CYAN = '#22B8CF';
export const MUTED = '#8FA3BC';

export type CardTemplate = 'stat' | 'bars' | 'quote' | 'mockup';
export type MockupScreen = 'inbox' | 'orders' | 'dashboard';

export interface CardSpec {
  template: CardTemplate;
  headline: string;
  sub?: string;
  /** stat: the big number ("84%"). */
  big?: string;
  /** bars: rows drawn from real facts. */
  rows?: Array<{ label: string; value: number; display: string }>;
  quote?: string;
  author?: string;
  authorRole?: string;
  mockup?: MockupScreen;
  /** small print at the bottom ("Anonymised · 14 stores · 9,800 parcels"). */
  source?: string;
}

// satori takes plain objects shaped like React elements.
export interface El {
  type: string;
  props: { style?: Record<string, unknown>; children?: unknown; [k: string]: unknown };
}
type Child = El | string | number | null | undefined | false;
const h = (type: string, style: Record<string, unknown>, ...children: Child[]): El => {
  const kids = children.filter((c) => c !== null && c !== undefined && c !== false);
  return { type, props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids } };
};

const wordmark = (size: number, dark = true, onGreen = false): El =>
  h('div', { fontSize: size, fontWeight: 800, color: dark ? '#fff' : NAVY, letterSpacing: -0.5 }, 'codes', h('span', { color: onGreen ? '#fff' : GREEN }, 'app'));

function frame(aspect: Aspect, bg: string, body: El[], foot: { source?: string; dark?: boolean; onGreen?: boolean }): El {
  const [w, hgt] = ASPECT_SIZE[aspect];
  const s = Math.min(w, hgt) / 1200;
  const pad = Math.round(72 * s * (aspect === '9:16' ? 1.1 : 1));
  const dark = foot.dark ?? true;
  return h(
    'div',
    {
      width: w,
      height: hgt,
      background: bg,
      color: dark ? '#fff' : NAVY,
      padding: pad,
      flexDirection: 'column',
      fontFamily: 'Manrope',
    },
    h('div', { flexDirection: 'column', flexGrow: 1, gap: Math.round(28 * s) }, ...body),
    h(
      'div',
      { justifyContent: 'space-between', alignItems: 'flex-end', marginTop: Math.round(28 * s) },
      h('div', { fontSize: Math.round(24 * s), color: dark ? MUTED : '#475467', maxWidth: '70%' }, foot.source ?? ''),
      wordmark(Math.round(38 * s), dark, foot.onGreen),
    ),
  );
}

const scaleOf = (aspect: Aspect) => {
  const [w, hgt] = ASPECT_SIZE[aspect];
  return { s: Math.min(w, hgt) / 1200, tall: hgt > w, wide: w > hgt };
};

function stat(spec: CardSpec, aspect: Aspect): El {
  const { s, tall } = scaleOf(aspect);
  return frame(aspect, NAVY, [
    spec.sub ? h('div', { fontSize: Math.round(30 * s), color: MUTED }, spec.sub) : null,
    h('div', { flexGrow: 1, flexDirection: 'column', justifyContent: 'center', gap: Math.round(24 * s) },
      h('div', { fontSize: Math.round((tall ? 300 : 260) * s), fontWeight: 800, color: GREEN, lineHeight: 1 }, spec.big ?? ''),
      h('div', { fontSize: Math.round((tall ? 76 : 64) * s), fontWeight: 800, lineHeight: 1.12 }, spec.headline),
    ),
  ].filter(Boolean) as El[], { source: spec.source });
}

function bars(spec: CardSpec, aspect: Aspect): El {
  const { s, tall } = scaleOf(aspect);
  const rows = (spec.rows ?? []).slice(0, tall ? 7 : 5);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const colors = [GREEN, CYAN, '#5B7590', '#5B7590', '#5B7590', '#5B7590', '#5B7590'];
  return frame(aspect, NAVY, [
    spec.sub ? h('div', { fontSize: Math.round(30 * s), color: MUTED }, spec.sub) : null,
    h('div', { fontSize: Math.round((tall ? 72 : 60) * s), fontWeight: 800, lineHeight: 1.12 }, spec.headline),
    h('div', { flexGrow: 1, flexDirection: 'column', justifyContent: tall ? 'center' : 'flex-end', gap: Math.round((tall ? 44 : 26) * s) },
      ...rows.map((r, i) =>
        h('div', { flexDirection: 'column', gap: Math.round(10 * s) },
          h('div', { justifyContent: 'space-between', fontSize: Math.round(34 * s) },
            h('span', {}, r.label),
            h('span', { fontWeight: 800 }, r.display),
          ),
          h('div', { height: Math.round(30 * s), background: NAVY_2, borderRadius: Math.round(15 * s), width: '100%' },
            h('div', { width: `${Math.max(4, (r.value / max) * 100)}%`, height: '100%', background: colors[i], borderRadius: Math.round(15 * s) }),
          ),
        ),
      ),
    ),
  ].filter(Boolean) as El[], { source: spec.source });
}

function quote(spec: CardSpec, aspect: Aspect): El {
  const { s, tall } = scaleOf(aspect);
  const text = spec.quote ?? spec.headline;
  const size = text.length > 140 ? 54 : text.length > 90 ? 64 : 76;
  return frame(aspect, GREEN, [
    h('div', { fontSize: Math.round(200 * s), fontWeight: 800, lineHeight: 0.7, color: NAVY, height: Math.round(110 * s) }, '“'),
    h('div', { flexGrow: 1, alignItems: 'center' },
      h('div', { fontSize: Math.round((tall ? size * 1.15 : size) * s), fontWeight: 800, lineHeight: 1.18, color: '#04210F' }, text),
    ),
    h('div', { alignItems: 'center', gap: Math.round(20 * s) },
      h('div', { width: Math.round(76 * s), height: Math.round(76 * s), borderRadius: 999, background: NAVY, color: GREEN, fontWeight: 800, fontSize: Math.round(36 * s), alignItems: 'center', justifyContent: 'center' }, (spec.author ?? 'S').slice(0, 1)),
      h('div', { flexDirection: 'column', fontSize: Math.round(28 * s), color: '#04210F' },
        h('span', { fontWeight: 800 }, spec.author ?? ''),
        h('span', {}, spec.authorRole ?? ''),
      ),
    ),
  ], { dark: false, onGreen: true });
}

// ── CodesApp mockups (demo names only) ──────────────────────────────────

function screenInbox(s: number): El {
  const row = (name: string, msg: string, active: boolean) =>
    h('div', { flexDirection: 'column', padding: Math.round(14 * s), borderRadius: Math.round(10 * s), background: active ? '#E6F6EE' : '#F4F6F8', gap: Math.round(4 * s) },
      h('span', { fontSize: Math.round(20 * s), fontWeight: 800, color: NAVY }, name),
      h('span', { fontSize: Math.round(17 * s), color: '#475467' }, msg),
    );
  const bubble = (t: string, mine: boolean) =>
    h('div', { alignSelf: mine ? 'flex-end' : 'flex-start', background: mine ? '#DCF5E8' : '#F2F4F7', color: NAVY, borderRadius: Math.round(14 * s), padding: `${Math.round(10 * s)}px ${Math.round(14 * s)}px`, fontSize: Math.round(19 * s), maxWidth: '80%' }, t);
  return h('div', { width: '100%', height: '100%', background: '#fff' },
    h('div', { width: '38%', flexDirection: 'column', gap: Math.round(10 * s), padding: Math.round(14 * s), borderRight: '1px solid #EEF0F3' },
      row('Ayesha K', 'Please confirm my order', true),
      row('Bilal R', 'Where is my parcel?', false),
      row('Hina S', 'Price of the 50ml?', false),
      row('Usman T', 'Thank you, received', false),
    ),
    h('div', { flexGrow: 1, flexDirection: 'column', gap: Math.round(12 * s), padding: Math.round(18 * s) },
      bubble('Please confirm my order', false),
      bubble('Confirmed. Booking your courier now', true),
      bubble('Thank you!', false),
      h('div', { marginTop: 'auto', border: '2px solid #E4E7EC', borderRadius: Math.round(12 * s), padding: Math.round(14 * s), justifyContent: 'space-between', alignItems: 'center' },
        h('span', { fontSize: Math.round(20 * s), fontWeight: 800, color: NAVY }, '#1042 · Rs 6,400 COD'),
        h('span', { fontSize: Math.round(18 * s), fontWeight: 800, background: GREEN, color: '#04210F', borderRadius: Math.round(8 * s), padding: `${Math.round(6 * s)}px ${Math.round(12 * s)}px` }, 'Book courier'),
      ),
    ),
  );
}

function screenOrders(s: number): El {
  const chip = (t: string, bg: string) => h('span', { fontSize: Math.round(18 * s), fontWeight: 800, background: bg, color: NAVY, borderRadius: Math.round(8 * s), padding: `${Math.round(6 * s)}px ${Math.round(12 * s)}px` }, t);
  const line = (o: string, city: string, c: string, st: string) =>
    h('div', { justifyContent: 'space-between', fontSize: Math.round(19 * s), color: NAVY, padding: `${Math.round(10 * s)}px 0`, borderBottom: '1px solid #F2F4F7' },
      h('span', { fontWeight: 800, width: '30%' }, o), h('span', { width: '22%' }, city), h('span', { width: '24%', color: '#067647', fontWeight: 800 }, c), h('span', { width: '24%', color: '#475467' }, st));
  return h('div', { width: '100%', height: '100%', background: '#fff', flexDirection: 'column', padding: Math.round(18 * s), gap: Math.round(10 * s) },
    h('div', { gap: Math.round(8 * s) }, chip('To book 18', '#E6F6EE'), chip('In transit 64', '#F2F4F7'), chip('Returns 5', '#FEF0E6')),
    line('#1042 Ayesha K', 'Karachi', 'Courier A', 'Booked'),
    line('#1043 Bilal R', 'Lahore', 'Courier B', 'In transit'),
    line('#1044 Hina S', 'Multan', 'Courier A', 'Delivered'),
    line('#1045 Usman T', 'Quetta', 'Courier C', 'Confirmed'),
  );
}

function screenDashboard(s: number): El {
  const tile = (label: string, v: string, c: string) =>
    h('div', { flexDirection: 'column', flexGrow: 1, background: '#F4F6F8', borderRadius: Math.round(10 * s), padding: Math.round(12 * s), gap: Math.round(4 * s) },
      h('span', { fontSize: Math.round(16 * s), color: '#475467' }, label), h('span', { fontSize: Math.round(30 * s), fontWeight: 800, color: c }, v));
  const heights = [40, 55, 48, 70, 62, 80, 74, 92];
  return h('div', { width: '100%', height: '100%', background: '#fff', flexDirection: 'column', padding: Math.round(18 * s), gap: Math.round(14 * s) },
    h('div', { gap: Math.round(10 * s) }, tile('Orders today', '128', NAVY), tile('Confirmed', '96', '#067647'), tile('Unread chats', '7', '#B54708')),
    h('div', { flexGrow: 1, alignItems: 'flex-end', gap: Math.round(10 * s), paddingTop: Math.round(10 * s) },
      ...heights.map((v, i) => h('div', { flexGrow: 1, height: `${v}%`, background: i === heights.length - 1 ? GREEN : '#B9E6D0', borderRadius: Math.round(6 * s) }))),
  );
}

function mockup(spec: CardSpec, aspect: Aspect): El {
  const { s, tall } = scaleOf(aspect);
  const screen = spec.mockup === 'orders' ? screenOrders(s) : spec.mockup === 'dashboard' ? screenDashboard(s) : screenInbox(s);
  const device = tall
    ? h('div', { width: aspect === '9:16' ? '86%' : '78%', height: Math.round((aspect === '9:16' ? 1400 : 1050) * s), alignSelf: 'center', background: NAVY, borderRadius: Math.round(56 * s), padding: Math.round(18 * s) },
        h('div', { width: '100%', height: '100%', borderRadius: Math.round(40 * s), overflow: 'hidden' }, screen))
    : h('div', { flexDirection: 'column', width: '100%' },
        h('div', { background: NAVY, borderRadius: `${Math.round(22 * s)}px ${Math.round(22 * s)}px 0 0`, padding: Math.round(14 * s), height: Math.round((aspect === '16:9' ? 470 : 560) * s) },
          h('div', { width: '100%', height: '100%', borderRadius: Math.round(8 * s), overflow: 'hidden' }, screen)),
        h('div', { height: Math.round(22 * s), background: '#B9C4D0', borderRadius: `0 0 ${Math.round(20 * s)}px ${Math.round(20 * s)}px`, marginLeft: '-3%', width: '106%' }));
  return frame(aspect, 'linear-gradient(180deg, #E8F7F0 0%, #D6EEF2 100%)', [
    h('div', { fontSize: Math.round((tall ? 74 : 58) * s), fontWeight: 800, lineHeight: 1.12, color: NAVY }, spec.headline),
    spec.sub ? h('div', { fontSize: Math.round(30 * s), color: '#344054' }, spec.sub) : null,
    h('div', { flexGrow: 1, alignItems: 'flex-end', justifyContent: 'center' }, device),
  ].filter(Boolean) as El[], { dark: false, source: 'Demo names · CodesApp by Codentra' });
}

export function buildCard(spec: CardSpec, aspect: Aspect): El {
  switch (spec.template) {
    case 'bars':
      return spec.rows?.length ? bars(spec, aspect) : stat(spec, aspect);
    case 'quote':
      return quote(spec, aspect);
    case 'mockup':
      return mockup(spec, aspect);
    default:
      return stat(spec, aspect);
  }
}
