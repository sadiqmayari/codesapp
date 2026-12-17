import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PR_CHAT_ROLES } from '../../common/auth/roles';
import { canonContactPhone } from '../../common/utils/contact-phone';
import { countryIsoOf } from '../../common/utils/registry-phone';
import { upsertInfluencerRow } from '../pr/pr-influencer';
import {
  LIVE_STATUSES,
  PrFlag,
  VERIFY_TTL_MS,
  campaignCountries,
  isoOfCanonPhone,
  mergeFlags,
  parseVerifyCode,
  sameDialCountry,
} from '../pr/pr-rules';
import { InboxService } from './inbox.service';
import { InboxGateway } from './inbox.gateway';
import { SendMessageType } from './dto/send-message.dto';

const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

/**
 * WhatsApp proof for the public PR form. The creator sends the code shown after
 * submitting ("My PR code: PR-7K3Q9") from their own number; the sender IS the
 * verified WhatsApp number. Called by MetaWebhookService for every inbound text
 * BEFORE the bots/AI; returns true when the message was a PR code (then no bot
 * or AI answers it). Never throws.
 */
@Injectable()
export class PrVerifyService {
  private readonly logger = new Logger(PrVerifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => InboxService))
    private readonly inbox: InboxService,
    @Inject(forwardRef(() => InboxGateway))
    private readonly gateway: InboxGateway,
  ) {}

  async onInbound(
    companyId: number,
    conversationId: number,
    fromWaId: string,
    text: string | null,
  ): Promise<boolean> {
    const code = parseVerifyCode(text);
    if (!code) return false;
    try {
      return await this.verify(companyId, conversationId, fromWaId, code);
    } catch (e) {
      this.logger.warn(`PR verify failed (company ${companyId}, ${code}): ${(e as Error).message}`);
      return false;
    }
  }

  private async reply(companyId: number, conversationId: number, text: string) {
    try {
      await this.inbox.sendMessage(companyId, conversationId, { type: SendMessageType.text, content: text });
    } catch (e) {
      this.logger.warn(`PR verify reply failed (convo ${conversationId}): ${(e as Error).message}`);
    }
  }

  private async verify(companyId: number, conversationId: number, fromWaId: string, code: string) {
    const sub = await this.prisma.prSubmission.findFirst({
      where: { company_id: companyId, verify_code: code },
      include: {
        campaign: {
          select: { id: true, name: true, allowed_countries: true, assign_user_id: true },
        },
        company: { select: { default_country_code: true } },
      },
    });
    if (!sub) return false; // not one of ours → normal chat

    if (sub.status !== 'unverified') {
      // Sent twice: link the chat if needed, stay quiet.
      if (!sub.conversation_id) {
        await this.prisma.prSubmission.update({ where: { id: sub.id }, data: { conversation_id: conversationId } });
      }
      return true;
    }

    const first = sub.influencer_name.split(/\s+/)[0] || 'there';
    if (Date.now() - sub.created_at.getTime() > VERIFY_TTL_MS) {
      await this.reply(
        companyId,
        conversationId,
        `Hi ${first}, this code has expired. Please fill the form again to get a new code.`,
      );
      return true;
    }

    const tenantIso = countryIsoOf(sub.company.default_country_code);
    const sender = canonContactPhone(fromWaId, tenantIso) || fromWaId.replace(/\D/g, '');
    const senderCountry = isoOfCanonPhone(sender);
    const allowed = campaignCountries(sub.campaign.allowed_countries, tenantIso);
    if (allowed.length && !(senderCountry && allowed.some((c) => sameDialCountry(c, senderCountry)))) {
      const names = allowed.map((c) => COUNTRY_NAMES.of(c) ?? c).join(', ');
      await this.reply(
        companyId,
        conversationId,
        `Sorry ${first}, "${sub.campaign.name}" is only open to creators in ${names}.`,
      );
      await this.prisma.prSubmission.update({
        where: { id: sub.id },
        data: { conversation_id: conversationId, verified_phone: sender, phone_country: senderCountry },
      });
      return true;
    }

    // One live application per WhatsApp number per campaign.
    const dup = await this.prisma.prSubmission.findFirst({
      where: {
        campaign_id: sub.campaign_id,
        id: { not: sub.id },
        verified_phone: sender,
        status: { in: [...LIVE_STATUSES] },
      },
      select: { id: true },
    });
    if (dup) {
      await this.prisma.prSubmission.delete({ where: { id: sub.id } }).catch(() => undefined);
      await this.reply(
        companyId,
        conversationId,
        `Hi ${first}, you have already applied to "${sub.campaign.name}". Our team will contact you here.`,
      );
      return true;
    }

    const influencerId = await upsertInfluencerRow(
      this.prisma,
      companyId,
      {
        influencer_name: sub.influencer_name,
        phone: sender,
        email: sub.email,
        city: sub.city,
        address: sub.address,
        instagram: sub.instagram,
        tiktok: sub.tiktok,
        follower_count: sub.follower_count,
      },
      { iso: tenantIso },
    );
    const profile = influencerId
      ? await this.prisma.prInfluencer.findUnique({ where: { id: influencerId }, select: { status: true } })
      : null;
    const blacklisted = profile?.status === 'blacklisted';

    const flags = mergeFlags(
      (Array.isArray(sub.flags) ? sub.flags : []) as PrFlag[],
      [sender !== sub.phone ? 'phone_changed' : null, blacklisted ? 'blacklisted' : null],
    );

    const convo = await this.prisma.conversation.findFirst({
      where: { id: conversationId, company_id: companyId },
      select: { assigned_user_id: true },
    });

    await this.prisma.prSubmission.update({
      where: { id: sub.id },
      data: {
        // A blacklisted creator is told "received" but never reaches the list.
        status: blacklisted ? 'declined' : 'new',
        verified_at: new Date(),
        verified_phone: sender,
        phone_country: senderCountry,
        conversation_id: conversationId,
        influencer_id: influencerId,
        flags: flags as unknown as Prisma.InputJsonValue,
      },
    });

    if (!blacklisted) {
      // PR chat: no AI auto-reply, labelled, handed to the PR team (only when
      // nobody owns the chat yet — an existing customer stays with their agent).
      await this.prisma.conversation
        .update({ where: { id: conversationId }, data: { ai_autoreply: false } })
        .catch(() => undefined);
      await this.inbox.addLabel(companyId, conversationId, 'PR').catch(() => undefined);
      if (convo && convo.assigned_user_id == null) {
        const assignee = await this.pickAssignee(companyId, sub.campaign.assign_user_id);
        if (assignee) {
          await this.inbox.assign(companyId, conversationId, assignee).catch((e) =>
            this.logger.warn(`PR chat assign failed (convo ${conversationId}): ${(e as Error).message}`),
          );
        }
      }
    }

    await this.reply(
      companyId,
      conversationId,
      `Thanks ${first}! We got your application for "${sub.campaign.name}". Our team will reply here soon.`,
    );

    try {
      this.gateway.emitToCompany(companyId, 'pr.updated', { submissionId: sub.id, verified: true });
    } catch {
      /* socket down */
    }
    return true;
  }

  /** Campaign's PR person if still active, else the PR teammate with the fewest open chats. */
  private async pickAssignee(companyId: number, preferred: number | null): Promise<number | null> {
    const roles = [...PR_CHAT_ROLES] as never;
    if (preferred) {
      const u = await this.prisma.user.findFirst({
        where: { id: preferred, company_id: companyId, status: 'active' },
        select: { id: true },
      });
      if (u) return u.id;
    }
    const team = await this.prisma.user.findMany({
      where: { company_id: companyId, status: 'active', role: { in: roles } },
      select: { id: true },
    });
    if (!team.length) return null;
    const loads = await this.prisma.conversation.groupBy({
      by: ['assigned_user_id'],
      where: {
        company_id: companyId,
        deleted_at: null,
        status: { not: 'resolved' },
        assigned_user_id: { in: team.map((t) => t.id) },
      },
      _count: { _all: true },
    });
    const load = new Map(loads.map((l) => [l.assigned_user_id, l._count._all]));
    return team.sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.id - b.id)[0].id;
  }
}
