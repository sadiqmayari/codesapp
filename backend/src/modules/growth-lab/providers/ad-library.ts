/**
 * Competitor ad data (paid ad-library API, CodesApp's key, resold). Meta's
 * free Ad Library API returns no commercial ads for Pakistan, so a data API
 * is used. One interface, one implementation picked by env
 * AD_LIBRARY_PROVIDER (default "scrapecreators").
 */
export interface LibraryAd {
  id: string;
  body: string | null;
  title: string | null;
  cta: string | null;
  link: string | null;
  images: string[];
  videos: string[];
  thumbs: string[];
  startedAt: Date | null;
  endedAt: Date | null;
  active: boolean;
}

export interface AdLibraryProvider {
  readonly name: string;
  /** Micro-dollars per request (for metering). */
  readonly microsPerCall: number;
  available(): boolean;
  /** Find a Facebook Page id by brand name. */
  searchPage(query: string): Promise<Array<{ pageId: string; name: string }>>;
  /** Ads of one Facebook Page (newest first). */
  pageAds(pageId: string, country?: string): Promise<LibraryAd[]>;
  /** Ads matching a keyword in one country (competitor discovery). */
  searchAds(query: string, country?: string): Promise<Array<LibraryAd & { pageId: string | null; pageName: string | null }>>;
}

const toDate = (v: unknown): Date | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** ScrapeCreators ($47 / 25k requests ≈ 1,880 µ$ per call). Parser is tolerant of field-name drift. */
export class ScrapeCreatorsAdLibrary implements AdLibraryProvider {
  readonly name = 'scrapecreators';
  readonly microsPerCall = 1_880;

  constructor(private readonly key: string | undefined) {}

  available() {
    return !!this.key;
  }

  private async get(path: string): Promise<unknown> {
    const r = await fetch(`https://api.scrapecreators.com${path}`, { headers: { 'x-api-key': this.key ?? '' }, signal: AbortSignal.timeout(45_000) });
    if (!r.ok) throw new Error(`Ad library ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  }

  async searchPage(query: string) {
    const j = (await this.get(`/v1/facebook/adLibrary/search/companies?query=${encodeURIComponent(query)}`)) as Record<string, unknown>;
    const list = (j.searchResults ?? j.results ?? j.data ?? []) as Array<Record<string, unknown>>;
    return list
      .map((x) => ({ pageId: String(x.page_id ?? x.pageId ?? x.id ?? ''), name: String(x.name ?? x.page_name ?? '') }))
      .filter((x) => x.pageId)
      .slice(0, 10);
  }

  async pageAds(pageId: string, country = 'PK') {
    const j = (await this.get(`/v1/facebook/adLibrary/company/ads?pageId=${encodeURIComponent(pageId)}&country=${encodeURIComponent(country)}`)) as Record<
      string,
      unknown
    >;
    const list = (j.results ?? j.ads ?? j.data ?? []) as Array<Record<string, unknown>>;
    return list
      .slice(0, 100)
      .map((a) => mapAd(a))
      .filter((a) => a.id);
  }

  async searchAds(query: string, country = 'PK') {
    const j = (await this.get(`/v1/facebook/adLibrary/search/ads?query=${encodeURIComponent(query)}&country=${encodeURIComponent(country)}`)) as Record<
      string,
      unknown
    >;
    const list = (j.searchResults ?? j.results ?? j.ads ?? j.data ?? []) as Array<Record<string, unknown>>;
    return list
      .slice(0, 60)
      .map((a) => {
        const snap = (a.snapshot ?? {}) as Record<string, unknown>;
        return { ...mapAd(a), pageId: s(String(a.page_id ?? a.pageId ?? snap.page_id ?? '')), pageName: s(a.page_name ?? a.pageName ?? snap.page_name) };
      })
      .filter((a) => a.id);
  }
}

function mapAd(a: Record<string, unknown>): LibraryAd {
  const snap = (a.snapshot ?? {}) as Record<string, unknown>;
  const body = snap.body as { text?: string } | string | undefined;
  const images = ((snap.images ?? []) as Array<Record<string, unknown>>)
    .map((i) => s(i.original_image_url) ?? s(i.resized_image_url))
    .filter((x): x is string => !!x);
  const vids = (snap.videos ?? []) as Array<Record<string, unknown>>;
  const cards = (snap.cards ?? []) as Array<Record<string, unknown>>;
  for (const c of cards) {
    const u = s(c.original_image_url) ?? s(c.resized_image_url);
    if (u) images.push(u);
  }
  return {
    id: String(a.ad_archive_id ?? a.adArchiveID ?? a.id ?? ''),
    body: typeof body === 'string' ? body : s(body?.text),
    title: s(snap.title),
    cta: s(snap.cta_text),
    link: s(snap.link_url),
    images: images.slice(0, 6),
    videos: vids
      .map((v) => s(v.video_sd_url) ?? s(v.video_hd_url))
      .filter((x): x is string => !!x)
      .slice(0, 2),
    thumbs: vids
      .map((v) => s(v.video_preview_image_url))
      .filter((x): x is string => !!x)
      .slice(0, 2),
    startedAt: toDate(a.start_date ?? a.startDate),
    endedAt: toDate(a.end_date ?? a.endDate),
    active: (a.is_active ?? a.isActive) !== false,
  };
}

export function makeAdLibrary(provider: string | undefined, key: string | undefined): AdLibraryProvider {
  switch ((provider || 'scrapecreators').toLowerCase()) {
    default:
      return new ScrapeCreatorsAdLibrary(key);
  }
}
