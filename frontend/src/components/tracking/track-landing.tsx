'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { STATUS_GUIDE, TRACK_FAQ } from './track-guide-content';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, ArrowUpRight, Loader2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { mediaUrl, fmtDateTime } from '@/lib/utils';
import { OuFaq, OuFoot, OuLogo, OuRoute } from '@/components/outside/frame';
import { CourierLogo, isCourierBrand } from '@/components/icons/brand-logo';
import { AdSenseScript, AdSenseUnit } from '@/components/ads/adsense-unit';

// Standalone types — this public page must NOT import authed fetchers.
interface Checkpoint {
  status: string;
  detail?: string;
  at?: string;
}
interface LookupResult {
  brand: { name: string; logo_url: string | null };
  courier: string;
  city: string | null;
  booked_at: string | null;
  delivery: {
    courier_name: string;
    status: string;
    tracking_number: string | null;
    courier_url: string | null;
    checkpoints: Checkpoint[];
  };
}
interface LookupResponse {
  tracking_number: string;
  results: LookupResult[];
  ads: { client: string; slots: { top: string | null; bottom: string | null } } | null;
  courierLinks: { courier: string; name: string; url: string }[];
}

const STOPS = ['Booked', 'Picked up', 'In transit', 'Rider', 'Delivered'];

/** What a status means to the person waiting: headline, sentence, the stop on
 *  the line (null = no line) and which entry of the guide it belongs to. */
function reading(status: string, city: string | null): { t: string; s: string; at: number | null; tone?: 'go' | 'wait' | 'stop'; guide: string } {
  const g = (name: string) => STATUS_GUIDE.find((x) => x.status === name)?.text ?? '';
  switch (status) {
    case 'pending':
    case 'address_issue':
      return { t: 'The store is preparing it', s: 'No courier has the parcel yet.', at: -1, guide: 'Booked' };
    case 'booked':
    case 'ready_for_pickup':
      return { t: 'Waiting for pickup', s: g('Booked'), at: 0, guide: 'Booked' };
    case 'picked_up':
      return { t: 'The courier has it', s: g('Picked up'), at: 1, guide: 'Picked up' };
    case 'in_transit':
      return { t: city ? `On the way to ${city}` : 'On the way', s: g('In transit'), at: 2, guide: 'In transit' };
    case 'out_for_delivery':
      return { t: 'With the rider', s: g('Out for delivery'), at: 3, guide: 'Out for delivery' };
    case 'attempted':
      return { t: 'The rider could not hand it over', s: g('Delivery attempted'), at: 3, tone: 'wait', guide: 'Delivery attempted' };
    case 'delivered':
      return { t: 'Delivered', s: g('Delivered'), at: 4, tone: 'go', guide: 'Delivered' };
    case 'failed':
      return { t: 'Going back to the store', s: g('Returning to store'), at: null, tone: 'stop', guide: 'Returning to store' };
    case 'returned':
      return { t: 'Returned to the store', s: 'The parcel is back at the store. Contact them if you still want the order.', at: null, tone: 'stop', guide: 'Returning to store' };
    case 'cancelled':
      return { t: 'This shipment was cancelled', s: 'Ask the store what happens with your order.', at: null, tone: 'stop', guide: '' };
    default:
      return { t: status.replace(/_/g, ' '), s: '', at: null, guide: '' };
  }
}

const clean = (v: string) => v.replace(/\s+/g, '').trim();

