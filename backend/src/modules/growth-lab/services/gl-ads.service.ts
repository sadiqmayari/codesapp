import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AdManageService, type ChangeInput } from '../../growth/services/ad-manage.service';
import { GrowthQueryService } from '../../growth/services/growth-query.service';
import { checkAdChange } from '../marketing-rules';
import { creativeCall, nextBudget, stopLoss, targetCpa } from '../wallet';
import { GlActionsService, type ActionRow, type Actor } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlProfileService } from './gl-profile.service';
import { addDays } from './gl-facts.service';

type Node = {
  id: string;
  level: string;
  name: string;
  status: string | null;
  dailyBudget: number | null;
  spend: number;
  orders: number;
  net: number;
  expected: number;
  children: Node[];
};

/**
 * Media buyer role + Growth wallet. Every ad change goes through
 * AdManageService (preview → publish → undo) — never a platform call here.
 * Turning anything ON always asks (autonomy gate).
 */
@Injectable()
export class GlAdsService implements OnModuleInit {
  private readonly logger = new Logger(GlAdsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly manage: AdManageService,
    private readonly query: GrowthQueryService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly profiles: GlProfileService,
  ) {}

  onModuleInit() {
    const ex = {
      execute: async (a: ActionRow, actor: Actor) => {
        const changes = (a.payload as { changes: ChangeInput[] }).changes;
        const r = await this.manage.publish(actor, changes);
        if (!r.ok) {
          const first = (r.results as Array<{ ok: boolean; error?: string | null }>).find((x) => !x.ok);
          throw new Error(first?.error || 'The ad platform refused the change');
        }
        return { links: { batchId: r.batchId } };
      },
      undo: async (a: ActionRow, actor: Actor) => {
        const batchId = (a.links as { batchId?: string } | null)?.batchId;
        if (batchId) await this.manage.undo(actor, { batchId });
      },
    };
    this.actions.register(['ad_scale', 'ad_cut', 'ad_patch'], ex);
  }

  /** Preview + guardrail checks for a set of changes. */
  private async check(companyId: number, ctx: GlContext, changes: ChangeInput[]) {
    const pv = await this.manage.preview(companyId, changes);
    const items = pv.items as Array<{ error: string | null; before: { dailyBudget?: number }; after: { dailyBudget?: number; status?: string }; spendDeltaMonthly: number | null; warnings: string[]; entityName: string | null }>;
    const g = ctx.profile.settings.guardrails;
    const problems: string[] = [];
    let addedMonthly = 0;
    let startsSpend = false;
    for (const it of items) {
      const c = checkAdChange({
        currentBudget: it.before?.dailyBudget ?? null,
        newBudget: it.after?.dailyBudget ?? null,
        maxStepPct: g.maxBudgetStepPct,
        dailySpendAfter: 0,
        maxDailySpend: 0,
        previewError: it.error,
      });
      problems.push(...c.problems);
      addedMonthly += Math.max(0, it.spendDeltaMonthly ?? 0);
      if (it.after?.status === 'ACTIVE') startsSpend = true;
    }
    const addedWeekly = (addedMonthly / 30) * 7;
    const overSpendLimit = g.maxWeeklyNewSpend > 0 && addedWeekly > g.maxWeeklyNewSpend;
    return { checks: { ok: problems.length === 0, problems }, preview: items, startsSpend, overSpendLimit, addedWeekly };
  }

