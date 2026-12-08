import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Access } from '../auth/access';
import {
  AGENCY_SESSION_REMOVED_PERMS,
  commissionAmount,
  earnsCommission,
} from '../../modules/agencies/agency-math';

interface SessionEntry { at: number; ok: boolean; name: string | null }
const TTL_MS = 60_000;

/**
 * Agency partners — the hooks other modules call without importing the
 * agencies module (BillingModule → here, JwtStrategy → here). @Global via
 * CommonModule. Never throws.
 */
@Injectable()
export class AgencyHooksService {
  private readonly logger = new Logger(AgencyHooksService.name);
  private sessions = new Map<string, SessionEntry>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Record the agency commission for a paid invoice (idempotent — unique on
   * invoice_id). Only when the client has an active agency, the invoice is
   * > 0 and was paid after the client was linked.
   */
  async recordForInvoice(invoiceId: number): Promise<void> {
    try {
      const inv = await this.prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: {
          id: true, company_id: true, amount: true, status: true, paid_at: true,
          invoice_number: true, plan_snapshot: true,
          company: {
            select: {
              agency_id: true, agency_linked_at: true,
              agency: { select: { id: true, status: true, commission_pct: true } },
              subscription: { select: { currency: true } },
            },
          },
        },
      });
      const agency = inv?.company?.agency;
      if (!inv || !agency || agency.status !== 'active') return;
      const amount = Number(inv.amount);
      if (!earnsCommission({ status: inv.status, amount, paidAt: inv.paid_at, linkedAt: inv.company.agency_linked_at })) return;
      const pct = Number(agency.commission_pct);
      const value = commissionAmount(amount, pct);
      if (value <= 0) return;
      const snap = (inv.plan_snapshot ?? {}) as { currency?: string };
      const currency = String(snap.currency || inv.company.subscription?.currency || 'PKR').toUpperCase().slice(0, 8);
      await this.prisma.agencyCommission.create({
        data: {
          agency_id: agency.id,
          company_id: inv.company_id,
          invoice_id: inv.id,
          invoice_number: inv.invoice_number,
          invoice_amount: new Prisma.Decimal(amount),
          currency,
          pct: new Prisma.Decimal(pct),
          amount: new Prisma.Decimal(value),
          status: 'earned',
        },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return; // already recorded
      this.logger.warn(`agency commission for invoice ${invoiceId} failed: ${(e as Error).message}`);
    }
  }

  /** An invoice went back to unpaid / cancelled → its unpaid commission is void. */
  async voidForInvoice(invoiceId: number): Promise<void> {
    try {
      await this.prisma.agencyCommission.updateMany({
        where: { invoice_id: invoiceId, status: 'earned' },
        data: { status: 'void' },
      });
    } catch (e) {
      this.logger.warn(`agency commission void ${invoiceId} failed: ${(e as Error).message}`);
    }
  }

  /**
   * Is an agency "Open workspace" session still allowed? The agency must be
   * active, still own the client, and the client must allow agency access.
   * Cached 60 s per process.
   */
  async session(companyId: number, agencyId: number): Promise<{ ok: boolean; name: string | null }> {
    const key = `${companyId}:${agencyId}`;
    const hit = this.sessions.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit;
    let entry: SessionEntry = { at: Date.now(), ok: false, name: null };
    try {
      const c = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { agency_id: true, agency_access_enabled: true, agency: { select: { status: true, name: true } } },
      });
      entry = {
        at: Date.now(),
        ok: !!c && c.agency_id === agencyId && c.agency_access_enabled && c.agency?.status === 'active',
        name: c?.agency?.name ?? null,
      };
    } catch (e) {
      this.logger.warn(`agency session check failed: ${(e as Error).message}`);
    }
    this.sessions.set(key, entry);
    if (this.sessions.size > 2000) this.sessions.clear();
    return entry;
  }

  /** Drop cached session checks (link changed, agency suspended, access switch). */
  invalidate() {
    this.sessions.clear();
  }

  /** Access for an agency session = the owner's access minus billing + team. */
  capAccess(access: Access): Access {
    const removed = new Set<string>(AGENCY_SESSION_REMOVED_PERMS);
    return { ...access, permissions: access.permissions.filter((p) => !removed.has(p)) };
  }
}
