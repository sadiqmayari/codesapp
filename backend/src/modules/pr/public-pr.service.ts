import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import { SipTrunkAuthService } from '../../common/services/sip-trunk-auth.service';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { phoneVariants } from '../../common/utils/contact-phone';
import { DIAL_CODES } from '../../common/utils/phone';
import { PublicPrSubmitDto } from './dto/public-pr.dto';
import { influencerKeys } from './pr-influencer';
import {
  LIVE_STATUSES,
  MIN_FILL_MS,
  PrFlag,
  VERIFY_TTL_MS,
  campaignCountries,
  checkLocation,
  checkPhone,
  closedReason,
  instagramHandle,
  mergeFlags,
  newVerifyCode,
} from './pr-rules';

type ResolvedCampaign = {
  id: number;
  company_id: number;
  name: string;
  intro: string | null;
  terms: string | null;
  allowed_countries: Prisma.JsonValue | null;
  strict_location: boolean;
  min_followers: number | null;
  max_submissions: number | null;
  closes_at: Date | null;
  company: { company_name: string; logo_url: string | null; default_country_code: string | null };
};

/** Who is submitting: real IP + Cloudflare country (null when not via Cloudflare). */
export type SubmitContext = { ip: string; ipCountry: string | null };

const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = (iso: string) => {
  try {
    return COUNTRY_NAMES.of(iso) ?? iso;
  } catch {
    return iso;
  }
};

/**
 * Public (no-auth) influencer form. A submit no longer lands in the PR list
 * directly: it is stored `unverified` with a code the creator must send from
 * their own WhatsApp to the brand's number (PrVerifyService, inbox module).
 * Country, location, duplicate and closing rules live in pr-rules.ts.
 */
@Injectable()
export class PublicPrService {
  private readonly logger = new Logger(PublicPrService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly sip: SipTrunkAuthService,
  ) {}

  private campaignSelect = {
    id: true,
    company_id: true,
    name: true,
    intro: true,
    terms: true,
    allowed_countries: true,
    strict_location: true,
    min_followers: true,
    max_submissions: true,
    closes_at: true,
  } as const;

  private async resolveByToken(token: string): Promise<ResolvedCampaign> {
    const campaign = await this.prisma.prCampaign.findFirst({
      where: { public_token: token, active: true },
      select: {
        ...this.campaignSelect,
        company: { select: { company_name: true, logo_url: true, default_country_code: true } },
      },
    });
    if (!campaign) throw new NotFoundException('Not found');
    return campaign as ResolvedCampaign;
  }

  private async resolveBySlugs(tenantSlug: string, campaignSlug: string): Promise<ResolvedCampaign> {
    const company = await this.prisma.company.findUnique({
      where: { public_slug: tenantSlug.toLowerCase() },
      select: { id: true, company_name: true, logo_url: true, default_country_code: true },
    });
    if (!company) throw new NotFoundException('Not found');
    const campaign = await this.prisma.prCampaign.findFirst({
      where: { company_id: company.id, slug: campaignSlug.toLowerCase(), active: true },
      select: this.campaignSelect,
    });
    if (!campaign) throw new NotFoundException('Not found');
    return {
      ...campaign,
      company: {
        company_name: company.company_name,
        logo_url: company.logo_url,
        default_country_code: company.default_country_code,
      },
    } as ResolvedCampaign;
  }

  private tenantIso(c: ResolvedCampaign) {
    return countryIsoOf(c.company.default_country_code);
  }

  private verifiedCount(campaignId: number) {
    return this.prisma.prSubmission.count({
      where: { campaign_id: campaignId, verified_at: { not: null } },
    });
  }

  private async form(c: ResolvedCampaign) {
    const allowed = campaignCountries(c.allowed_countries, this.tenantIso(c));
    const closed = closedReason(c, c.max_submissions ? await this.verifiedCount(c.id) : 0);
    return {
      campaignName: c.name,
      intro: c.intro,
      terms: c.terms,
      companyName: c.company.company_name,
      logoUrl: c.company.logo_url,
      allowedCountries: allowed.map((iso) => ({ iso, name: countryName(iso), dial: DIAL_CODES[iso] ?? null })),
      closed,
    };
  }

  async getForm(token: string) {
    return this.form(await this.resolveByToken(token));
  }

