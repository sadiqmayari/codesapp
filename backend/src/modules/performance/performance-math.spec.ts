import {
  addOrder,
  conversionOf,
  earnedAchievements,
  emptySales,
  finishSales,
  levelOf,
  opsPoints,
  outcomeOf,
  rankOf,
  returnRate,
  salesPoints,
  streakOf,
  OrderFacts,
  MetricRow,
  goalMet,
  metricDef,
  paceOf,
  rankStandings,
  resolveTargets,
  teamValue,
} from './performance-math';

const order = (o: Partial<OrderFacts>): OrderFacts => ({
  net: 1000, gross: 1100, currency: 'PKR', cancelled: false, returned: false, delivered: false,
  shipped: false, fallbackValue: null, source: 'inbox', ...o,
});

describe('outcomeOf', () => {
  it('a received return beats the cancel it causes', () => {
    expect(outcomeOf({ cancelled: true, returned: true, delivered: false })).toBe('returned');
  });
  it('cancel before shipping', () => {
    expect(outcomeOf({ cancelled: true, returned: false, delivered: false })).toBe('cancelled');
  });
  it('delivered / pending', () => {
    expect(outcomeOf({ cancelled: false, returned: false, delivered: true })).toBe('delivered');
    expect(outcomeOf({ cancelled: false, returned: false, delivered: false })).toBe('pending');
  });
});

describe('owner example: 100 placed, 70 delivered, 10 unshipped, 10 returned, 10 in transit', () => {
  const build = (lateReturnsBack: boolean) => {
    const s = emptySales();
    for (let i = 0; i < 70; i++) addOrder(s, order({ delivered: true, shipped: true }));
    for (let i = 0; i < 10; i++) addOrder(s, order({}));
    for (let i = 0; i < 10; i++) addOrder(s, order({ returned: true, shipped: true }));
    for (let i = 0; i < 10; i++) addOrder(s, order({ shipped: true, returned: lateReturnsBack }));
    return finishSales(s);
  };
  it('on 31 Dec: net 90 · delivered 70 · pending 20 · returned 10', () => {
    const s = build(false);
    expect(s.placed).toBe(100);
    expect(s.kept).toBe(90);
    expect(s.net).toBe(90_000);
    expect(s.delivered).toBe(70);
    expect(s.pending).toBe(20);
    expect(s.returned).toBe(10);
    expect(s.gross).toBe(110_000);
    expect(s.shipped).toBe(90);
  });
  it('after the January returns: December net drops to 80', () => {
    const s = build(true);
    expect(s.kept).toBe(80);
    expect(s.net).toBe(80_000);
    expect(s.returned).toBe(20);
    expect(s.pending).toBe(10);
  });
});

describe('addOrder', () => {
  it('skips free / PR orders (net 0 after a 100% discount)', () => {
    const s = addOrder(emptySales(), order({ net: 0, gross: 2500 }));
    expect(s.placed).toBe(0);
  });
  it('uses the ledger value until the mirror catches up', () => {
    const s = addOrder(emptySales(), order({ net: null, gross: null, fallbackValue: 900 }));
    expect(s.net).toBe(900);
    expect(s.kept).toBe(1);
  });
  it('counts carts among kept orders only', () => {
    const s = emptySales();
    addOrder(s, order({ source: 'abandoned_cart' }));
    addOrder(s, order({ source: 'abandoned_cart', cancelled: true }));
    expect(s.carts).toBe(1);
  });
  it('splits net per currency and picks the biggest', () => {
    const s = emptySales();
    addOrder(s, order({ currency: 'PKR', net: 5000 }));
    addOrder(s, order({ currency: 'USD', net: 20 }));
    finishSales(s);
    expect(s.byCurrency).toEqual({ PKR: 5000, USD: 20 });
    expect(s.currency).toBe('PKR');
  });
});

describe('points', () => {
  const pc = { perOrder: 10, perRevenue1000: 5, perChat: 1, perCartRecovered: 15, conversionBonusMax: 50, speedBonusMax: 20, fastSec: 60, slowSec: 900 };
  it('a recovered cart scores the cart rate instead of the order rate (not both)', () => {
    expect(salesPoints({ kept: 1, carts: 1, net: 0, chats: 0, replies: 0, medianRespSec: null }, pc)).toBe(15);
  });
  it('conversion is capped at 100% and needs 10 chats', () => {
    expect(conversionOf(5, 1)).toBe(0);
    expect(conversionOf(50, 10)).toBe(1);
    expect(conversionOf(3, 10)).toBeCloseTo(0.3);
  });
  it('one fast reply does not earn the speed bonus', () => {
    expect(salesPoints({ kept: 0, carts: 0, net: 0, chats: 0, replies: 1, medianRespSec: 10 }, pc)).toBe(0);
    expect(salesPoints({ kept: 0, carts: 0, net: 0, chats: 0, replies: 10, medianRespSec: 10 }, pc)).toBe(20);
  });
  it('ops points: errors cost points, never below 0', () => {
    expect(opsPoints({ packed: 10, booked: 5, dispatched: 0, returnsReceived: 2, packErrors: 0 })).toBe(27);
    expect(opsPoints({ packed: 1, booked: 0, dispatched: 0, returnsReceived: 0, packErrors: 3 })).toBe(0);
  });
});