export function TrackLanding() {
  const search = useSearchParams();
  const initial = clean(search.get('tn') ?? '');
  const [query, setQuery] = useState(initial);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const [data, setData] = useState<LookupResponse | null>(null);
  const seq = useRef(0);

  const run = useCallback(async (raw: string) => {
    const tn = clean(raw);
    // Keep the number in the URL so a refresh / shared link shows the result.
    const url = new URL(window.location.href);
    if (tn) url.searchParams.set('tn', tn);
    else url.searchParams.delete('tn');
    window.history.replaceState(null, '', url.toString());
    if (!tn) {
      setState('idle');
      setData(null);
      return;
    }
    if (!/^[A-Za-z0-9-]{4,40}$/.test(tn)) {
      setState('error');
      setError('That doesn’t look like a tracking number. Check it and try again.');
      return;
    }
    const my = ++seq.current;
    setState('loading');
    try {
      const res = await api.get('/public/track/lookup', { params: { tn } });
      if (my !== seq.current) return;
      setData((res.data?.data ?? res.data) as LookupResponse);
      setState('done');
    } catch (e: unknown) {
      if (my !== seq.current) return;
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError(
        status === 429
          ? 'Too many searches from your network. Please wait a few minutes and try again.'
          : 'We couldn’t check that right now. Please try again.',
      );
      setState('error');
    }
  }, []);

  // Ad units for the landing itself (before / without a search). A lookup's own
  // `ads` wins once it's done — it is null when the parcel's store has ads off.
  const [landingAds, setLandingAds] = useState<LookupResponse['ads']>(null);
  useEffect(() => {
    api
      .get('/public/track/ads')
      .then((res) => setLandingAds(((res.data?.data ?? res.data) as { ads: LookupResponse['ads'] }).ads ?? null))
      .catch(() => setLandingAds(null));
  }, []);

  // Deep link: track.codentra.pk/?tn=XXXX
  useEffect(() => {
    if (initial) void run(initial);
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ads = state === 'done' ? data?.ads ?? null : landingAds;
  const found = state === 'done' && data && data.results.length > 0;
  const missing = state === 'done' && data && data.results.length === 0;

  // The guide marks "yours is here" only when there is exactly one parcel.
  const here = found && data.results.length === 1 ? reading(data.results[0].delivery.status, null).guide : '';

  return (
    <div className="ou">
      {ads && <AdSenseScript client={ads.client} />}
      <header className="ou-top night">
        <OuLogo href="https://apps.codentra.pk/" />
        <span className="ou-grow" />
        <a href="https://apps.codentra.pk/" className="ou-btn night sm">For stores</a>
      </header>
      <main>
        <div className="ou-find"><div className="ou-w">
          <h1>Track your parcel</h1>
          <p>Enter the tracking number from your parcel label or the message you got from the store.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(query);
            }}
          >
            <span className="ou-num">
              <label htmlFor="tn" className="ou-hide">Tracking number</label>
              <input
                id="tn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tracking number"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
              />
              {query ? <button type="button" aria-label="Clear" onClick={() => { setQuery(''); void run(''); }}><X size={24} /></button> : null}
            </span>
            <button type="submit" disabled={state === 'loading'} className="ou-btn go">
              {state === 'loading' && <Loader2 size={19} className="animate-spin" aria-hidden="true" />}
              Track
            </button>
          </form>
        </div></div>

        <div className="ou-w ou-cols">
          <div className="ou-stack">
            <div className="ou-stack" aria-live="polite">
              {state === 'error' && <section role="alert" className="ou-found"><p>{error}</p></section>}
              {found && data.results.map((r, i) => <ResultCard key={i} r={r} tn={data.tracking_number} />)}
              {missing && <NotFound tn={data.tracking_number} links={data.courierLinks} />}
            </div>
            {ads?.slots.top && <AdSenseUnit client={ads.client} slot={ads.slots.top} />}
            {(state === 'idle' || state === 'loading') && (
              <section className="ou-help">
                <div><b>Where is my number?</b><p>It’s on the parcel label, and in the WhatsApp or SMS the store sent when your order was shipped.</p></div>
                <div><b>Which couriers?</b><p>TCS, Leopards, M&amp;P, PostEx, Trax, Rocket, RapidXpk and DEX parcels booked through CodesApp.</p>
                  <div className="ou-logos">{(['tcs', 'leopards', 'mnp', 'postex', 'trax', 'rocket', 'rapidxpk', 'dex'] as const).map((c) => <CourierLogo key={c} courier={c} size="xs" />)}</div></div>
                <div><b>Need help?</b><p>Contact the store you ordered from. They can see your full order.</p></div>
              </section>
            )}
          </div>
          <section className="ou-means">
            <h2>What your parcel status means</h2>
            <p>Every courier uses its own words. Here is what each step means and what you can do.</p>
            <dl>{STATUS_GUIDE.map((g) => <div key={g.status} data-now={g.status === here || undefined} style={{ ['--c' as string]: GUIDE_COLOR[g.status] }}><dt>{g.status}</dt><dd>{g.text}</dd></div>)}</dl>
          </section>
        </div>

        <div className="ou-w">{ads?.slots.bottom && <AdSenseUnit client={ads.client} slot={ads.slots.bottom} />}</div>

        <div className="ou-w ou-trk-q">
          <h2>Common questions</h2>
          <OuFaq items={TRACK_FAQ} openFirst />
          <a href="https://apps.codentra.pk/" className="ou-own">
            <span className="ou-grow"><b>Run an online store? Ship and track like this.</b><span className="ou-mut">WhatsApp inbox, order confirmation, booking with 8 couriers and tracking pages with your own name on them.</span></span>
            <ArrowRight size={22} aria-hidden="true" />
          </a>
        </div>
      </main>
      <OuFoot here="track" />
    </div>
  );
}

