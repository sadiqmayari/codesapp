'use client';

import { EditOrderModal } from './edit-order-modal';

/** Orders board "Edit items": the same form as the order page, items only. */
export function EditItemsModal(props: {
  orderGid: string;
  orderName: string | null;
  currency?: string;
  prepaid?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  return <EditOrderModal {...props} itemsOnly canEditItems canEditAddress={false} onSaved={() => props.onSaved()} />;
}
