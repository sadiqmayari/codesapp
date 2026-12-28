'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, UserCheck, ExternalLink } from 'lucide-react';
import { Card, CardHeader, CardBody } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/modal';
import { OrderNameButton } from '@/components/orders/order-detail-view';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { getNeedsReview, type NeedsReviewRow } from '@/lib/couriers';
import { updateContact } from '@/lib/contacts';
import { fmtDate } from '@/lib/utils';
import { useDesign } from '@/lib/design';
import { ReviewNew } from '@/components/new/orders/review-new';

/**
 * Needs review (owner/admin): parcels whose records disagree in a way that
 * costs money. Read-only list — every fix is a person's decision, made from
 * the order drawer or the contact, never in bulk.
 */
const KINDS: Record<
  NeedsReviewRow['kind'],
  { title: string; description: string; fix: string }
> = {
  paid_then_received: {
    title: 'Delivered and paid, then received as a return',
    description:
      'The courier delivered these and paid the COD, but someone later scanned them in as returns. That cancelled the order and blacklisted the customer.',
    fix: 'Check the parcel. If it was a real delivery, unblock the customer and re-open the order in Shopify.',
  },
  received_then_delivered: {
    title: 'Received back, then a statement marked them delivered',
    description:
      'We scanned these in as returns, then a courier statement said they were delivered and settled them.',
    fix: 'Ask the courier which is right. If the parcel is on your shelf, the COD in the statement is wrong — raise it with the courier.',
  },
  short_paid_marked_paid: {
    title: 'Paid less than the COD, but the order is marked paid',
    description:
      'The courier statement paid less than the order’s COD, and the order was marked fully paid anyway.',
    fix: 'Claim the difference from the courier, or write it off in Courier payments → Shortfalls.',
  },
};

const ORDER: NeedsReviewRow['kind'][] = [
  'paid_then_received',
  'received_then_delivered',
  'short_paid_marked_paid',
];

function rs(n: number | null) {
  if (n == null) return '—';
  return `Rs ${Math.round(n).toLocaleString('en-PK')}`;
}

export default function NeedsReviewPage() {
  const toast = useToast();
  const design = useDesign();
  const [rows, setRows] = useState<NeedsReviewRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [unblock, setUnblock] = useState<NeedsReviewRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNeedsReview();
      setRows(res.rows);
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Could not load the list');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const doUnblock = async () => {
    if (!unblock?.contactId) return;
    setBusy(true);
    try {
      await updateContact(unblock.contactId, { status: 'active' });
      toast.success('Customer unblocked.');
      setRows((prev) =>
        prev?.map((r) =>
          r.contactId === unblock.contactId ? { ...r, contactBlocked: false } : r,
        ) ?? null,
      );
      setUnblock(null);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not unblock');
    } finally {
      setBusy(false);
    }
  };

  const unblockDialog = (
    <ConfirmDialog
      open={!!unblock}
      title="Unblock this customer?"
      message={`They can message you again and new orders won't be flagged. The Shopify "black list" tag on order ${unblock?.orderName ?? ''} is not removed — remove it in the order drawer if needed.`}
      confirmLabel="Unblock"
      busy={busy}
      onConfirm={() => void doUnblock()}
      onCancel={() => setUnblock(null)}
    />
  );

  if (design === 'new') {
    return (
      <>
        <ReviewNew
          groups={ORDER.map((kind) => ({ kind, ...KINDS[kind] }))}
          rows={rows}
          loading={loading}
          error={error}
          onRefresh={() => void load()}
          onUnblock={setUnblock}
        />
        {unblockDialog}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Needs review</h1>
          <p className="text-sm text-muted">
            Parcels whose records disagree in a way that costs money. Nothing here
            is changed automatically — open each one and decide.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
          <RefreshCw size={14} /> Refresh
        </Button>
      </div>

      {rows === null && !error ? (
        <Card>
          <CardBody>
            <SkeletonRows rows={6} />
          </CardBody>
        </Card>
      ) : error ? (
        <EmptyState
          icon={AlertTriangle}
          title="Could not load"
          description={error}
          action={
            <Button size="sm" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : rows && rows.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="Nothing to review"
          description="No delivered parcels received as returns, no flipped statements and no short-paid orders marked paid."
        />
      ) : (
        ORDER.map((kind) => {
          const list = (rows ?? []).filter((r) => r.kind === kind);
          if (!list.length) return null;
          const meta = KINDS[kind];
          const total = list.reduce((s, r) => s + (kind === 'short_paid_marked_paid' ? r.shortBy ?? 0 : r.amount ?? 0), 0);
          return (
            <Card key={kind}>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    {meta.title}
                    <Badge tone="danger">{list.length}</Badge>
                  </span>
                }
                description={
                  <>
                    {meta.description} <span className="font-medium text-ink">{meta.fix}</span>
                  </>
                }
                action={<span className="text-sm font-semibold text-ink">{rs(total)}</span>}
              />
              <CardBody className="overflow-x-auto p-0">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-sunken text-left text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Order</th>
                      <th className="px-4 py-2 font-medium">Courier · tracking</th>
                      <th className="px-4 py-2 font-medium">Delivered</th>
                      <th className="px-4 py-2 font-medium">Received</th>
                      <th className="px-4 py-2 font-medium">Statement</th>
                      <th className="px-4 py-2 text-right font-medium">
                        {kind === 'short_paid_marked_paid' ? 'Short by' : 'Amount'}
                      </th>
                      <th className="px-4 py-2 font-medium">Customer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {list.map((r, i) => (
                      <tr key={`${r.shipmentId ?? r.orderName}-${i}`}>
                        <td className="px-4 py-2">
                          <OrderNameButton name={r.orderName} />
                        </td>
                        <td className="px-4 py-2 text-xs text-muted">
                          <div className="font-medium text-ink">{r.courier ?? '—'}</div>
                          {r.tracking ?? '—'}
                        </td>
                        <td className="px-4 py-2 text-xs">{fmtDate(r.deliveredAt)}</td>
                        <td className="px-4 py-2 text-xs">
                          {fmtDate(r.receivedAt)}
                          {r.receivedBy && <div className="text-muted">by {r.receivedBy}</div>}
                        </td>
                        <td className="px-4 py-2 text-xs">{r.statement ?? '—'}</td>
                        <td className="px-4 py-2 text-right font-medium">
                          {rs(kind === 'short_paid_marked_paid' ? r.shortBy : r.amount)}
                        </td>
                        <td className="px-4 py-2">
                          {r.contactId ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {r.contactBlocked && <Badge tone="danger">Blocked</Badge>}
                              <Link
                                href={`/contacts/${r.contactId}`}
                                className="inline-flex items-center gap-0.5 text-xs text-brand-700 hover:underline"
                              >
                                Open <ExternalLink size={11} />
                              </Link>
                              {r.contactBlocked && (
                                <button
                                  onClick={() => setUnblock(r)}
                                  className="text-xs font-medium text-brand-700 hover:underline"
                                >
                                  Unblock
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          );
        })
      )}

      {unblockDialog}
    </div>
  );
}
