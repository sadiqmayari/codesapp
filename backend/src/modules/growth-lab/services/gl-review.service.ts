import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GrowthQueryService } from '../../growth/services/growth-query.service';
import { GlContextService } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';
import { addDays } from './gl-facts.service';

const DAY = 86_400_000;

/**
 * The learning loop: measures each done action 7 and 14 days later against
 * the week before it, then a weekly review turns outcomes into lessons with
 * evidence (memory layer 3).
 */
@Injectable()
export class GlReviewService {
  private readonly logger = new Logger(GlReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly query: GrowthQueryService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
  ) {}

  /** Units sold of one variant in [from, to). */
  private async units(companyId: number, variantId: string, from: Date, to: Date): Promise<number> {
    const r = await this.prisma.$queryRaw<Array<{ u: unknown }>>`
      SELECT COALESCE(SUM(jt.quantity),0) u
        FROM shopify_orders o,
             JSON_TABLE(o.line_items, '$[*]' COLUMNS (variantId VARCHAR(191) PATH '$.variantId', quantity INT PATH '$.quantity')) jt
       WHERE o.company_id = ${companyId} AND o.cancelled_at IS NULL
         AND o.shopify_created_at >= ${from} AND o.shopify_created_at < ${to}
         AND jt.variantId = ${variantId}`;
    return Number(r[0]?.u ?? 0);
  }

  private async campaign(companyId: number, id: string, from: string, to: string) {
    const c = (await this.query.campaigns(companyId, { from, to })) as unknown as { rows: Array<{ id: string; spend: number; expected: number; orders: number }> };
    const n = c.rows.find((r) => r.id === id);
    return n ? { spend: Math.round(n.spend), expected: Math.round(n.expected), orders: n.orders, expRoas: n.spend > 0 ? Math.round((n.expected / n.spend) * 100) / 100 : null } : null;
  }

  async measure(companyId: number) {
    const now = Date.now();
    const rows = await this.prisma.glAction.findMany({
      where: {
        company_id: companyId,
        status: 'done',
        executed_at: { lte: new Date(now - 7 * DAY), gte: new Date(now - 60 * DAY) },
        OR: [{ measured_at: null }, { measured_at: { lte: new Date(now - 7 * DAY) } }],
      },
      take: 40,
    });
    let n = 0;
    for (const a of rows) {
      const prev = (a.outcome ?? {}) as Record<string, unknown>;
      const at = a.executed_at!;
      const days = Math.floor((now - at.getTime()) / DAY);
      const horizon = days >= 14 ? 14 : 7;
      if (prev[`d${horizon}`]) continue;
      const p = (a.payload ?? {}) as Record<string, unknown>;
      let m: Record<string, unknown> | null = null;
      try {
        const variantId = typeof p.variantId === 'string' ? p.variantId : typeof (p.spec as { variantId?: string })?.variantId === 'string' ? (p.spec as { variantId: string }).variantId : null;
        if ((a.kind === 'post' || a.kind === 'video' || a.kind === 'seo_product') && variantId) {
          const after = await this.units(companyId, variantId, at, new Date(at.getTime() + horizon * DAY));
          const before = await this.units(companyId, variantId, new Date(at.getTime() - horizon * DAY), at);
          m = { unitsBefore: before, unitsAfter: after, lift: before > 0 ? Math.round(((after - before) / before) * 100) : null };
        } else if (a.kind === 'broadcast') {
          const id = (a.links as { broadcastId?: number } | null)?.broadcastId;
          const b = id ? await this.prisma.broadcast.findFirst({ where: { id, company_id: companyId } }) : null;
          if (b) m = { sent: b.sent_count, delivered: b.delivered_count, read: b.read_count, failed: b.failed_count, readRate: b.sent_count ? Math.round((b.read_count / b.sent_count) * 100) : null };
        } else if (a.kind === 'ad_scale' || a.kind === 'ad_cut' || a.kind === 'ad_patch') {
          const changes = (p.changes ?? []) as Array<{ campaignId?: string; entityId?: string }>;
          const id = changes[0]?.campaignId ?? changes[0]?.entityId;
          const day = at.toISOString().slice(0, 10);
          if (id) {
            m = {
              before: await this.campaign(companyId, id, addDays(day, -horizon), addDays(day, -1)),
              after: await this.campaign(companyId, id, day, addDays(day, horizon - 1)),
            };
          }
        }
      } catch (e) {
        this.logger.warn(`gl measure #${a.id}: ${(e as Error).message}`);
      }
      await this.prisma.glAction.update({
        where: { id: a.id },
        data: { outcome: { ...prev, [`d${horizon}`]: m ?? { note: 'not measurable' } } as Prisma.InputJsonValue, measured_at: new Date() },
      });
      n++;
    }
    return n;
  }

  /** Weekly review: outcomes → lessons with evidence. */
  async review(companyId: number) {
    const rows = await this.prisma.glAction.findMany({
      where: { company_id: companyId, outcome: { not: Prisma.AnyNull }, measured_at: { gte: new Date(Date.now() - 35 * DAY) } },
      orderBy: { measured_at: 'desc' },
      take: 40,
    });
    const usable = rows.filter((r) => Object.values((r.outcome ?? {}) as Record<string, { note?: string }>).some((v) => v && !v.note));
    if (usable.length < 3) return { lessons: 0 };
    const ctx = await this.ctxSvc.load(companyId);
    const lines = usable.map((r) => `#${r.id} [${r.kind}] ${r.title} → ${JSON.stringify(r.outcome)}`);
    const d = await this.brain.json<{ lessons: Array<{ text: string; evidence: number[]; confidence: number }> }>({
      companyId,
      tier: 'smart',
      role: 'You are the analyst of this marketing team. You find what worked and what did not, from measured results only.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: `${ctx.factText}\n\nMeasured results of our recent actions (before vs after):\n${lines.join('\n')}`,
      task: 'Write up to 4 short, specific lessons the team must follow next (e.g. "Broadcasts at 19:30 to repeat buyers read 2× better than to all customers"). Only lessons backed by at least 2 results; cite their #ids. Return {"lessons":[{"text": max 160 chars, "evidence": [ids], "confidence": 0-100}]}',
      maxTokens: 1200,
    });
    const ids = new Set(usable.map((r) => r.id));
    const keep = (d?.lessons ?? []).filter((l) => l?.text && Array.isArray(l.evidence) && l.evidence.filter((e) => ids.has(Number(e))).length >= 2).slice(0, 4);
    for (const l of keep) {
      await this.prisma.glLearning.create({
        data: {
          company_id: companyId,
          kind: 'lesson',
          source: 'ai',
          text: String(l.text).slice(0, 500),
          evidence: { actions: l.evidence.map(Number).filter((e) => ids.has(e)) } as Prisma.InputJsonValue,
          confidence: Math.max(10, Math.min(95, Math.round(Number(l.confidence) || 50))),
          expires_at: new Date(Date.now() + 120 * DAY),
        },
      });
    }
    return { lessons: keep.length };
  }
}
