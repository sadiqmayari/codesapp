import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { GlGenMeteringService } from '../growth-lab/services/gl-gen-metering.service';
import { ScrapeCreatorsSocial, parseBusinessDiscovery, socialStats, type SocialProfile } from './providers/social';

/**
 * Competitor social pages. Instagram: free Business Discovery through the
 * tenant's own connected Instagram business account first; otherwise (and for
 * TikTok / Facebook) the paid data API, metered like Growth Lab generation.
 */
@Injectable()
export class CiSocialService {
  private readonly logger = new Logger(CiSocialService.name);
  readonly paid: ScrapeCreatorsSocial;
  private readonly graphVersion: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly enc: EncryptionService,
    private readonly gen: GlGenMeteringService,
  ) {
    this.paid = new ScrapeCreatorsSocial(config.get<string>('AD_LIBRARY_API_KEY'));
    this.graphVersion = config.get<string>('META_GRAPH_VERSION') ?? 'v19.0';
  }

  /** Free path: Graph Business Discovery with the tenant's own IG business account. */
  private async igFree(companyId: number, handle: string): Promise<SocialProfile | null> {
    const page = await this.prisma.metaPage.findFirst({
      where: { company_id: companyId, status: 'active', ig_user_id: { not: null } },
      orderBy: { id: 'asc' },
    });
    if (!page?.ig_user_id) return null;
    let token: string;
    try {
      token = this.enc.decrypt(page.page_token_encrypted);
    } catch {
      return null;
    }
    const fields = `business_discovery.username(${handle}){name,followers_count,media_count,media.limit(12){timestamp,like_count,comments_count,permalink,caption}}`;
    try {
      const r = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${page.ig_user_id}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(20_000) },
      );
      if (!r.ok) return null;
      return parseBusinessDiscovery(handle, await r.json());
    } catch {
      return null;
    }
  }

  private async paidCall<T>(companyId: number, capCents: number, kind: string, fn: () => Promise<T>): Promise<T> {
    await this.gen.assertBudget(companyId, this.paid.microsPerCall, capCents);
    const out = await fn();
    await this.gen.record(companyId, 'adlibrary', kind, 1, this.paid.microsPerCall);
    return out;
  }

  async refresh(companyId: number, competitorId: number, capCents = 0): Promise<{ ok: boolean; error: string | null }> {
    const c = await this.prisma.glCompetitor.findFirst({ where: { id: competitorId, company_id: companyId } });
    if (!c) return { ok: false, error: 'not found' };
    const paidOn = this.paid.available() && (await this.gen.providerOn('adlibrary'));
    const errors: string[] = [];
    const out: Record<string, unknown> = {};
    const put = (p: SocialProfile) => {
      const st = socialStats(p);
      const best = [...p.recent].sort((a, b) => (b.likes ?? 0) + (b.comments ?? 0) - ((a.likes ?? 0) + (a.comments ?? 0))).slice(0, 3);
      out[p.platform] = { ...st, name: p.name, likesTotal: p.likesTotal, source: p.source, best };
    };
    if (c.ig_handle) {
      try {
        const free = await this.igFree(companyId, c.ig_handle);
        if (free) put(free);
        else if (paidOn) put(await this.paidCall(companyId, capCents, 'social_ig', () => this.paid.instagram(c.ig_handle!)));
      } catch (e) {
        errors.push(`Instagram: ${(e as Error).message}`);
      }
    }
    if (c.tiktok_handle && paidOn) {
      try {
        put(await this.paidCall(companyId, capCents, 'social_tt', () => this.paid.tiktok(c.tiktok_handle!)));
      } catch (e) {
        errors.push(`TikTok: ${(e as Error).message}`);
      }
    }
    if (c.fb_page && paidOn && !/^\d{5,}$/.test(c.fb_page)) {
      try {
        put(await this.paidCall(companyId, capCents, 'social_fb', () => this.paid.facebook(c.fb_page!)));
      } catch (e) {
        errors.push(`Facebook: ${(e as Error).message}`);
      }
    }
    if (Object.keys(out).length) {
      const day = new Date().toISOString().slice(0, 10);
      await this.prisma.ciDaily.upsert({
        where: { company_id_competitor_id_day: { company_id: companyId, competitor_id: c.id, day } },
        create: { company_id: companyId, competitor_id: c.id, day, social: out as Prisma.InputJsonValue },
        update: { social: out as Prisma.InputJsonValue },
      });
    }
    await this.prisma.glCompetitor.update({
      where: { id: c.id },
      data: { ci_social_at: new Date(), ...(errors.length ? { ci_error: errors.join(' · ').slice(0, 500) } : {}) },
    });
    if (errors.length) this.logger.warn(`ci social co=${companyId} comp=${c.id}: ${errors.join(' · ')}`);
    return { ok: !errors.length, error: errors.join(' · ') || null };
  }
}
