import 'tokens.css';
import './kit.css';
import './stage/stage.css';
import { render } from 'preact';
import { Stage } from './stage/stage.jsx';
import { Shot } from './stage/shot.jsx';

/* ?shot= is only used by check.mjs to photograph single screens. */
const q = new URLSearchParams(location.search);
render(q.has('shot') ? <Shot q={q} /> : <Stage />, document.getElementById('root'));
