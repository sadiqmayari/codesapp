/**
 * Colour of what sits OUTSIDE the page on a phone: the status bar above it
 * (`<meta name="theme-color">`) and the strip below it (the <html> background,
 * which also shows when the page is pulled past its end).
 *
 * One plain-JS function, `window.__caBars()`, run before the first paint and
 * again by <BrowserBars/> whenever the page, the theme or the design changes.
 * The tag is ours alone: Next's `viewport.themeColor` must stay unset, or Next
 * would put its fixed colour back on every navigation.
 *
 * - New design: the paper colour of the top bar and the bottom bar.
 * - Old design: the old green, unchanged.
 * - Public pages: the colour of their own header; always light.
 */
export const BROWSER_BARS_SCRIPT = `(function(){window.__caBars=function(){try{
var r=document.documentElement,p=location.pathname,h=location.hostname,dark=r.classList.contains('dark'),top='#16a34a',bottom='';
var paper='#ffffff',night='#0e1a2b';
if(h.indexOf('track.')===0){if(p==='/'||p==='/track'){top=night;bottom='#e9eef0';}else{top=paper;bottom='#e9eef0';}}
else if(h.indexOf('pr.')===0||/^\\/pr-apply(\\/|$)/.test(p)){top=paper;bottom='#e9eef0';}
else if(p==='/'){top=night;bottom=paper;}
else if(p==='/track'){top=night;bottom='#e9eef0';}
else if(/^\\/track\\//.test(p)){top=paper;bottom='#e9eef0';}
else if(/^\\/(login|register|verify-email|forgot-password|reset-password|partner\\/(login|apply))(\\/|$)/.test(p)){top=paper;bottom=paper;}
else if(/^\\/(privacy|terms|data-deletion)(\\/|$)/.test(p)){top=paper;bottom='#e9eef0';}
else if(/^\\/partner(\\/|$)/.test(p)){top=night;bottom=paper;}
else if(/^\\/oauth\\//.test(p)){top=paper;bottom=paper;}
else if(/^\\/super-admin(\\/|$)/.test(p)){var s=document.querySelector('.sa-root'),c=s?getComputedStyle(s):null;top=(c&&c.getPropertyValue('--sa-topbar').trim())||paper;if(top.indexOf('var(')===0)top=paper;bottom=s?c.backgroundColor:'';}
else if(r.getAttribute('data-design')==='new'){top=bottom=dark?'#131d2b':paper;}
var m=document.querySelector('meta[name="theme-color"]');
if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);}
if(m.getAttribute('content')!==top)m.setAttribute('content',top);
if(r.style.backgroundColor!==bottom)r.style.backgroundColor=bottom;
}catch(e){}};window.__caBars();})();`;
