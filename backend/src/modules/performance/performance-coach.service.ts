import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LlmService } from '../ai/llm.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { isPrivileged } from '../../common/auth/roles';
import { localParts } from '../attendance/schedule';
import { PerformanceService, Viewer, boardOf } from './performance.service';

export interface CoachTip {
  tag: 'returns' | 'speed' | 'win' | 'target' | 'confirm' | 'streak' | 'quality';
  title: string;
  body: string;
  /** Where the action button goes (frontend route), optional. */
  href: string | null;
  action: string | null;
}

const COACH_SYSTEM =
  'You rewrite short coaching notes for a WhatsApp sales team in plain, friendly English. ' +
  'Keep every number exactly as given. Never invent facts, names or numbers. ' +
  'Return ONLY a JSON array of {"title": string, "body": string} in the SAME order as the input, ' +
  'title max 8 words, body max 40 words.';

/** ISO-ish week key for the tenant (YYYY-Www, Monday start). */
export function weekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86_400_000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Weekly coaching. Signals are DETERMINISTIC (from the same engine as every
 * number on the page); the model only rewrites the wording, metered as
 * feature `performance`. AI off / failed / capped → the rules text is shown.
 */
@Injectable()
export class PerformanceCoachService {
  private readonly log = new Logger(PerformanceCoachService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly perf: PerformanceService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
  ) {}

