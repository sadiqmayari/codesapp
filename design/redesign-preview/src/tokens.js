// One source for every colour. build.mjs turns this into CSS variables; the
// Style page reads the same object, so the two can never drift apart.
export const LIGHT = {
  table: '#E9EEF0', paper: '#FFFFFF', inset: '#F4F7F8', line: '#D5DDE2', perf: '#B9C4CC',
  ink: '#0E1A2B', muted: '#56657A', faint: '#8A97A6',
  go: '#12B76A', 'go-press': '#0FA660', 'on-go': '#0E1A2B', 'go-text': '#0A7A47', 'go-tint': '#E3F6EC',
  move: '#22B8CF', 'move-text': '#0B7285', 'move-tint': '#E1F5F8',
  wait: '#F5A524', 'wait-text': '#8A5300', 'wait-tint': '#FFF2D6',
  stop: '#E5484D', 'stop-text': '#B42318', 'stop-tint': '#FDE9E7',
  night: '#0E1A2B', 'night-2': '#18283F', 'night-line': '#2A3D57', 'on-night': '#EEF3F7', 'on-night-2': '#A9B8C8',
  bubble: '#DCF4E6',
  c1: '#1497AE', c2: '#C96F00', c3: '#5F5FD9', c4: '#C2407A', c5: '#6E8F00', 'c-quiet': '#C3CED6',
  shade: '14 26 43',
};
export const DARK = {
  table: '#0A111B', paper: '#131D2B', inset: '#1A2636', line: '#26344A', perf: '#42536B',
  ink: '#EAF0F5', muted: '#9BAABC', faint: '#6C7C90',
  go: '#1FCB7A', 'go-press': '#1AB56C', 'on-go': '#07130C', 'go-text': '#4ADE96', 'go-tint': '#10301F',
  move: '#22B8CF', 'move-text': '#5AD3E6', 'move-tint': '#0E2B33',
  wait: '#F5A524', 'wait-text': '#F7C267', 'wait-tint': '#33260B',
  stop: '#F2555A', 'stop-text': '#FF9088', 'stop-tint': '#3A1715',
  night: '#050A12', 'night-2': '#101A28', 'night-line': '#26344A', 'on-night': '#EAF0F5', 'on-night-2': '#9BAABC',
  bubble: '#14382A',
  c1: '#25A9C0', c2: '#D9822B', c3: '#8583F0', c4: '#D65C92', c5: '#86A32A', 'c-quiet': '#3A4A61',
  shade: '0 0 0',
};
const block = (o) => Object.entries(o).map(([k, v]) => `--${k}:${v};`).join('');
export const tokensCss = () => `
:root,.t-light{color-scheme:light;${block(LIGHT)}}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){color-scheme:dark;${block(DARK)}}}
:root[data-theme="dark"]{color-scheme:dark;${block(DARK)}}
.t-light.t-light{color-scheme:light;${block(LIGHT)}}
.t-dark.t-dark{color-scheme:dark;${block(DARK)}}
`;
