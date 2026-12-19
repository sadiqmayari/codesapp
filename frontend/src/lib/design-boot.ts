/**
 * Pre-paint script for the app design (see lib/design.ts). Separate file
 * because the root layout is a Server Component and lib/design.ts is client.
 * Uses the last design seen on this device, so a "new" workspace does not
 * flash the old look while /auth/me loads. Public pages (landing, sign-in,
 * tracking, partner portal, super-admin) always keep their own look.
 */
export const DESIGN_BOOT_SCRIPT = `(function(){try{var p=location.pathname;if(p==='/'||/^\\/(login|register|verify-email|forgot-password|reset-password|privacy|terms|data-deletion|track|partner|super-admin|oauth|pr-apply|llms\\.txt)(\\/|$)/.test(p))return;if(localStorage.getItem('ca_design_hint')==='new'&&localStorage.getItem('ca_design_legacy')!=='1'){document.documentElement.setAttribute('data-design','new');}}catch(e){}})();`;
