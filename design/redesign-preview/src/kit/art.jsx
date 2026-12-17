import { useApp } from './core.jsx';
import { COURIERS } from '../data/shop.js';

/** The CodesApp mark: open green C, rising cyan arrow. Same geometry as the app. */
export const Mark = ({ size = 32, plate }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    {plate && <rect width="100" height="100" rx="22" fill="#0E1A2B" />}
    <g transform={plate ? 'translate(12 12) scale(.76)' : undefined} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M44.79 20.46 A30 30 0 1 0 78.19 60.26" stroke="#12B76A" strokeWidth="15" />
      <path d="M35 58 46 48 55 56 76 30M64 28H78V42" stroke="#22B8CF" strokeWidth="9" />
    </g>
  </svg>
);
export const Logo = ({ size = 24 }) => <span className="row" data-logo style={{ gap: size * 0.32 }}><Mark size={size * 1.35} /><b style={{ font: `800 ${size}px Manrope`, letterSpacing: '-.03em', lineHeight: 1 }}>codes<span style={{ color: 'var(--go)' }}>app</span></b></span>;

const CH = {
  wa: ['#25D366', <path key="p" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5 13.8c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .2-3.300-.8-2.700-1.200-4.400-4-4.500-4.200-.1-.2-1.100-1.400-1.100-2.700s.7-1.900.9-2.200c.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.500l.8 1.900c.1.2.1.400 0 .5l-.6.8c-.2.2-.3.3-.1.6.2.3.8 1.300 1.700 2.100 1.200 1 2.100 1.400 2.400 1.500.3.2.5.1.600-.1l.9-1.100c.2-.3.4-.2.700-.1l1.800.9c.3.1.5.2.5.3.1.100.1.600-.1 1.200Z" />],
  ig: ['#D6336C', <g key="g" fill="none" stroke="#fff" strokeWidth="2.2"><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="3.800" /><circle cx="16.800" cy="7.200" r=".6" fill="#fff" /></g>],
  fb: ['#0866FF', <path key="p" d="M12 2.500C6.500 2.500 2.500 6.500 2.500 11.700c0 2.700 1.100 5 2.900 6.600v3.200l2.700-1.500c1.200.4 2.500.6 3.900.6 5.500 0 9.500-4 9.500-9s-4-9.100-9.500-9.100Zm1 12.100-2.400-2.600-4.700 2.600 5.200-5.500 2.500 2.600 4.600-2.600-5.200 5.500Z" />],
  fp: ['#0866FF', <path key="p" d="M13.400 21v-7.600h2.700l.5-3.200h-3.200V8.200c0-.9.4-1.700 1.800-1.700h1.500V3.800c-.4-.1-1.300-.2-2.300-.2-2.600 0-4.200 1.600-4.200 4.200v2.400H7.500v3.200h2.700V21Z" />],
  tt: ['#111418', <path key="p" d="M14.500 3h-3v12.300a2.300 2.300 0 1 1-2.300-2.300c.2 0 .4 0 .6.100V9.900a5.500 5.500 0 1 0 4.700 5.400V9.200a7 7 0 0 0 4 1.300v-3a4.100 4.100 0 0 1-4-4.500Z" />],
  yt: ['#E0282E', <path key="p" d="M21.500 7.800a2.600 2.600 0 0 0-1.800-1.900C18 5.500 12 5.500 12 5.500s-6 0-7.700.4A2.600 2.600 0 0 0 2.500 7.800 27 27 0 0 0 2.100 12c0 1.400.1 2.800.4 4.200a2.600 2.600 0 0 0 1.800 1.900c1.700.4 7.700.4 7.700.4s6 0 7.700-.4a2.600 2.600 0 0 0 1.800-1.900c.3-1.400.4-2.800.4-4.200s-.1-2.800-.4-4.200ZM10 15V9l5.200 3L10 15Z" />],
  shopify: ['#5E8E3E', <path key="p" d="M15.337 23.979l7.216-1.561s-2.604-17.613-2.625-17.73c-.018-.116-.114-.192-.211-.192s-1.929-.136-1.929-.136-1.275-1.274-1.439-1.411c-.045-.037-.075-.057-.121-.074l-.914 21.104h.023zM11.71 11.305s-.81-.424-1.774-.424c-1.447 0-1.504.906-1.504 1.141 0 1.232 3.24 1.715 3.24 4.629 0 2.295-1.44 3.76-3.406 3.76-2.354 0-3.54-1.465-3.54-1.465l.646-2.086s1.245 1.066 2.28 1.066c.675 0 .975-.545.975-.932 0-1.619-2.654-1.694-2.654-4.359-.034-2.237 1.571-4.416 4.827-4.416 1.257 0 1.875.361 1.875.361l-.945 2.715-.02.01zM11.17.83c.136 0 .271.038.405.135-.984.465-2.064 1.639-2.508 3.992-.656.213-1.293.405-1.889.578C7.697 3.75 8.951.84 11.17.84V.83zm1.235 2.949v.135c-.754.232-1.583.484-2.394.736.466-1.777 1.333-2.645 2.085-2.971.193.501.309 1.176.309 2.1zm.539-2.234c.694.074 1.141.867 1.429 1.755-.349.114-.735.231-1.158.366v-.252c0-.752-.096-1.371-.271-1.871v.002zm2.992 1.289c-.02 0-.06.021-.078.021s-.289.075-.714.21c-.423-1.233-1.176-2.37-2.508-2.37h-.115C12.135.209 11.669 0 11.265 0 8.159 0 6.675 3.877 6.21 5.846c-1.194.365-2.063.636-2.16.674-.675.213-.694.232-.772.87-.075.462-1.83 14.063-1.83 14.063L15.009 24l.927-21.166z" />],
  woo: ['#7F54B3', <text key="p" x="12" y="17.4" textAnchor="middle" style={{ font: '800 16px var(--fc)', letterSpacing: '-.02em' }}>Woo</text>],
  drive: ['#FFFFFF', <path key="p" d="M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574zm-4.76 1.73a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214zm2.259 12.653-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z" fill="#1FA463" />, 1],
  gg: ['#4285F4', <path key="p" d="M12 10.600v3.100h4.500a4 4 0 0 1-4.500 3.100 4.800 4.800 0 1 1 3-8.500l2.200-2.200A8 8 0 1 0 12 20c4.600 0 7.700-3.200 7.700-7.800 0-.6 0-1.100-.1-1.600H12Z" />],
};
export const Channel = ({ k, size = 20 }) => { const c = CH[k]; return c ? <svg width={size} height={size} viewBox="0 0 24 24" fill="#fff" aria-label={k}><circle cx="12" cy="12" r={c[2] ? 11.4 : 12} fill={c[0]} stroke={c[2] ? "#C9D2DA" : "none"} strokeWidth={c[2] ? 1.2 : 0} /><g transform="translate(4.600 4.600) scale(.617)">{c[1]}</g></svg> : null; };

const TINT = ['#CFE3EA', '#E6DDCB', '#D6E5D3', '#E7D5DC', '#D5D9EC', '#E9DACB', '#CFE6DE'];
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Initials on a paper tag. `ch` adds the channel mark: wa ig fb tt. */
export function Avatar({ name, size = '', ch }) {
  const i = name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('');
  return <span className={`av ${size}`} style={{ background: TINT[hash(name) % TINT.length], color: '#0E1A2B' }}>{i}{ch && <span className="chn"><Channel k={ch} size={20} /></span>}</span>;
}
/** Courier wordmark on its plate. */
export function Courier({ k, big }) {
  const c = COURIERS[k];
  if (!c) return null;
  return <span className={`cm ${c.dark ? 'dk' : ''} ${big ? 'l' : ''}`}><img src={`img/${c.logo}`} alt={c.name} /></span>;
}

/* Product drawings: flat, two colours each, so no stock photos are needed. */
const ART = {
  shawl: (a, b) => <><path d="M24 9.500c0-2.200 3-2 3-4.200a3 3 0 0 0-6 0" fill="none" stroke={b} strokeWidth="1.600" strokeLinecap="round" /><path d="M24 9 41 17.500c1.600.8 1 2.500-.6 2.500H7.600C6 20 5.400 18.300 7 17.500z" fill={b} /><path d="M11 15.600C15 11.500 20 10.500 24 12c4-1.500 9-.5 13 3.600V30H25.500l-1-6-1 13H11z" fill={a} /><path d="M11 31.500h12.900l-.2 2.500H11zM25.400 25H37v2.300H25.400zM11 27.700h13.200l-.1 1.500H11z" fill={b} /><path d="M24 12c-1.500 4-1.600 8 .5 12" fill="none" stroke={b} strokeWidth="1.200" opacity=".7" /><path d="M12.200 37v4.500M15.200 37v4.500M18.200 37v4.500M21.200 37v4.500M27 30v4M30 30v4M33 30v4M36 30v4" stroke={a} strokeWidth="1.500" strokeLinecap="round" /></>,
  kurta: (a, b) => <><path d="M17 8h14l8 6-3.500 8-4-2v22h-15V20l-4 2L9 14z" fill={a} /><path d="M21 8h6l-3 11z" fill={b} /><path d="M24 19v9" stroke={b} strokeWidth="1.600" /></>,
  cushion: (a, b) => <><path d="M9 11c9 3 21 3 30 0-3 9-3 17 0 26-9-3-21-3-30 0 3-9 3-17 0-26z" fill={a} /><path d="m24 16 7 8-7 8-7-8z" fill={b} /><circle cx="24" cy="24" r="2.400" fill={a} /></>,
  mug: (a, b) => <><path d="M11 13h21v20a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5z" fill={a} /><path d="M32 18h3a5 5 0 0 1 0 12h-3" fill="none" stroke={a} strokeWidth="3.400" /><path d="M11 20h21v4.500H11z" fill={b} /></>,
  lamp: (a, b) => <><path d="M16 9h16l6 15H10z" fill={b} /><path d="M22.300 24h3.400v13h-3.400z" fill={a} /><path d="M14.500 37h19v3.600h-19z" fill={a} /></>,
  soap: (a, b) => <><rect x="8" y="17" width="32" height="18" rx="8" fill={a} /><path d="M16 26h16" stroke={b} strokeWidth="2.800" strokeLinecap="round" /><circle cx="35" cy="12" r="3" fill={b} /><circle cx="29" cy="9.500" r="1.800" fill={b} /></>,
  tote: (a, b) => <><path d="M10 18h28l-2 23H12z" fill={a} /><path d="M17 22v-6a7 7 0 0 1 14 0v6" fill="none" stroke={b} strokeWidth="2.600" /><circle cx="24" cy="30" r="4.500" fill={b} /></>,
  wallet: (a, b) => <><rect x="7" y="13" width="34" height="23" rx="3" fill={a} /><path d="M28 21h13v8H28a4 4 0 0 1 0-8z" fill={b} /><circle cx="30" cy="25" r="1.500" fill={a} /></>,
  pyjama: (a, b) => <><path d="M15 8h18l1.500 33h-8L24 20l-2.500 21h-8z" fill={a} /><path d="M15 8h18l.2 4.500H14.800z" fill={b} /></>,
  blocks: (a, b) => <><rect x="8" y="25" width="15" height="15" rx="2" fill={a} /><rect x="25" y="25" width="15" height="15" rx="2" fill={b} /><rect x="16.500" y="8.500" width="15" height="15" rx="2" fill="#D9A441" /></>,
  throw: (a, b) => <><path d="M8 33.500h27a4.500 4.500 0 0 1 0 8H8z" fill={a} /><path d="M9 24h27a4.700 4.700 0 0 1 0 8.500H9z" fill={a} /><path d="M8 14.500h26a4.700 4.700 0 0 1 0 8.500H8z" fill={a} /><path d="M14 14.500h3V23h-3zM24 14.500h3V23h-3zM15 24h3v8.500h-3zM25 24h3v8.500h-3zM14 33.500h3v8h-3zM24 33.500h3v8h-3z" fill={b} /><path d="M8 16.500H5M8 19H5M8 21.500H5M9 26H6M9 28.500H6M9 31H6M8 35.500H5M8 37.500H5M8 39.500H5" stroke={a} strokeWidth="1.300" strokeLinecap="round" /><path d="M8 18.700h27M9 28.200h28M8 37.500h28" stroke={b} strokeWidth="1.100" opacity=".75" /></>,
  candle: (a, b) => <><path d="M13 22h22v15a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4z" fill={a} /><path d="M24 8c3 4 4 5.500 4 8a4 4 0 0 1-8 0c0-2.500 1-4 4-8z" fill="#E2A13C" /><path d="M13 27h22v5H13z" fill={b} /></>,
  box: (a, b) => <><path d="m24 8 15 7v18l-15 7-15-7V15z" fill={a} /><path d="m9 15 15 7 15-7M24 22v18" stroke={b} strokeWidth="2" fill="none" /></>,
};
export function Thumb({ p, size = 48 }) {
  const f = ART[p?.art] || ART.box;
  const [a, b] = p?.c || ['#B99B72', '#8C7350'];
  return <span className="th" style={{ width: size, height: size, background: '#EEF0EC' }}><svg viewBox="0 0 48 48" width={size * 0.86} height={size * 0.86} aria-hidden="true">{f(a, b)}</svg></span>;
}

/** A still picture of the camera view. `state`: idle · good · again · wrong */
export function Viewfinder({ state = 'idle', label, code, onScan, h = 300 }) {
  const app = useApp();
  const c = { idle: '#EEF3F7', good: '#1FCB7A', again: '#F5A524', wrong: '#F2555A' }[state];
  return (
    <button type="button" className="vf" style={{ height: h, '--vc': c }} data-state={state} onClick={onScan || (() => app.note('Camera'))} aria-label="Scan the next parcel">
      <svg viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">
        <rect width="390" height="300" fill="#22303F" />
        <path d="M0 214 390 176V300H0z" fill="#2C3D4E" />
        <g transform="rotate(-5 195 150)">
          <rect x="62" y="40" width="268" height="226" rx="4" fill="#B88F5E" /><path d="M62 112h268M62 124h268" stroke="#A67E4F" /><path d="M172 40h46v226h-46z" fill="#C7A172" opacity=".6" />
          <rect x="98" y="72" width="196" height="158" rx="3" fill="#FBFAF7" />
          <path d="M110 88h60M110 98h92M110 108h74" stroke="#5C6773" strokeWidth="4" strokeLinecap="round" opacity=".65" />
          <rect x="232" y="84" width="50" height="30" fill="none" stroke="#0E1A2B" strokeWidth="2.500" /><path d="M240 99h34" stroke="#0E1A2B" strokeWidth="5" />
          {Array.from({ length: 34 }, (_, i) => <rect key={i} x={112 + i * 5} y="134" width={[2, 3.400, 1.500, 2.700][(i * 7) % 4]} height="62" fill="#0E1A2B" />)}
          <path d="M150 212h92" stroke="#0E1A2B" strokeWidth="6" />
        </g>
      </svg>
      <span className="vf-f"><i /><i /><i /><i />{state === 'idle' && <b />}</span>
      <span className="vf-l">{label || (code ? <span className="code" style={{ fontSize: 22 }}>{code}</span> : 'Tap to scan the next label')}</span>
    </button>
  );
}
/** Stylised map with a pin, for check-in and office locations. */
export function MapStamp({ h = 120, r = 46 }) {
  return (
    <svg viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" width="100%" height={h} style={{ borderRadius: 6 }} aria-label="Map">
      <rect width="360" height="120" fill="#DDE7E3" /><path d="M0 84c60-18 110 10 180-6s120-30 180-14v56H0z" fill="#CFDDD8" />
      <path d="M-10 40 370 66M60-10 92 130M214-10 190 130M300-10 330 130M-10 98 370 22" stroke="#fff" strokeWidth="7" fill="none" /><path d="M-10 40 370 66" stroke="#F3E2B3" strokeWidth="4" />
      <circle cx="184" cy="58" r={r} fill="#12B76A" opacity=".18" stroke="#12B76A" strokeWidth="1.500" />
      <path d="M184 34a14 14 0 0 1 14 14c0 10-14 22-14 22s-14-12-14-22a14 14 0 0 1 14-14z" fill="#0E1A2B" /><circle cx="184" cy="48" r="5" fill="#fff" />
    </svg>
  );
}
