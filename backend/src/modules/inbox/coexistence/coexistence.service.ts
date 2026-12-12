import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import * as path from 'path';
import { PrismaService } from '../../../prisma/prisma.service';
import { MEDIA_RETENTION_MS, generateImageThumbnail } from '../../../common/utils/media-path';
import { canonContactPhone, phoneVariants } from '../../../common/utils/contact-phone';
import { UsageMeteringService } from '../../usage-metering/usage-metering.service';
import { InboxGateway } from '../inbox.gateway';
import { MetaClientService } from '../meta-client.service';
import { CoexistEvent, CoexistMessage, historyStatus } from './coexist-parse';

const STORAGE_ROOT = path.join(process.cwd(), '..', 'storage', 'media');
const MEDIA_MAX = 16 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * WhatsApp Coexistence: the business keeps using the WhatsApp Business app on
 * its phone while CodesApp uses the same number through the Cloud API.
 *
 *  - echoes  (sent from the phone)  → stored as OUTBOUND bubbles, live in the inbox
 *  - history (past 180 days)        → stored silently: no unread, no bots, no alerts
 *  - contact sync                   → fills in names of contacts we already have
 *
 * Never runs bots / AI / webhooks for these (nothing here is a new customer
 * message), and never throws for one bad item.
 */
@Injectable()
export class CoexistenceService {
  private readonly logger = new Logger(CoexistenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly metaClient: MetaClientService,
    private readonly metering: UsageMeteringService,
    @Inject(forwardRef(() => InboxGateway))
    private readonly gateway: InboxGateway,
  ) {}

  async handle(companyId: number, numberId: number | null, ev: CoexistEvent): Promise<void> {
    if (ev.field === 'smb_app_state_sync') {
      await this.syncContacts(companyId, ev);
      return;
    }
    if (ev.field === 'history') {
      if (ev.declined) this.logger.log(`coexist: company ${companyId} declined history sharing`);
      if (ev.progress != null) await this.noteHistoryProgress(companyId, ev.progress, ev.declined);
    }
    const live = ev.field === 'smb_message_echoes';
    const touched = new Set<number>();
    for (const m of ev.messages) {
      try {
        const convoId = await this.store(companyId, numberId, m, ev.names.get(m.customer) ?? null, live);
        if (convoId) touched.add(convoId);
      } catch (err) {
        this.logger.warn(`coexist: ${ev.field} ${m.id} (company ${companyId}) failed: ${(err as Error).message}`);
      }
    }
    // History lands silently; one refresh ping so open inbox lists pick it up.
    if (!live && touched.size) {
      this.gateway.emitToCompany(companyId, 'conversations.changed', { reason: 'history_sync', count: touched.size });
    }
  }

  /** Insert one echo / history message. Returns the conversation id when a new row was stored. */
  private async store(
    companyId: number,
    numberId: number | null,
    m: CoexistMessage,
    name: string | null,
    live: boolean,
  ): Promise<number | null> {
    const dup = await this.prisma.message.findFirst({
      where: { company_id: companyId, meta_message_id: m.id },
      select: { id: true },
    });
    if (dup) return null;

    const contact = await this.contactFor(companyId, m.customer, name);
    let convo = await this.prisma.conversation.findFirst({
      where: { company_id: companyId, contact_id: contact.id, channel: 'whatsapp', deleted_at: null },
      orderBy: { id: 'desc' },
    });
    if (!convo) {
      convo = await this.prisma.conversation.create({
        data: {
          company_id: companyId,
          contact_id: contact.id,
          // A chat that only exists in history is not waiting on anyone.
          status: live ? 'open' : 'resolved',
          unread_count: 0,
          last_whatsapp_number_id: numberId ?? undefined,
        },
      });
    }

    const at = new Date(Math.min(m.at, Date.now()));
    let mediaUrl: string | null = null;
    let metaMediaUrl: string | null = null;
    let mediaExpiresAt: Date | null = null;
    // Media ids only exist for the last 14 days of history; echoes always have one.
    if (m.mediaId) {
      try {
        const d = await this.metaClient.downloadMedia(companyId, m.mediaId, STORAGE_ROOT, MEDIA_MAX, numberId);
        mediaUrl = `/storage/media/${path.relative(STORAGE_ROOT, d.path).split(path.sep).join('/')}`;
        mediaExpiresAt = new Date(Date.now() + MEDIA_RETENTION_MS);
        void generateImageThumbnail(d.path);
      } catch {
        metaMediaUrl = `id:${m.mediaId}`;
      }
    }

    let message;
    try {
      message = await this.prisma.message.create({
        data: {
          conversation_id: convo.id,
          company_id: companyId,
          message_type: m.kind,
          direction: m.direction,
          content: m.text ?? (m.kind === 'text' ? '(empty message)' : null),
          media_url: mediaUrl,
          meta_media_url: metaMediaUrl,
          media_expires_at: mediaExpiresAt,
          status: m.direction === 'inbound' ? (m.status === 'read' ? 'read' : 'delivered') : historyStatus(m.status),
          read_at: m.direction === 'inbound' && !live ? at : undefined,
          meta_message_id: m.id,
          whatsapp_number_id: numberId ?? undefined,
          timestamp: at,
        },
      });
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') return null; // parallel duplicate
      throw e;
    }

    // Preview + list order only move forward; an old history line never
    // replaces a newer preview. A recent inbound history line (last 24 h)
    // still opens the reply window.
    const newer = !convo.last_message_at || at.getTime() >= convo.last_message_at.getTime();
    const windowAt = new Date(at.getTime() + DAY_MS);
    const openWindow =
      m.direction === 'inbound' &&
      windowAt.getTime() > Date.now() &&
      (!convo.window_expires_at || windowAt.getTime() > convo.window_expires_at.getTime());
    convo = await this.prisma.conversation.update({
      where: { id: convo.id },
      data: {
        ...(newer
          ? { last_message: (m.text ?? `[${m.kind}]`).slice(0, 500), last_message_at: at }
          : {}),
        ...(openWindow ? { window_expires_at: windowAt } : {}),
      },
    });
    if (newer) {
      await this.prisma.contact
        .update({ where: { id: contact.id }, data: { last_message_at: at } })
        .catch(() => undefined);
    }

    if (live) {
      await this.metering.incrementMessages(companyId).catch(() => undefined);
      // Same event as an agent send, so the open thread + list update live.
      this.gateway.emitToConversationScoped(companyId, convo.assigned_user_id ?? null, 'message.sent', {
        message: { ...message, sent_from_phone: true },
      });
    }
    return convo.id;
  }

