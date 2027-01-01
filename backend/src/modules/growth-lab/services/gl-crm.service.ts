import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { BroadcastsService } from '../../broadcasts/broadcasts.service';
import { templateNeeds } from '../../inbox/template-components';
import { checkBroadcast, mergeChecks } from '../marketing-rules';
import { PlanBriefService } from '../../growth/targets/plan-brief.service';
import { nextSlot } from '../gl-time';
import { GlActionsService, type ActionRow } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';

interface BroadcastDraft {
  templateId: number;
  variables: Record<string, string>;
  angle: string;
  name: string;
}

const DAY = 86_400_000;

/** CRM role: WhatsApp broadcasts to customer groups with a frequency cap. */
@Injectable()
export class GlCrmService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly broadcasts: BroadcastsService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
    private readonly planBrief: PlanBriefService,
  ) {}

  onModuleInit() {
    this.actions.register(['broadcast'], {
      execute: async (a, actor) => {
        const p = a.payload as { templateId: number; segmentId: number; variables: Record<string, string>; name: string; runAt?: string | null };
        const b = (await this.broadcasts.create(actor.companyId, { name: p.name, templateId: p.templateId, segmentId: p.segmentId, variables: p.variables })) as { id: number };
        const runAt = p.runAt && new Date(p.runAt).getTime() > Date.now() + 60_000 ? p.runAt : new Date(Date.now() + 5 * 60_000).toISOString();
        await this.broadcasts.schedule(actor.companyId, b.id, { runAt });
        return { links: { broadcastId: b.id, runAt } };
      },
      undo: async (a: ActionRow, actor) => {
        const id = (a.links as { broadcastId?: number } | null)?.broadcastId;
        if (id) await this.broadcasts.cancel(actor.companyId, id);
      },
    });
  }

  async draft(companyId: number, brief: { segmentId?: number; angle?: string; variantId?: string; note?: string }, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const templates = await this.prisma.template.findMany({
      where: { company_id: companyId, status: 'approved', category: 'marketing', deleted_at: null },
      select: { id: true, name: true, content: true },
      take: 30,
    });
    if (!templates.length) return { status: 'skipped' as const, reason: 'No approved WhatsApp marketing template' };
    const segment = ctx.facts.segments.find((s) => s.id === brief.segmentId) ?? ctx.facts.segments[0];
    if (!segment) return { status: 'skipped' as const, reason: 'No customer group with people in it' };
    const product = this.ctxSvc.product(ctx, brief.variantId);

    const usable = templates
      .map((t) => {
        const body = ((t.content as { components?: Array<{ type?: string; text?: string }> })?.components ?? []).find((c) => String(c.type).toUpperCase() === 'BODY')?.text ?? '';
        const needs = templateNeeds(t.content);
        return { id: t.id, name: t.name, body, needs };
      })
      // Media headers need a file the team can't pick safely yet.
      .filter((t) => !t.needs.headerFormat || t.needs.headerFormat === 'TEXT');
    if (!usable.length) return { status: 'skipped' as const, reason: 'Approved templates all need a media header' };

    const d = await this.brain.json<BroadcastDraft>({
      companyId,
      tier: 'smart',
      role: 'You are the CRM manager of this brand. You pick the best approved WhatsApp template for a customer group and fill its blanks.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        `Customer group: ${segment.name} (${segment.count} people, id ${segment.id}).`,
        product ? `Product to feature: ${product.title}, live price ${product.price ?? 'unknown'}.` : '',
        brief.angle ? `Angle: ${brief.angle}` : '',
        brief.note ? `Plan note: ${brief.note}` : '',
        this.ctxSvc.avoidAngles(ctx, ['broadcast']),
        'Approved templates (id | name | body with {{n}} blanks):',
        ...usable.map((t) => `- ${t.id} | ${t.name} | ${t.body.replace(/\s+/g, ' ').slice(0, 400)}`),
        'Fill EVERY {{n}} blank of the chosen template. A value may be {{contact.name}} for the customer name. Keep each value short.',
        'Return {"templateId": number, "variables": {"1": "...", "2": "..."}, "angle": short angle, "name": internal broadcast name}',
      ]
        .filter(Boolean)
        .join('\n'),
    });
    const tpl = usable.find((t) => t.id === Number(d?.templateId));
    if (!tpl) return { status: 'skipped' as const, reason: 'The writer picked no valid template' };
    const variables: Record<string, string> = {};
    for (let i = 1; i <= tpl.needs.bodyCount; i++) variables[String(i)] = String(d.variables?.[String(i)] ?? '').slice(0, 200);
    const rendered = tpl.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_m, n: string) => (variables[n] === '{{contact.name}}' ? 'Ali' : variables[n] ?? ''));

    const { text, checks: textChecks } = await this.ctxSvc.checkText(ctx, rendered, { products: product ? [product] : [] });
    void text; // Template wording is fixed by Meta; only the blanks are ours, so we never swap in the critic's rewrite.

    const gapDays = ctx.profile.settings.guardrails.broadcastGapDays;
    const last = await this.prisma.broadcast.findFirst({
      where: { company_id: companyId, status: { in: ['scheduled', 'sending', 'completed'] } },
      orderBy: { created_at: 'desc' },
      select: { created_at: true, scheduled_at: true },
    });
    const lastAt = last ? (last.scheduled_at ?? last.created_at) : null;
    const audience = await this.broadcasts.previewAudience(companyId, { segmentId: segment.id });
    const checks = mergeChecks(
      textChecks,
      checkBroadcast({
        templateStatus: 'approved',
        sendable: audience.count,
        // Any marketing broadcast inside the gap counts as "recently messaged" for the whole group.
        recentlyMessaged: lastAt && Date.now() - lastAt.getTime() < gapDays * DAY ? audience.count : 0,
      }),
      { ok: !Object.values(variables).some((v) => !v.trim()), problems: Object.values(variables).some((v) => !v.trim()) ? ['A template blank is empty'] : [] },
    );
    const before = await this.prisma.glAction.count({ where: { company_id: companyId, kind: 'broadcast', status: 'done', fingerprint: { startsWith: `broadcast|${segment.id}|` } } });
    const runAt = nextSlot(new Date(), ctx.profile.timezone, ['11:00', '19:30'], [], 1, 120, 21, (await this.planBrief.ahead(companyId, 21)).quiet);
    return this.actions.propose({
      companyId,
      role: 'crm',
      kind: 'broadcast',
      title: `WhatsApp to ${segment.name} (${audience.count}) · ${tpl.name}`,
      target: segment.id,
      angle: d.angle,
      payload: { templateId: tpl.id, templateName: tpl.name, segmentId: segment.id, segmentName: segment.name, audience: audience.count, variables, preview: rendered, name: (d.name || `Growth Lab · ${segment.name}`).slice(0, 200), runAt: runAt?.toISOString() ?? null },
      checks,
      risk: { firstToSegment: before === 0 },
      taskId,
    });
  }
}
