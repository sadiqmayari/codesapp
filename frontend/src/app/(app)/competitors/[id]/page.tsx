'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { SideSheet } from '@/components/ui/side-sheet';
import { ConfirmDialog } from '@/components/ui/modal';
import { SearchInput } from '@/components/ui/search-input';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDate, fmtDateTime } from '@/lib/utils';
import {
  MOMENTUM_META,
  checkCompetitor,
  deleteCompetitor,
  getProfile,
  num,
  SPEND_BAND,
  type CiAd,
  type CiProduct,
  type CiProfile,
  type Momentum,
  NOISY_SALES_NOTE,
} from '@/lib/competitors';
import { AdCard, CompetitorAvatar, CompetitorSheet, EventLine, MomentumBadge, ago, money, useProductHistory } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { ProfileNew } from '@/components/new/competitors/profile-new';

type Tab = 'products' | 'ads' | 'social' | 'offers' | 'changes';

export default function CompetitorProfilePage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const router = useRouter();
  const toast = useToast();
  const design = useDesign();
  const [data, setData] = useState<CiProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>('products');
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getProfile(id));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const check = async () => {
    try {
      const r = await checkCompetitor(id);
      toast.success(r.queued ? 'Checking now — new data in a few minutes' : (r.reason ?? 'Already checking'));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not start a check');
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await deleteCompetitor(id);
      router.push('/competitors');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not delete');
      setBusy(false);
    }
  };

  if (failed && !data) return <EmptyState title="Competitor not found" action={<Link href="/competitors"><Button variant="secondary">Back</Button></Link>} />;
  if (!data) return <SkeletonCards count={4} />;
  const c = data.competitor;
  const st = data.latest.store;
  const ad = data.latest.ads;
  const so = data.latest.social;
  const hot = data.products.filter((p) => !p.removedAt && (p.momentum === 'hot' || p.momentum === 'rising')).length;
  const dialogs = (
    <>
      <CompetitorSheet
        open={editing}
        id={c.id}
        initial={{ name: c.name, website: c.website ?? '', fbPage: c.fb_page ?? '', igHandle: c.ig_handle ?? '', tiktokHandle: c.tiktok_handle ?? '', notes: c.notes ?? '' }}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          void load();
        }}
      />
      <ConfirmDialog
        open={deleting}
        title={`Stop tracking ${c.name}?`}
        message="Their products, ads, history and changes are deleted. You can add them again later (history starts over)."
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
      />
    </>
  );

  if (design === 'new')
    return (
      <>
        <ProfileNew data={data} hot={hot} tab={tab} onTab={setTab} onCheck={() => void check()} onEdit={() => setEditing(true)} onDelete={() => setDeleting(true)} />
        {dialogs}
      </>
    );

  return (
    <div className="space-y-4">
      <Link href="/competitors" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> All competitors
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <CompetitorAvatar name={c.name} logo={c.logo} size={52} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-extrabold text-ink">{c.name}</h2>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            {c.website && <ExtLink href={c.website}>Website</ExtLink>}
            {c.fb_page && <ExtLink href={/^\d+$/.test(c.fb_page) ? `https://www.facebook.com/ads/library/?view_all_page_id=${c.fb_page}` : c.fb_page.startsWith('http') ? c.fb_page : `https://www.facebook.com/${c.fb_page}`}>Facebook</ExtLink>}
            {c.ig_handle && <ExtLink href={`https://www.instagram.com/${c.ig_handle}/`}>Instagram</ExtLink>}
            {c.tiktok_handle && <ExtLink href={`https://www.tiktok.com/@${c.tiktok_handle}`}>TikTok</ExtLink>}
            <span>Store read {ago(c.ci_store_at)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => void check()}>
            <RefreshCw className="h-3.5 w-3.5" /> Check now
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleting(true)} aria-label="Delete competitor">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {c.ci_error && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{c.ci_error}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Products" value={st ? num(st.products) : '—'} sub={st ? `${st.live} in stock · ${st.new7d} new this week` : 'not read yet'} />
        <Kpi label="On sale" value={st ? num(st.onSale) : '—'} sub={st?.onSale ? `avg ${st.avgDiscount}% off` : ''} />
        <Kpi label="Selling fast" value={num(hot)} sub="estimated from stock movement" />
        <Kpi label="Live ads" value={ad ? num(ad.live) : '—'} sub={ad ? `${ad.proven} proven · spend ${SPEND_BAND[ad.spendBand].toLowerCase()}` : 'not read yet'} />
        <Kpi label="Followers" value={so?.instagram?.followers != null ? num(so.instagram.followers) : so?.tiktok?.followers != null ? num(so.tiktok.followers) : '—'} sub={so?.instagram ? 'Instagram' : so?.tiktok ? 'TikTok' : 'not read yet'} />
      </div>

      {data.history.length > 2 && (
        <Card>
          <CardHeader title="Last 60 days" description="Products on sale and live ads, one reading a day." />
          <CardBody>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.history} margin={{ left: -20, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="onSale" name="On sale" stroke="#f59e0b" dot={false} strokeWidth={2} connectNulls />
                  <Line type="monotone" dataKey="liveAds" name="Live ads" stroke="#0ea5e9" dot={false} strokeWidth={2} connectNulls />
                  <Line type="monotone" dataKey="provenAds" name="Proven ads" stroke="#10b981" dot={false} strokeWidth={2} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="flex gap-1 overflow-x-auto rounded-xl bg-sunken p-1 text-sm font-semibold">
        {(
          [
            ['products', `Products (${data.products.filter((p) => !p.removedAt).length})`],
            ['ads', `Ads (${data.ads.filter((a) => a.active).length} live)`],
            ['social', 'Social'],
            ['offers', 'Offers & tools'],
            ['changes', `Changes (${data.events.length})`],
          ] as Array<[Tab, string]>
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('whitespace-nowrap rounded-lg px-3 py-1.5', tab === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'products' && data.salesSignal === 'noisy' && (
        <p role="note" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{NOISY_SALES_NOTE}</p>
      )}
      {tab === 'products' && <ProductsTab products={data.products} currency={data.currency} />}
      {tab === 'ads' && <AdsTab ads={data.ads} />}
      {tab === 'social' && <SocialTab data={data} />}
      {tab === 'offers' && <OffersTab data={data} />}
      {tab === 'changes' && (
        <Card>
          <CardBody>
            {data.events.length ? (
              <ul className="divide-y divide-line">
                {data.events.map((e) => (
                  <EventLine key={e.id} e={e} />
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted">No changes yet.</p>
            )}
          </CardBody>
        </Card>
      )}

      {dialogs}
    </div>
  );
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  const url = /^https?:\/\//.test(href) ? href : `https://${href}`;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold hover:text-ink">
      {children} <ExternalLink className="h-3 w-3" />
    </a>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="enter rounded-2xl border border-line bg-surface p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-ink">{value}</p>
      <p className="truncate text-xs text-muted">{sub}</p>
    </div>
  );
}

const MOMENTUM_FILTERS: Array<['all' | Momentum | 'sale' | 'removed', string]> = [
  ['all', 'All'],
  ['hot', 'Selling fast'],
  ['rising', 'Picking up'],
  ['new', 'New'],
  ['sale', 'On sale'],
  ['dead', 'Not moving'],
  ['removed', 'Removed'],
];

function ProductsTab({ products, currency }: { products: CiProduct[]; currency: string | null }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<(typeof MOMENTUM_FILTERS)[number][0]>('all');
  const [open, setOpen] = useState<CiProduct | null>(null);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => {
      if (f === 'removed' ? !p.removedAt : p.removedAt) return false;
      if (f === 'sale' && !p.discount) return false;
      if (f !== 'all' && f !== 'sale' && f !== 'removed' && p.momentum !== f) return false;
      return !s || p.title.toLowerCase().includes(s) || (p.type ?? '').toLowerCase().includes(s);
    });
  }, [products, q, f]);
  if (!products.length) return <EmptyState title="No products read yet" description="Add their website (Shopify or WooCommerce). The first reading sets the baseline; movement shows after a few days." />;
  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Search products" className="w-full sm:w-64" />
          <div className="flex flex-wrap gap-1">
            {MOMENTUM_FILTERS.map(([k, label]) => (
              <button key={k} onClick={() => setF(k)} className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold', f === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-muted hover:text-ink')}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted">Sales are estimates: Shopify updates a product when its stock changes, so we count how often that happens. It can&apos;t see exact orders.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="py-2 pr-2">Product</th>
                <th className="py-2 pr-2">Price</th>
                <th className="py-2 pr-2">Movement</th>
                <th className="py-2 pr-2">Est. sold / 7 days</th>
                <th className="py-2 pr-2">Stock</th>
                <th className="py-2">Added</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 300).map((p) => (
                <tr key={p.id} className="cursor-pointer border-b border-line/60 hover:bg-sunken" onClick={() => setOpen(p)}>
                  <td className="py-2 pr-2">
                    <div className="flex items-center gap-2">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" loading="lazy" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="h-9 w-9 shrink-0 rounded-lg bg-sunken" />
                      )}
                      <span className="line-clamp-2 font-medium text-ink">{p.title}</span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2">
                    {money(p.price, currency)}
                    {p.discount > 0 && (
                      <span className="ml-1 text-xs text-muted">
                        <s>{money(p.compareAt, currency)}</s> <Badge tone="warn">-{p.discount}%</Badge>
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-2">{p.removedAt ? <Badge tone="neutral">Removed</Badge> : <MomentumBadge m={p.momentum} />}</td>
                  <td className="whitespace-nowrap py-2 pr-2 text-muted">{p.estHigh > 0 ? `${p.estLow}–${p.estHigh}${p.estBasis === 'stock' ? ' (stock)' : ''}` : '—'}</td>
                  <td className="whitespace-nowrap py-2 pr-2 text-muted">{p.inventory != null ? num(p.inventory) : p.available === 0 ? 'Sold out' : `${p.available}/${p.variants} options`}</td>
                  <td className="whitespace-nowrap py-2 text-muted">{fmtDate(p.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-6 text-center text-sm text-muted">No products match.</p>}
          {rows.length > 300 && <p className="pt-2 text-xs text-muted">Showing 300 of {rows.length}. Search to narrow down.</p>}
        </div>
      </CardBody>
      <ProductSheet product={open} currency={currency} onClose={() => setOpen(null)} />
    </Card>
  );
}

function ProductSheet({ product, currency, onClose }: { product: CiProduct | null; currency: string | null; onClose: () => void }) {
  const h = useProductHistory(product);
  const chart = (h?.points ?? []).filter((p) => p.price != null).map((p) => ({ at: p.at.slice(5, 10), price: p.price, compareAt: p.compareAt }));
  return (
    <SideSheet open={!!product} onClose={onClose} title={product?.title ?? ''} subtitle={product ? MOMENTUM_META[product.momentum]?.hint : undefined} width="lg">
      {product && (
        <div className="space-y-4 text-sm">
          <div className="flex gap-3">
            {product.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.image} alt="" className="h-28 w-28 rounded-xl object-cover" referrerPolicy="no-referrer" />
            )}
            <div className="space-y-1">
              <p className="text-lg font-bold text-ink">{money(product.price, currency)}{product.maxPrice && product.maxPrice !== product.price ? ` – ${money(product.maxPrice, currency)}` : ''}</p>
              {product.discount > 0 && <p className="text-muted">Was {money(product.compareAt, currency)} · {product.discount}% off</p>}
              <MomentumBadge m={product.momentum} />
              <p className="text-muted">Est. sold in 7 days: {product.estHigh > 0 ? `${product.estLow}–${product.estHigh}` : 'none seen'}</p>
              {product.url && (
                <a href={product.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700">
                  Open on their store <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
          {chart.length > 1 && (
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ left: -10, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                  <XAxis dataKey="at" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="stepAfter" dataKey="price" name="Price" stroke="#10b981" dot={false} strokeWidth={2} />
                  <Line type="stepAfter" dataKey="compareAt" name="Was" stroke="#94a3b8" dot={false} strokeDasharray="4 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Readings where something changed</p>
            {!h ? (
              <p className="text-muted">Loading…</p>
            ) : h.points.length === 0 ? (
              <p className="text-muted">No changes recorded yet.</p>
            ) : (
              <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                {[...h.points].reverse().map((p, i) => (
                  <li key={i} className="flex items-center justify-between py-1.5">
                    <span className="text-muted">{fmtDateTime(p.at)}</span>
                    <span className="text-ink">
                      {money(p.price, currency)}
                      {p.inventory != null ? ` · ${p.inventory} in stock` : ''}
                      {p.available === 0 ? ' · sold out' : ''}
                      {p.moved ? ' · stock moved' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </SideSheet>
  );
}

function AdsTab({ ads: initial }: { ads: CiAd[] }) {
  const [ads, setAds] = useState(initial);
  const [showStopped, setShowStopped] = useState(false);
  useEffect(() => setAds(initial), [initial]);
  const shown = ads.filter((a) => showStopped || a.active);
  if (!ads.length) return <EmptyState title="No ads read yet" description="Add their Facebook page. Ads are read once a day." />;
  return (
    <div className="space-y-3">
      <label className="inline-flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} /> Show stopped ads
      </label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((a) => (
          <AdCard key={a.id} ad={a} onChange={(n) => setAds((p) => p.map((x) => (x.id === n.id ? n : x)))} />
        ))}
      </div>
    </div>
  );
}

function SocialTab({ data }: { data: CiProfile }) {
  const so = data.latest.social ?? {};
  const entries = Object.entries(so) as Array<[string, NonNullable<(typeof so)['instagram']>]>;
  if (!entries.length) return <EmptyState title="No social data yet" description="Add their Instagram or TikTok handle. Instagram is read free through your own connected Instagram business account when you have one." />;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {entries.map(([platform, s]) => (
        <Card key={platform}>
          <CardHeader title={platform[0].toUpperCase() + platform.slice(1)} description={s.name ?? undefined} />
          <CardBody className="space-y-2 text-sm">
            <Line2 k="Followers" v={num(s.followers)} />
            <Line2 k="Posts" v={num(s.posts)} />
            <Line2 k="Posts in the last 7 days" v={num(s.posts7d)} />
            <Line2 k="Avg likes + comments" v={num(s.avgEngagement)} />
            <Line2 k="Engagement rate" v={s.engagementRate != null ? `${s.engagementRate}%` : '—'} />
            {s.best?.length ? (
              <div className="pt-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Best recent posts</p>
                <ul className="mt-1 space-y-1">
                  {s.best.map((b, i) => (
                    <li key={i} className="truncate">
                      {b.url ? (
                        <a href={b.url} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                          {num((b.likes ?? 0) + (b.comments ?? 0))} reactions
                        </a>
                      ) : (
                        `${num((b.likes ?? 0) + (b.comments ?? 0))} reactions`
                      )}
                      {b.caption ? <span className="text-muted"> · {b.caption}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="text-xs text-muted">{s.source === 'meta' ? 'Read free via your Instagram account' : 'Read via the data service'}</p>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

function Line2({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-muted">{k}</span>
      <span className="font-semibold text-ink">{v}</span>
    </div>
  );
}

function OffersTab({ data }: { data: CiProfile }) {
  const o = data.latest.offers;
  const t = data.latest.tech;
  if (!o && !t) return <EmptyState title="Home page not read yet" description="Add their website — the home page is read once a day." />;
  const groups = new Map<string, string[]>();
  for (const x of t?.tools ?? []) groups.set(x.group, [...(groups.get(x.group) ?? []), x.label]);
  const GROUP: Record<string, string> = { platform: 'Store', pixel: 'Ad pixels', analytics: 'Analytics', reviews: 'Reviews', cod: 'COD form', chat: 'Chat', email: 'Email', upsell: 'Upsell' };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card>
        <CardHeader title="Offers on their home page" />
        <CardBody className="space-y-2 text-sm">
          <Line2 k="Free delivery" v={o?.freeDelivery ? 'Yes' : 'No'} />
          <Line2 k="Cash on delivery" v={o?.cod ? 'Mentioned' : 'Not mentioned'} />
          <Line2 k="Biggest % off advertised" v={o?.maxPercentOff ? `${o.maxPercentOff}%` : '—'} />
          <Line2 k="Bundles / buy-more deals" v={o?.bundle ? 'Yes' : 'No'} />
          {o?.announcements?.length ? (
            <div className="pt-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Banners</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
                {o.announcements.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Tools they use" description={t?.theme ? `Shopify theme: ${t.theme}` : undefined} />
        <CardBody className="space-y-2 text-sm">
          {groups.size === 0 ? (
            <p className="text-muted">Nothing detected.</p>
          ) : (
            Array.from(groups.entries()).map(([g, list]) => <Line2 key={g} k={GROUP[g] ?? g} v={list.join(', ')} />)
          )}
        </CardBody>
      </Card>
    </div>
  );
}
