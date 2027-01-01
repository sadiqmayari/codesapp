import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { SocialPublishService } from '../../social-publish/social-publish.service';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import { StudioImageService } from '../../creative-studio/studio-image.service';
import { GlActionsService, type ActionRow, type Actor } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';
import { GlGenMeteringService } from './gl-gen-metering.service';
import { PlanBriefService } from '../../growth/targets/plan-brief.service';
import { nextSlot } from '../gl-time';
import { normAngle } from '../memory';

interface PostDraft {
  angle: string;
  caption: string;
  imageBrief?: string;
  useProductPhoto?: boolean;
}

type Media = { webPath: string; type: 'image' | 'video'; mime: string };

/** Content & social role: organic Facebook + Instagram posts through SocialPublishService. */
@Injectable()
export class GlSocialService implements OnModuleInit {
  private readonly logger = new Logger(GlSocialService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly social: SocialPublishService,
    private readonly shopify: ShopifyService,
    private readonly images: StudioImageService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
    private readonly gen: GlGenMeteringService,
    private readonly planBrief: PlanBriefService,
  ) {}

  onModuleInit() {
    this.actions.register(['post'], {
      execute: (a, actor) => this.publish(a, actor),
      undo: (a, actor) => this.unpublish(a, actor),
    });
  }

  /** Write one post for a product / angle and propose it. */
  async draft(companyId: number, brief: { variantId?: string; angle?: string; assetId?: number; note?: string }, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const accounts = (await this.social.accounts(companyId)).accounts;
    if (!accounts.length) return { status: 'skipped' as const, reason: 'No Facebook Page or Instagram connected' };
    const product = this.ctxSvc.product(ctx, brief.variantId) ?? ctx.facts.products.find((p) => (p.available ?? 1) > 0) ?? null;

    const d = await this.brain.json<PostDraft>({
      companyId,
      tier: 'smart',
      role: 'You are the social media writer of this brand. You write organic Facebook + Instagram posts that make people stop scrolling and message the brand.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        product ? `Write a post about: ${product.title} (variantId ${product.variantId}, live price ${product.price ?? 'unknown'}${product.available === 0 ? ', OUT OF STOCK — do not push buying' : ''}).` : 'Write a brand post (no specific product).',
        brief.angle ? `Angle to use: ${brief.angle}` : 'Pick a fresh angle (problem/solution, social proof from facts, behind the scenes, how to use, gift idea, seasonal).',
        brief.note ? `Note from the plan: ${brief.note}` : '',
        this.ctxSvc.avoidAngles(ctx, ['post', 'image', 'video']),
        `Write in: ${ctx.profile.brand.languages.join(' / ')}. 60–160 words, a strong first line, line breaks, max 6 hashtags, one clear call to action (message us on WhatsApp / tap the link).`,
        'Return {"angle": short angle name, "caption": text, "imageBrief": one-sentence photo idea without text in the picture, "useProductPhoto": boolean}',
      ]
        .filter(Boolean)
        .join('\n'),
    });
    if (!d?.caption) return { status: 'skipped' as const, reason: 'The writer returned nothing' };

    const platforms = [...new Set(accounts.map((a) => a.platform))] as Array<'facebook' | 'instagram'>;
    const { text, checks } = await this.ctxSvc.checkText(ctx, d.caption, { products: product ? [product] : [], platforms });

    const media = await this.mediaFor(companyId, ctx, product?.variantId ?? null, d, brief.assetId);
    if (!media.length && platforms.includes('instagram')) checks.problems.push('Instagram needs a picture or video — none could be made');
    checks.ok = checks.problems.length === 0;

