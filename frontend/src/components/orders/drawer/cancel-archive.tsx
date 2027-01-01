'use client';

import { useState } from 'react';
import { Archive, Ban } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { ConfirmDialog } from '@/components/ui/modal';
import type { DropdownItem } from '@/components/ui/dropdown';
import { useToast } from '@/components/toast';
import { archiveOrders, bulkCancelShipments } from '@/lib/couriers';
import { platformOf } from '@/lib/platform';

/** Cancel / Archive for the order page's ⋯ menu, each behind its own question. */
export function useCancelArchive(orderGid: string | undefined, orderName: string | null | undefined, onDone: () => void) {
  const toast = useToast();
  const [ask, setAsk] = useState<'cancel' | 'archive' | null>(null);
  const [busy, setBusy] = useState(false);
  const platform = platformOf(orderGid ?? '');
  const name = orderName ?? 'the order';

  const go = async () => {
    if (!orderGid || !ask) return;
    setBusy(true);
    try {
      if (ask === 'cancel') {
        // Same path as the Orders board: cancels the booking too, in the background.
        await bulkCancelShipments({ mode: 'cancel', orderGids: [orderGid] });
        toast.success(`Cancelling ${name}. It leaves the queue shortly.`);
      } else {
        await archiveOrders([orderGid], true);
        toast.success(`${name} archived`);
      }
      setAsk(null);
      onDone();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const items: DropdownItem[] = [
    { key: 'archive', label: 'Archive order', icon: Archive, onSelect: () => setAsk('archive') },
    { key: 'cancel', label: 'Cancel order', icon: Ban, onSelect: () => setAsk('cancel'), danger: true },
  ];
  const dialogs = ask && (
    <ConfirmDialog
      open
      danger
      busy={busy}
      title={ask === 'cancel' ? 'Cancel this order?' : 'Archive this order?'}
      message={
        ask === 'cancel'
          ? `This cancels ${name} in ${platform} and archives it. If it is booked with a courier, that booking is cancelled too. You can't undo this from here.`
          : `This takes ${name} out of the active queue in ${platform} and CodesApp. It does not cancel or refund it.`
      }
      confirmLabel={ask === 'cancel' ? 'Cancel order' : 'Archive order'}
      cancelLabel="Keep order"
      onConfirm={() => void go()}
      onCancel={() => !busy && setAsk(null)}
    />
  );
  return { items, dialogs };
}
