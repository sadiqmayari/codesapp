import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../common/services/cache.service';
import { MariaDbStore } from '../store/mariadb.store';
import { GrowthVersionService } from './growth-version.service';
import { AdAccountsService } from './ad-accounts.service';
import {
  buildQueries, DIM_LABEL, Dim, ExploreError, ExploreSpec, ExploreRow, finish, keyLabel, mergeRows, METRICS_X,
  normalizeSpec, prevRange, RawRows,
} from '../explore/explore';

export interface ExploreResult {
  currency: string | null;
  range: { from: string; to: string };
  compareRange: { from: string; to: string } | null;
  model: string;
  win: number;
  columns: Array<{ id: string; label: string; kind: 'dim' | 'metric'; format?: string; lowerBetter?: boolean }>;
  rows: Array<{ labels: string[]; keys: string[]; values: Record<string, number | null>; prev?: Record<string, number | null> }>;
  total: { values: Record<string, number | null>; prev?: Record<string, number | null> };
  matched: number;
  truncated: boolean;
  notes: string[];
}

const AD_LEVEL: Partial<Record<Dim, string>> = { campaign: 'campaign', adset: 'adset', ad: 'ad' };

/**
 * Runs Growth Explore specs (pure engine in ../explore/explore.ts). Always
 * reads the MariaDB source of truth (the engine uses a join the ClickHouse
 * mirror doesn't render). Cached 5 min per data version.
 */
