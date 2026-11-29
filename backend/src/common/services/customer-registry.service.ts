import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from './cache.service';
import { JobQueueService } from './job-queue.service';
import { SharedStateService } from './shared-state.service';
import { runsBackground } from '../utils/process-role';
import { salesSelectSql } from '../utils/sales';
import { rtoSql } from '../utils/shipment-outcome';
import {
  LATEST_ORDER_SQL,
  countryIsoOf,
  erasedPhone,
  foldOrderRows,
  orderPhoneVariants,
  registryKey,
  repairLegacyKey,
  type FoldedMetrics,
  type OrderPhoneRow,
} from '../utils/registry-phone';

export const CUSTOMER_REGISTRY_QUEUE = 'customer-registry';
const REBUILD_STATE_KEY = 'custreg:rebuild';
const SWEEP_TICK_MS = 15 * 60_000;
const SNAPSHOT_DELAY_MS = 15_000;
const IDENTITY_SYNC_DELAY_MS = 5 * 60_000;

type RegistryJob =
  | { kind: 'snap'; companyId: number; phone: string; seed?: Seed }
  | { kind: 'identity'; companyId: number }
  | { kind: 'rebuild'; companyId?: number | null; dryRun: boolean };

interface Seed {
  name?: string | null;
  email?: string | null;
  city?: string | null;
  address1?: string | null;
}

export interface RebuildState {
  status: 'queued' | 'running' | 'done' | 'failed';
  dryRun: boolean;
  companyId: number | null;
  companiesTotal: number;
  companiesDone: number;
  people: number;
  withOrders: number;
  merged: number;
  pruned: number;
  rekeyed: number;
  startedAt: string;
  finishedAt?: string;
  error?: string;
}

/**
 * CustomerRegistryService — keeps the CodesApp-owned `customers` table
 * (platform-level, survives tenant deletion) correct. Registry v2 (Dec-2026).
 *
 * KEY = `registryKey(phone, tenantCountry)` (common/utils/registry-phone.ts) —
 * the contact canonical form, using the tenant's own country. One row per
 * (tenant, person).
 *
 * Capture paths, all best-effort / never-throwing:
 *   1) Contact identity — Prisma `$use` on Contact create/update/upsert (the
 *      result row is mirrored; empty values never overwrite known ones).
 *      Bulk writes (createMany / updateMany) schedule a debounced company-wide
 *      identity sync (one INSERT … SELECT).
 *   2) Order metrics — `snapshotOrder()` ENQUEUES a debounced `snap` job; the
 *      worker sums every spelling of that person's phone (`orderPhoneVariants`)
 *      with the shared sales definition (net / kept / returned / cancelled).
 *   3) Returns — a worker sweep every 15 min re-snapshots people whose parcels
 *      came back or were cancelled (order upserts alone never saw an RTO).
 *   4) Rebuild — `requestRebuild()` recomputes everything from source, merges
 *      old-format duplicate rows and prunes orphans (super-admin button).
 */