describe('rankOf', () => {
  it('ties share a rank and the next one skips', () => {
    const r = rankOf([{ userId: 1, value: 10 }, { userId: 2, value: 10 }, { userId: 3, value: 5 }]);
    expect([r.get(1), r.get(2), r.get(3)]).toEqual([1, 1, 3]);
  });
});

describe('levels + streaks', () => {
  it('levelOf', () => {
    expect(levelOf(0).level).toBe(1);
    expect(levelOf(4000).level).toBe(7);
    expect(levelOf(999_999).progress).toBe(1);
  });
  it('days off neither break nor extend a streak; today not active yet is fine', () => {
    const days = [
      { date: 'today', work: true, active: false },
      { date: 'd1', work: true, active: true },
      { date: 'sun', work: false, active: false },
      { date: 'd2', work: true, active: true },
      { date: 'd3', work: true, active: false },
      { date: 'd4', work: true, active: true },
    ];
    expect(streakOf(days)).toBe(2);
  });
});

describe('returnRate + achievements', () => {
  it('return rate = returned ÷ shipped (Ahmed: 52 of 211 = 24.6%)', () => {
    expect(returnRate({ shipped: 0, returned: 0 })).toBeNull();
    expect(returnRate({ shipped: 211, returned: 52 })).toBeCloseTo(0.2464, 3);
  });
  it('board-specific achievements', () => {
    const base = {
      lifetimeKept: 120, streak: 8, bestWeekMedianRespSec: 50, monthReturnRate: 0.05, monthShipped: 30,
      lifetimeCarts: 2, confirmRate: 0.5, contestWins: 0, lifetimePacked: 1500, packAccuracy: 1,
    };
    expect(earnedAchievements({ ...base, board: 'sales' }).sort()).toEqual(['clean_month', 'first_100', 'speed_demon', 'streak_7'].sort());
    expect(earnedAchievements({ ...base, board: 'ops' }).sort()).toEqual(['packer_1000', 'streak_7', 'zero_errors'].sort());
  });
});

const mrow = (o: Partial<MetricRow> & { shipped?: number; returned?: number; kept?: number } = {}): MetricRow => ({
  sales: { kept: o.kept ?? 0, net: 0, delivered: 0, deliveredValue: 0, returned: o.returned ?? 0, shipped: o.shipped ?? 0, carts: 0 },
  confirmed: o.confirmed ?? 0,
  ops: o.ops ?? { packed: 0, booked: 0, dispatched: 0, returnsReceived: 0, packErrors: 0 },
  chats: 0,
  replies: o.replies ?? 0,
  medianRespSec: o.medianRespSec ?? null,
  points: 0,
});

describe('metric catalogue', () => {
  it('maps old names and needs a sample for rates', () => {
    expect(metricDef('revenue').key).toBe('net');
    const rr = metricDef('return_rate');
    expect(rr.lowerIsBetter).toBe(true);
    expect(rr.value(mrow({ shipped: 5, returned: 1 }))).toBeNull();
    expect(rr.value(mrow({ shipped: 20, returned: 5 }))).toBeCloseTo(0.25);
  });
  it('lower-is-better contests rank ascending; people without data go last', () => {
    const r = rankStandings(
      [
        { userId: 1, name: 'A', value: 0.3 },
        { userId: 2, name: 'B', value: null },
        { userId: 3, name: 'C', value: 0.1 },
        { userId: 4, name: 'D', value: 0.1 },
      ],
      true,
    );
    expect(r.map((x) => [x.userId, x.place])).toEqual([[3, 1], [4, 1], [1, 3], [2, null]]);
  });
  it('team value: counts add, return rate from team totals', () => {
    const rows = [mrow({ kept: 3, shipped: 10, returned: 1 }), mrow({ kept: 7, shipped: 30, returned: 9 })];
    expect(teamValue(metricDef('orders'), rows)).toBe(10);
    expect(teamValue(metricDef('return_rate'), rows)).toBeCloseTo(0.25);
    expect(goalMet(metricDef('orders'), 10, 10)).toBe(true);
    expect(goalMet(metricDef('return_rate'), 0.25, 0.2)).toBe(false);
  });
});

