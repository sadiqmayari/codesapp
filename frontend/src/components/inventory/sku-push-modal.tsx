'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { previewSkuPush, pushSkus, type SkuPushPreview } from '@/lib/inventory';

/**
 * Item code → store SKU. Shows what will change (listings filled, SKUs that get
 * replaced) before anything is written; confirm queues the push.
 */
export function SkuPushModal({
  open,
  itemIds,
  all,
  onClose,
  onDone,
}: {
  open: boolean;
  itemIds?: number[];
  all?: boolean;
  onClose: () => void;
  onDone?: () => void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<SkuPushPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scope = all ? { all: true } : { itemIds: itemIds ?? [] };
  const scopeKey = all ? 'all' : (itemIds ?? []).join(',');

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setError(null);
    previewSkuPush(scope)
      .then(setPreview)
      .catch((e) => setError(e instanceof ApiError ? e.userMessage : 'Could not check the SKUs'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scopeKey]);

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await pushSkus(scope);
      toast.success(r.queued ? `Writing item codes to the store SKUs for ${r.queued} item${r.queued === 1 ? '' : 's'}` : 'Nothing to change');
      onDone?.();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not start the push');
    } finally {
      setBusy(false);
    }
  };

  const p = preview;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Push item code as SKU"
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={confirm} loading={busy} disabled={!p || p.willChange === 0}>
            {p && p.willChange > 0 ? `Update ${p.willChange} SKU${p.willChange === 1 ? '' : 's'}` : 'Update SKUs'}
          </Button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Each item&apos;s code is written as the SKU of every store listing it is linked to (Shopify and WooCommerce).
        Bundles are left alone.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!p && !error && <SkeletonRows rows={3} />}
      {p && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Empty SKUs filled" value={p.fill} />
            <Stat label="SKUs replaced" value={p.overwriteCount} tone={p.overwriteCount ? 'amber' : undefined} />
            <Stat label="Already match" value={p.upToDate} />
            <Stat label="Items with no code" value={p.noCode} />
          </div>
          {p.noListing > 0 && <p className="text-xs text-muted">{p.noListing} item(s) aren&apos;t linked to any store listing.</p>}
          {p.overwrite.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-medium text-ink">These store SKUs will be replaced</p>
              <div className="max-h-72 overflow-auto rounded-lg border border-line">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-sunken text-left text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2">Store</th>
                      <th className="px-3 py-2">Now</th>
                      <th className="px-3 py-2">Becomes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.overwrite.map((o, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="px-3 py-1.5">{o.title}</td>
                        <td className="px-3 py-1.5 text-muted">{o.store}</td>
                        <td className="px-3 py-1.5 font-mono text-xs line-through text-muted">{o.from}</td>
                        <td className="px-3 py-1.5 font-mono text-xs">{o.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {p.overwriteCount > p.overwrite.length && (
                <p className="mt-1 text-xs text-muted">Showing the first {p.overwrite.length} of {p.overwriteCount}.</p>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'amber' }) {
  return (
    <div className={`rounded-lg border p-2 ${tone === 'amber' ? 'border-amber-300 bg-amber-50' : 'border-line bg-surface'}`}>
      <div className="text-lg font-semibold text-ink">{value.toLocaleString()}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}