  private async contactFor(companyId: number, wa: string, name: string | null) {
    const variants = phoneVariants(wa);
    const existing = await this.prisma.contact.findFirst({
      where: { company_id: companyId, phone: { in: variants }, deleted_at: null },
      orderBy: [{ last_message_at: 'desc' }, { id: 'asc' }],
    });
    if (existing) return existing;
    const deleted = await this.prisma.contact.findFirst({
      where: { company_id: companyId, phone: { in: variants }, deleted_at: { not: null } },
      orderBy: { last_message_at: 'desc' },
    });
    if (deleted) {
      return this.prisma.contact.update({ where: { id: deleted.id }, data: { deleted_at: null } });
    }
    const created = await this.prisma.contact.create({
      data: { company_id: companyId, name: name ?? wa, phone: canonContactPhone(wa) || wa },
    });
    await this.metering.incrementContacts(companyId).catch(() => undefined);
    return created;
  }

  /**
   * Phone contact list → names only. A contact we already have whose name is
   * still just its number gets the phone's name; we never create a contact
   * for every entry in the phone book (that would eat the plan's contact cap).
   */
  private async syncContacts(companyId: number, ev: CoexistEvent): Promise<void> {
    let named = 0;
    for (const c of ev.contacts) {
      if (c.action !== 'add' || !c.name) continue;
      try {
        const row = await this.prisma.contact.findFirst({
          where: { company_id: companyId, phone: { in: phoneVariants(c.phone) }, deleted_at: null },
          select: { id: true, name: true, phone: true },
        });
        if (!row) continue;
        const bare = (row.name ?? '').replace(/\D/g, '');
        const nameIsNumber = !row.name || (bare.length >= 7 && bare === row.phone.replace(/\D/g, ''));
        if (!nameIsNumber) continue;
        await this.prisma.contact.update({ where: { id: row.id }, data: { name: c.name.slice(0, 191) } });
        named++;
      } catch {
        /* one bad row never stops the rest */
      }
    }
    if (named) this.gateway.emitToCompany(companyId, 'contact.updated', { bulk: true, change: 'coexist_names' });
  }

  private async noteHistoryProgress(companyId: number, progress: number, declined: boolean) {
    try {
      const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { meta_connect: true } });
      const mc = (c?.meta_connect ?? {}) as Record<string, unknown>;
      const wa = (mc.whatsapp ?? {}) as Record<string, unknown>;
      const prev = Number(wa.historyProgress ?? -1);
      if (!declined && progress <= prev) return;
      await this.prisma.company.update({
        where: { id: companyId },
        data: {
          meta_connect: {
            ...mc,
            whatsapp: {
              ...wa,
              historyProgress: declined ? prev : progress,
              historyDeclined: declined || wa.historyDeclined === true,
              historyAt: new Date().toISOString(),
            },
          } as object,
        },
      });
    } catch {
      /* status only */
    }
  }
}
