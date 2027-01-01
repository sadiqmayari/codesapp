import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Middleware can only see cookies (not the in-memory access token). It does a
// cheap presence check on the httpOnly refresh cookie. The real auth decision
// (refresh succeeds/fails) is made inside the (app) layout, which redirects to
// /login if the silent refresh 401s.
const PROTECTED_PREFIXES = [
  '/dashboard',
  '/pnl',
  '/competitors',
  '/inbox',
  '/onboarding',
  '/contacts',
  '/templates',
  '/broadcasts',
  '/bots',
  '/webhooks',
  '/analytics',
  '/billing',
  '/settings',
  '/content',
  // '/pr' (authed PR module). NOTE: matches '/pr' and '/pr/...' only — the
  // public influencer form at '/pr-apply/<token>' is deliberately NOT caught.
  '/pr',
  // Every other (app) route — without these a signed-out visitor got a
  // client-side "Redirecting…" spinner instead of a server redirect.
  '/orders',
  '/inventory',
  '/finance',
  '/growth',
  '/marketing-plan',
  '/ad-report',
  '/tickets',
  '/comments',
  '/leaderboard',
  '/performance',
  '/team-chat',
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Branded public tracking subdomain: track.codentra.pk/<slug>/<orderId>
  // rewrites to the /track/<slug>/<orderId> page (same app, one process).
  // The apps-host /track/... path still works directly and is left untouched.
  const host = req.headers.get('host') ?? '';
  if (host.startsWith('track.')) {
    if (pathname === '/' || pathname === '') {
      // Bare subdomain root = the public "track your parcel" landing.
      const url = req.nextUrl.clone();
      url.pathname = '/track';
      return NextResponse.rewrite(url);
    }
    if (
      pathname !== '/track' &&
      !pathname.startsWith('/track/') &&
      !pathname.startsWith('/_next') &&
      // Public static folders (courier logos, brand kit, icons, sounds).
      !/^\/(brands|logo|icons|sounds)\//.test(pathname) &&
      // Root files (robots, ads.txt, icons, sitemap) are served as-is.
      !/^\/[^/]+\.(txt|xml|ico|png|svg|webmanifest|js)$/.test(pathname)
    ) {
      const url = req.nextUrl.clone();
      url.pathname = `/track${pathname}`;
      return NextResponse.rewrite(url);
    }
    return NextResponse.next();
  }

  // Branded PR influencer subdomain: pr.codentra.pk/<tenant>/<campaign>
  // rewrites to the /pr-apply/s/<tenant>/<campaign> public page.
  if (host.startsWith('pr.')) {
    if (pathname === '/' || pathname === '') {
      return new NextResponse('Not found', { status: 404 });
    }
    if (!pathname.startsWith('/pr-apply/') && !pathname.startsWith('/_next')) {
      const url = req.nextUrl.clone();
      url.pathname = `/pr-apply/s${pathname}`;
      return NextResponse.rewrite(url);
    }
    return NextResponse.next();
  }

  // Agency partner portal: its own refresh cookie (login page stays open).
  if ((pathname === '/partner' || pathname.startsWith('/partner/')) && pathname !== '/partner/login' && pathname !== '/partner/apply') {
    if (!req.cookies.has('ag_refresh_token')) {
      const url = req.nextUrl.clone();
      url.pathname = '/partner/login';
      url.search = '';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // MCP OAuth consent page (claude.ai connector): signed out → log in, then come back to it.
  if (pathname === '/oauth/authorize') {
    if (req.cookies.has('refresh_token')) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(`/oauth/authorize${req.nextUrl.search}`)}`;
    return NextResponse.redirect(url);
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  if (!isProtected) return NextResponse.next();

  // Super-admin impersonation has NO tenant refresh_token cookie — the
  // one-shot access token is handed off via localStorage (read by
  // AuthProvider on mount). Middleware can't see localStorage, so the
  // opener sets a short-lived marker cookie alongside it; honor it here so
  // the new tab reaches /dashboard and the client can consume the token.
  // (The real auth decision still happens in the (app) layout — if the
  // token is missing/invalid it redirects to /login at the React layer.)
  const hasRefresh = req.cookies.has('refresh_token');
  const isImpersonationHandoff = req.cookies.has('ca_impersonation_handoff');
  if (!hasRefresh && !isImpersonationHandoff) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Run on everything except Next internals, API, and static assets. The
  // host-based branch above needs to see the track. subdomain's own paths
  // (which are not under the protected prefixes), so the matcher can't be
  // limited to those prefixes anymore.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|storage/).*)'],
};