  private async tz(companyId: number) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    return c?.timezone ?? null;
  }

  /** Stored tips for this week (team view for owner/admin, own otherwise). */
  async get(viewer: Viewer, opts: { forUserId?: number } = {}) {
    const tz = await this.tz(viewer.companyId);
    const week = weekKey(localParts(new Date(), tz).dateStr);
    const target = isPrivileged(viewer.role) ? opts.forUserId ?? 0 : viewer.userId;
    const row = await this.prisma.performanceInsight.findUnique({
      where: { company_id_user_id_week: { company_id: viewer.companyId, user_id: target, week } },
    });
    if (row) return { week, ...(row.data as object) };
    // Nothing stored yet this week → build now (rules + AI) and keep it.
    return this.build(viewer.companyId, target, week);
  }

  /** Owner/admin "refresh now". */
  async refresh(viewer: Viewer, forUserId = 0) {
    if (!isPrivileged(viewer.role)) throw new ForbiddenException('Owners and admins only');
    const tz = await this.tz(viewer.companyId);
    const week = weekKey(localParts(new Date(), tz).dateStr);
    return this.build(viewer.companyId, forUserId, week, true);
  }

  async build(companyId: number, userId: number, week: string, force = false) {
    if (!force) {
      const row = await this.prisma.performanceInsight.findUnique({
        where: { company_id_user_id_week: { company_id: companyId, user_id: userId, week } },
      });
      if (row) return { week, ...(row.data as object) };
    }
    const tips = userId ? await this.agentSignals(companyId, userId) : await this.teamSignals(companyId);
    const { tips: worded, source } = await this.phrase(companyId, tips);
    const data = { tips: worded, source, generatedAt: new Date().toISOString() };
    await this.prisma.performanceInsight.upsert({
      where: { company_id_user_id_week: { company_id: companyId, user_id: userId, week } },
      create: { company_id: companyId, user_id: userId, week, data: data as object },
      update: { data: data as object, created_at: new Date() },
    });
    return { week, ...data };
  }

  /** Last 28 days, owner view. */
  private async window(companyId: number) {
    const tz = await this.tz(companyId);
    const to = new Date();
    const from = new Date(to.getTime() - 28 * 86_400_000);
    return { tz, from: from.toISOString(), to: to.toISOString() };
  }

  private fmtMin(sec: number | null) {
    if (sec == null) return '—';
    return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`;
  }

  async teamSignals(companyId: number): Promise<CoachTip[]> {
    const w = await this.window(companyId);
    const owner: Viewer = { userId: 0, companyId, role: 'owner' };
    const team = await this.perf.team(owner, { from: w.from, to: w.to, board: 'sales' });
    const tips: CoachTip[] = [];
    const rows = team.rows;

    // 1) Worst return rate vs the team (needs 10+ shipped orders).
    // Return rate = returned ÷ shipped (one rule app-wide); 10+ shipped to judge.
    const settled = rows.filter((r) => (r.sales.shipped ?? 0) >= 10 && r.returnRate != null);
    const teamRate =
      settled.reduce((t, r) => t + (r.sales.returned ?? 0), 0) /
      Math.max(1, settled.reduce((t, r) => t + (r.sales.shipped ?? 0), 0));
    const worst = [...settled].sort((a, b) => (b.returnRate ?? 0) - (a.returnRate ?? 0))[0];
    if (worst && worst.returnRate! >= Math.max(0.15, teamRate * 1.4)) {
      const prof = await this.perf.agent(owner, worst.userId, { from: w.from, to: w.to }).catch(() => null);
      const city = prof?.cities.filter((c) => c.returned >= 3).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))[0];
      const reason = prof?.reasons[0];
      tips.push({
        tag: 'returns',
        title: `${worst.name}'s returns are high`,
        body:
          `${Math.round(worst.returnRate! * 100)}% of ${worst.name}'s shipped orders came back vs ${Math.round(teamRate * 100)}% for the team` +
          (city ? `; ${city.returned} of them from ${city.city}` : '') +
          (reason ? `. Most common reason: ${reason.label.toLowerCase()}.` : '.'),
        href: `/performance/agent/${worst.userId}`,
        action: 'Open profile',
      });
    }

    // 2) Best converter = what the team can copy.
    const conv = rows.filter((r) => (r.chats ?? 0) >= 20).sort((a, b) => b.conversionRate - a.conversionRate);
    if (conv.length >= 2 && conv[0].conversionRate > 0) {
      const teamConv = conv.reduce((t, r) => t + r.sales.kept, 0) / Math.max(1, conv.reduce((t, r) => t + r.chats, 0));
      if (conv[0].conversionRate >= teamConv * 1.2) {
        tips.push({
          tag: 'win',
          title: `${conv[0].name} converts the most chats`,
          body: `${Math.round(conv[0].conversionRate * 100)}% of ${conv[0].name}'s chats became an order vs ${Math.round(teamConv * 100)}% for the team. Ask them to share their first replies.`,
          href: `/performance/agent/${conv[0].userId}`,
          action: 'See how',
        });
      }
    }

    // 3) Evening reply speed vs daytime.
    const heat = await this.perf.heatmap(owner, { from: w.from, to: w.to }).catch(() => null);
    if (heat?.cells.length) {
      const med = (cells: typeof heat.cells) => {
        const n = cells.reduce((t, c) => t + c.n, 0);
        return n ? Math.round(cells.reduce((t, c) => t + (c.medianSec ?? 0) * c.n, 0) / n) : null;
      };
      const day = med(heat.cells.filter((c) => c.hour >= 10 && c.hour < 18));
      const eve = med(heat.cells.filter((c) => c.hour >= 18 && c.hour < 23));
      if (day && eve && eve >= day * 2 && eve >= 300) {
        tips.push({
          tag: 'speed',
          title: 'Evening replies are slow',
          body: `After 18:00 the typical first reply takes ${this.fmtMin(eve)} vs ${this.fmtMin(day)} during the day. Consider one more person on the evening shift.`,
          href: '/team-chat?view=attendance',
          action: 'See shifts',
        });
      }
    }

    // 4) Orders waiting for confirmation.
    const pending = await this.unconfirmed(companyId, null);
    if (pending.count >= 5) {
      tips.push({
        tag: 'confirm',
        title: `${pending.count} orders are still unconfirmed`,
        body: `${pending.count} orders placed over a day ago (last 14 days) have no confirmation and no booking yet. Confirming them first is the quickest win this week.`,
        href: '/orders/fulfillment?lane=confirm',
        action: 'Open orders',
      });
    }

    // 5) Monthly net target pace.
    const target = await this.targetPace(companyId, w.tz);
    if (target) tips.push(target);

    return tips.slice(0, 5);
  }

  async agentSignals(companyId: number, userId: number): Promise<CoachTip[]> {
    const w = await this.window(companyId);
    const user = await this.prisma.user.findFirst({ where: { id: userId, company_id: companyId }, select: { role: true, name: true } });
    if (!user) return [];
    const owner: Viewer = { userId: 0, companyId, role: 'owner' };
    const board = boardOf(user.role);
    const team = await this.perf.team(owner, { from: w.from, to: w.to, board });
    const me = team.rows.find((r) => r.userId === userId);
    const tips: CoachTip[] = [];
    if (!me) return tips;

    if (board === 'ops') {
      const acc = me.packAccuracy;
      if (me.ops.packErrors > 0 && acc != null) {
        tips.push({ tag: 'quality', title: 'Check the variant before packing', body: `${me.ops.packErrors} "wrong item" ticket(s) on parcels you packed in the last 4 weeks. Scan the variant barcode, not just the product.`, href: null, action: null });
      }
      const top = team.rows[0];
      if (top && top.userId !== userId && top.points > me.points) {
        tips.push({ tag: 'win', title: `${top.points - me.points} points to the top`, body: `${top.name} leads the ops board. Each packed parcel is worth 2 points.`, href: null, action: null });
      }
      return tips;
    }

    // Returns vs team + city.
    const rr = me.returnRate;
    const teamShipped = team.rows.reduce((t, r) => t + (r.sales.shipped ?? 0), 0);
    const teamRate = teamShipped ? team.rows.reduce((t, r) => t + (r.sales.returned ?? 0), 0) / teamShipped : null;
    if (rr != null && teamRate != null && (me.sales.shipped ?? 0) >= 10) {
      if (rr > teamRate * 1.25) {
        const prof = await this.perf.agent(owner, userId, { from: w.from, to: w.to }).catch(() => null);
        const reason = prof?.reasons[0];
        tips.push({
          tag: 'returns',
          title: 'Your returns are above the team',
          body: `${Math.round(rr * 100)}% of your shipped orders came back (team ${Math.round(teamRate * 100)}%)` + (reason ? `; most were "${reason.label.toLowerCase()}". Ask for a good delivery time when you confirm.` : '.'),
          href: null,
          action: null,
        });
      } else if (rr < teamRate * 0.8) {
        tips.push({ tag: 'win', title: 'Your returns are low — keep it up', body: `Only ${Math.round(rr * 100)}% of your shipped orders came back (team ${Math.round(teamRate * 100)}%).`, href: null, action: null });
      }
    }
    // Reply speed.
    const teamMed = team.totals.medianRespSec;
    if (me.medianRespSec != null && teamMed != null && me.replies >= 10) {
      if (me.medianRespSec > teamMed * 1.3) {
        tips.push({ tag: 'speed', title: 'Reply a little faster', body: `Your typical first reply is ${this.fmtMin(me.medianRespSec)} vs ${this.fmtMin(teamMed)} for the team. Fast replies win more orders.`, href: null, action: null });
      } else if (me.medianRespSec <= teamMed * 0.8) {
        tips.push({ tag: 'win', title: 'You reply faster than the team', body: `Your typical first reply is ${this.fmtMin(me.medianRespSec)} (team ${this.fmtMin(teamMed)}).`, href: null, action: null });
      }
    }
    // My unconfirmed orders.
    const pending = await this.unconfirmed(companyId, userId);
    if (pending.count >= 3) {
      tips.push({ tag: 'confirm', title: `${pending.count} of your orders need confirming`, body: `${pending.count} orders you created over a day ago are not confirmed or booked yet. Confirming them is the quickest win.`, href: '/orders/fulfillment?lane=confirm', action: 'Open orders' });
    }
    return tips.slice(0, 4);
  }

  /** Open orders (14 days, >24 h old) with no confirmation and no parcel. */
  private async unconfirmed(companyId: number, userId: number | null): Promise<{ count: number }> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ c: bigint }>>(
      `SELECT COUNT(*) c
         FROM shopify_orders o
         ${userId ? `JOIN order_attributions oa ON oa.company_id = o.company_id AND oa.kind = 'created'
           AND oa.order_gid COLLATE utf8mb4_general_ci = o.shopify_order_gid COLLATE utf8mb4_general_ci AND oa.user_id = ?` : ''}
        WHERE o.company_id = ?
          AND o.cancelled_at IS NULL AND o.archived_at IS NULL
          AND o.manual_confirmed_at IS NULL
          AND o.shopify_created_at >= NOW() - INTERVAL 14 DAY
          AND o.shopify_created_at < NOW() - INTERVAL 1 DAY
          AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.company_id = o.company_id AND s.shopify_order_gid = o.shopify_order_gid)
          AND NOT EXISTS (SELECT 1 FROM shopify_order_messages m WHERE m.company_id = o.company_id AND m.shopify_order_gid = o.shopify_order_gid AND m.status IN ('confirmed','cancelled'))
          AND (o.financial_status IS NULL OR o.financial_status NOT IN ('paid','partially_paid'))`,
      ...(userId ? [userId, companyId] : [companyId]),
    );
    return { count: Number(rows[0]?.c ?? 0) };
  }

  private async targetPace(companyId: number, tz: string | null): Promise<CoachTip | null> {
    const today = localParts(new Date(), tz).dateStr;
    const month = today.slice(0, 7);
    const t = await this.prisma.salesTarget.findFirst({ where: { company_id: companyId, month, store_id: 0 } });
    if (!t) return null;
    const goal = Number(t.net_sales_target);
    if (!(goal > 0)) return null;
    const start = `${month}-01`;
    const owner: Viewer = { userId: 0, companyId, role: 'owner' };
    const team = await this.perf.team(owner, {
      from: this.perf.dayBounds(start, tz).from.toISOString(),
      to: new Date().toISOString(),
      board: 'sales',
    });
    // Team goal is store-wide net (Growth); agents' share is what they created.
    const net = team.totals.net ?? 0;
    const dayOfMonth = Number(today.slice(8, 10));
    const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const left = Math.max(1, daysInMonth - dayOfMonth + 1);
    const need = Math.max(0, goal - net) / left;
    const pace = net / Math.max(1, dayOfMonth - 1 || 1);
    return {
      tag: 'target',
      title: need <= pace ? 'Sales target is on track' : 'Sales target needs a push',
      body: `Agents' net sales so far ${Math.round(net).toLocaleString()} of ${Math.round(goal).toLocaleString()}. That needs about ${Math.round(need).toLocaleString()} a day for ${left} days; recent pace is ${Math.round(pace).toLocaleString()} a day.`,
      href: '/growth/forecast',
      action: 'Open target',
    };
  }

  /** Model rewrites wording only; any failure keeps the rules text. */
  private async phrase(companyId: number, tips: CoachTip[]): Promise<{ tips: CoachTip[]; source: 'ai' | 'rules' }> {
    if (!tips.length) return { tips, source: 'rules' };
    try {
      await this.metering.assertAllowed(companyId);
      const res = await this.llm.complete({
        tier: 'fast',
        task: 'performance',
        system: [{ text: COACH_SYSTEM }],
        userText: JSON.stringify(tips.map((t) => ({ title: t.title, body: t.body }))),
        maxTokens: 700,
        temperature: 0.2,
      });
      await this.metering.recordUsage(companyId, null, 'performance', res.provider, 'fast', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      const m = res.text.match(/\[[\s\S]*\]/);
      const arr = m ? (JSON.parse(m[0]) as Array<{ title?: string; body?: string }>) : null;
      if (!arr || arr.length !== tips.length) return { tips, source: 'rules' };
      return {
        tips: tips.map((t, i) => ({
          ...t,
          title: (arr[i]?.title ?? t.title).toString().slice(0, 90) || t.title,
          body: (arr[i]?.body ?? t.body).toString().slice(0, 400) || t.body,
        })),
        source: 'ai',
      };
    } catch (e) {
      if (!(e instanceof ForbiddenException)) this.log.debug(`coach AI fallback: ${(e as Error).message}`);
      return { tips, source: 'rules' };
    }
  }
}
