import { claimLooksWrong, CreditRow, reconcile } from './reconcile';

const credit = (o: Partial<CreditRow>): CreditRow => ({
  platform: 'meta', campaignId: 'A', chat: false, orders: 0, net: 0, keptOrders: 0, keptNet: 0, ...o,
});

describe('reconcile', () => {
  const out = reconcile(
    [
      { platform: 'meta', campaignId: 'A', spend: 100, orders: 10, value: 500 },
      { platform: 'meta', campaignId: 'B', spend: 50, orders: 0, value: 0 },
      { platform: 'tiktok', campaignId: 'T', spend: 20, orders: 30, value: 200 },
    ],
    [
      credit({ orders: 6, net: 300, keptOrders: 5, keptNet: 250 }),
      credit({ campaignId: 'B', chat: true, orders: 4, net: 100, keptOrders: 4, keptNet: 100 }),
      credit({ campaignId: 'name:Old sale', orders: 1, net: 10, keptOrders: 1, keptNet: 10 }),
      credit({ platform: null, campaignId: null, orders: 99, net: 9999 }),
    ],
    new Map([['A', 'Campaign A']]),
  );
  const meta = out.find((p) => p.platform === 'meta')!;

  it('totals a platform and ignores unpaid channels', () => {
    expect(meta).toMatchObject({ spend: 150, claimedOrders: 10, orders: 11, keptOrders: 10, net: 410, keptNet: 360 });
    expect(meta.claimedRoas).toBeCloseTo(500 / 150);
    expect(meta.roas).toBeCloseTo(360 / 150);
  });
  it('leaves WhatsApp ad chats out of the gap', () => {
    expect(meta.gapOrders).toBe(3);
  });
  it('campaigns add up to the platform and unmatched ones are marked', () => {
    expect(meta.campaigns.reduce((a, c) => a + c.orders, 0)).toBe(meta.orders);
    expect(meta.campaigns[0]).toMatchObject({ name: 'Campaign A', matched: true });
    expect(meta.campaigns.find((c) => c.name === 'Old sale')?.matched).toBe(false);
  });
  it('keeps a platform we credit nothing to, and flags it', () => {
    const tt = out.find((p) => p.platform === 'tiktok')!;
    expect(tt).toMatchObject({ orders: 0, gapOrders: 30, roas: 0 });
    expect(claimLooksWrong(tt)).toBe(true);
    expect(claimLooksWrong(meta)).toBe(false);
  });
});
