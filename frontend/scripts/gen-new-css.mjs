#!/usr/bin/env node
/**
 * Generates src/app/design-new-legacy.css — the layer that carries LEGACY
 * Tailwind colour utilities (white, gray-*, green-*, emerald-*) into the new
 * design's palette, light and dark. Active only under <html data-design="new">
 * (lib/design.ts). Token classes (surface/ink/brand-*…) already follow the new
 * design through the CSS variables in design-new.css and need nothing here.
 *
 * Twin of gen-dark-css.mjs. Re-run after adding new legacy colour classes:
 *     node scripts/gen-new-css.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const OUT = path.join(SRC, 'app', 'design-new-legacy.css');

// Brand green scale of the new design (same values as --brand-* in design-new.css).
const GREEN = { 50: '#e3f6ec', 100: '#c9efdb', 200: '#9be2be', 300: '#5fd19a', 400: '#2cc27c', 500: '#12b76a', 600: '#0e9a59', 700: '#0a7a47', 800: '#0a6039', 900: '#0a4a2e' };
const GREEN_DARK_TEXT = { 600: '#4ade96', 700: '#4ade96', 800: '#96ebbe', 900: '#d2f6e2' };

const LIGHT = {
  bg: { 'gray-50': '#f4f7f8', 'gray-100': '#edf1f3', 'gray-200': '#d5dde2', 'gray-300': '#b9c4cc', 'gray-400': '#8a97a6' },
  hover: { 'gray-50': '#f4f7f8', 'gray-100': '#e6ecef', 'gray-200': '#cbd5db', 'gray-300': '#aebbc4' },
  text: { 'gray-900': '#0e1a2b', 'gray-800': '#0e1a2b', 'gray-700': '#26364b', 'gray-600': '#56657a', 'gray-500': '#56657a', 'gray-400': '#8a97a6', 'gray-300': '#b9c4cc', black: '#0e1a2b' },
  border: { 'gray-50': '#edf1f3', 'gray-100': '#e3e9ec', 'gray-200': '#d5dde2', 'gray-300': '#b9c4cc', 'gray-400': '#8a97a6' },
};
const DARK = {
  bg: { white: '#131d2b', 'gray-50': '#172231', 'gray-100': '#1a2636', 'gray-200': '#26344a', 'gray-300': '#34455e', 'gray-400': '#42536b' },
  hover: { white: '#1a2636', 'gray-50': '#1a2636', 'gray-100': '#213044', 'gray-200': '#2c3c55', 'gray-300': '#3a4c67' },
  text: { 'gray-900': '#eaf0f5', 'gray-800': '#dce4ec', 'gray-700': '#c3ceda', 'gray-600': '#a9b8c8', 'gray-500': '#9baabc', 'gray-400': '#6c7c90', 'gray-300': '#56657a', black: '#eaf0f5' },
  border: { 'gray-50': '#1e2a3c', 'gray-100': '#1e2a3c', 'gray-200': '#26344a', 'gray-300': '#34455e', 'gray-400': '#42536b', white: '#26344a' },
};

const used = new Set();
const RX =
  /(?<![\w:-])((?:hover|focus|group-hover|focus-within):)?(bg|text|border|border-[trblxy]|divide|ring|placeholder)-(white|black|gray-\d{2,3}|green-\d{2,3}|emerald-\d{2,3})(\/\d{1,3})?(?![\w-])/g;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(RX)) used.add(m[0]);
  }
})(SRC);

const esc = (c) => c.replace(/([:/\[\]#.])/g, '\\$1');
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return a == null ? hex : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function value(mode, pal, variant, prop, color) {
  const g = /^(?:green|emerald)-(\d{2,3})$/.exec(color);
  if (g) {
    const shade = Number(g[1]);
    if (!GREEN[shade]) return null;
    if (mode === 'dark') {
      // Tints are handled by dark-overrides.css; solid fills + text need the new green.
      if (prop === 'bg') return shade >= 500 && shade <= 700 ? { 500: '#1fcb7a', 600: '#1ab56c', 700: '#159c5c' }[shade] : null;
      if (prop === 'text' || prop === 'placeholder') return GREEN_DARK_TEXT[shade] ?? null;
      return shade >= 500 ? '#1fcb7a' : null;
    }
    return GREEN[shade];
  }
  if (prop === 'bg') return (variant && pal.hover[color]) || pal.bg[color] || null;
  if (prop === 'text' || prop === 'placeholder') return pal.text[color] ?? null;
  return pal.border[color] ?? null;
}

function emit(mode, pal, scope) {
  const out = [];
  for (const cls of [...used].sort()) {
    RX.lastIndex = 0;
    const m = RX.exec(cls);
    if (!m) continue;
    const [, variant, prop, color, op] = m;
    const hex = value(mode, pal, variant, prop, color);
    if (!hex) continue;
    const v = rgba(hex, op ? Number(op.slice(1)) / 100 : null);
    let d;
    if (prop === 'bg') d = `background-color:${v}`;
    else if (prop === 'text' || prop === 'placeholder') d = `color:${v}`;
    else if (prop === 'ring') d = `--tw-ring-color:${v}`;
    else {
      const side = { 'border-t': 'top', 'border-b': 'bottom', 'border-l': 'left', 'border-r': 'right' }[prop];
      if (side) d = `border-${side}-color:${v}`;
      else if (prop === 'border-x') d = `border-left-color:${v};border-right-color:${v}`;
      else if (prop === 'border-y') d = `border-top-color:${v};border-bottom-color:${v}`;
      else d = `border-color:${v}`;
    }
    const sel = `.${esc(cls)}`;
    const vv = variant?.slice(0, -1);
    let full;
    if (vv === 'hover') full = `${scope} ${sel}:hover`;
    else if (vv === 'focus') full = `${scope} ${sel}:focus`;
    else if (vv === 'focus-within') full = `${scope} ${sel}:focus-within`;
    else if (vv === 'group-hover') full = `${scope} .group:hover ${sel}`;
    else full = `${scope} ${sel}`;
    if (prop === 'divide') full += ' > :not([hidden]) ~ :not([hidden])';
    if (prop === 'placeholder') full += '::placeholder';
    out.push(`${full}{${d}}`);
  }
  return out;
}

const L = "html[data-design='new']:not(.dark)";
const D = "html[data-design='new'].dark";
const light = emit('light', LIGHT, L);
const dark = emit('dark', DARK, D);
const header = `/* AUTO-GENERATED by scripts/gen-new-css.mjs — do not edit by hand.
   Legacy Tailwind colour utilities in the new design's palette
   (${light.length} light + ${dark.length} dark rules). Active only under <html data-design="new">. */
${D} body{background-color:#0a111b;color:#eaf0f5}
${D} :where(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),textarea,select){background-color:#0a111b;border-color:#26344a;color:#eaf0f5}
${D} .ring-offset-1,${D} .ring-offset-2{--tw-ring-offset-color:#131d2b}
`;
fs.writeFileSync(OUT, header + light.join('\n') + '\n' + dark.join('\n') + '\n');
console.log(`wrote ${path.relative(root, OUT)} — ${light.length} light + ${dark.length} dark rules`);
