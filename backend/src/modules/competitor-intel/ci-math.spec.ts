import {
  activityOf,
  adStrength,
  creativeKey,
  detectOffers,
  detectTech,
  diffProduct,
  discountPct,
  estUnits7,
  isStoreWideBump,
  salesSignalNoisy,
  hookOf,
  hostOf,
  keywordsFromTitles,
  marketPosition,
  matchProducts,
  momentumOf,
  parseShopifyProducts,
  parseWooProducts,
  quartiles,
  resolveCiSettings,
  spendBand,
  themeName,
} from './ci-math';

const now = new Date('2026-12-18T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe('ci settings', () => {
  it('fills defaults and clamps', () => {
    const s = resolveCiSettings({ storeEveryHours: 7, ads: false, keywords: [' Lawn ', 'lawn', 5], alerts: { sold_out: true } });
    expect(s.storeEveryHours).toBe(3);
    expect(s.ads).toBe(false);
    expect(s.keywords).toEqual(['lawn']);
    expect(s.alerts.sold_out).toBe(true);
    expect(s.alerts.new_product).toBe(true);
    expect(resolveCiSettings(null).market).toBe(true);
  });
});

describe('products.json parsing', () => {
  const body = JSON.stringify({
    products: [
      {
        handle: 'lawn-3pc',
        title: 'Lawn 3 Piece Suit',
        product_type: 'Unstitched',
        updated_at: '2026-12-10T00:00:00Z',
        created_at: '2026-11-01T00:00:00Z',
        tags: ['summer', 'lawn'],
        images: [{ src: 'https://cdn.shopify.com/a.jpg' }],
        variants: [
          { price: '4500.00', compare_at_price: '6000.00', available: true, updated_at: '2026-12-17T10:00:00Z' },
          { price: '4900.00', compare_at_price: null, available: false, updated_at: '2026-12-01T00:00:00Z' },
        ],
      },
      { handle: 'x', title: '' },
    ],
  });
  it('reads price range, sale, availability and the newest updated_at', () => {
    const [p, ...rest] = parseShopifyProducts(body);
    expect(rest).toHaveLength(0);
    expect(p.price).toBe(4500);
    expect(p.maxPrice).toBe(4900);
    expect(p.compareAt).toBe(6000);
    expect(p.availableVariants).toBe(1);
    expect(p.inventory).toBeNull();
    expect(p.updatedAt).toBe('2026-12-17T10:00:00Z');
    expect(discountPct(p)).toBe(25);
  });
  it('reads the WooCommerce Store API', () => {
    const [p] = parseWooProducts(
      JSON.stringify([
        {
          name: 'Kurta &amp; Shalwar',
          slug: 'kurta',
          permalink: 'https://x.pk/product/kurta/',
          is_in_stock: false,
          prices: { price: '350000', regular_price: '400000', currency_minor_unit: 2 },
        },
      ]),
    );
    expect(p).toMatchObject({ handle: 'kurta', price: 3500, compareAt: 4000, availableVariants: 0 });
  });
  it('survives junk', () => {
    expect(parseShopifyProducts('<html>')).toEqual([]);
    expect(parseShopifyProducts('{}')).toEqual([]);
  });
});

describe('diffProduct', () => {
  const base = { price: 1000, compareAt: null, availableVariants: 2, variants: 2 };
  it('new and removed', () => {
    expect(diffProduct(null, base)[0].kind).toBe('new_product');
    expect(diffProduct(base, null)[0].kind).toBe('removed');
  });
  it('ignores small price noise, catches drops, sales and sell-outs', () => {
    expect(diffProduct(base, { ...base, price: 990 })).toEqual([]);
    const ev = diffProduct(base, { price: 800, compareAt: 1000, availableVariants: 0, variants: 2 }).map((e) => e.kind);
    expect(ev).toEqual(['price_drop', 'sale_start', 'sold_out']);
    expect(diffProduct({ ...base, availableVariants: 0 }, base).map((e) => e.kind)).toEqual(['restock']);
  });
});

