import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { isReturned } from '../../common/utils/shipment-outcome';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { CommerceResolverService } from '../integrations/commerce/commerce-provider.resolver';
import type { CourierType } from '@prisma/client';
import { courierTrackingUrl } from '../couriers/couriers.constants';
import {
  AddVideoDto,
  CreateManualSubmissionDto,
  CreatePrCampaignDto,
  DecideSubmissionDto,
  SendPackageDto,
  SetOutcomeDto,
  UpdateInfluencerDto,
  UpdatePrCampaignDto,
  UpdateVideoDto,
} from './dto/pr.dto';
import { influencerKey, slugify } from './pr.util';
import { InfluencerSeed, upsertInfluencerRow } from './pr-influencer';
import { isoOfCanonPhone, parseCountries } from './pr-rules';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { canonContactPhone } from '../../common/utils/contact-phone';
import { Prisma } from '@prisma/client';
import { PR_CHAT_ROLES } from '../../common/auth/roles';
import { clampQuery } from '../../common/utils/search';
import { phoneSearchDigits } from '../../common/utils/contact-phone';

@Injectable()
export class PrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly feature: FeatureService,
    private readonly commerce: CommerceResolverService,
  ) {}

  async assertEnabled(companyId: number) {
    const on = await this.feature.prEnabled(companyId);
    if (!on) throw new ForbiddenException('PR module is not enabled');
  }

  // ─── Campaigns ──────────────────────────────────────────────────────────────
  async listCampaigns(companyId: number) {
    const [company, campaigns] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { public_slug: true },
      }),
      this.prisma.prCampaign.findMany({
        where: { company_id: companyId },
        orderBy: { created_at: 'desc' },
        include: { _count: { select: { submissions: true } } },
      }),
    ]);
    // Attach the tenant slug so the frontend can build the public subdomain URL.
    return campaigns.map((c) => ({
      ...c,
      company_public_slug: company?.public_slug ?? null,
    }));
  }

  /** Ensure a slug unique within the company (append -2, -3… on collision). */
  private async uniqueSlug(companyId: number, base: string, excludeId?: number) {
    let slug = slugify(base);
    for (let n = 1; n < 100; n++) {
      const candidate = n === 1 ? slug : `${slug}-${n}`;
      const clash = await this.prisma.prCampaign.findFirst({
        where: {
          company_id: companyId,
          slug: candidate,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    return `${slug}-${Date.now()}`;
  }

  async createCampaign(companyId: number, dto: CreatePrCampaignDto) {
    const slug = await this.uniqueSlug(companyId, dto.slug || dto.name);
    return this.prisma.prCampaign.create({
      data: {
        company_id: companyId,
        name: dto.name.trim(),
        slug,
        intro: dto.intro ?? null,
        terms: dto.terms ?? null,
        public_token: crypto.randomBytes(18).toString('base64url'),
        ...(await this.campaignRules(companyId, dto)),
      },
    });
  }

  /** Verified-applications settings from a create/update dto (only fields sent). */
  private async campaignRules(
    companyId: number,
    dto: {
      allowedCountries?: string[] | null;
      strictLocation?: boolean;
      minFollowers?: number | null;
      maxSubmissions?: number | null;
      closesAt?: string | null;
      assignUserId?: number | null;
    },
  ): Promise<Record<string, unknown>> {
    const data: Record<string, unknown> = {};
    if (dto.allowedCountries !== undefined) {
      const list = parseCountries(dto.allowedCountries ?? []);
      data.allowed_countries = list.length ? list : Prisma.DbNull;
    }
    if (dto.strictLocation !== undefined) data.strict_location = dto.strictLocation;
    if (dto.minFollowers !== undefined) data.min_followers = dto.minFollowers || null;
    if (dto.maxSubmissions !== undefined) data.max_submissions = dto.maxSubmissions || null;
    if (dto.closesAt !== undefined) {
      const d = dto.closesAt ? new Date(dto.closesAt) : null;
      if (d && Number.isNaN(d.getTime())) throw new BadRequestException('Closing date is not valid');
      data.closes_at = d;
    }
    if (dto.assignUserId !== undefined) {
      if (dto.assignUserId) {
        const u = await this.prisma.user.findFirst({
          where: {
            id: dto.assignUserId,
            company_id: companyId,
            status: 'active',
            role: { in: ['owner', 'admin', 'agent', ...PR_CHAT_ROLES] as never },
          },
          select: { id: true },
        });
        if (!u) throw new BadRequestException('Pick an active PR team member');
      }
      data.assign_user_id = dto.assignUserId || null;
    }
    return data;
  }

  /** PR staff a verified creator's chat can be handed to (campaign editor). */
  listPrTeam(companyId: number) {
    return this.prisma.user.findMany({
      where: {
        company_id: companyId,
        status: 'active',
        role: { in: ['owner', 'admin', ...PR_CHAT_ROLES] as never },
      },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  async getCampaign(companyId: number, id: number) {
    const c = await this.prisma.prCampaign.findFirst({
      where: { id, company_id: companyId },
    });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  async updateCampaign(companyId: number, id: number, dto: UpdatePrCampaignDto) {
    await this.getCampaign(companyId, id);
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.intro !== undefined) data.intro = dto.intro;
    if (dto.terms !== undefined) data.terms = dto.terms;
    if (dto.active !== undefined) data.active = dto.active;
    Object.assign(data, await this.campaignRules(companyId, dto));
    // Only churn the slug when explicitly provided (keep URLs stable on rename).
    if (dto.slug !== undefined) {
      data.slug = await this.uniqueSlug(companyId, dto.slug, id);
    }
    return this.prisma.prCampaign.update({ where: { id }, data });
  }

  async deleteCampaign(companyId: number, id: number) {
    await this.getCampaign(companyId, id);
    await this.prisma.$transaction([
      // Videos first: pr_videos → pr_submissions is RESTRICT (delete used to 500).
      this.prisma.prVideo.deleteMany({ where: { company_id: companyId, submission: { campaign_id: id } } }),
      this.prisma.prSubmission.deleteMany({ where: { campaign_id: id } }),
      this.prisma.prCampaign.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  // ─── Submissions ──────────────────────────────────────────────────────────────
  /**
   * Submissions, newest first, paged + searchable. Unverified rows (still
   * waiting for the WhatsApp code) are hidden unless asked for.
   */
  async listSubmissions(
    companyId: number,
    filter: { campaignId?: number; status?: string; q?: string; flag?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 30));
    const q = clampQuery(filter.q);
    const handle = q.replace(/^@+/, '');
    const pd = phoneSearchDigits(q);
    const where: Prisma.PrSubmissionWhereInput = {
      company_id: companyId,
      ...(filter.campaignId ? { campaign_id: filter.campaignId } : {}),
      ...(filter.status && filter.status !== 'all'
        ? { status: filter.status }
        : { status: { not: 'unverified' } }),
      ...(filter.flag === 'verified'
        ? { verified_at: { not: null } }
        : filter.flag === 'flagged'
          ? { NOT: [{ flags: { equals: Prisma.DbNull } }, { flags: { equals: [] } }] }
          : filter.flag
            ? { flags: { array_contains: filter.flag } }
            : {}),
      ...(q
        ? {
            OR: [
              { influencer_name: { contains: q } },
              { instagram: { contains: handle || q } },
              { tiktok: { contains: handle || q } },
              { email: { contains: q } },
              { city: { contains: q } },
              { phone: { contains: q } },
              ...(pd ? [{ phone: { contains: pd } }, { verified_phone: { contains: pd } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.prSubmission.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          campaign: { select: { id: true, name: true } },
          videos: { orderBy: { created_at: 'asc' } },
          influencer: { select: { id: true, status: true, packages_count: true } },
        },
      }),
      this.prisma.prSubmission.count({ where }),
    ]);
    return { rows, total, page, limit };
  }

  /**
   * Verified creators' WhatsApp chats. PR staff see only the chats assigned to
   * them; owners/admins see every PR chat.
   */
  async listChats(companyId: number, viewer: { userId: number; role: string }) {
    const subs = await this.prisma.prSubmission.findMany({
      where: { company_id: companyId, conversation_id: { not: null } },
      orderBy: { verified_at: 'desc' },
      take: 300,
      select: {
        id: true,
        influencer_name: true,
        instagram: true,
        status: true,
        conversation_id: true,
        verified_phone: true,
        campaign: { select: { id: true, name: true } },
      },
    });
    const ids = [...new Set(subs.map((s) => s.conversation_id as number))];
    if (!ids.length) return [];
    const privileged = viewer.role === 'owner' || viewer.role === 'admin';
    const convos = await this.prisma.conversation.findMany({
      where: {
        id: { in: ids },
        company_id: companyId,
        deleted_at: null,
        ...(privileged ? {} : { assigned_user_id: viewer.userId }),
      },
      select: {
        id: true,
        last_message: true,
        last_message_at: true,
        unread_count: true,
        window_expires_at: true,
        assigned_user: { select: { id: true, name: true } },
      },
    });
    const byId = new Map(convos.map((c) => [c.id, c]));
    const seen = new Set<number>();
    const out: Array<Record<string, unknown>> = [];
    for (const s of subs) {
      const c = byId.get(s.conversation_id as number);
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({
        conversationId: c.id,
        submissionId: s.id,
        influencerName: s.influencer_name,
        instagram: s.instagram,
        phone: s.verified_phone,
        status: s.status,
        campaign: s.campaign,
        lastMessage: c.last_message,
        lastMessageAt: c.last_message_at,
        unread: c.unread_count,
        windowOpen: !!c.window_expires_at && c.window_expires_at.getTime() > Date.now(),
        assignedTo: c.assigned_user,
      });
    }
    return out.sort(
      (a, b) =>
        new Date((b.lastMessageAt as Date | null) ?? 0).getTime() -
        new Date((a.lastMessageAt as Date | null) ?? 0).getTime(),
    );
  }

  async getSubmission(companyId: number, id: number) {
    const s = await this.prisma.prSubmission.findFirst({
      where: { id, company_id: companyId },
      include: {
        campaign: { select: { id: true, name: true } },
        videos: { orderBy: { created_at: 'asc' } },
      },
    });
    if (!s) throw new NotFoundException('Submission not found');
    return s;
  }

  /**
   * Every PR package that has shipped (`status='sent'` + a commerce order),
   * hydrated with its live courier shipment status so the PR Orders tab can
   * show delivery tracking. Reuses the local order mirror + shipment join (the
   * same shape `ShopifyService.listContactOrders` builds for the inbox) so the
   * existing `OrderTrackingModal` / tracking helpers work unchanged — no new
   * courier logic. Hydration is done inline with prisma (not by importing
   * ShopifyService) to avoid a cross-module import cycle.
   */
  async listPrOrders(companyId: number) {
    const subs = await this.prisma.prSubmission.findMany({
      where: {
        company_id: companyId,
        status: 'sent',
        shopify_order_gid: { not: null },
      },
      orderBy: { decided_at: 'desc' },
      include: {
        campaign: { select: { id: true, name: true } },
        videos: { select: { id: true } },
      },
    });

    const gids = subs
      .map((s) => s.shopify_order_gid)
      .filter((g): g is string => !!g);

    const [mirror, ships] = await Promise.all([
      gids.length
        ? this.prisma.shopifyOrder.findMany({
            where: { company_id: companyId, shopify_order_gid: { in: gids } },
            select: {
              shopify_order_gid: true,
              order_name: true,
              financial_status: true,
              fulfillment_status: true,
              total_price: true,
              total_outstanding: true,
              currency: true,
              shopify_created_at: true,
              line_items_summary: true,
              cancelled_at: true,
              archived_at: true,
            },
          })
        : Promise.resolve([]),
      gids.length
        ? this.prisma.shipment.findMany({
            where: { company_id: companyId, shopify_order_gid: { in: gids } },
            select: {
              id: true,
              shopify_order_gid: true,
              status: true,
              received_at: true,
              courier_type: true,
              courier_tracking_number: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const orderByGid = new Map(mirror.map((o) => [o.shopify_order_gid, o]));
    const shipByGid = new Map(ships.map((s) => [s.shopify_order_gid, s]));

    return subs.map((s) => {
      const gid = s.shopify_order_gid as string;
      const o = orderByGid.get(gid) ?? null;
      const ship = shipByGid.get(gid) ?? null;
      const trackingUrl =
        ship?.courier_type && ship?.courier_tracking_number
          ? courierTrackingUrl(
              ship.courier_type as CourierType,
              ship.courier_tracking_number,
            ) ?? null
          : null;
      const videosCount = Number((s.form_data as any)?.videosCount);
      return {
        // ── PR context ──
        submissionId: s.id,
        influencerId: s.influencer_id,
        influencerName: s.influencer_name,
        campaign: s.campaign ? { id: s.campaign.id, name: s.campaign.name } : null,
        videosDelivered: s.videos.length,
        videosPromised: Number.isFinite(videosCount) ? videosCount : null,
        sentAt: s.decided_at,
        // ── ContactOrder shape (for OrderTrackingModal + tracking helpers) ──
        orderGid: gid,
        orderName: o?.order_name ?? s.order_name ?? null,
        financialStatus: o?.financial_status ?? null,
        fulfillmentStatus: o?.fulfillment_status ?? null,
        shipmentId: ship?.id ?? null,
        shipmentStatus: ship?.status ?? null,
        // Physically received / courier-returned (status may read 'cancelled').
        returned: isReturned(ship),
        courierType: ship?.courier_type ?? null,
        trackingNumber: ship?.courier_tracking_number ?? null,
        trackingUrl,
        total: o?.total_price == null ? null : Number(o.total_price),
        outstanding: o?.total_outstanding == null ? null : Number(o.total_outstanding),
        currency: o?.currency ?? null,
        createdAt: o?.shopify_created_at ?? null,
        itemsSummary: o?.line_items_summary ?? null,
        cancelled: o?.cancelled_at != null,
        archived: o?.archived_at != null,
      };
    });
  }

  async decide(
    companyId: number,
    id: number,
    dto: DecideSubmissionDto,
    userId: number,
  ) {
    const s = await this.getSubmission(companyId, id);
    if (s.status === 'sent') {
      throw new BadRequestException('A package was already sent for this submission');
    }
    return this.prisma.prSubmission.update({
      where: { id },
      data: {
        status: dto.decision,
        decided_by_user_id: userId,
        decided_at: new Date(),
      },
    });
  }

  /**
   * Manually add an influencer who reached the brand outside the public form
   * (DM, WhatsApp, event, referral). Creates a PRE-APPROVED submission under a
   * campaign plus the linked CRM profile (deduped), so the manager can then
   * ship via the existing send-package flow.
   */
  async createManualSubmission(
    companyId: number,
    dto: CreateManualSubmissionDto,
    userId: number,
  ) {
    const campaign = await this.getCampaign(companyId, dto.campaignId);

    const name = dto.influencerName.trim();
    const seed: InfluencerSeed = {
      influencer_name: name,
      phone: dto.phone?.trim() || null,
      email: dto.email?.trim() || null,
      instagram: dto.instagram?.trim() || null,
      tiktok: dto.tiktok?.trim() || null,
      city: dto.city?.trim() || null,
      address: dto.address?.trim() || null,
      follower_count: dto.followerCount ?? null,
    };

    if (!influencerKey(seed)) {
      throw new BadRequestException(
        'Add a phone, Instagram, or email so the influencer can be tracked',
      );
    }

    const influencerId = await this.upsertInfluencer(companyId, seed);

    // Fill niche/notes onto the profile without clobbering manual edits.
    if (influencerId && (dto.niche || dto.notes)) {
      const profile = await this.prisma.prInfluencer.findUnique({
        where: { id: influencerId },
        select: { niche: true, notes: true },
      });
      const patch: Record<string, unknown> = {};
      if (dto.niche?.trim() && !profile?.niche) patch.niche = dto.niche.trim();
      if (dto.notes?.trim() && !profile?.notes) patch.notes = dto.notes.trim();
      if (Object.keys(patch).length) {
        await this.prisma.prInfluencer.update({
          where: { id: influencerId },
          data: patch,
        });
      }
    }

    return this.prisma.prSubmission.create({
      data: {
        company_id: companyId,
        campaign_id: dto.campaignId,
        influencer_id: influencerId,
        influencer_name: name,
        phone: seed.phone,
        email: seed.email,
        city: seed.city,
        address: seed.address,
        instagram: seed.instagram,
        tiktok: seed.tiktok,
        follower_count: seed.follower_count,
        product_wishlist: null,
        form_data: { manual: true, addedBy: userId, niche: dto.niche?.trim() || null },
        status: 'approved',
        decided_by_user_id: userId,
        decided_at: new Date(),
      },
      include: { campaign: { select: { id: true, name: true } } },
    });
  }

  // ─── Influencer CRM ─────────────────────────────────────────────────────────

  /**
   * Create-or-link an influencer profile from a submission/send seed, deduped
   * by phone→Instagram→email. Fills blank profile fields from the seed but
   * never overwrites manually-edited values. Returns the profile id (or null
   * when the seed has no usable identity key).
   */
  async upsertInfluencer(
    companyId: number,
    seed: InfluencerSeed,
    opts: { bumpPackage?: boolean } = {},
  ): Promise<number | null> {
    return upsertInfluencerRow(this.prisma, companyId, seed, {
      ...opts,
      iso: await this.tenantIso(companyId),
    });
  }

  /** The tenant's ISO-2 country (from companies.default_country_code). */
  async tenantIso(companyId: number): Promise<string> {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { default_country_code: true },
    });
    return countryIsoOf(c?.default_country_code);
  }

  listInfluencers(
    companyId: number,
    filter: { status?: string; q?: string },
  ) {
    const q = clampQuery(filter.q);
    // "@handle" matches the stored handle/URL; phone matches in any format
    // (0300… / +92300… / 92300…); TikTok is searched too.
    const handle = q.replace(/^@+/, '');
    const pd = phoneSearchDigits(q);
    return this.prisma.prInfluencer.findMany({
      where: {
        company_id: companyId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q } },
                { instagram: { contains: handle || q } },
                { tiktok: { contains: handle || q } },
                { phone: { contains: q } },
                ...(pd && pd !== q ? [{ phone: { contains: pd } }] : []),
                { email: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: [{ last_package_at: 'desc' }, { created_at: 'desc' }],
    });
  }

  async getInfluencer(companyId: number, id: number) {
    const profile = await this.prisma.prInfluencer.findFirst({
      where: { id, company_id: companyId },
    });
    if (!profile) throw new NotFoundException('Influencer not found');
    const submissions = await this.prisma.prSubmission.findMany({
      where: { company_id: companyId, influencer_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        campaign: { select: { id: true, name: true } },
        videos: { orderBy: { created_at: 'asc' } },
      },
    });
    return { profile, submissions };
  }

  async updateInfluencer(companyId: number, id: number, dto: UpdateInfluencerDto) {
    const profile = await this.prisma.prInfluencer.findFirst({
      where: { id, company_id: companyId },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Influencer not found');
    const data: Record<string, unknown> = {};
    for (const k of [
      'name', 'phone', 'email', 'city', 'address', 'instagram',
      'tiktok', 'other_social', 'follower_count', 'niche', 'status', 'notes',
    ] as const) {
      if (dto[k] !== undefined) data[k] = dto[k];
    }
    if (dto.tags !== undefined) data.tags = dto.tags;
    return this.prisma.prInfluencer.update({ where: { id }, data });
  }

  async setOutcome(companyId: number, submissionId: number, dto: SetOutcomeDto) {
    await this.getSubmission(companyId, submissionId);
    return this.prisma.prSubmission.update({
      where: { id: submissionId },
      data: {
        outcome: dto.outcome,
        post_url: dto.postUrl ?? null,
        posted_at: dto.outcome === 'posted' ? new Date() : null,
      },
    });
  }

  // ─── Influencer videos (one submission → many videos) ─────────────────────────

  /**
   * Derive the submission-level `outcome`/`posted_at` from its videos so the
   * existing badge keeps working. ≥1 video ⇒ 'posted' (posted_at = earliest
   * video); 0 videos ⇒ keep a manual 'no_show', else fall back to 'pending'.
   */
  private async recomputeOutcome(submissionId: number) {
    const videos = await this.prisma.prVideo.findMany({
      where: { submission_id: submissionId },
      orderBy: { posted_at: 'asc' },
      select: { posted_at: true },
    });
    if (videos.length > 0) {
      await this.prisma.prSubmission.update({
        where: { id: submissionId },
        data: {
          outcome: 'posted',
          posted_at: videos[0].posted_at ?? new Date(),
        },
      });
      return;
    }
    const current = await this.prisma.prSubmission.findUnique({
      where: { id: submissionId },
      select: { outcome: true },
    });
    await this.prisma.prSubmission.update({
      where: { id: submissionId },
      data: {
        outcome: current?.outcome === 'no_show' ? 'no_show' : 'pending',
        posted_at: null,
      },
    });
  }

  async addVideo(companyId: number, submissionId: number, dto: AddVideoDto) {
    const submission = await this.getSubmission(companyId, submissionId);
    const video = await this.prisma.prVideo.create({
      data: {
        company_id: companyId,
        submission_id: submissionId,
        influencer_id: submission.influencer_id,
        url: dto.url.trim(),
        platform: dto.platform ?? null,
        status: dto.status ?? 'posted',
        notes: dto.notes?.trim() || null,
        posted_at: (dto.status ?? 'posted') === 'rejected' ? null : new Date(),
      },
    });
    await this.recomputeOutcome(submissionId);
    return video;
  }

  async updateVideo(companyId: number, videoId: number, dto: UpdateVideoDto) {
    const existing = await this.prisma.prVideo.findFirst({
      where: { id: videoId, company_id: companyId },
    });
    if (!existing) throw new NotFoundException('Video not found');
    const data: Record<string, unknown> = {};
    if (dto.url !== undefined) data.url = dto.url.trim();
    if (dto.platform !== undefined) data.platform = dto.platform;
    if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;
    if (dto.status !== undefined) {
      data.status = dto.status;
      // Posted/approved keep a posted_at; a rejected clip clears it.
      if (dto.status === 'rejected') data.posted_at = null;
      else if (!existing.posted_at) data.posted_at = new Date();
    }
    const video = await this.prisma.prVideo.update({
      where: { id: videoId },
      data,
    });
    await this.recomputeOutcome(existing.submission_id);
    return video;
  }

  async deleteVideo(companyId: number, videoId: number) {
    const existing = await this.prisma.prVideo.findFirst({
      where: { id: videoId, company_id: companyId },
      select: { id: true, submission_id: true },
    });
    if (!existing) throw new NotFoundException('Video not found');
    await this.prisma.prVideo.delete({ where: { id: videoId } });
    await this.recomputeOutcome(existing.submission_id);
    return { ok: true };
  }

  /**
   * Send a PR package = a 0-amount commerce order (100% order discount, marked
   * paid) tagged "PR" + the campaign name, shipped to the influencer. Reuses
   * the existing commerce createOrder path (Shopify / Woo).
   */
  async sendPackage(
    companyId: number,
    id: number,
    dto: SendPackageDto,
    userId: number,
  ) {
    const s = await this.getSubmission(companyId, id);
    if (s.status === 'sent' && s.shopify_order_gid) {
      throw new BadRequestException('A package was already sent for this submission');
    }

    // Ship to the creator's country: picked in the modal, else the country of
    // their (verified) WhatsApp number, else the tenant's own country.
    const iso = await this.tenantIso(companyId);
    const shipPhone = s.verified_phone || canonContactPhone(s.phone, iso) || s.phone;
    const countryCode =
      dto.countryCode || s.phone_country || (shipPhone ? isoOfCanonPhone(shipPhone) : null) || iso;

    const provider = await this.commerce.forStore(companyId, dto.storeId);
    const order = await provider.createOrder(
      companyId,
      {
        lineItems: dto.lineItems.map((li) => ({
          variantId: li.variantId,
          quantity: li.quantity,
        })),
        customerName: s.influencer_name,
        phone: shipPhone ? `+${String(shipPhone).replace(/\D/g, '')}` : undefined,
        email: s.email ?? undefined,
        address1: s.address ?? undefined,
        city: s.city ?? undefined,
        countryCode,
        prepaid: true, // a 0-total COD order is odd → mark it paid
        orderDiscount: { type: 'percentage', value: 100 },
        tags: ['PR', s.campaign.name].filter(Boolean),
        note: `PR package — ${s.campaign.name}`,
        source: 'inbox',
        storeId: dto.storeId,
      },
      userId,
    );

    // Ensure a linked influencer profile + bump its package rollups.
    const influencerId =
      s.influencer_id ??
      (await this.upsertInfluencer(companyId, s, { bumpPackage: true }));
    if (s.influencer_id) {
      // Already linked → just bump the rollup.
      await this.prisma.prInfluencer
        .update({
          where: { id: s.influencer_id },
          data: { packages_count: { increment: 1 }, last_package_at: new Date() },
        })
        .catch(() => undefined);
    }

    const updated = await this.prisma.prSubmission.update({
      where: { id },
      data: {
        status: 'sent',
        shopify_order_gid: order.orderId,
        order_name: order.orderName,
        decided_by_user_id: userId,
        decided_at: new Date(),
        outcome: 'pending',
        ...(influencerId && !s.influencer_id ? { influencer_id: influencerId } : {}),
      },
    });
    return { submission: updated, order };
  }
}