@Injectable()
export class CustomerRegistryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomerRegistryService.name);
  private static readonly IDENTITY_FIELDS = ['name', 'email', 'address', 'city', 'phone', 'tags', 'status', 'opted_out_at', 'deleted_at'];
  private sweepTimer: NodeJS.Timeout | null = null;
  private sweepCursor = new Date(Date.now() - 20 * 60_000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly jobQueue: JobQueueService,
    private readonly state: SharedStateService,
  ) {}

  onModuleInit(): void {
    this.prisma.$use(async (params, next) => {
      const result = await next(params);
      if (params.model !== 'Contact') return result;
      if (params.action === 'create' || params.action === 'update' || params.action === 'upsert') {
        this.mirrorContact(params, result).catch((e) =>
          this.logger.warn(`customer identity mirror failed: ${e instanceof Error ? e.message : String(e)}`),
        );
      } else if (params.action === 'createMany' || params.action === 'updateMany') {
        const companyId = this.companyOfBulk(params);
        if (companyId) this.scheduleIdentitySync(companyId);
      }
      return result;
    });

    this.jobQueue.registerWorker(
      CUSTOMER_REGISTRY_QUEUE,
      async (p: unknown) => {
        const job = p as RegistryJob;
        if (job.kind === 'snap') await this.runSnapshot(job.companyId, job.phone, job.seed);
        else if (job.kind === 'identity') await this.identitySync(job.companyId);
        else if (job.kind === 'rebuild') await this.runRebuild(job.companyId ?? null, !!job.dryRun);
      },
      2,
      3600,
    );

    if (runsBackground()) {
      this.sweepTimer = setInterval(() => void this.sweepReturns(), SWEEP_TICK_MS);
    }
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  // ── tenant info ───────────────────────────────────────────────────────

  private async companyInfo(companyId: number): Promise<{ name: string; iso: string; live: boolean }> {
    const key = `custreg:company:${companyId}`;
    const hit = this.cache.get<{ name: string; iso: string; live: boolean }>(key);
    if (hit) return hit;
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { company_name: true, default_country_code: true },
    });
    const info = {
      name: c?.company_name ?? `Company ${companyId}`,
      iso: countryIsoOf(c?.default_country_code),
      live: !!c,
    };
    this.cache.set(key, info, 600);
    return info;
  }

  private async isErased(key: string): Promise<boolean> {
    const hit = await this.prisma.customer.findFirst({ where: { phone: erasedPhone(key) }, select: { id: true } });
    return !!hit;
  }

  // ── 1) contact identity ───────────────────────────────────────────────

  private companyOfBulk(params: Prisma.MiddlewareParams): number | null {
    const a = params.args ?? {};
    const w = a.where?.company_id;
    if (typeof w === 'number') return w;
    const data = Array.isArray(a.data) ? a.data[0] : a.data;
    return typeof data?.company_id === 'number' ? data.company_id : null;
  }

  private scheduleIdentitySync(companyId: number): void {
    this.jobQueue
      .enqueue(CUSTOMER_REGISTRY_QUEUE, { kind: 'identity', companyId }, {
        delayMs: IDENTITY_SYNC_DELAY_MS,
        dedupKey: `custreg:identity:${companyId}`,
        maxAttempts: 2,
      })
      .catch(() => undefined);
  }

  private isIdentityWrite(params: Prisma.MiddlewareParams): boolean {
    if (params.action === 'create' || params.action === 'upsert') return true;
    const data = (params.args?.data ?? {}) as Record<string, unknown>;
    return CustomerRegistryService.IDENTITY_FIELDS.some((k) => k in data);
  }

  private async mirrorContact(params: Prisma.MiddlewareParams, contact: unknown): Promise<void> {
    const c = contact as {
      company_id?: number;
      phone?: string | null;
      name?: string | null;
      email?: string | null;
      address?: string | null;
      city?: string | null;
      tags?: unknown;
      status?: string | null;
      opted_out_at?: Date | null;
      deleted_at?: Date | null;
      last_message_at?: Date | null;
      created_at?: Date | null;
    } | null;
    if (!c || typeof c.company_id !== 'number' || !c.phone) return;
    const info = await this.companyInfo(c.company_id);
    const phone = registryKey(c.phone, info.iso);
    if (!phone) return;
    const lastSeen = c.last_message_at ?? undefined;

    // A pure last_message_at bump (the inbound hot path) is a cheap touch.
    if (!this.isIdentityWrite(params)) {
      if (lastSeen) {
        await this.prisma.customer.updateMany({
          where: { origin_company_id: c.company_id, phone },
          data: { last_seen_at: lastSeen },
        });
      }
      return;
    }
    if (await this.isErased(phone)) return;

    const clean = (v: string | null | undefined) => {
      const t = (v ?? '').trim();
      return t ? t : undefined;
    };
    const tags = Array.isArray(c.tags) ? (c.tags as Prisma.InputJsonValue) : undefined;
    const status = c.deleted_at ? 'deleted' : (c.status ?? 'active');
    const data = (params.args?.data ?? {}) as Record<string, unknown>;
    await this.prisma.customer.upsert({
      where: { origin_company_id_phone: { origin_company_id: c.company_id, phone } },
      create: {
        phone,
        name: clean(c.name) ?? null,
        email: clean(c.email) ?? null,
        address: clean(c.address) ?? null,
        city: clean(c.city) ?? null,
        tags: tags ?? ([] as unknown as Prisma.InputJsonValue),
        origin_company_id: c.company_id,
        origin_company_name: info.name,
        contact_status: status,
        opted_out_at: c.opted_out_at ?? null,
        first_seen_at: c.created_at ?? new Date(),
        last_seen_at: lastSeen ?? null,
      },
      update: {
        // Never overwrite a known value with an empty one (an order may have
        // supplied the email the contact doesn't have).
        name: clean(c.name),
        email: clean(c.email),
        address: clean(c.address),
        city: clean(c.city),
        ...(tags && (params.action !== 'update' || 'tags' in data) ? { tags } : {}),
        origin_company_name: info.name,
        contact_status: status,
        opted_out_at: c.opted_out_at ?? null,
        ...(lastSeen ? { last_seen_at: lastSeen } : {}),
      },
    });
    // A phone edit: this person's orders may live under the new number.
    if (params.action === 'update' && 'phone' in data) {
      void this.snapshotOrder(c.company_id, { phone: c.phone });
    }
  }

  /** Company-wide identity mirror in ONE statement (bulk imports / edits / rebuild). */
  async identitySync(companyId: number): Promise<number> {
    const info = await this.companyInfo(companyId);
    if (!info.live) return 0;
    // contacts.phone is already canonical digits for every post-Contacts-360
    // write; legacy rows carry a '+'. Bad numbers are filtered by the regex.
    // A bare 10-digit PK mobile gets its 92 (same as registryKey).
    const digits = Prisma.sql`REPLACE(c.phone, '+', '')`;
    const keySql =
      info.iso === 'PK'
        ? Prisma.sql`IF(LENGTH(${digits}) = 10 AND LEFT(${digits}, 1) = '3', CONCAT('92', ${digits}), ${digits})`
        : digits;
    const affected = await this.prisma.$executeRaw`
      INSERT INTO customers
        (phone, name, email, address, city, tags, origin_company_id, origin_company_name,
         contact_status, opted_out_at, first_seen_at, last_seen_at, created_at, updated_at)
      SELECT ${keySql}, NULLIF(TRIM(c.name), ''), NULLIF(TRIM(c.email), ''),
             NULLIF(TRIM(c.address), ''), NULLIF(TRIM(c.city), ''), COALESCE(c.tags, JSON_ARRAY()),
             c.company_id, ${info.name},
             IF(c.deleted_at IS NOT NULL, 'deleted', c.status), c.opted_out_at,
             c.created_at, c.last_message_at, NOW(3), NOW(3)
        FROM contacts c
       WHERE c.company_id = ${companyId}
         AND REPLACE(c.phone, '+', '') REGEXP '^[1-9][0-9]{6,14}$'
      ON DUPLICATE KEY UPDATE
        name = COALESCE(VALUES(name), customers.name),
        email = COALESCE(VALUES(email), customers.email),
        address = COALESCE(VALUES(address), customers.address),
        city = COALESCE(VALUES(city), customers.city),
        tags = VALUES(tags),
        origin_company_name = VALUES(origin_company_name),
        contact_status = VALUES(contact_status),
        opted_out_at = VALUES(opted_out_at),
        first_seen_at = LEAST(customers.first_seen_at, VALUES(first_seen_at)),
        last_seen_at = GREATEST(COALESCE(customers.last_seen_at, VALUES(last_seen_at)), COALESCE(VALUES(last_seen_at), customers.last_seen_at)),
        updated_at = NOW(3)`;
    await this.dropErased(companyId);
    return Number(affected);
  }

  /** Remove rows re-created for people who were erased. */
  private async dropErased(companyId: number): Promise<void> {
    const erased = await this.prisma.customer.findMany({
      where: { phone: { startsWith: 'erased:' } },
      select: { phone: true },
    });
    if (!erased.length) return;
    const list = Prisma.join(erased.map((e) => e.phone));
    await this.prisma.$executeRaw`
      DELETE FROM customers
       WHERE origin_company_id = ${companyId} AND erased_at IS NULL
         AND CONCAT('erased:', LEFT(SHA2(phone, 256), 24)) IN (${list})`;
  }

  // ── 2) order metrics ──────────────────────────────────────────────────

  /**
   * Called by ShopifyOrderSyncService after every order upsert (and on a contact
   * phone change). Enqueues a debounced recompute — never blocks the caller.
   */
  async snapshotOrder(companyId: number, o: { phone?: string | null } & Seed): Promise<void> {
    try {
      const raw = o.phone?.trim();
      if (!raw) return;
      const info = await this.companyInfo(companyId);
      const key = registryKey(raw, info.iso);
      if (!key) return;
      await this.jobQueue.enqueue(
        CUSTOMER_REGISTRY_QUEUE,
        { kind: 'snap', companyId, phone: raw, seed: { name: o.name, email: o.email, city: o.city, address1: o.address1 } },
        { delayMs: SNAPSHOT_DELAY_MS, dedupKey: `custsnap:${companyId}:${key}`, maxAttempts: 2 },
      );
    } catch (e) {
      this.logger.warn(`customer snapshot enqueue failed (company ${companyId}): ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private async aggregateOrders(companyId: number, variants: string[] | null): Promise<OrderPhoneRow[]> {
    const where = variants
      ? Prisma.sql`o.company_id = ${companyId} AND o.phone IN (${Prisma.join(variants)})`
      : Prisma.sql`o.company_id = ${companyId} AND o.phone IS NOT NULL AND o.phone <> ''`;
    return this.prisma.$queryRaw<OrderPhoneRow[]>`
      SELECT o.phone, ${Prisma.raw(salesSelectSql('o'))},
             MIN(o.shopify_created_at) first_at, MAX(o.shopify_created_at) last_at,
             ${Prisma.raw(LATEST_ORDER_SQL)} latest
        FROM shopify_orders o
       WHERE ${where}
       GROUP BY o.phone`;
  }

  private metricsData(m: FoldedMetrics | null) {
    const kept = m?.kept ?? 0;
    const net = m?.net ?? 0;
    return {
      orders_count: kept,
      total_order_value: new Prisma.Decimal(net.toFixed(2)),
      avg_order_value: new Prisma.Decimal((kept > 0 ? net / kept : 0).toFixed(2)),
      gross_value: new Prisma.Decimal((m?.gross ?? 0).toFixed(2)),
      returned_count: m?.returned ?? 0,
      cancelled_count: m?.cancelled ?? 0,
      first_order_at: m?.firstAt ?? null,
      last_order_at: m?.lastAt ?? null,
      last_order_name: m?.lastName ?? null,
      currency: m?.currency ?? null,
    };
  }

  private async writeMetrics(companyId: number, companyName: string, m: FoldedMetrics, seed?: Seed): Promise<void> {
    const metrics = this.metricsData(m);
    await this.prisma.customer.upsert({
      where: { origin_company_id_phone: { origin_company_id: companyId, phone: m.key } },
      create: {
        phone: m.key,
        name: seed?.name?.trim() || null,
        email: seed?.email?.trim() || null,
        city: seed?.city?.trim() || null,
        address: seed?.address1?.trim() || null,
        tags: [] as unknown as Prisma.InputJsonValue,
        origin_company_id: companyId,
        origin_company_name: companyName,
        first_seen_at: m.firstAt ?? new Date(),
        last_seen_at: m.lastAt ?? null,
        ...metrics,
      },
      update: metrics,
    });
    // Fill blanks from the order (never overwrite what the contact supplied).
    if (seed) {
      const fill: Array<[string, string | null | undefined]> = [
        ['name', seed.name], ['email', seed.email], ['city', seed.city], ['address', seed.address1],
      ];
      for (const [col, v] of fill) {
        const t = v?.trim();
        if (!t) continue;
        await this.prisma.customer.updateMany({
          where: { origin_company_id: companyId, phone: m.key, OR: [{ [col]: null }, { [col]: '' }] },
          data: { [col]: t },
        });
      }
    }
  }

  private async runSnapshot(companyId: number, rawPhone: string, seed?: Seed): Promise<void> {
    const info = await this.companyInfo(companyId);
    if (!info.live) return;
    const key = registryKey(rawPhone, info.iso);
    if (!key || (await this.isErased(key))) return;
    const rows = await this.aggregateOrders(companyId, orderPhoneVariants(key, info.iso, rawPhone));
    // Fold onto the ONE key (a raw spelling the resolver keys differently is
    // still this person — it matched one of their variants).
    const folded = foldOrderRows(rows.map((r) => ({ ...r, phone: key })), info.iso).get(key);
    if (!folded) {
      await this.prisma.customer.updateMany({
        where: { origin_company_id: companyId, phone: key },
        data: this.metricsData(null),
      });
      return;
    }
    await this.writeMetrics(companyId, info.name, folded, seed);
  }

  // ── 3) returns sweep ──────────────────────────────────────────────────

  private async sweepReturns(): Promise<void> {
    const since = this.sweepCursor;
    const now = new Date();
    try {
      const rows = await this.prisma.$queryRaw<Array<{ company_id: number; phone: string }>>`
        SELECT DISTINCT o.company_id, o.phone
          FROM shipments s
          JOIN shopify_orders o ON o.company_id = s.company_id AND o.shopify_order_gid = s.shopify_order_gid
         WHERE s.updated_at > ${since}
           AND (${Prisma.raw(rtoSql('s'))} OR s.status = 'cancelled')
           AND o.phone IS NOT NULL AND o.phone <> ''
         LIMIT 3000`;
      for (const r of rows) await this.snapshotOrder(r.company_id, { phone: r.phone });
      this.sweepCursor = now;
      if (rows.length) this.logger.log(`customer registry: re-snapshot ${rows.length} people after returns/cancels`);
    } catch (e) {
      this.logger.warn(`customer returns sweep failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // ── 4) rebuild ────────────────────────────────────────────────────────

  async rebuildStatus(): Promise<RebuildState | null> {
    return this.state.get<RebuildState>(REBUILD_STATE_KEY);
  }

  async requestRebuild(opts: { companyId?: number | null; dryRun: boolean }): Promise<RebuildState> {
    const cur = await this.rebuildStatus();
    if (cur && (cur.status === 'queued' || cur.status === 'running')) return cur;
    const st: RebuildState = {
      status: 'queued', dryRun: opts.dryRun, companyId: opts.companyId ?? null,
      companiesTotal: 0, companiesDone: 0, people: 0, withOrders: 0, merged: 0, pruned: 0, rekeyed: 0,
      startedAt: new Date().toISOString(),
    };
    await this.state.set(REBUILD_STATE_KEY, st, 7 * 86400);
    await this.jobQueue.enqueue(
      CUSTOMER_REGISTRY_QUEUE,
      { kind: 'rebuild', companyId: opts.companyId ?? null, dryRun: opts.dryRun },
      { dedupKey: 'custreg:rebuild', maxAttempts: 1 },
    );
    return st;
  }

  private async runRebuild(onlyCompany: number | null, dryRun: boolean): Promise<void> {
    // Always start from zero — the stored state belongs to the PREVIOUS run
    // (reusing it doubled the counters and kept its dryRun flag).
    const st: RebuildState = {
      status: 'running', dryRun, companyId: onlyCompany, companiesTotal: 0, companiesDone: 0,
      people: 0, withOrders: 0, merged: 0, pruned: 0, rekeyed: 0, startedAt: new Date().toISOString(),
    };
    try {
      let ids: number[];
      if (onlyCompany) ids = [onlyCompany];
      else {
        const [live, origins] = await Promise.all([
          this.prisma.company.findMany({ select: { id: true } }),
          this.prisma.customer.findMany({ distinct: ['origin_company_id'], select: { origin_company_id: true } }),
        ]);
        ids = [...new Set([...live.map((c) => c.id), ...origins.map((o) => o.origin_company_id)])].sort((a, b) => a - b);
      }
      st.companiesTotal = ids.length;
      await this.state.set(REBUILD_STATE_KEY, st, 7 * 86400);
      for (const id of ids) {
        const r = await this.rebuildCompany(id, dryRun);
        st.people += r.people;
        st.withOrders += r.withOrders;
        st.merged += r.merged;
        st.pruned += r.pruned;
        st.rekeyed += r.rekeyed;
        st.companiesDone++;
        await this.state.set(REBUILD_STATE_KEY, st, 7 * 86400);
      }
      st.status = 'done';
      st.finishedAt = new Date().toISOString();
      this.logger.log(`customer registry rebuild ${dryRun ? '(dry run) ' : ''}done: ${JSON.stringify(st)}`);
    } catch (e) {
      st.status = 'failed';
      st.error = e instanceof Error ? e.message : String(e);
      st.finishedAt = new Date().toISOString();
      this.logger.error(`customer registry rebuild failed: ${st.error}`);
    }
    await this.state.set(REBUILD_STATE_KEY, st, 7 * 86400);
  }

  /**
   * Recompute ONE tenant from source (live tenant) or just re-key/merge its rows
   * (deleted tenant — the source is gone, the snapshot is all there is).
   */
  private async rebuildCompany(companyId: number, dryRun: boolean) {
    const info = await this.companyInfo(companyId);
    const out = { people: 0, withOrders: 0, merged: 0, pruned: 0, rekeyed: 0 };
    let orderKeys = new Map<string, FoldedMetrics>();
    const contactKeys = new Set<string>();

    if (info.live) {
      const contacts = await this.prisma.$queryRaw<Array<{ p: string }>>`
        SELECT DISTINCT REPLACE(phone, '+', '') p FROM contacts
         WHERE company_id = ${companyId} AND phone <> ''`;
      for (const c of contacts) {
        const k = registryKey(c.p, info.iso);
        if (k) contactKeys.add(k);
      }
      orderKeys = foldOrderRows(await this.aggregateOrders(companyId, null), info.iso);
      if (!dryRun) {
        await this.identitySync(companyId);
        // Zero every snapshot first so a person with no orders left doesn't
        // keep stale totals; the loop below writes the real ones back.
        await this.prisma.customer.updateMany({
          where: { origin_company_id: companyId, erased_at: null },
          data: this.metricsData(null),
        });
        let i = 0;
        for (const m of orderKeys.values()) {
          if (await this.isErasedCached(m.key)) continue;
          await this.writeMetrics(companyId, info.name, m);
          if (++i % 500 === 0) await new Promise((r) => setTimeout(r, 200));
        }
      }
      out.withOrders = orderKeys.size;
    }

    // Re-key + merge existing rows (old '+' format, old +92-on-foreign bug,
    // phone-change leftovers).
    const rows = await this.prisma.customer.findMany({
      where: { origin_company_id: companyId, erased_at: null },
      orderBy: { id: 'asc' },
    });
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const k = info.live ? registryKey(repairLegacyKey(r.phone) || r.phone, info.iso) : repairLegacyKey(r.phone);
      const target = k || r.phone;
      const g = groups.get(target) ?? [];
      g.push(r);
      groups.set(target, g);
    }
    for (const [target, g] of groups) {
      const sourced = !info.live || contactKeys.has(target) || orderKeys.has(target);
      if (info.live && !sourced) {
        // Neither a contact nor an order has this number any more.
        out.pruned += g.length;
        if (!dryRun) await this.prisma.customer.deleteMany({ where: { id: { in: g.map((r) => r.id) } } });
        continue;
      }
      out.people++;
      if (g.length === 1 && g[0].phone === target) continue;
      const exact = g.find((r) => r.phone === target);
      const survivor = exact ?? [...g].sort((a, b) => b.orders_count - a.orders_count || a.id - b.id)[0];
      const others = g.filter((r) => r.id !== survivor.id);
      out.merged += others.length;
      if (survivor.phone !== target) out.rekeyed++;
      if (dryRun) continue;
      const pick = <T>(f: (r: (typeof g)[number]) => T | null | undefined) =>
        f(survivor) ?? others.map(f).find((v) => v != null && v !== '') ?? null;
      const minDate = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a < b ? a : b);
      const maxDate = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);
      let first = survivor.first_seen_at as Date | null;
      let last = survivor.last_seen_at;
      for (const o of others) {
        first = minDate(first, o.first_seen_at);
        last = maxDate(last, o.last_seen_at);
      }
      // Deleted tenants: no source to recompute from — keep the richest snapshot.
      const richest = [...g].sort((a, b) => b.orders_count - a.orders_count || Number(b.total_order_value) - Number(a.total_order_value))[0];
      await this.prisma.$transaction([
        this.prisma.customer.deleteMany({ where: { id: { in: others.map((o) => o.id) } } }),
        this.prisma.customer.update({
          where: { id: survivor.id },
          data: {
            phone: target,
            name: pick((r) => r.name),
            email: pick((r) => r.email),
            address: pick((r) => r.address),
            city: pick((r) => r.city),
            first_seen_at: first ?? new Date(),
            last_seen_at: last,
            ...(!info.live && richest.id !== survivor.id
              ? {
                  orders_count: richest.orders_count,
                  total_order_value: richest.total_order_value,
                  avg_order_value: richest.avg_order_value,
                  last_order_at: richest.last_order_at,
                  last_order_name: richest.last_order_name,
                  currency: richest.currency,
                }
              : {}),
          },
        }),
      ]);
    }
    if (!dryRun && info.live) await this.dropErased(companyId);
    return out;
  }

  private erasedSet: Set<string> | null = null;
  private erasedSetAt = 0;
  private async isErasedCached(key: string): Promise<boolean> {
    if (!this.erasedSet || Date.now() - this.erasedSetAt > 60_000) {
      const rows = await this.prisma.customer.findMany({ where: { phone: { startsWith: 'erased:' } }, select: { phone: true } });
      this.erasedSet = new Set(rows.map((r) => r.phone));
      this.erasedSetAt = Date.now();
    }
    return this.erasedSet.has(erasedPhone(key));
  }

  // ── erase ─────────────────────────────────────────────────────────────

  /** Anonymise every registry row of this person (all tenants). Returns rows changed. */
  async erasePerson(key: string): Promise<number> {
    const phone = key.replace(/\D/g, '');
    if (!phone) return 0;
    const rows = await this.prisma.customer.findMany({ where: { phone }, select: { id: true } });
    const ghost = erasedPhone(phone);
    let n = 0;
    for (const r of rows) {
      // Unique (company, phone): one erased row per tenant; extra copies go.
      try {
        await this.prisma.customer.update({
          where: { id: r.id },
          data: {
            phone: ghost, name: null, email: null, address: null, city: null,
            tags: [] as unknown as Prisma.InputJsonValue, last_order_name: null, erased_at: new Date(),
          },
        });
      } catch {
        await this.prisma.customer.delete({ where: { id: r.id } }).catch(() => undefined);
      }
      n++;
    }
    this.erasedSet = null;
    return n;
  }
}
