import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../../common/services/mail.service';
import {
  canonContactPhone,
  isValidContactPhone,
  phoneVariants,
} from '../../common/utils/contact-phone';
import { escapeHtml } from '../../common/utils/escape-html';

export const LEAD_TAG = 'lead: codentra.pk';
const MAX_SKEW_SEC = 300;

export interface PublicLeadInput {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  company?: unknown;
  interest?: unknown;
  message?: unknown;
  page?: unknown;
}

/**
 * codentra.pk → CodesApp lead bridge. The PHP site POSTs every contact-form
 * lead server-to-server, signed with PUBLIC_LEADS_SECRET:
 *   X-Codentra-Timestamp: <unix seconds>
 *   X-Codentra-Signature: hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)
 * The lead becomes (or updates) a contact in Codentra's OWN workspace
 * (PUBLIC_LEADS_COMPANY_ID), tagged `lead: codentra.pk`, and sales is emailed.
 * Both env vars unset = 503 (feature off).
 */
@Injectable()
export class PublicLeadsService {
  private readonly logger = new Logger(PublicLeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  verify(rawBody: Buffer | undefined, timestamp: string | undefined, signature: string | undefined) {
    const secret = this.config.get<string>('PUBLIC_LEADS_SECRET');
    if (!secret) throw new ServiceUnavailableException('Lead intake is not configured');
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SEC) {
      throw new UnauthorizedException('Stale or missing timestamp');
    }
    if (!rawBody || !signature) throw new UnauthorizedException('Missing signature');
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(String(signature).replace(/^sha256=/, ''), 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Bad signature');
    }
  }

  async intake(input: PublicLeadInput) {
    const companyId = Number(this.config.get<string>('PUBLIC_LEADS_COMPANY_ID'));
    if (!Number.isInteger(companyId) || companyId <= 0) {
      throw new ServiceUnavailableException('Lead intake is not configured');
    }
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const name = str(input.name, 120) || 'Website lead';
    const email = str(input.email, 190).toLowerCase() || null;
    const phone = canonContactPhone(str(input.phone, 32));
    const interest = str(input.interest, 120);
    const message = str(input.message, 2000);
    const company = str(input.company, 160);
    const page = str(input.page, 300);
    if (!isValidContactPhone(phone) && !email) {
      throw new BadRequestException('A phone number or email is required');
    }

    const existing = isValidContactPhone(phone)
      ? await this.prisma.contact.findFirst({
          where: { company_id: companyId, phone: { in: phoneVariants(phone) }, deleted_at: null },
        })
      : email
        ? await this.prisma.contact.findFirst({
            where: { company_id: companyId, email, deleted_at: null },
          })
        : null;

    const fields = {
      lead_source: 'codentra.pk',
      ...(interest ? { lead_interest: interest } : {}),
      ...(company ? { lead_company: company } : {}),
      ...(message ? { lead_message: message } : {}),
      ...(page ? { lead_page: page } : {}),
      lead_at: new Date().toISOString(),
    };

    let contactId: number;
    if (existing) {
      const tags = Array.isArray(existing.tags) ? (existing.tags as unknown[]).map(String) : [];
      const custom =
        existing.custom_fields && typeof existing.custom_fields === 'object'
          ? (existing.custom_fields as Record<string, unknown>)
          : {};
      await this.prisma.contact.update({
        where: { id: existing.id },
        data: {
          tags: tags.some((t) => t.toLowerCase() === LEAD_TAG) ? tags : [...tags, LEAD_TAG],
          custom_fields: { ...custom, ...fields },
          ...(email && !existing.email ? { email } : {}),
        },
      });
      contactId = existing.id;
    } else {
      const created = await this.prisma.contact.create({
        data: {
          company_id: companyId,
          name,
          phone: isValidContactPhone(phone) ? phone : '',
          email,
          tags: [LEAD_TAG],
          custom_fields: fields,
        },
      });
      contactId = created.id;
    }

    const to = this.config.get<string>('PUBLIC_LEADS_NOTIFY_EMAIL') || this.config.get<string>('SUPER_ADMIN_EMAIL');
    if (to) {
      const appUrl = (this.config.get<string>('APP_URL') ?? '').replace(/\/$/, '');
      void this.mail.send(
        to,
        `New lead from codentra.pk — ${name}`,
        `<p><strong>${escapeHtml(name)}</strong>${company ? ` (${escapeHtml(company)})` : ''}</p>` +
          `<p>Phone: ${escapeHtml(phone || '—')} · Email: ${escapeHtml(email ?? '—')}</p>` +
          (interest ? `<p>Interested in: ${escapeHtml(interest)}</p>` : '') +
          (message ? `<p>${escapeHtml(message)}</p>` : '') +
          `<p><a href="${appUrl}/contacts/${contactId}">Open in CodesApp</a></p>`,
      );
    }
    this.logger.log(`lead from codentra.pk → contact ${contactId} (co ${companyId})`);
    return { ok: true, contactId, updated: !!existing };
  }
}