  /** Turn Growth's data-driven opportunities (scale / cut) into proposals. */
  async fromOpportunities(companyId: number, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const out: string[] = [];
    for (const o of ctx.facts.opportunities) {
      const act = o.action as { kind: 'scale'; campaignId: string; pct: number; label: string } | { kind: 'patch'; level: 'campaign' | 'adset' | 'ad'; entityId: string; patch: { status: 'PAUSED' }; label: string } | undefined;
      if (!act) continue;
      const changes: ChangeInput[] =
        act.kind === 'scale'
          ? [{ kind: 'scale', campaignId: act.campaignId, pct: Math.min(act.pct, ctx.profile.settings.guardrails.maxBudgetStepPct) }]
          : [{ kind: 'patch', level: act.level, entityId: act.entityId, patch: { status: 'PAUSED' } }];
      try {
        const c = await this.check(companyId, ctx, changes);
        const r = await this.actions.propose({
          companyId,
          role: 'ads',
          kind: act.kind === 'scale' ? 'ad_scale' : 'ad_cut',
          title: `${act.label} — ${o.title}`.slice(0, 255),
          target: act.kind === 'scale' ? act.campaignId : act.entityId,
          payload: { changes, reason: o.detail, preview: c.preview, addedWeekly: Math.round(c.addedWeekly) },
          checks: c.checks,
          risk: { startsSpend: c.startsSpend, overSpendLimit: c.overSpendLimit },
          taskId,
        });
        out.push(r.status);
      } catch (e) {
        this.logger.warn(`gl ads opp co=${companyId}: ${(e as Error).message}`);
      }
    }
    return out;
  }

  // ── Growth wallet ─────────────────────────────────────────────────────────

  private async campaignNode(companyId: number, campaignId: string, from: string, to: string): Promise<Node | null> {
    if (from > to) return null;
    const c = (await this.query.campaigns(companyId, { from, to })) as unknown as { rows: Node[] };
    return c.rows.find((r) => r.id === campaignId) ?? null;
  }

  private async ledger(companyId: number, kind: string, amount: number, note: string, data?: Record<string, unknown>) {
    await this.prisma.glWalletEntry.create({
      data: { company_id: companyId, kind, amount: new Prisma.Decimal(Math.round(amount * 100) / 100), note: note.slice(0, 500), data: (data ?? {}) as Prisma.InputJsonValue },
    });
  }