describe('momentum + estimates', () => {
  const pts = (bumps: number[], total: number) =>
    Array.from({ length: total }, (_, i) => ({ at: daysAgo(6.9 - (i * 6.9) / total), bumped: bumps.includes(i), inventory: null, availableVariants: 1 }));
  it('hot when stock moves in most readings', () => {
    const a = activityOf(pts([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 14), now);
    expect(a.bumps7).toBe(10);
    expect(momentumOf(a, { ageDays: 60, pollsPerDay: 2 })).toBe('hot');
    expect(estUnits7(a)).toEqual({ low: 10, high: 30, basis: 'activity' });
  });
  it('dead / unknown / new', () => {
    expect(momentumOf(activityOf(pts([], 14), now), { ageDays: 60, pollsPerDay: 2 })).toBe('dead');
    expect(momentumOf(activityOf(pts([], 2), now), { ageDays: 60, pollsPerDay: 2 })).toBe('unknown');
    // Only changes are stored: the known number of readings decides.
    expect(momentumOf(activityOf([], now, 40), { ageDays: 60, pollsPerDay: 6 })).toBe('dead');
    expect(momentumOf(activityOf(pts([1, 2], 5), now), { ageDays: 3, pollsPerDay: 2 })).toBe('new');
  });
  it('uses exposed stock when the store shows it', () => {
    const a = activityOf(
      [
        { at: daysAgo(6), bumped: true, inventory: 50, availableVariants: 1 },
        { at: daysAgo(3), bumped: true, inventory: 40, availableVariants: 1 },
        { at: daysAgo(1), bumped: true, inventory: 35, availableVariants: 1 },
      ],
      now,
    );
    expect(a.invDrop7).toBe(15);
    expect(estUnits7(a).basis).toBe('stock');
  });
});

describe('ad strength', () => {
  it('long-running scaled ads score high and are proven', () => {
    const r = adStrength({ startedAt: daysAgo(75), endedAt: null, lastSeen: now, active: true, copies: 12, versions: 6 }, now);
    expect(r.label).toBe('proven');
    expect(r.score).toBe(100);
  });
  it('new single ad is testing, stopped ads lose points', () => {
    expect(adStrength({ startedAt: daysAgo(3), endedAt: null, lastSeen: now, active: true, copies: 1, versions: 1 }, now).label).toBe('testing');
    const stopped = adStrength({ startedAt: daysAgo(40), endedAt: daysAgo(10), lastSeen: daysAgo(10), active: false, copies: 1, versions: 1 }, now);
    expect(stopped).toEqual({ score: 21, label: 'stopped', days: 30 });
  });
  it('creative key + hook + spend band', () => {
    expect(creativeKey({ body: 'Big SALE! https://x.pk', title: null, images: ['https://a/b/c.jpg?x=1'] })).toBe(
      creativeKey({ body: 'big sale', title: null, images: ['https://z/c.jpg'] }),
    );
    expect(hookOf('Winter sale is live. Shop now')).toBe('winter sale is live');
    expect(spendBand(0, 0)).toBe('none');
    expect(spendBand(30, 40)).toBe('high');
    expect(spendBand(3, 10)).toBe('low');
  });
});

describe('home page', () => {
  const html = `<div class="announcement-bar"><p>FREE DELIVERY all over Pakistan</p></div>
    <script>Shopify.theme = {"name":"Dawn","id":1}; fbq('init','1');</script>
    <script src="https://cdn.shopify.com/s.js"></script><a href="https://wa.me/923">chat</a>
    <p>Flat 30% OFF on lawn. Cash on Delivery available. Buy 2 get 1</p>`;
  it('offers', () => {
    const o = detectOffers(html);
    expect(o.freeDelivery).toBe(true);
    expect(o.cod).toBe(true);
    expect(o.maxPercentOff).toBe(30);
    expect(o.bundle).toBe(true);
    expect(o.announcements[0]).toContain('FREE DELIVERY');
  });
  it('tech', () => {
    expect(detectTech(html).map((t) => t.key)).toEqual(['shopify', 'meta_pixel', 'whatsapp']);
    expect(themeName(html)).toBe('Dawn');
  });
});

describe('matching + market', () => {
  it('matches by title words and compares price', () => {
    const m = matchProducts(
      [
        { title: 'Embroidered Lawn Suit 3 Piece', price: 5500 },
        { title: 'Leather Wallet', price: 900 },
      ],
      [
        { key: 'a', title: 'Lawn Embroidered 3pc Suit', price: 5000, units90: 40, returnRate: 0.2 },
        { key: 'b', title: 'Silk Scarf', price: 1200, units90: 5, returnRate: null },
      ],
    );
    expect(m).toHaveLength(1);
    expect(m[0].ours.key).toBe('a');
    expect(m[0].pricePct).toBe(10);
  });
  it('quartiles need 3 stores; position flips for lower-is-better', () => {
    expect(quartiles([1, 2])).toBeNull();
    const q = quartiles([10, 20, 30, 40, 50])!;
    expect(q.median).toBe(30);
    expect(marketPosition(45, q)).toBe('top');
    expect(marketPosition(45, q, false)).toBe('bottom');
  });
  it('keywords + hosts', () => {
    expect(keywordsFromTitles(['Lawn Suit Blue', 'Lawn Suit Red', 'Silk Scarf'], 2)).toEqual(['lawn', 'suit']);
    expect(hostOf('https://www.Example.pk/products/x')).toBe('example.pk');
    expect(hostOf('not a host')).toBeNull();
  });
});

describe('store-wide touches', () => {
  it('treats most products moving together as noise, not sales', () => {
    expect(isStoreWideBump(148, 148)).toBe(true);
    expect(isStoreWideBump(90, 148)).toBe(true);
    expect(isStoreWideBump(20, 148)).toBe(false);
    expect(isStoreWideBump(5, 6)).toBe(false); // too few products to tell
  });
  it('calls the sales signal noisy when half the week was store-wide touches', () => {
    expect(salesSignalNoisy(15, 15)).toBe(true);
    expect(salesSignalNoisy(8, 16)).toBe(true);
    expect(salesSignalNoisy(2, 16)).toBe(false);
    expect(salesSignalNoisy(2, 2)).toBe(false);
  });
});
