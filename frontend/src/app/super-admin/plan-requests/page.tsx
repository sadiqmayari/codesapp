'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import type { Plan } from '@/lib/crm-types';
import { SaCard, SaPageHeader, SaSpinner } from '../_components/sa-ui';

export const dynamic = 'force-dynamic';

interface PlanRequestRow {
  id: number;
  status: string;
  note: string | null;
  resolution_note?: string | null;
  requested_subscription_id?: number | null;
  created_at: string;
  resolved_at: string | null;
  requestedPlanName: string | null;
  currentPlanName: string | null;
  company: { id: number; company_name: string } | null;
}

const FILTERS = ['pending', 'approved', 'rejected', 'cancelled', ''] as const;
const STATUS_CLS: Record<string, string> = { pending: 'warn', approved: 'good', rejected: 'slate', cancelled: 'slate' };

export default function SuperAdminPlanRequestsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<PlanRequestRow[]>([]);
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [dialog, setDialog] = useState<{ row: PlanRequestRow; action: 'approve' | 'reject'; planId: number | null; note: string } | null>(null);

  useEffect(() => {
    apiFetch<Plan[]>('/super-admin/plans', { noOnboardingRedirect: true })
      .then((p) => setPlans(p.filter((x) => !x.archived_at)))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<PlanRequestRow[]>('/super-admin/plan-requests', {
        params: { status: status || undefined },
        noOnboardingRedirect: true,
      });
      setRows(Array.isArray(res) ? res : []);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        router.replace('/super-admin/login');
        return;
      }
      setError(e instanceof ApiError ? e.userMessage : 'Failed to load requests');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const resolve = async () => {
    if (!dialog) return;
    const { row, action, planId, note } = dialog;
    setBusy(row.id);
    try {
      await apiFetch(`/super-admin/plan-requests/${row.id}`, {
        method: 'PATCH',
        body: { action, note: note.trim() || undefined, planId: action === 'approve' ? planId : undefined },
        noOnboardingRedirect: true,
      });
      setDialog(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Failed to update request');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="sa-content">
      <SaPageHeader title="Upgrade requests" subtitle="Tenant-initiated plan changes awaiting review." />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <button key={f || 'all'} onClick={() => setStatus(f)}
            className={status === f ? 'sa-btn primary' : 'sa-btn'}
            style={{ borderRadius: 999, fontSize: 12.5, padding: '6px 13px', textTransform: 'capitalize' }}>
            {f || 'all'}
          </button>
        ))}
      </div>

      {error && <div className="sa-alert-error">{error}</div>}

      <SaCard bodyClassName="">
        {loading ? (
          <SaSpinner />
        ) : rows.length === 0 ? (
          <div className="sa-faint" style={{ padding: 40, textAlign: 'center' }}>No requests.</div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>Company</th><th>Current → Requested</th><th>Note</th>
                  <th>Requested</th><th>Status</th><th className="n">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.company?.company_name ?? `#${r.id}`}</td>
                    <td className="sa-muted" style={{ textTransform: 'capitalize' }}>
                      {r.currentPlanName ?? '—'} → <b>{r.requestedPlanName ?? '(discuss)'}</b>
                    </td>
                    <td className="sa-faint" style={{ maxWidth: '26ch' }}>
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.note ?? ''}>{r.note || '—'}</div>
                      {r.resolution_note && <div style={{ fontSize: 12 }} title={r.resolution_note}>Reply: {r.resolution_note}</div>}
                    </td>
                    <td className="sa-muted">{fmtDateTime(r.created_at)}</td>
                    <td><span className={`sa-pill ${STATUS_CLS[r.status] ?? 'slate'}`} style={{ textTransform: 'capitalize' }}>{r.status}</span></td>
                    <td className="n">
                      {r.status === 'pending' ? (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button className="sa-btn primary" style={{ padding: '5px 10px', fontSize: 12 }}
                            disabled={busy === r.id} onClick={() => setDialog({ row: r, action: 'approve', planId: r.requested_subscription_id ?? null, note: '' })}>
                            <Check size={13} /> Approve
                          </button>
                          <button className="sa-btn" style={{ padding: '5px 10px', fontSize: 12 }}
                            disabled={busy === r.id} onClick={() => setDialog({ row: r, action: 'reject', planId: null, note: '' })}>
                            <X size={13} /> Reject
                          </button>
                        </div>
                      ) : (
                        <span className="sa-faint" style={{ fontSize: 12 }}>{r.resolved_at ? fmtDateTime(r.resolved_at) : '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SaCard>

      <Modal
        open={!!dialog}
        onClose={() => setDialog(null)}
        title={dialog?.action === 'approve' ? 'Approve plan change' : 'Reject plan change'}
        footer={
          <>
            <button className="sa-btn" onClick={() => setDialog(null)}>Cancel</button>
            <button className="sa-btn primary" onClick={resolve}
              disabled={busy !== null || (dialog?.action === 'approve' && !dialog.planId)}>
              {dialog?.action === 'approve' ? 'Approve' : 'Reject'}
            </button>
          </>
        }
      >
        {dialog && (
          <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'flex', flexDirection: 'column', gap: 14, background: 'transparent', minHeight: 0 }}>
            <p className="sa-muted" style={{ margin: 0, fontSize: 14 }}>
              <b>{dialog.row.company?.company_name}</b> · now on {dialog.row.currentPlanName ?? '—'}
            </p>
            {dialog.action === 'approve' && (
              <label className="sa-muted" style={{ fontSize: 13 }}>
                <span style={{ display: 'block', marginBottom: 4 }}>Move to plan</span>
                <select className="sa-input" value={dialog.planId ?? ''}
                  onChange={(e) => setDialog({ ...dialog, planId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Pick a plan…</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.plan_name}</option>)}
                </select>
              </label>
            )}
            <label className="sa-muted" style={{ fontSize: 13 }}>
              <span style={{ display: 'block', marginBottom: 4 }}>Message to the customer (optional, emailed)</span>
              <textarea className="sa-input" rows={3} maxLength={500} value={dialog.note}
                onChange={(e) => setDialog({ ...dialog, note: e.target.value })} />
            </label>
          </div>
        )}
      </Modal>
    </div>
  );
}
