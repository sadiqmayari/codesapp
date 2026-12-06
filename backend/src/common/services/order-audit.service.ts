import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Who did what to an order — cancel booking, mark paid, settle, tags,
 * resend confirmation, archive, manual fulfil, edit items. Rows go to
 * `audit_logs` (entity 'order', entity_id = shopify_orders.id) and the order
 * drawer's Activity tab shows them. Never throws: an audit write must never
 * block the action it records.
 */
@Injectable()
export class OrderAuditService {
  private readonly logger = new Logger(OrderAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  log(
    companyId: number,
    userId: number | null | undefined,
    action: string,
    order: { gid?: string | null; name?: string | null; id?: number | null },
    meta: Record<string, unknown> = {},
  ): void {
    void this.write(companyId, userId ?? null, action, order, meta);
  }

  /** Log the same action for many orders (bulk routes). */
  logMany(
    companyId: number,
    userId: number | null | undefined,
    action: string,
    gids: string[],
    meta: Record<string, unknown> = {},
  ): void {
    void (async () => {
      try {
        const rows = await this.prisma.shopifyOrder.findMany({
          where: { company_id: companyId, shopify_order_gid: { in: gids.slice(0, 2000) } },
          select: { id: true, order_name: true },
        });
        if (!rows.length) return;
        await this.prisma.auditLog.createMany({
          data: rows.map((r) => ({
            company_id: companyId,
            user_id: userId ?? null,
            action: `order.${action}`,
            entity: 'order',
            entity_id: r.id,
            metadata: { orderName: r.order_name, bulk: gids.length, ...meta } as Prisma.InputJsonValue,
          })),
        });
      } catch (err) {
        this.logger.warn(`order audit (bulk ${action}) failed: ${err instanceof Error ? err.message : err}`);
      }
    })();
  }

  private async write(
    companyId: number,
    userId: number | null,
    action: string,
    order: { gid?: string | null; name?: string | null; id?: number | null },
    meta: Record<string, unknown>,
  ): Promise<void> {
    try {
      let id = order.id ?? null;
      let name = order.name ?? null;
      if (!id && order.gid) {
        const row = await this.prisma.shopifyOrder.findUnique({
          where: {
            company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: order.gid },
          },
          select: { id: true, order_name: true },
        });
        id = row?.id ?? null;
        name = name ?? row?.order_name ?? null;
      }
      if (!id && order.name) {
        const digits = order.name.replace(/[^0-9]/g, '');
        const row = await this.prisma.shopifyOrder.findFirst({
          where: {
            company_id: companyId,
            OR: [{ order_name: order.name }, { order_name: `#${digits}` }, { order_number: digits }],
          },
          orderBy: { id: 'desc' },
          select: { id: true, order_name: true },
        });
        id = row?.id ?? null;
        name = row?.order_name ?? name;
      }
      if (!id) return;
      await this.prisma.auditLog.create({
        data: {
          company_id: companyId,
          user_id: userId,
          action: `order.${action}`,
          entity: 'order',
          entity_id: id,
          metadata: { orderName: name, ...meta } as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      this.logger.warn(`order audit (${action}) failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  /** Same, by order GID (resolves the mirror row first). */
  async forOrderGid(companyId: number, gid: string) {
    const row = await this.prisma.shopifyOrder.findUnique({
      where: { company_id_shopify_order_gid: { company_id: companyId, shopify_order_gid: gid } },
      select: { id: true },
    });
    return row ? this.forOrder(companyId, row.id) : [];
  }

  /** Newest-first team actions for one order (drawer Activity). */
  async forOrder(companyId: number, orderId: number) {
    const rows = await this.prisma.auditLog.findMany({
      where: { company_id: companyId, entity: 'order', entity_id: orderId },
      orderBy: { id: 'desc' },
      take: 100,
      select: {
        action: true,
        created_at: true,
        metadata: true,
        user: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      action: r.action.replace(/^order\./, ''),
      at: r.created_at,
      by: r.user?.name ?? null,
      meta: (r.metadata ?? {}) as Record<string, unknown>,
    }));
  }
}