  /**
   * The wallet's daily decision: stop-loss → kill losing creatives → scale on
   * proof. Each decision is a normal proposal (autonomy + undo apply).
   */
  async walletRun(companyId: number, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const w = ctx.profile.wallet;
    if (!w.enabled || !w.campaignId) return { status: 'off' };
    const today = ctx.facts.today;
    const to = addDays(today, -1);
    const start = w.startedAt && w.startedAt <= to ? w.startedAt : addDays(to, -6);
    const [sinceStart, last7, settled] = await Promise.all([
      this.campaignNode(companyId, w.campaignId, start, to),
      this.campaignNode(companyId, w.campaignId, addDays(to, -6), to),
      this.campaignNode(companyId, w.campaignId, addDays(to, -20), addDays(to, -14)),
    ]);
    if (!sinceStart) return { status: 'no-data' };
    const be = ctx.facts.kpis.breakEvenRoas?.value ?? null;
    const aov = ctx.facts.kpis.aov?.value ?? null;
    const cpa = targetCpa(aov, be);
    const expRoas = sinceStart.spend > 0 ? sinceStart.expected / sinceStart.spend : null;
    await this.ledger(companyId, 'snapshot', sinceStart.spend, `Spent ${Math.round(sinceStart.spend)} since ${start}, expected net ${Math.round(sinceStart.expected)}`, {
      spend: sinceStart.spend,
      expected: sinceStart.expected,
      net: sinceStart.net,
      orders: sinceStart.orders,
    });

    // 1. Stop-loss.
    const sl = stopLoss(sinceStart.spend, w.budget, expRoas, be);
    if (sl.stop) {
      const changes: ChangeInput[] = [{ kind: 'patch', level: 'campaign', entityId: w.campaignId, patch: { status: 'PAUSED' } }];
      const c = await this.check(companyId, ctx, changes).catch(() => null);
      await this.actions.propose({
        companyId,
        role: 'ads',
        kind: 'ad_cut',
        title: `Wallet stop-loss: pause ${sinceStart.name}`,
        target: w.campaignId,
        angle: 'stop-loss',
        payload: { changes, reason: sl.reason, wallet: true },
        checks: c?.checks,
      });
      await this.ledger(companyId, 'decision', 0, `Stop-loss: ${sl.reason}`);
      return { status: 'stop-loss' };
    }

    // 2. Kill losing creatives.
    const ads: Node[] = [];
    const walk = (n: Node) => (n.level === 'ad' ? ads.push(n) : n.children?.forEach(walk));
    walk(sinceStart);
    for (const ad of ads) {
      if (ad.status && !/^ACTIVE$/i.test(ad.status)) continue;
      const call = creativeCall({ spend: ad.spend, orders: ad.orders, expectedNet: ad.expected }, cpa, be);
      if (call.call !== 'kill') continue;
      const changes: ChangeInput[] = [{ kind: 'patch', level: 'ad', entityId: ad.id, patch: { status: 'PAUSED' } }];
      const c = await this.check(companyId, ctx, changes).catch(() => null);
      await this.actions.propose({
        companyId,
        role: 'ads',
        kind: 'ad_cut',
        title: `Pause losing creative: ${ad.name}`.slice(0, 255),
        target: ad.id,
        payload: { changes, reason: call.reason, wallet: true },
        checks: c?.checks,
      });
      await this.ledger(companyId, 'decision', 0, `Kill ${ad.name}: ${call.reason}`);
    }

    // 3. Scale on proof.
    const weekly = (sinceStart.dailyBudget ?? 0) * 7;
    if (weekly > 0 && last7) {
      const monthSpent = await this.monthSpend(companyId, w.campaignId, today);
      const ceilingLeft = w.monthlyCeiling > 0 ? Math.max(0, w.monthlyCeiling - monthSpent) : Number.MAX_SAFE_INTEGER;
      const contribution = be ? last7.expected / be - last7.spend : 0;
      const d = nextBudget({
        current: weekly,
        base: w.budget,
        ceilingLeft,
        reinvestPct: w.reinvestPct,
        lastWeekContribution: contribution,
        roas7Expected: last7.spend > 0 ? last7.expected / last7.spend : null,
        roas14Delivered: settled && settled.spend > 0 ? settled.net / settled.spend : null,
        breakEvenRoas: be,
        maxStepPct: ctx.profile.settings.guardrails.maxBudgetStepPct,
      });
      await this.ledger(companyId, 'decision', d.next, d.reason, { current: weekly, next: d.next });
      if (d.scale) {
        const pct = Math.round(((d.next - weekly) / weekly) * 100);
        const changes: ChangeInput[] = [{ kind: 'scale', campaignId: w.campaignId, pct }];
        const c = await this.check(companyId, ctx, changes);
        await this.actions.propose({
          companyId,
          role: 'ads',
          kind: 'ad_scale',
          title: `Wallet: raise ${sinceStart.name} budget +${pct}%`,
          target: w.campaignId,
          payload: { changes, reason: d.reason, wallet: true, preview: c.preview },
          checks: c.checks,
          risk: { overSpendLimit: c.overSpendLimit || w.mode === 'approve' },
        });
      }
    }
    return { status: 'ok' };
  }

  private async monthSpend(companyId: number, campaignId: string, today: string) {
    const n = await this.campaignNode(companyId, campaignId, `${today.slice(0, 7)}-01`, today).catch(() => null);
    return n?.spend ?? 0;
  }

  /** Connect the wallet to a campaign (owner picks it; the team never creates spend on its own). */
  async walletSummary(companyId: number) {
    const p = await this.profiles.get(companyId);
    const entries = await this.prisma.glWalletEntry.findMany({ where: { company_id: companyId }, orderBy: { created_at: 'desc' }, take: 40 });
    const last = entries.find((e) => e.kind === 'snapshot');
    return {
      wallet: p.wallet,
      latest: last ? (last.data as Record<string, number>) : null,
      entries: entries.map((e) => ({ id: e.id, kind: e.kind, amount: Number(e.amount), note: e.note, at: e.created_at })),
    };
  }
}
