/**
 * Inline, pre-hydration script for the root (server) layout: applies the
 * saved personal animation level to <html data-motion> before paint. Kept
 * out of lib/motion.ts (which uses React hooks) so a Server Component can
 * import it. Must stay dependency-free; the KEY must match lib/motion.ts.
 */
const KEY = 'ca_motion';

export const MOTION_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('${KEY}');var l=(p==='full'||p==='reduced'||p==='off')?p:'full';if(l==='full'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)l='reduced';document.documentElement.dataset.motion=l;}catch(e){}})();`;