  async getFormBySlugs(tenantSlug: string, campaignSlug: string) {
    return this.form(await this.resolveBySlugs(tenantSlug, campaignSlug));
  }

  /** The brand's WhatsApp number (digits) the code is sent to; cached 1 h. */
  private async businessNumber(companyId: number): Promise<string | null> {
    const key = `pr:wa-number:${companyId}`;
    const hit = this.cache.get<string>(key);
    if (hit !== undefined) return hit || null;
    let digits = '';
    try {
      const primary = await this.prisma.whatsAppNumber.findFirst({
        where: { company_id: companyId, status: 'active', display_phone_number: { not: null } },
        orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
        select: { display_phone_number: true },
      });
      digits = (primary?.display_phone_number ?? '').replace(/\D/g, '');
      if (!digits) {
        const n = await this.sip.resolveNumber(companyId);
        digits = (n.display ?? '').replace(/\D/g, '');
      }
    } catch (e) {
      this.logger.warn(`PR form: no WhatsApp number for company ${companyId}: ${(e as Error).message}`);
    }
    this.cache.set(key, digits, 3600);
    return digits || null;
  }

  private composeAddress(a: PublicPrSubmitDto['address']): string {
    return [a.name, a.number, a.house, a.street, a.landmark, a.city]
      .map((p) => (p || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  private async record(campaign: ResolvedCampaign, dto: PublicPrSubmitDto, ctx: SubmitContext) {
    // Bots: a filled hidden field or a form "filled" in a few seconds. Answer
    // like a success so they don't adapt; nothing is stored.
    const elapsed = dto.startedAt ? Date.now() - dto.startedAt : null;
    if ((dto.website && dto.website.trim()) || (elapsed !== null && elapsed >= 0 && elapsed < MIN_FILL_MS)) {
      this.logger.log(`PR form: dropped bot-like submit (campaign ${campaign.id}, ip ${ctx.ip})`);
      return { ok: true, verify: null };
    }

    const closed = closedReason(campaign, campaign.max_submissions ? await this.verifiedCount(campaign.id) : 0);
    if (closed) throw new BadRequestException(closed);

    if (!dto.adsConsent || !dto.termsConsent) {
      throw new BadRequestException('You must accept the ads-access and terms to submit.');
    }

    const tenantIso = this.tenantIso(campaign);
    const allowed = campaignCountries(campaign.allowed_countries, tenantIso);
    const names = allowed.map(countryName).join(', ');

    // Local numbers are read with the country picked on the form.
    const pickIso = dto.phoneCountry && allowed.includes(dto.phoneCountry.toUpperCase())
      ? dto.phoneCountry.toUpperCase()
      : allowed[0] ?? tenantIso;
    const phone = checkPhone(dto.phone, pickIso, allowed);
    if (!phone.ok) {
      throw new BadRequestException(
        phone.reason === 'invalid'
          ? 'Please enter a valid WhatsApp number.'
          : `This campaign is only open to WhatsApp numbers from ${names}.`,
      );
    }

    const loc = checkLocation(ctx.ipCountry, allowed, campaign.strict_location);
    if (loc.block) throw new ForbiddenException(`This campaign is only open to creators in ${names}.`);

    const ig = instagramHandle(dto.instagram);
    if (!ig) throw new BadRequestException('Please paste your Instagram profile link (instagram.com/yourname).');

    // Already applied (and not declined) to this campaign → no second row.
    const variants = phoneVariants(phone.canon, tenantIso);
    const live = await this.prisma.prSubmission.findFirst({
      where: {
        campaign_id: campaign.id,
        status: { in: [...LIVE_STATUSES] },
        OR: [
          { verified_phone: phone.canon },
          { phone: { in: variants } },
          { instagram: { contains: ig } },
        ],
      },
      select: { id: true, instagram: true, verified_phone: true, phone: true },
    });
    if (live && (live.verified_phone === phone.canon || variants.includes(live.phone ?? '') || instagramHandle(live.instagram) === ig)) {
      throw new ConflictException('You have already applied to this campaign. We will contact you on WhatsApp.');
    }

    const waNumber = await this.businessNumber(campaign.company_id);
    const verifyPayload = (code: string) => ({
      code,
      waNumber,
      waLink: waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(`My PR code: ${code}`)}` : null,
      expiresInHours: VERIFY_TTL_MS / 3600_000,
    });

    // Same person submitting again before sending the code → give back the
    // same code (newest data wins) instead of a second waiting row.
    const pending = await this.prisma.prSubmission.findFirst({
      where: {
        campaign_id: campaign.id,
        status: 'unverified',
        phone: phone.canon,
        created_at: { gt: new Date(Date.now() - VERIFY_TTL_MS) },
      },
      select: { id: true, verify_code: true },
    });

    // Review flags known now (blacklist / no-show / low followers).
    const keys = influencerKeys({ phone: phone.canon, instagram: ig, email: dto.email }, tenantIso);
    const known = keys.length
      ? await this.prisma.prInfluencer.findFirst({
          where: { company_id: campaign.company_id, dedup_key: { in: keys } },
          select: { id: true, status: true },
        })
      : null;
    const noShow = known
      ? await this.prisma.prSubmission.count({ where: { influencer_id: known.id, outcome: 'no_show' } })
      : 0;
    const followerCount = dto.followerCount ?? parseFollowers(dto.followersText);
    const flags: PrFlag[] = mergeFlags([
      loc.flag,
      known?.status === 'blacklisted' ? 'blacklisted' : null,
      noShow > 0 ? 'repeat_no_show' : null,
      campaign.min_followers && (followerCount ?? 0) < campaign.min_followers ? 'low_followers' : null,
    ]);

    const address = this.composeAddress(dto.address);
    const data = {
      influencer_name: dto.influencerName.trim(),
      phone: phone.canon,
      phone_country: phone.country,
      email: dto.email.trim().toLowerCase(),
      city: dto.address.city.trim(),
      address: address || null,
      instagram: `https://instagram.com/${ig}`,
      tiktok: dto.tiktok?.trim() || null,
      follower_count: followerCount,
      product_wishlist: dto.productPreference?.trim() || null,
      ip: ctx.ip.slice(0, 45) || null,
      ip_country: ctx.ipCountry && /^[A-Z]{2}$/.test(ctx.ipCountry) ? ctx.ipCountry : null,
      flags: flags as unknown as Prisma.InputJsonValue,
      form_data: {
        category: dto.category,
        videoTypes: dto.videoTypes,
        about: dto.about,
        whyCollaborate: dto.whyCollaborate,
        contentPlan: dto.contentPlan,
        videosCount: dto.videosCount,
        productPreference: dto.productPreference ?? null,
        followersText: dto.followersText,
        typedPhone: dto.phone,
        address: { ...dto.address },
        adsConsent: true,
        termsConsent: true,
      } as unknown as Prisma.InputJsonValue,
    };

    if (pending?.verify_code) {
      await this.prisma.prSubmission.update({ where: { id: pending.id }, data });
      return { ok: true, verify: verifyPayload(pending.verify_code) };
    }

    for (let attempt = 0; attempt < 4; attempt++) {
      const code = newVerifyCode();
      try {
        await this.prisma.prSubmission.create({
          data: {
            ...data,
            company_id: campaign.company_id,
            campaign_id: campaign.id,
            status: 'unverified',
            verify_code: code,
          },
        });
        return { ok: true, verify: verifyPayload(code) };
      } catch (e) {
        if ((e as { code?: string })?.code !== 'P2002') throw e; // code clash → new code
      }
    }
    throw new BadRequestException('Please try again.');
  }

  async submit(token: string, dto: PublicPrSubmitDto, ctx: SubmitContext) {
    return this.record(await this.resolveByToken(token), dto, ctx);
  }

  async submitBySlugs(tenantSlug: string, campaignSlug: string, dto: PublicPrSubmitDto, ctx: SubmitContext) {
    return this.record(await this.resolveBySlugs(tenantSlug, campaignSlug), dto, ctx);
  }
}

/** "25K" → 25000, "1.2M" → 1200000, "3,500" → 3500; null when unparseable. */
export function parseFollowers(text?: string): number | null {
  if (!text) return null;
  const m = text.trim().replace(/,/g, '').match(/^([\d.]+)\s*([kKmM]?)/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const mult = m[2].toLowerCase() === 'm' ? 1e6 : m[2].toLowerCase() === 'k' ? 1e3 : 1;
  return Math.round(n * mult);
}