@Injectable()
export class GrowthExploreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly db: MariaDbStore,
    private readonly version: GrowthVersionService,
    private readonly accounts: AdAccountsService,
  ) {}

  async run(companyId: number, raw: Partial<ExploreSpec>): Promise<ExploreResult> {
    let spec: ReturnType<typeof normalizeSpec>;
    try {
      spec = normalizeSpec(raw);
    } catch (e) {
      if (e instanceof ExploreError) throw new BadRequestException(e.message);
      throw e;
    }
    spec = { ...spec, filters: await this.resolveFilterIds(companyId, spec.filters) };
    const key = `growth:${companyId}:${this.version.get(companyId)}:explore:${createHash('sha1').update(JSON.stringify(spec)).digest('hex')}`;
    const hit = this.cache.get<ExploreResult>(key);
    if (hit) return hit;

    const accountIds = await this.accountScope(companyId, spec.storeId);
    const cmp = spec.compare === 'prev' ? prevRange(spec.from, spec.to) : null;
    const [cur, prev] = await Promise.all([
      this.fetch(companyId, spec, { from: spec.from, to: spec.to }, accountIds),
      cmp ? this.fetch(companyId, spec, cmp, accountIds) : Promise.resolve(null),
    ]);
    const out = finish(spec, mergeRows(spec, cur.rows), prev ? mergeRows(spec, prev.rows) : null);
    const names = await this.names(companyId, spec.by, out.rows);
    const notes: string[] = [];
    if (cur.capped) notes.push('Very detailed breakdown — some rows were left out. Narrow the period or filters.');
    if (spec.metrics.some((m) => METRICS_X[m].needs.includes('attributed'))) {
      notes.push(`Attributed numbers use the ${spec.model.replace(/_/g, ' ')} model with a ${spec.win}-day window.`);
    }
    if (spec.metrics.includes('reach') || spec.metrics.includes('frequency')) notes.push('Reach and frequency are summed across days/ads, so they are approximate.');

    const result: ExploreResult = {
      currency: await this.accounts.baseCurrency(companyId),
      range: { from: spec.from, to: spec.to },
      compareRange: cmp,
      model: spec.model,
      win: spec.win,
      columns: [
        ...spec.by.map((d) => ({ id: d, label: DIM_LABEL[d], kind: 'dim' as const })),
        ...spec.metrics.map((m) => ({ id: m, label: METRICS_X[m].label, kind: 'metric' as const, format: METRICS_X[m].format, lowerBetter: !!METRICS_X[m].lowerBetter })),
      ],
      rows: out.rows.map((r: ExploreRow) => ({
        keys: r.keys,
        labels: r.keys.map((k, i) => keyLabel(spec.by[i], k, names)),
        values: Object.fromEntries(spec.metrics.map((m) => [m, r.values[m] ?? null])),
        ...(r.prev ? { prev: r.prev } : {}),
      })),
      total: { values: out.total.values, ...(out.total.prev ? { prev: out.total.prev } : {}) },
      matched: out.matched,
      truncated: out.truncated,
      notes,
    };
    this.cache.set(key, result, 300);
    return result;
  }

  private async fetch(companyId: number, spec: ReturnType<typeof normalizeSpec>, range: { from: string; to: string }, accountIds: number[] | null) {
    const qs = buildQueries(companyId, spec, range, accountIds);
    const rows: RawRows = {};
    let capped = false;
    await Promise.all(
      qs.map(async (q) => {
        const r = await this.db.query(q.sql, q.params);
        if (r.length >= 20_000) capped = true;
        rows[q.source] = r;
      }),
    );
    return { rows, capped };
  }

  /** Ad accounts that count for a store filter (unmapped accounts count for every store) — mirrors GrowthQueryService. */
  private async accountScope(companyId: number, storeId?: number): Promise<number[] | null> {
    if (!storeId) return null;
    const accs = await this.prisma.adAccount.findMany({ where: { company_id: companyId, status: 'active' }, select: { id: true, store_id: true } });
    if (!accs.some((a) => a.store_id != null)) return null;
    return accs.filter((a) => a.store_id === storeId || a.store_id == null).map((a) => a.id);
  }

  /** Campaign / ad set / ad filters accept ids OR (part of) names — names become ids here. */
  private async resolveFilterIds(companyId: number, filters: ReturnType<typeof normalizeSpec>['filters']) {
    const out = [];
    for (const f of filters) {
      const level = AD_LEVEL[f.dim];
      if (!level) {
        out.push(f);
        continue;
      }
      const ids = new Set<string>();
      for (const v of f.values) {
        if (/^[\w-]{4,64}$/.test(v) && /\d/.test(v)) ids.add(v);
        const hits = await this.prisma.adEntity.findMany({
          where: { company_id: companyId, level, OR: [{ external_id: v }, { name: { contains: v } }] },
          select: { external_id: true },
          take: 50,
        });
        for (const h of hits) ids.add(h.external_id);
      }
      out.push({ ...f, values: ids.size ? [...ids].slice(0, 100) : ['__none__'] });
    }
    return out;
  }

  private async names(companyId: number, by: Dim[], rows: ExploreRow[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const [i, d] of by.entries()) {
      const keys = [...new Set(rows.map((r) => r.keys[i]).filter(Boolean))];
      if (!keys.length) continue;
      const level = AD_LEVEL[d];
      if (level) {
        const ents = await this.prisma.adEntity.findMany({
          where: { company_id: companyId, level, external_id: { in: keys } },
          select: { external_id: true, name: true },
        });
        for (const e of ents) if (e.name) map.set(`${d}:${e.external_id}`, e.name);
      } else if (d === 'store') {
        const st = await this.prisma.shopifyStore.findMany({
          where: { company_id: companyId, id: { in: keys.map(Number).filter(Number.isInteger) } },
          select: { id: true, label: true, shop_domain: true, base_url: true },
        });
        for (const s of st) map.set(`store:${s.id}`, s.label || s.shop_domain || s.base_url || `Store ${s.id}`);
      } else if (d === 'account') {
        const accs = await this.prisma.adAccount.findMany({
          where: { company_id: companyId, id: { in: keys.map(Number).filter(Number.isInteger) } },
          select: { id: true, name: true, platform: true },
        });
        for (const a of accs) map.set(`account:${a.id}`, `${a.name ?? a.id} (${a.platform})`);
      }
    }
    return map;
  }
}
