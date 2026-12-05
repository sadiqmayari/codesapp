'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, Loader2, PackageSearch, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, mediaUrl, fmtDateTime } from '@/lib/utils';
import { CodesAppMark } from '@/components/brand/codesapp-logo';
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

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  booked: 'Booked',
  address_issue: 'Being prepared',
  ready_for_pickup: 'Ready for pickup',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  attempted: 'Delivery attempted',
  failed: 'Returning to store',
  returned: 'Returned to store',
  cancelled: 'Cancelled',
};

const STEPS = ['Booked', 'Picked up', 'In transit', 'Out for delivery', 'Delivered'];
/** How many of the 5 steps are done for a status (0 = none, -1 = off the happy path). */
function stepOf(status: string): number {
  switch (status) {
    case 'pending':
    case 'address_issue':
      return 0;
    case 'booked':
    case 'ready_for_pickup':
      return 1;
    case 'picked_up':
      return 2;
    case 'in_transit':
    case 'attempted':
      return 3;
    case 'out_for_delivery':
      return 4;
    case 'delivered':
      return 5;
    default:
      return -1;
  }
}

function tone(status: string): string {
  if (status === 'delivered') return 'bg-brand-50 text-brand-700';
  if (['failed', 'returned', 'cancelled'].includes(status)) return 'bg-red-50 text-red-700';
  if (status === 'attempted') return 'bg-amber-50 text-amber-800';
  return 'bg-sky-50 text-sky-800';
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

  return (
    <div className="flex min-h-screen flex-col bg-sunken text-ink">
      {ads && <AdSenseScript client={ads.client} />}

      {/* Header + hero */}
      <div className="bg-navy px-5 pb-14 text-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 py-5">
          <a href="https://apps.codentra.pk/" className="flex items-center gap-2.5 text-white no-underline">
            <CodesAppMark size={30} />
            <span className="text-xl font-extrabold tracking-tight">
              codes<span className="text-brand-500">app</span>
            </span>
          </a>
          <a
            href="https://apps.codentra.pk/"
            className="text-sm font-semibold text-white/80 no-underline hover:text-white"
          >
            For stores: see CodesApp →
          </a>
        </div>

        <div className="mx-auto mt-6 max-w-2xl text-center">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Track your parcel</h1>
          <p className="mx-auto mt-3 max-w-lg text-base text-white/70">
            Enter the tracking number from your parcel label or the message you got from the store.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(query);
            }}
            className="mt-7 flex flex-wrap gap-2 rounded-2xl bg-white p-2"
          >
            <label htmlFor="tn" className="sr-only">
              Tracking number
            </label>
            <div className="flex min-w-0 flex-1 basis-60 items-center gap-2.5 px-3">
              <Search size={20} className="shrink-0 text-gray-500" aria-hidden="true" />
              <input
                id="tn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. LE7520194312"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                className="h-12 min-w-0 flex-1 border-0 bg-transparent text-[17px] tracking-wide text-gray-900 outline-none placeholder:text-gray-400"
              />
            </div>
            <button
              type="submit"
              disabled={state === 'loading'}
              className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-500 px-7 text-base font-extrabold text-navy hover:bg-brand-400 disabled:opacity-70 sm:flex-none"
            >
              {state === 'loading' && <Loader2 size={18} className="animate-spin" />}
              Track
            </button>
          </form>
        </div>
      </div>

      <main className="flex-1 px-5 pb-12">
        <div className="mx-auto -mt-6 flex max-w-3xl flex-col gap-5">
          {state === 'error' && (
            <div role="alert" className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink">
              {error}
            </div>
          )}

          {ads?.slots.top && <AdSenseUnit client={ads.client} slot={ads.slots.top} />}

          {found &&
            data.results.map((r, i) => (
              <ResultCard key={i} r={r} tn={data.tracking_number} />
            ))}

          {missing && <NotFound tn={data.tracking_number} links={data.courierLinks} />}

          {ads?.slots.bottom && <AdSenseUnit client={ads.client} slot={ads.slots.bottom} />}

          {(state === 'idle' || state === 'loading') && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <Help title="Where is my number?">
                It’s on the parcel label, and in the WhatsApp or SMS the store sent when your order was shipped.
              </Help>
              <Help title="Which couriers?">
                TCS, Leopards, M&amp;P, PostEx, Trax, Rocket, RapidXpk and DEX parcels booked through CodesApp.
              </Help>
              <Help title="Need help?">
                Contact the store you ordered from — they can see your full order.
              </Help>
            </div>
          )}

          <TrackingGuide />

          {/* Promo */}
          <section className="flex flex-wrap items-center gap-5 rounded-2xl bg-navy p-6 text-white">
            <div className="min-w-0 flex-1 basis-80">
              <div className="text-xs font-bold tracking-widest text-accent">POWERED BY CODESAPP</div>
              <div className="mt-1.5 text-xl font-extrabold">Run an online store? Ship and track like this.</div>
              <p className="mt-2 text-sm leading-relaxed text-white/70">
                WhatsApp inbox, order confirmation, courier booking for 8 couriers and branded tracking pages — in one
                place.
              </p>
            </div>
            <a
              href="https://apps.codentra.pk/"
              className="inline-flex h-12 items-center rounded-xl bg-brand-500 px-6 text-[15px] font-extrabold text-navy no-underline hover:bg-brand-400"
            >
              See how it works
            </a>
          </section>
        </div>
      </main>

      <footer className="px-5 pb-6 text-center text-sm text-muted">
        © {new Date().getFullYear()} Codentra ·{' '}
        <a href="https://apps.codentra.pk/privacy" className="text-brand-700 hover:underline">
          Privacy
        </a>{' '}
        ·{' '}
        <a href="https://apps.codentra.pk/terms" className="text-brand-700 hover:underline">
          Terms
        </a>
      </footer>
    </div>
  );
}

