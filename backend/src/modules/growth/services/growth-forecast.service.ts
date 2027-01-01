import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../common/services/cache.service';
import { completedEntityKeys, GrowthQueryService } from './growth-query.service';
import { GrowthMirrorService } from '../store/growth-mirror.service';
import { GrowthVersionService } from './growth-version.service';
import { AdAccountsService } from './ad-accounts.service';
import { ymdCell } from '../store/growth-store';
import { addDays, dayList, localYmd, n, offsetMinutes, zoneOffset } from '../growth.util';
import { campaignSpend, fitResponse, forecastSeries, MIN_CURVE_DAYS, pastMonthEnds, StopReason } from '../attribution/forecast-math';
import { adAccountScope, adAccountScopeSql } from '../../../common/utils/ad-account-scope';
import { GrowthFactsService, SETTLE_DAYS } from './growth-facts.service';
import { isoWeek } from '../growth.util';

/** One campaign in the budget simulator. Money is in the workspace's currency. */
export interface SimCampaign {
  campaignId: string;
  name: string;
  platform: string | null;
  account: string | null;
  status: string | null;
  /** null = running. */
  stopped: StopReason | null;
  lastSpend: string | null;
  a: number;
  b: number;
  /** Running: spend a day over the last 7 calendar days. Stopped: what it spent a day before it stopped. */
  dailySpend: number;
  dailyExpected: number;
  maxDay: number;
  /** Spending days behind the curve. */
  days: number;
  /** Too few days to base advice on. */
  thin: boolean;
}

