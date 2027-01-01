'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Pencil, RefreshCw, Search, Trash2 } from 'lucide-react';
import { SideSheet } from '@/components/ui/side-sheet';
import { EChart, useChartTheme } from '@/components/growth/echart';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { MOMENTUM_META, NOISY_SALES_NOTE, num, SPEND_BAND, type CiAd, type CiProduct, type CiProfile, type Momentum } from '@/lib/competitors';
import { AdCard, ago, money, useProductHistory } from '@/components/competitors/shared';
import { EventRow, Fig, Kv, Logo, MomentumTag, Tag, linesOption } from './parts';

/** New design: one competitor. The page owns the data, the tab, the dialogs and the requests. */

export type ProfileTab = 'products' | 'ads' | 'social' | 'offers' | 'changes';

const ext = (href: string) => (/^https?:\/\//.test(href) ? href : `https://${href}`);

export function ProfileNew({
  data,
  hot,
  tab,
  onTab,
  onCheck,
  onEdit,
  onDelete,
}: {
  data: CiProfile;
  hot: number;
  tab: ProfileTab;
  onTab: (t: ProfileTab) => void;
  onCheck: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const theme = useChartTheme();
  const c = data.competitor;
  const st = data.latest.store;
  const ad = data.latest.ads;
  const so = data.latest.social;
  const fb = c.fb_page ? (/^\d+$/.test(c.fb_page) ? `https://www.facebook.com/ads/library/?view_all_page_id=${c.fb_page}` : c.fb_page.startsWith('http') ? c.fb_page : `https://www.facebook.com/${c.fb_page}`) : null;

  const chart = useMemo(() => {
    if (!theme || data.history.length <= 2) return null;
    return linesOption(
      theme,
      data.history.map((h) => h.day.slice(5)),
      [
        { name: 'On sale', data: data.history.map((h) => h.onSale), color: theme.warn },
        { name: 'Live ads', data: data.history.map((h) => h.liveAds), color: theme.ink },
        { name: 'Proven ads', data: data.history.map((h) => h.provenAds), color: theme.cyan },
      ],
    );
  }, [theme, data.history]);

  const tabs: Array<[ProfileTab, string, string | null]> = [
    ['products', 'Products', String(data.products.filter((p) => !p.removedAt).length)],
    ['ads', 'Ads', `${data.ads.filter((a) => a.active).length} live`],
    ['social', 'Social', null],
    ['offers', 'Offers & tools', null],
    ['changes', 'Changes', String(data.events.length)],
  ];

  return (
    <div className="nkq-stack">
      <Link href="/competitors" className="nkq-a" style={{ color: 'var(--nf-muted)', alignSelf: 'flex-start' }}>
        <ArrowLeft size={18} /> All competitors
      </Link>

      <section className="nk-card">
        <div className="nkq-row top">
          <Logo name={c.name} logo={c.logo} size={56} />
          <div className="nkq-grow">
            <h2 className="nkq-cut2" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.15 }}>{c.name}</h2>
            <div className="nkq-links">
              {c.website && <a href={ext(c.website)} target="_blank" rel="noreferrer">Website <ExternalLink size={13} /></a>}
              {fb && <a href={ext(fb)} target="_blank" rel="noreferrer">Facebook <ExternalLink size={13} /></a>}
              {c.ig_handle && <a href={`https://www.instagram.com/${c.ig_handle}/`} target="_blank" rel="noreferrer">Instagram <ExternalLink size={13} /></a>}
              {c.tiktok_handle && <a href={`https://www.tiktok.com/@${c.tiktok_handle}`} target="_blank" rel="noreferrer">TikTok <ExternalLink size={13} /></a>}
              <span>Store read {ago(c.ci_store_at)}</span>
            </div>
          </div>
          <button type="button" className="nkq-btn nkq-only-wide" onClick={onCheck}>
            <RefreshCw size={16} /> Check now
          </button>
          <button type="button" className="nkq-ib" onClick={onEdit} aria-label="Edit competitor">
            <Pencil size={19} />
          </button>
          <button type="button" className="nkq-ib" onClick={onDelete} aria-label="Delete competitor">
            <Trash2 size={19} />
          </button>
        </div>
        {c.ci_error && <div className="nkq-note wait" style={{ marginTop: 12 }}>{c.ci_error}</div>}
      </section>

      <div className="nkq-figs five">
        <Fig k="Products" v={st ? num(st.products) : '—'} s={st ? `${st.live} in stock · ${st.new7d} new this week` : 'not read yet'} />
        <Fig k="On sale" v={st ? num(st.onSale) : '—'} s={st?.onSale ? `avg ${st.avgDiscount}% off` : ''} />
        <Fig k="Selling fast" v={num(hot)} s="estimated from stock movement" />
        <Fig k="Live ads" v={ad ? num(ad.live) : '—'} s={ad ? `${ad.proven} proven · spend ${SPEND_BAND[ad.spendBand].toLowerCase()}` : 'not read yet'} />
        <Fig
          k="Followers"
          v={so?.instagram?.followers != null ? num(so.instagram.followers) : so?.tiktok?.followers != null ? num(so.tiktok.followers) : '—'}
          s={so?.instagram ? 'Instagram' : so?.tiktok ? 'TikTok' : 'not read yet'}
        />
      </div>

      {data.history.length > 2 && (
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Last 60 days</h2>
            <span className="nkq-sm nkq-muted">One reading a day</span>
          </div>
          <EChart option={chart} height={190} ariaLabel="Products on sale and live ads over the last 60 days" />
        </section>
      )}

      <div className="nkq-chips" role="tablist" aria-label="Competitor sections">
        {tabs.map(([k, label, n]) => (
          <button key={k} type="button" role="tab" data-tab={k} aria-selected={tab === k} className="nkq-chip" onClick={() => onTab(k)}>
            {label}
            {n && <span className="n">{n}</span>}
          </button>
        ))}
      </div>

      {tab === 'products' && data.salesSignal === 'noisy' && (
        <p role="note" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{NOISY_SALES_NOTE}</p>
      )}
      {tab === 'products' && <ProductsNew products={data.products} currency={data.currency} />}
      {tab === 'ads' && <AdsNew ads={data.ads} />}
      {tab === 'social' && <SocialNew data={data} />}
      {tab === 'offers' && <OffersNew data={data} />}
      {tab === 'changes' && (
        <section className="nk-card nk-flush">
          {data.events.length ? (
            <ul>
              {data.events.map((e) => (
                <EventRow key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <p className="nkq-empty">No changes yet.</p>
          )}
        </section>
      )}

      <div className="nkq-foot">
        <button type="button" className="nkq-btn go full" onClick={onCheck}>
          <RefreshCw size={19} /> Check now
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- products */
const FILTERS: Array<['all' | Momentum | 'sale' | 'removed', string]> = [
  ['all', 'All'],
  ['hot', 'Selling fast'],
  ['rising', 'Picking up'],
  ['new', 'New'],
  ['sale', 'On sale'],
  ['dead', 'Not moving'],
  ['removed', 'Removed'],
];

const estText = (p: CiProduct) => (p.estHigh > 0 ? `${p.estLow}–${p.estHigh}${p.estBasis === 'stock' ? ' (stock)' : ''}` : '—');
const stockText = (p: CiProduct) => (p.inventory != null ? num(p.inventory) : p.available === 0 ? 'Sold out' : `${p.available}/${p.variants} options`);

function ProductsNew({ products, currency }: { products: CiProduct[]; currency: string | null }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<(typeof FILTERS)[number][0]>('all');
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

  if (!products.length)
    return (
      <section className="nk-card">
        <p className="nkq-name">No products read yet</p>
        <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>Add their website (Shopify or WooCommerce). The first reading sets the baseline; movement shows after a few days.</p>
      </section>
    );

  return (
    <>
      <label className="nkq-row" style={{ position: 'relative' }}>
        <Search size={18} className="nkq-muted" style={{ position: 'absolute', left: 14, pointerEvents: 'none' }} />
        <input className="nkq-field" style={{ paddingLeft: 42 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />
      </label>
      <div className="nkq-chips" role="group" aria-label="Filter products">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className="nkq-chip" aria-pressed={f === k} onClick={() => setF(k)}>
            {label}
          </button>
        ))}
      </div>
      <p className="nkq-sm nkq-muted">Sales are estimates: Shopify updates a product when its stock changes, so we count how often that happens. It can&apos;t see exact orders.</p>
      <section className="nk-card nk-flush">
        {rows.slice(0, 300).map((p) => (
          <button key={p.id} type="button" data-no-press className="nkq-prod" onClick={() => setOpen(p)}>
            {p.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt="" className="pic" loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span className="pic" />
            )}
            <span className="ttl nkq-cut2">{p.title}</span>
            <span className="facts">
              <span className="price">{money(p.price, currency)}</span>
              {p.discount > 0 && (
                <span>
                  <s>{money(p.compareAt, currency)}</s> <Tag tone="warn">-{p.discount}%</Tag>
                </span>
              )}
              {p.removedAt ? <Tag>Removed</Tag> : <MomentumTag m={p.momentum} />}
              <span>
                Est. sold / 7 days <b>{estText(p)}</b>
              </span>
              <span>
                Stock <b>{stockText(p)}</b>
              </span>
              <span>Added {fmtDate(p.createdAt)}</span>
            </span>
          </button>
        ))}
        {rows.length === 0 && <p className="nkq-empty">No products match.</p>}
        {rows.length > 300 && <p className="nkq-empty">Showing 300 of {rows.length}. Search to narrow down.</p>}
      </section>
      <ProductSheetNew product={open} currency={currency} onClose={() => setOpen(null)} />
    </>
  );
}

function ProductSheetNew({ product, currency, onClose }: { product: CiProduct | null; currency: string | null; onClose: () => void }) {
  const theme = useChartTheme();
  const h = useProductHistory(product);
  const chart = useMemo(() => {
    const pts = (h?.points ?? []).filter((p) => p.price != null);
    if (!theme || pts.length < 2) return null;
    return linesOption(
      theme,
      pts.map((p) => p.at.slice(5, 10)),
      [
        { name: 'Price', data: pts.map((p) => p.price), color: theme.ink, step: true },
        { name: 'Was', data: pts.map((p) => p.compareAt), color: theme.blue, step: true, dashed: true },
      ],
      false,
    );
  }, [theme, h]);
  return (
    <SideSheet open={!!product} onClose={onClose} title={product?.title ?? ''} subtitle={product ? MOMENTUM_META[product.momentum]?.hint : undefined} width="lg">
      {product && (
        <div className="nkq-stack">
          <div className="nkq-row top">
            {product.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.image} alt="" style={{ width: 104, height: 104, borderRadius: 10, objectFit: 'cover', flex: 'none' }} referrerPolicy="no-referrer" />
            )}
            <div className="nkq-grow">
              <p className="nk-code" style={{ fontSize: 34, whiteSpace: 'normal' }}>
                {money(product.price, currency)}
                {product.maxPrice && product.maxPrice !== product.price ? ` – ${money(product.maxPrice, currency)}` : ''}
              </p>
              {product.discount > 0 && (
                <p className="nkq-sm nkq-muted" style={{ marginTop: 4 }}>
                  Was {money(product.compareAt, currency)} · {product.discount}% off
                </p>
              )}
              <p style={{ marginTop: 8 }}>
                <MomentumTag m={product.momentum} />
              </p>
              <p className="nkq-sm nkq-muted" style={{ marginTop: 6 }}>
                Est. sold in 7 days: <b style={{ color: 'var(--nf-ink)' }}>{product.estHigh > 0 ? `${product.estLow}–${product.estHigh}` : 'none seen'}</b>
              </p>
              {product.url && (
                <a href={product.url} target="_blank" rel="noreferrer" className="nkq-a">
                  Open on their store <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>
          {chart && <EChart option={chart} height={180} ariaLabel="Price history" />}
          <div>
            <span className="nkq-lbl">Readings where something changed</span>
            {!h ? (
              <p className="nkq-sm nkq-muted" style={{ marginTop: 6 }}>Loading…</p>
            ) : h.points.length === 0 ? (
              <p className="nkq-sm nkq-muted" style={{ marginTop: 6 }}>No changes recorded yet.</p>
            ) : (
              <ul className="nkq-hist">
                {[...h.points].reverse().map((p, i) => (
                  <li key={i}>
                    <span>{fmtDateTime(p.at)}</span>
                    <span>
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

/* --------------------------------------------------------------------- ads */
function AdsNew({ ads: initial }: { ads: CiAd[] }) {
  const [ads, setAds] = useState(initial);
  const [showStopped, setShowStopped] = useState(false);
  useEffect(() => setAds(initial), [initial]);
  const shown = ads.filter((a) => showStopped || a.active);
  if (!ads.length)
    return (
      <section className="nk-card">
        <p className="nkq-name">No ads read yet</p>
        <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>Add their Facebook page. Ads are read once a day.</p>
      </section>
    );
  return (
    <>
      <label className="nkq-check">
        <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} /> Show stopped ads
      </label>
      {shown.length === 0 ? (
        <p className="nkq-empty">No ads are live right now.</p>
      ) : (
        <div className="nkq-ads">
          {shown.map((a) => (
            <AdCard key={a.id} ad={a} onChange={(n) => setAds((p) => p.map((x) => (x.id === n.id ? n : x)))} />
          ))}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ social */
function SocialNew({ data }: { data: CiProfile }) {
  const so = data.latest.social ?? {};
  const entries = Object.entries(so) as Array<[string, NonNullable<(typeof so)['instagram']>]>;
  if (!entries.length)
    return (
      <section className="nk-card">
        <p className="nkq-name">No social data yet</p>
        <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>
          Add their Instagram or TikTok handle. Instagram is read free through your own connected Instagram business account when you have one.
        </p>
      </section>
    );
  return (
    <div className="nkq-grid three">
      {entries.map(([platform, s]) => (
        <section key={platform} className="nk-card">
          <div className="nk-card-h">
            <h2>{platform[0].toUpperCase() + platform.slice(1)}</h2>
            {s.name && <span className="nkq-sm nkq-muted nkq-cut">{s.name}</span>}
          </div>
          <p className="nk-big">{num(s.followers)}</p>
          <span className="nkq-lbl" style={{ marginBottom: 6 }}>followers</span>
          <Kv k="Posts" v={num(s.posts)} />
          <Kv k="Posts in the last 7 days" v={num(s.posts7d)} />
          <Kv k="Avg likes + comments" v={num(s.avgEngagement)} />
          <Kv k="Engagement rate" v={s.engagementRate != null ? `${s.engagementRate}%` : '—'} />
          {s.best?.length ? (
            <div style={{ marginTop: 10 }}>
              <span className="nkq-lbl">Best recent posts</span>
              <ul className="nkq-posts">
                {s.best.map((b, i) => (
                  <li key={i}>
                    {b.url ? (
                      <a href={b.url} target="_blank" rel="noreferrer">
                        {num((b.likes ?? 0) + (b.comments ?? 0))} reactions
                      </a>
                    ) : (
                      `${num((b.likes ?? 0) + (b.comments ?? 0))} reactions`
                    )}
                    {b.caption ? <span className="nkq-muted"> · {b.caption}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="nkq-sm nkq-muted" style={{ marginTop: 8 }}>{s.source === 'meta' ? 'Read free via your Instagram account' : 'Read via the data service'}</p>
        </section>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------- offers & tools */
const GROUP: Record<string, string> = { platform: 'Store', pixel: 'Ad pixels', analytics: 'Analytics', reviews: 'Reviews', cod: 'COD form', chat: 'Chat', email: 'Email', upsell: 'Upsell' };

function OffersNew({ data }: { data: CiProfile }) {
  const o = data.latest.offers;
  const t = data.latest.tech;
  if (!o && !t)
    return (
      <section className="nk-card">
        <p className="nkq-name">Home page not read yet</p>
        <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>Add their website — the home page is read once a day.</p>
      </section>
    );
  const groups = new Map<string, string[]>();
  for (const x of t?.tools ?? []) groups.set(x.group, [...(groups.get(x.group) ?? []), x.label]);
  return (
    <div className="nkq-two even">
      <section className="nk-card">
        <div className="nk-card-h">
          <h2>Offers on their home page</h2>
        </div>
        <Kv k="Free delivery" v={o?.freeDelivery ? 'Yes' : 'No'} />
        <Kv k="Cash on delivery" v={o?.cod ? 'Mentioned' : 'Not mentioned'} />
        <Kv k="Biggest % off advertised" v={o?.maxPercentOff ? `${o.maxPercentOff}%` : '—'} code={!!o?.maxPercentOff} />
        <Kv k="Bundles / buy-more deals" v={o?.bundle ? 'Yes' : 'No'} />
        {o?.announcements?.length ? (
          <div style={{ marginTop: 10 }}>
            <span className="nkq-lbl">Banners</span>
            <ul className="nkq-banners">
              {o.announcements.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
      <section className="nk-card">
        <div className="nk-card-h">
          <h2>Tools they use</h2>
          {t?.theme && <span className="nkq-sm nkq-muted nkq-cut">Shopify theme: {t.theme}</span>}
        </div>
        {groups.size === 0 ? <p className="nkq-sm nkq-muted">Nothing detected.</p> : Array.from(groups.entries()).map(([g, list]) => <Kv key={g} k={GROUP[g] ?? g} v={list.join(', ')} />)}
      </section>
    </div>
  );
}
