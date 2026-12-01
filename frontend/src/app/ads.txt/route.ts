// AdSense ads.txt, built at request time from the server env ADSENSE_CLIENT
// (ca-pub-…) so the off-host build never bakes an id. 404 when unset.
export const dynamic = 'force-dynamic';

export function GET() {
  const client = (process.env.ADSENSE_CLIENT ?? '').trim();
  const m = /^ca-(pub-\d{10,20})$/.exec(client);
  if (!m) return new Response('Not found', { status: 404 });
  return new Response(`google.com, ${m[1]}, DIRECT, f08c47fec0942fa0\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
