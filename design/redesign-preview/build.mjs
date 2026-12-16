// Bundles src/ into dist/: index.html, app.css, app.js and img/. No framework
// build, no network. `node build.mjs --dev` skips minifying.
// `--only=money,team` leaves the other areas out, so a half-written area
// never stops someone else's build. today, orders and chats are always in.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev');
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(here, 'dist');
mkdirSync(out, { recursive: true });
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',').concat(['today', 'orders', 'chats']);
const { tokensCss } = await import('./src/tokens.js');

await build({
  entryPoints: [join(here, 'src/app.jsx')],
  outfile: join(out, 'app.js'),
  bundle: true, format: 'iife', target: ['es2020'], minify: !dev, legalComments: 'none',
  jsx: 'automatic', jsxImportSource: 'react', logLevel: 'warning',
  loader: { '.js': 'jsx' },
  alias: {
    react: 'preact/compat', 'react-dom': 'preact/compat',
    'react/jsx-runtime': 'preact/jsx-runtime',
  },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'tokens',
    setup(b) {
      b.onResolve({ filter: /^tokens\.css$/ }, () => ({ path: 'tokens.css', namespace: 'tok' }));
      b.onResolve({ filter: /^\.\/[a-z]+\/index\.jsx$/ }, (a) => (only && !only.includes(a.path.split('/')[1]) ? { path: a.path, namespace: 'none' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export default [];' }));
      b.onLoad({ filter: /.*/, namespace: 'tok' }, () => ({ contents: tokensCss(), loader: 'css' }));
    },
  }],
});
writeFileSync(join(out, 'index.html'), readFileSync(join(here, 'src/index.html'), 'utf8'));
rmSync(join(out, 'img'), { recursive: true, force: true });
cpSync(join(here, 'img'), join(out, 'img'), { recursive: true });
const kb = (f) => Math.round(statSync(join(out, f)).size / 1024);
console.log(`built ${out}: app.js ${kb('app.js')} KB, app.css ${kb('app.css')} KB`);