    const taken = await this.takenSlots(companyId);
    const at = nextSlot(new Date(), ctx.profile.timezone, ctx.profile.settings.postTimes, taken, ctx.profile.settings.guardrails.maxPostsPerDay, 60, 21, (await this.planBrief.ahead(companyId, 21)).quiet);
    const targets = accounts.map((a) => ({ metaPageId: a.metaPageId, platform: a.platform }));
    return this.actions.propose({
      companyId,
      role: 'social',
      kind: 'post',
      title: `Post: ${normAngle(d.angle).replace(/-/g, ' ') || 'brand post'}${product ? ` · ${product.title}` : ''}`,
      target: product?.variantId ?? null,
      angle: d.angle,
      payload: { caption: text, media, targets, scheduledAt: at?.toISOString() ?? null, variantId: product?.variantId ?? null, angle: d.angle, imageBrief: d.imageBrief ?? null },
      checks,
      taskId,
    });
  }

  private async mediaFor(companyId: number, ctx: GlContext, variantId: string | null, d: PostDraft, assetId?: number): Promise<Media[]> {
    if (assetId) {
      const a = await this.prisma.glAsset.findFirst({ where: { id: assetId, company_id: companyId, status: 'done' } });
      const out = (a?.outputs as { files?: Array<{ webPath: string; aspect: string; type: 'image' | 'video' }> } | null)?.files ?? [];
      const f = out.find((x) => x.aspect === '4:5') ?? out.find((x) => x.aspect === '9:16') ?? out[0];
      if (f) return [{ webPath: f.webPath, type: f.type, mime: f.type === 'video' ? 'video/mp4' : 'image/jpeg' }];
    }
    try {
      if (variantId && d.useProductPhoto !== false) {
        const url = (await this.shopify.getVariantImages(companyId, [variantId])).get(variantId);
        if (url) {
          const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
          if (res.ok) {
            const img = await this.images.fitUpload(Buffer.from(await res.arrayBuffer()), '4:5', companyId);
            return [{ webPath: img.webPath, type: 'image', mime: 'image/jpeg' }];
          }
        }
      }
      if (this.images.aiAvailable() && d.imageBrief && (await this.gen.providerOn('openai'))) {
        await this.gen.assertBudget(companyId, 80_000, ctx.profile.settings.monthlyGenCapCents);
        const r = await this.images.ai(d.imageBrief, ['4:5'], 'gpt-image-2', {
          companyId,
          name: ctx.profile.brand.name,
          color: ctx.profile.brand.colors[0],
          logoWebPath: ctx.profile.brand.logoWebPath ?? undefined,
          style: ctx.profile.brand.visualStyle || undefined,
        });
        await this.gen.record(companyId, 'openai', 'image', r.images.length, r.costMicros);
        return r.images.map((i) => ({ webPath: i.webPath, type: 'image' as const, mime: 'image/jpeg' }));
      }
    } catch (e) {
      this.logger.warn(`gl post media co=${companyId}: ${(e as Error).message}`);
    }
    return [];
  }

  private async takenSlots(companyId: number): Promise<Date[]> {
    const rows = await this.prisma.glAction.findMany({
      where: { company_id: companyId, kind: 'post', status: { in: ['proposed', 'approved', 'running', 'done'] }, created_at: { gte: new Date(Date.now() - 21 * 86_400_000) } },
      select: { payload: true },
    });
    return rows
      .map((r) => (r.payload as { scheduledAt?: string | null } | null)?.scheduledAt)
      .filter((s): s is string => !!s)
      .map((s) => new Date(s))
      .filter((d) => d.getTime() > Date.now());
  }

  private async ownerId(companyId: number): Promise<number> {
    const u = await this.prisma.user.findFirst({ where: { company_id: companyId, role: 'owner' }, select: { id: true } });
    return u?.id ?? 0;
  }

  private async publish(a: ActionRow, actor: Actor) {
    const p = a.payload as { caption: string; media: Media[]; targets: Array<{ metaPageId: number; platform: 'facebook' | 'instagram' }>; scheduledAt?: string | null };
    // A slot that already passed while waiting for approval → publish now.
    const when = p.scheduledAt && new Date(p.scheduledAt).getTime() > Date.now() + 60_000 ? p.scheduledAt : null;
    const userId = actor.userId ?? (await this.ownerId(actor.companyId));
    const post = await this.social.create(actor.companyId, userId, { caption: p.caption, media: p.media, targets: p.targets as never, scheduledAt: when });
    return { links: { socialPostId: (post as { id: number }).id, scheduledAt: when } };
  }

  private async unpublish(a: ActionRow, actor: Actor) {
    const id = (a.links as { socialPostId?: number } | null)?.socialPostId;
    if (!id) return;
    await this.social.cancel(actor.companyId, actor.userId ?? (await this.ownerId(actor.companyId)), id);
  }
}
