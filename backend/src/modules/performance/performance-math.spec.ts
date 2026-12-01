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
