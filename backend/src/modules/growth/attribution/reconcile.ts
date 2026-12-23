import { div } from '../growth.util';

/**
 * Reconciliation: what each ad platform CLAIMS next to what our own orders show
 * (pure, no DB). A gap is normal — platforms also count people who only saw an
 * ad and date the sale by the ad click — a very large one means lost tracking.
 */
export interface ClaimRow {
  platform: string;
  campaignId: string | null;
  spend: number;
  orders: number;
  value: number;
}

export interface CreditRow {
  platform: string | null;
  campaignId: string | null;
  /** Came from a WhatsApp ad chat: the platform's pixel can never see it. */
  chat: boolean;
  orders: number;
  net: number;
  keptOrders: number;
  keptNet: number;
}

export interface ReconcileLine {
  spend: number;
  claimedOrders: number;
  claimedValue: number;
  /** All orders we credit, WhatsApp ad chats included. */
  orders: number;
  chatOrders: number;
  net: number;
  /** Not cancelled and not returned. */
  keptOrders: number;
  keptNet: number;
  /** Claimed − credited, website orders only (positive = the platform claims more). */
  gapOrders: number;
  claimedRoas: number | null;
  /** Kept net sales ÷ spend. */
  roas: number | null;
}

export interface ReconcileCampaign extends ReconcileLine {
  id: string | null;
  name: string;
  matched: boolean;
}

export interface ReconcilePlatform extends ReconcileLine {
  platform: string;
  campaigns: ReconcileCampaign[];
}

const blank = () => ({ spend: 0, claimedOrders: 0, claimedValue: 0, orders: 0, chatOrders: 0, net: 0, keptOrders: 0, keptNet: 0 });
type Sums = ReturnType<typeof blank>;

const finish = (s: Sums): ReconcileLine => ({
  ...s,
  gapOrders: s.claimedOrders - (s.orders - s.chatOrders),
  claimedRoas: div(s.claimedValue, s.spend),
  roas: div(s.keptNet, s.spend),
});

export const isMatchedCampaign = (id: string | null) => !!id && !id.startsWith('name:');

export function reconcile(claims: ClaimRow[], credits: CreditRow[], names: Map<string, string>): ReconcilePlatform[] {
  const plats = new Map<string, { total: Sums; camps: Map<string, Sums> }>();
  const targets = (platform: string, campaignId: string | null): Sums[] => {
    let p = plats.get(platform);
    if (!p) plats.set(platform, (p = { total: blank(), camps: new Map() }));
    const k = campaignId ?? '';
    let c = p.camps.get(k);
    if (!c) p.camps.set(k, (c = blank()));
    return [p.total, c];
  };
  for (const r of claims) {
    for (const s of targets(r.platform, r.campaignId)) {
      s.spend += r.spend;
      s.claimedOrders += r.orders;
      s.claimedValue += r.value;
    }
  }
  for (const r of credits) {
    if (!r.platform) continue;
    for (const s of targets(r.platform, r.campaignId)) {
      s.orders += r.orders;
      if (r.chat) s.chatOrders += r.orders;
      s.net += r.net;
      s.keptOrders += r.keptOrders;
      s.keptNet += r.keptNet;
    }
  }
  return [...plats.entries()]
    .map(([platform, p]) => ({
      platform,
      ...finish(p.total),
      campaigns: [...p.camps.entries()]
        .map(([id, s]) => ({
          id: id || null,
          name: !id ? 'No campaign in the link' : names.get(id) ?? (id.startsWith('name:') ? id.slice(5) : id),
          matched: isMatchedCampaign(id || null),
          ...finish(s),
        }))
        .filter((c) => c.spend > 0 || c.claimedOrders > 0 || c.orders > 0)
        .sort((a, b) => b.spend - a.spend || b.net - a.net),
    }))
    .filter((p) => p.spend > 0 || p.claimedOrders > 0 || p.orders > 0)
    .sort((a, b) => b.spend - a.spend);
}

/** The platform claims so much more than we can see that tracking is probably broken. */
export function claimLooksWrong(p: ReconcileLine): boolean {
  return p.claimedOrders >= 20 && p.claimedOrders > 2 * (p.orders - p.chatOrders);
}
