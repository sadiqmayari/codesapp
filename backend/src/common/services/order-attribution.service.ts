import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';

/** Kinds announced on the Performance hub live feed (no money in the payload). */
const FEED_KINDS = new Set(['created', 'confirmed', 'packed']);

export type AttributionKind =
  | 'created'
  | 'confirmed'
  | 'packed'
  | 'booked'
  | 'dispatched'
  | 'returned_received';

/**
 * THE order-attribution ledger (order_attributions): who did what to an order.
 * One row per (company, order, kind) — the unique key stops double counting
 * (re-clicking confirm, re-booking). First writer wins, except `force` (a
 * re-pack/re-book by someone else moves the credit). Best-effort: never throws,
 * so a ledger failure can't break the confirm/book/pack it records.
 * Commission plans read ONLY this table (+ the order/shipment outcome).
 */
@Injectable()
export class OrderAttributionService {
  private readonly log = new Logger(OrderAttributionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** `performance.event {kind, userId, orderName}` to the tenant room. Lazily
   *  resolved gateway (CommonModule can't import InboxModule). Never throws. */
  private announce(companyId: number, kind: string, userId: number, orderName: string | null, source: string | null) {
    if (!FEED_KINDS.has(kind)) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { InboxGateway } = require('../../modules/inbox/inbox.gateway');
      const gw = this.moduleRef.get(InboxGateway, { strict: false }) as {
        emitToCompany?: (c: number, e: string, p: unknown) => void;
      };
      gw?.emitToCompany?.(companyId, 'performance.event', {
        kind: kind === 'created' && source === 'abandoned_cart' ? 'cart' : kind,
        userId,
        orderName,
        at: new Date().toISOString(),
      });
    } catch {
      /* socket down / gateway not in this process */
    }
  }

  async record(
    companyId: number,
    userId: number | null | undefined,
    kind: AttributionKind,
    order: { gid: string | null | undefined; name?: string | null; value?: number | null; source?: string | null },
    opts: { at?: Date; force?: boolean } = {},
  ): Promise<void> {
    if (!userId || !order.gid) return;
    // Replacement parcels (<gid>#R1) credit against their own suffixed key.
    const gid = order.gid.slice(0, 255);
    try {
      const data = {
        user_id: userId,
        order_name: order.name?.slice(0, 64) ?? null,
        value: order.value ?? null,
        source: order.source?.slice(0, 24) ?? null,
        at: opts.at ?? new Date(),
      };
      const before = await this.prisma.orderAttribution.findUnique({
        where: { company_id_order_gid_kind: { company_id: companyId, order_gid: gid, kind } },
        select: { id: true },
      });
      await this.prisma.orderAttribution.upsert({
        where: { company_id_order_gid_kind: { company_id: companyId, order_gid: gid, kind } },
        create: { company_id: companyId, order_gid: gid, kind, ...data },
        update: opts.force ? data : {},
      });
      // Only NEW work goes on the live feed (not backfills / re-clicks).
      if (!before && !opts.at) this.announce(companyId, kind, userId, data.order_name, data.source);
    } catch (e) {
      this.log.debug(`attribution ${kind} failed for ${gid}: ${(e as Error).message}`);
    }
  }

  /** Remove a credit (e.g. a booking was cancelled before dispatch). */
  async remove(companyId: number, gid: string | null | undefined, kind: AttributionKind): Promise<void> {
    if (!gid) return;
    try {
      await this.prisma.orderAttribution.deleteMany({ where: { company_id: companyId, order_gid: gid, kind } });
    } catch {
      /* best-effort */
    }
  }
}