@Injectable()
export class GrowthForecastService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly query: GrowthQueryService,
    private readonly mirror: GrowthMirrorService,
    private readonly version: GrowthVersionService,
    private readonly accounts: AdAccountsService,
    private readonly facts: GrowthFactsService,
  ) {}

  async forecast(companyId: number, storeId?: number) {
    const key = `growth:${companyId}:${this.version.get(companyId)}:forecast:${storeId ?? 'all'}`;
    const hit = this.cache.get<unknown>(key);
    if (hit) return hit;

    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    const offMin = offsetMinutes(zoneOffset(company?.timezone ?? null));
    const today = localYmd(new Date(), offMin);
    const monthStart = `${today.slice(0, 7)}-01`;
    const nextMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
    const monthEnd = addDays(nextMonth.toISOString().slice(0, 10), -1);
    const lastMonthStart = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
    const days = await this.query.daily(companyId, addDays(monthStart, -215), today, storeId);
    const complete = days.filter((d) => d.date < today);
    const horizon = dayList(today, monthEnd);
    const dom = Number(today.slice(8, 10));

    const metric = (k: 'expected' | 'spend' | 'gross') => {
      const history = complete.map((d) => ({ date: d.date, value: d[k] }));
      const todayActual = days.find((d) => d.date === today)?.[k] ?? 0;
      const fc = forecastSeries(history, horizon, todayActual);
      const mtd = days.filter((d) => d.date >= monthStart && d.date < today).reduce((a, d) => a + d[k], 0);
      const sum = (f: 'mid' | 'lo' | 'hi') => mtd + fc.reduce((a, p) => a + p[f], 0);
      const lastMonthDays = days.filter((d) => d.date >= lastMonthStart && d.date < monthStart);
      const week = complete.slice(-7);
      return {
        mtd: mtd + todayActual,
        projected: { p10: sum('lo'), p50: sum('mid'), p90: sum('hi') },
        lastMonthTotal: lastMonthDays.reduce((a, d) => a + d[k], 0),
        lastMonthToDate: lastMonthDays.filter((d) => Number(d.date.slice(8, 10)) <= dom).reduce((a, d) => a + d[k], 0),
        /** Last 7 complete days, also across a month change. */
        recentPerDay: week.length ? week.reduce((a, d) => a + d[k], 0) / week.length : 0,
        /** What this same forecast would have said on this day of past months. */
        past: pastMonthEnds(history, today),
        daily: fc,
      };
    };
    // ONE net figure on this page: open orders counted at the share that usually
    // gets delivered. Plain net still holds returns that have not come back yet.
    const net = metric('expected');

    const out = {
      today,
      month: today.slice(0, 7),
      monthStart,
      monthEnd,
      currency: await this.accounts.baseCurrency(companyId),
      actual: days
        .filter((d) => d.date >= monthStart && d.date <= today)
        .map((d) => ({ date: d.date, net: d.expected, spend: d.spend, gross: d.gross })),
      net,
      /** This month's net as the other pages show it, before returns still to come. */
      netBeforeReturns: days.filter((d) => d.date >= monthStart).reduce((a, d) => a + d.net, 0),
      spend: metric('spend'),
      gross: metric('gross'),
      simulator: await this.responseCurves(companyId, today, storeId),
      // Same break-even as the Growth overview (last 30 days): what one unit of ad spend must bring back.
      breakEvenRoas: this.query.totals(complete.slice(-30)).breakEvenRoas,
      // Model check: what the delivery model would have predicted on the day
      // each settled order was placed vs what actually stayed (net).
      calibration: await this.calibration(companyId, today, storeId).catch(() => null),
    };
    this.cache.set(key, out, 600);
    return out;
  }

  /** Last 8 settled weeks: day-0 prediction (after-discount × keep × city delivery rate) vs actual net. */
  private async calibration(companyId: number, today: string, storeId?: number) {
    const model = await this.facts.deliveryModel(companyId);
    const to = addDays(today, -(SETTLE_DAYS + 3));
    const from = addDays(to, -55);
    const rows = await this.mirror.query(companyId,
      `SELECT order_date d, city, SUM(net) placed,
              SUM(CASE WHEN lifecycle NOT IN ('cancelled','rto') THEN net ELSE 0 END) kept
         FROM {facts}
        WHERE company_id = :co AND order_date >= :from AND order_date <= :to${storeId ? ' AND store_id = :store' : ''}
        GROUP BY order_date, city`,
      { co: ['Int32', companyId], from: ['Date', from], to: ['Date', to], ...(storeId ? { store: ['Int32', storeId] as ['Int32', number] } : {}) });
    const weeks = new Map<string, { predicted: number; actual: number }>();
    for (const r of rows) {
      const w = isoWeek(ymdCell(r.d));
      const city = r.city ? String(r.city) : null;
      const p = (city && model.cityRate.get(city)) || model.globalRate;
      const e = weeks.get(w) ?? { predicted: 0, actual: 0 };
      e.predicted += n(r.placed) * model.confirmRate * p;
      e.actual += n(r.kept);
      weeks.set(w, e);
    }
    const list = [...weeks.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([week, v]) => ({ week, predicted: Math.round(v.predicted), actual: Math.round(v.actual), errorPct: v.actual > 0 ? Math.round(((v.predicted - v.actual) / v.actual) * 1000) / 10 : null }));
    const P = list.reduce((a, w) => a + w.predicted, 0);
    const A = list.reduce((a, w) => a + w.actual, 0);
    return { weeks: list, errorPct: A > 0 ? Math.round(((P - A) / A) * 1000) / 10 : null, settleDays: SETTLE_DAYS };
  }

  /** Per-campaign spend → net sales curves for the budget simulator: running campaigns, and stopped ones apart. */
  private async responseCurves(companyId: number, today: string, storeId?: number) {
    const from = addDays(today, -60);
    const base = { co: ['Int32', companyId] as ['Int32', number], from: ['Date', from] as ['Date', string], to: ['Date', today] as ['Date', string] };
    const accounts = await this.prisma.adAccount.findMany({ where: { company_id: companyId, status: 'active' }, select: { id: true, store_id: true, name: true } });
    const scope = adAccountScope(accounts, storeId);
    const [spend, rev, entities] = await Promise.all([
      this.mirror.query(companyId,
        `SELECT campaign_id c, date d, MAX(account_id) acc, MAX(platform) p, SUM(spend_base) s FROM {ins}
          WHERE company_id = :co AND date >= :from AND date <= :to${adAccountScopeSql(scope)} GROUP BY campaign_id, date`, base),
      this.mirror.query(companyId,
        `SELECT campaign_id c, order_date d, SUM(expected_net) v FROM {attr}
          WHERE company_id = :co AND model = 'last' AND win = 7 AND order_date >= :from AND order_date <= :to
            AND campaign_id IS NOT NULL GROUP BY campaign_id, order_date`, base),
      this.prisma.adEntity.findMany({
        where: { company_id: companyId, level: { in: ['campaign', 'adset'] } },
        select: { level: true, external_id: true, parent_external_id: true, campaign_id: true, end_time: true, name: true, status: true },
      }),
    ]);
    const ended = completedEntityKeys(entities, Date.now());
    const campaigns = new Map(entities.filter((e) => e.level === 'campaign').map((e) => [e.external_id, e]));
    const accountName = new Map(accounts.map((a) => [Number(a.id), a.name]));
    const by = new Map<string, { account: string | null; platform: string | null; spend: Map<string, number>; sales: Map<string, number> }>();
    for (const r of spend) {
      const c = String(r.c);
      const e = by.get(c) ?? { account: accountName.get(n(r.acc)) ?? null, platform: r.p ? String(r.p) : null, spend: new Map(), sales: new Map() };
      e.spend.set(ymdCell(r.d), (e.spend.get(ymdCell(r.d)) ?? 0) + n(r.s));
      by.set(c, e);
    }
    for (const r of rev) by.get(String(r.c))?.sales.set(ymdCell(r.d), n(r.v));

    const running: SimCampaign[] = [];
    const stopped: SimCampaign[] = [];
    const days = dayList(from, addDays(today, -1));
    for (const [c, m] of by) {
      const e = campaigns.get(c);
      const s = campaignSpend(m.spend, today, e?.status ?? null, ended.has(`campaign:${c}`));
      if (s.perDay <= 0) continue;
      const fit = fitResponse(days.map((d) => [m.spend.get(d) ?? 0, m.sales.get(d) ?? 0]));
      (s.stopped ? stopped : running).push({
        campaignId: c,
        name: e?.name ?? c,
        platform: m.platform,
        account: m.account,
        status: e?.status ?? null,
        stopped: s.stopped,
        lastSpend: s.lastSpend,
        a: fit.a,
        b: fit.b,
        dailySpend: s.perDay,
        dailyExpected: fit.a * Math.pow(s.perDay, fit.b),
        maxDay: s.maxDay,
        days: fit.days,
        thin: fit.days < MIN_CURVE_DAYS,
      });
    }
    return {
      running: running.sort((x, y) => y.dailySpend - x.dailySpend).slice(0, 60),
      stopped: stopped.sort((x, y) => (y.lastSpend ?? '').localeCompare(x.lastSpend ?? '') || y.dailySpend - x.dailySpend).slice(0, 60),
      /** A store is picked, but some ad accounts are not linked to any store and count here too. */
      shared: scope.shared,
    };
  }
}