const GUIDE_COLOR: Record<string, string> = {
  Delivered: 'var(--go)',
  'Delivery attempted': 'var(--wait)',
  'Returning to store': 'var(--stop)',
};

function ResultCard({ r, tn }: { r: LookupResult; tn: string }) {
  const d = r.delivery;
  const logo = mediaUrl(r.brand.logo_url);
  const now = reading(d.status, r.city);
  // Newest first.
  const checkpoints = [...d.checkpoints].reverse();
  return (
    <section className="ou-found">
      <h2 className={now.tone === 'stop' ? 'ou-c-stop' : now.tone === 'wait' ? 'ou-c-wait' : ''}>{now.t}</h2>
      {now.s && <p>{now.s}</p>}
      {now.at != null && <div className="ou-stops"><OuRoute labels={STOPS} at={now.at} tone={now.tone} /></div>}
      <div className="ou-from">
        {isCourierBrand(r.courier) ? <CourierLogo courier={r.courier} /> : <b>{d.courier_name}</b>}
        <span className="ou-grow" style={{ flexBasis: 150 }}><b className="ou-code">{d.tracking_number ?? tn}</b><span className="ou-sm ou-mut">{r.city ? `Going to ${r.city}` : d.courier_name}</span></span>
      </div>
      <div className="ou-row">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={42} height={42} style={{ width: 42, height: 42, objectFit: 'contain', borderRadius: 8 }} />
        ) : <span className="ou-av" aria-hidden="true">{r.brand.name.charAt(0).toUpperCase()}</span>}
        <span className="ou-grow"><span className="ou-sm ou-mut ou-block">Parcel from</span><b>{r.brand.name}</b></span>
      </div>
      <div>
        <h3 style={{ marginBottom: 12 }}>Tracking history</h3>
        {checkpoints.length > 0 ? (
          <ol className="ou-scans">{checkpoints.map((c, i) => <li key={i}><b>{c.status}</b>{c.detail && <span>{c.detail}</span>}{c.at && <span>{fmtDateTime(c.at)}</span>}</li>)}</ol>
        ) : (
          <p className="ou-mut">No scans from the courier yet. Updates appear here once the parcel is picked up.</p>
        )}
      </div>
      <p className="ou-note">Only the delivery status is shown here. For your items and amount, open the link the store sent you on WhatsApp.</p>
      {d.courier_url && (
        <a href={d.courier_url} target="_blank" rel="noopener noreferrer" className="ou-btn sm" style={{ alignSelf: 'flex-start' }}>
          Open on {d.courier_name} site <ArrowUpRight size={17} aria-hidden="true" />
        </a>
      )}
    </section>
  );
}

function NotFound({ tn, links }: { tn: string; links: LookupResponse['courierLinks'] }) {
  return (
    <section className="ou-found">
      <h2>We couldn’t find this number</h2>
      <p><b>{tn}</b> wasn’t booked through CodesApp, or it has a typo. Check it directly with the courier:</p>
      <div className="ou-sites">
        {links.map((l) => (
          <a key={l.courier} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${l.name}`}>
            {isCourierBrand(l.courier) ? <CourierLogo courier={l.courier} /> : l.name}
          </a>
        ))}
      </div>
    </section>
  );
}