const STATUS_GUIDE: { status: string; text: string }[] = [
  { status: 'Booked', text: 'The store has handed your order to a courier and a tracking number was created. The parcel may still be at the store, waiting for pickup.' },
  { status: 'Picked up', text: 'The courier has collected the parcel from the store and taken it to their nearest branch.' },
  { status: 'In transit', text: 'The parcel is moving between courier branches, usually from the store’s city to yours. Inter-city parcels in Pakistan normally take 2–5 working days.' },
  { status: 'Out for delivery', text: 'A rider has your parcel and will try to deliver it today. Keep your phone on — most riders call before arriving.' },
  { status: 'Delivery attempted', text: 'The rider could not deliver (no answer, address not found, or nobody to receive it). The courier usually tries again; you can also call the courier or the store to arrange a time.' },
  { status: 'Delivered', text: 'The parcel was handed over. If you did not receive it, contact the store straight away with your tracking number.' },
  { status: 'Returning to store', text: 'Delivery did not succeed and the parcel is on its way back to the store. Contact the store if you still want the order.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'My tracking number shows no updates. What should I do?', a: 'Couriers usually add the first scan within 24 hours of pickup. If the parcel is still “Booked” after two working days, ask the store whether it has been handed over.' },
  { q: 'How long does delivery take?', a: 'Within the same city most parcels arrive in 1–2 working days. Between cities it is usually 2–5 working days, and longer for remote areas or during sales and holidays.' },
  { q: 'Can I pay cash on delivery?', a: 'If you chose cash on delivery when ordering, keep the exact amount ready. The amount to pay is in the order message the store sent you, not on this page.' },
  { q: 'The rider could not reach me. Will they come again?', a: 'Most couriers make one or two more attempts. Make sure your phone is on and your address has a landmark. You can also call the courier with your tracking number to set a time.' },
  { q: 'Why can’t I see my items or address here?', a: 'To keep your details private, this page shows only the delivery status. The full order is in the tracking link the store sent you on WhatsApp.' },
];

/** Plain, useful content shown under the search — explains each status. */
function TrackingGuide() {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6">
      <h2 className="text-xl font-extrabold">What your parcel status means</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        Every courier uses its own words. Here is what each step means and what you can do.
      </p>
      <dl className="mt-5 space-y-4">
        {STATUS_GUIDE.map((g) => (
          <div key={g.status}>
            <dt className="text-[15px] font-bold">{g.status}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-muted">{g.text}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 text-xl font-extrabold">Common questions</h2>
      <div className="mt-4 space-y-4">
        {FAQ.map((f) => (
          <div key={f.q}>
            <h3 className="text-[15px] font-bold">{f.q}</h3>
            <p className="mt-0.5 text-sm leading-relaxed text-muted">{f.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Help({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="text-[15px] font-extrabold">{title}</div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{children}</p>
    </div>
  );
}

function ResultCard({ r, tn }: { r: LookupResult; tn: string }) {
  const d = r.delivery;
  const logo = mediaUrl(r.brand.logo_url);
  const step = stepOf(d.status);
  // Newest first.
  const checkpoints = [...d.checkpoints].reverse();
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-3.5 border-b border-line px-6 py-5">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            alt=""
            className="h-12 w-12 shrink-0 rounded-xl border border-line bg-white object-contain"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-lg font-extrabold text-brand-700">
            {r.brand.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1 basis-48">
          <div className="text-xs font-semibold text-muted">Parcel from</div>
          <div className="truncate text-lg font-extrabold">{r.brand.name}</div>
        </div>
        <span className={cn('rounded-full px-3.5 py-1.5 text-sm font-bold', tone(d.status))}>
          {STATUS_LABEL[d.status] ?? d.status}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-4 border-b border-line px-6 py-5 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-muted">Courier</dt>
          <dd className="mt-1.5">
            {isCourierBrand(r.courier) ? (
              <CourierLogo courier={r.courier} />
            ) : (
              <span className="text-[15px] font-bold">{d.courier_name}</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted">Tracking number</dt>
          <dd className="mt-1 break-all font-mono text-[15px] font-bold">{d.tracking_number ?? tn}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted">Going to</dt>
          <dd className="mt-1 text-[15px] font-bold">{r.city || '—'}</dd>
        </div>
      </dl>

      {step >= 0 && (
        <div className="px-6 pb-2 pt-6">
          <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
            {STEPS.map((s, i) => (
              <div key={s} className={cn('h-1.5 rounded', i < step ? 'bg-brand-500' : 'bg-line')} />
            ))}
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5 text-xs font-semibold text-muted">
            {STEPS.map((s, i) => (
              <span key={s} className={cn(i === step - 1 && 'text-ink')}>
                {s}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="px-6 pb-2 pt-4">
        <h2 className="mb-3.5 text-[15px] font-extrabold">Tracking history</h2>
        {checkpoints.length > 0 ? (
          <ol className="relative ml-1 space-y-4 border-l border-line pl-5">
            {checkpoints.map((c, i) => (
              <li key={i} className="relative">
                <span
                  className={cn(
                    'absolute -left-[25px] top-1 h-3 w-3 rounded-full',
                    i === 0 ? 'bg-brand-500 ring-2 ring-brand-100' : 'bg-gray-300',
                  )}
                />
                <div className="text-[15px] font-bold">{c.status}</div>
                {c.detail && <div className="text-sm text-muted">{c.detail}</div>}
                {c.at && <div className="text-xs text-muted">{fmtDateTime(c.at)}</div>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="pb-4 text-sm text-muted">
            No scans from the courier yet. Updates appear here once the parcel is picked up.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-sunken px-6 py-4">
        <p className="min-w-0 flex-1 basis-72 text-sm leading-relaxed text-muted">
          Only the delivery status is shown here. For your items and amount, open the link the store sent you on
          WhatsApp.
        </p>
        {d.courier_url && (
          <a
            href={d.courier_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-bold text-ink no-underline hover:bg-sunken"
          >
            Open on {d.courier_name} site
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}

function NotFound({ tn, links }: { tn: string; links: LookupResponse['courierLinks'] }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <PackageSearch size={22} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="break-all text-lg font-extrabold">We couldn’t find {tn}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            This parcel wasn’t booked through CodesApp, or the number has a typo. Check it directly with the courier:
          </p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {links.map((l) => (
          <a
            key={l.courier}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 items-center justify-between gap-2 rounded-xl border border-line px-3.5 text-sm font-bold text-ink no-underline hover:bg-sunken"
          >
            <span className="flex min-w-0 items-center gap-2">
              {isCourierBrand(l.courier) ? <CourierLogo courier={l.courier} /> : l.name}
            </span>
            <ArrowUpRight size={14} className="shrink-0 text-muted" aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}
