import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { recentAngles, type GlKind, type HistoryItem } from '../memory';
import { checkBanned, checkCompetitorMentions, checkPercents, checkPostText, checkPrices, checkPromises, mergeChecks, type CheckResult } from '../marketing-rules';
import { GlProfileService, type GlProfileView } from './gl-profile.service';
import { GlFactsService, factLines, type FactProduct, type GlFacts } from './gl-facts.service';
import { GlActionsService } from './gl-actions.service';
import { GlBrainService } from './gl-brain.service';

export interface GlContext {
  profile: GlProfileView;
  facts: GlFacts;
  factText: string;
  lessons: string[];
  history: HistoryItem[];
  competitorNames: string[];
}

/**
 * Everything a role needs before it writes: brand + settings, this week's
 * facts, lessons, what was done before (memory) and competitor names.
 * Also owns the shared "check a customer-facing text" step.
 */
@Injectable()
export class GlContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: GlProfileService,
    private readonly factsSvc: GlFactsService,
    private readonly actions: GlActionsService,
    private readonly brain: GlBrainService,
  ) {}

  async load(companyId: number, freshFacts = false): Promise<GlContext> {
    const profile = await this.profiles.get(companyId);
    const [facts, lessons, history, comps] = await Promise.all([
      this.factsSvc.get(companyId, profile.timezone, freshFacts),
      this.actions.lessons(companyId),
      this.actions.history(companyId),
      this.prisma.glCompetitor.findMany({ where: { company_id: companyId }, select: { name: true } }),
    ]);
    return { profile, facts, factText: factLines(facts), lessons, history, competitorNames: comps.map((c) => c.name) };
  }

  avoidAngles(ctx: GlContext, kinds: GlKind[]): string {
    const a = recentAngles(ctx.history, kinds);
    return a.length ? `Angles already used recently — do NOT repeat these:\n${a.map((x) => `- ${x.replace(/-/g, ' ')}`).join('\n')}` : '';
  }

  product(ctx: GlContext, variantId: unknown): FactProduct | null {
    return typeof variantId === 'string' ? ctx.facts.products.find((p) => p.variantId === variantId) ?? null : null;
  }

  /** Code checks for any customer-facing text, then the critic. One rewrite allowed. */
  async checkText(
    ctx: GlContext,
    text: string,
    opts: { products?: FactProduct[]; platforms?: Array<'facebook' | 'instagram'> } = {},
  ): Promise<{ text: string; checks: CheckResult }> {
    const run = (t: string): CheckResult => {
      const prices = (opts.products ?? []).map((p) => p.price).filter((p): p is number => p != null);
      return mergeChecks(
        checkPrices(t, prices, ctx.profile.settings.guardrails.maxDiscountPct),
        checkPercents(t, ctx.profile.settings.guardrails.maxDiscountPct),
        checkBanned(t, ctx.profile.brand.bannedWords),
        checkPromises(t, { chargesDelivery: ctx.facts.store.chargesDelivery, offersCod: ctx.facts.store.offersCod }),
        checkCompetitorMentions(t, ctx.competitorNames),
        opts.platforms?.length ? checkPostText(t, opts.platforms) : { ok: true, problems: [] },
      );
    };
    let cur = text;
    let code = run(cur);
    const critic = await this.brain.critic(ctx.profile.companyId, ctx.profile.brand, ctx.lessons, ctx.factText, cur);
    if ((!code.ok || !critic.ok) && critic.fixed) {
      const again = run(critic.fixed);
      if (again.ok) {
        const second = await this.brain.critic(ctx.profile.companyId, ctx.profile.brand, ctx.lessons, ctx.factText, critic.fixed);
        if (second.ok) return { text: critic.fixed, checks: { ok: true, problems: [] } };
        cur = critic.fixed;
        code = { ok: false, problems: second.problems };
        return { text: cur, checks: code };
      }
      return { text: critic.fixed, checks: again };
    }
    return { text: cur, checks: mergeChecks(code, { ok: critic.ok, problems: critic.problems }) };
  }
}