describe('targets', () => {
  const rows = [
    { id: 1, userId: null, role: 'agent', metric: 'confirmed', periodType: 'monthly', targetValue: 150 },
    { id: 2, userId: 7, role: null, metric: 'confirmed', periodType: 'monthly', targetValue: 200 },
    { id: 3, userId: null, role: 'fulfillment', metric: 'packed', periodType: 'daily', targetValue: 80 },
  ];
  it('a personal target replaces the role target for the same metric + period', () => {
    const r = resolveTargets(
      [{ id: 7, role: 'agent' }, { id: 8, role: 'agent' }, { id: 9, role: 'fulfillment' }],
      rows,
    );
    expect(r.map((x) => [x.userId, x.target.id, x.fromRole])).toEqual([
      [7, 2, false],
      [8, 1, true],
      [9, 3, true],
    ]);
  });
  it('pace: ahead / behind / done; lower-is-better vs threshold', () => {
    const conf = metricDef('confirmed');
    expect(paceOf(conf, 60, 100, 0.5, 10).status).toBe('ahead');
    expect(paceOf(conf, 40, 100, 0.5, 10).status).toBe('behind');
    expect(paceOf(conf, 40, 100, 0.5, 10).needPerDay).toBe(6);
    expect(paceOf(conf, 100, 100, 0.5, 10).status).toBe('done');
    expect(paceOf(metricDef('return_rate'), 0.12, 0.15, 0.5, 10).status).toBe('on_track');
    expect(paceOf(metricDef('return_rate'), null, 0.15, 0.5, 10).status).toBe('no_data');
  });
});

describe('funnel split (Ahmed, November)', () => {
  it('created 249 = shipped 211 + cancelled 35 + not shipped 3; shipped = 130 + 29 + 9 + 43', () => {
    const s = emptySales();
    const add = (n: number, o: Partial<OrderFacts>) => { for (let i = 0; i < n; i++) addOrder(s, order(o)); };
    add(130, { delivered: true, shipped: true });
    add(29, { shipped: true });
    add(9, { returned: true, shipped: true });
    add(43, { returned: true, shipped: true, received: true, cancelled: true });
    add(35, { cancelled: true });
    add(3, {});
    finishSales(s);
    expect([s.placed, s.shipped, s.delivered, s.inTransit, s.failedOut, s.returnedBack, s.cancelled, s.notShipped]).toEqual([249, 211, 130, 29, 9, 43, 35, 3]);
    expect(s.kept).toBe(162);
    expect(returnRate(s)).toBeCloseTo(52 / 211);
  });
});

describe('projectMonth + salesGap', () => {
  const { projectMonth, salesGap } = require('./performance-math');
  const day = 86_400_000;
  it('projects at the current pace', () => {
    expect(projectMonth(1000, 10 * day, 30 * day)).toBe(3000);
  });
  it('says nothing in the first 2 days or after the month', () => {
    expect(projectMonth(1000, 1 * day, 30 * day)).toBeNull();
    expect(projectMonth(1000, 30 * day, 30 * day)).toBeNull();
  });
  it('finds the closest colleague ahead on net sales', () => {
    const rows = [
      { userId: 1, name: 'A', net: 69000 },
      { userId: 2, name: 'B', net: 67000 },
      { userId: 3, name: 'Me', net: 60000 },
      { userId: 4, name: 'C', net: 50000 },
    ];
    expect(salesGap({ userId: 3, net: 60000 }, rows)).toEqual({ name: 'B', amount: 7000 });
    expect(salesGap({ userId: 1, net: 69000 }, rows)).toBeNull();
    expect(salesGap({ userId: 3, net: null }, rows)).toBeNull();
  });
});

describe('pickShoutout', () => {
  const { pickShoutout } = require('./performance-math');
  it('picks the top net seller and the top packer', () => {
    const r = pickShoutout([
      { userId: 1, name: 'A', board: 'sales', kept: 10, net: 50000, packed: 0 },
      { userId: 2, name: 'B', board: 'sales', kept: 12, net: 60000, packed: 0 },
      { userId: 3, name: 'P', board: 'ops', kept: 0, net: 0, packed: 80 },
      { userId: 4, name: 'Q', board: 'ops', kept: 0, net: 0, packed: 0 },
    ]);
    expect(r.sales).toEqual({ userId: 2, name: 'B', orders: 12, net: 60000 });
    expect(r.ops).toEqual({ userId: 3, name: 'P', packed: 80 });
  });
  it('nobody wins with zero', () => {
    expect(pickShoutout([{ userId: 1, name: 'A', board: 'sales', kept: 0, net: 0, packed: 0 }])).toEqual({ sales: null, ops: null });
  });
});
