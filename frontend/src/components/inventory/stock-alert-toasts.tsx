'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';

type Alert = {
  kind: string;
  itemId?: number;
  title?: string;
  daysCover?: number | null;
  oversold?: number;
  qty?: number;
  expiryOn?: string;
  number?: string;
  supplier?: string | null;
  poId?: number;
};

/**
 * Headless (owner/admin): live stock alerts from the worker sweep —
 * running low, out, oversold, expiring, back in stock, and a purchase order
 * the planner drafted. The event only reaches privileged sockets.
 */
export default function StockAlertToasts() {
  const { on } = useSocket();
  const toast = useToast();
  const router = useRouter();
  useEffect(
    () =>
      on<Alert>('inventory.alert', (a) => {
        const name = a.title ?? 'A product';
        const open = a.itemId ? { label: 'Open', onClick: () => router.push(`/inventory?item=${a.itemId}`) } : undefined;
        switch (a.kind) {
          case 'low':
            toast.info(`${name} runs low${a.daysCover != null ? ` — ${a.daysCover} days left` : ''}`, {
              action: { label: 'Reorder', onClick: () => router.push('/inventory/reorder') },
            });
            break;
          case 'out':
            toast.error(`${name} is out of stock`, { action: { label: 'Reorder', onClick: () => router.push('/inventory/reorder') } });
            break;
          case 'oversold':
            toast.error(`${name} is oversold by ${a.oversold ?? 0}`, open ? { action: open } : undefined);
            break;
          case 'expiring':
            toast.info(`${a.qty ?? ''} ${name} expire ${a.expiryOn ?? 'soon'}`.trim(), open ? { action: open } : undefined);
            break;
          case 'back_in_stock':
            toast.success(`${name} is back in stock`, open ? { action: open } : undefined);
            break;
          case 'po_drafted':
            toast.info(`Reorder planner drafted ${a.number ?? 'a purchase order'}${a.supplier ? ` for ${a.supplier}` : ''}`, {
              action: { label: 'Review', onClick: () => router.push(a.poId ? `/inventory/purchase-orders/${a.poId}` : '/inventory/purchase-orders') },
            });
            break;
        }
      }),
    [on, toast, router],
  );
  return null;
}
