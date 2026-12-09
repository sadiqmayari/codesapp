'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { Modal } from '@/components/ui/modal';
import { adminAgencies, adminCreateAgency, moneyList, type AdminAgencyRow } from '@/lib/agency';
import { SaCard, SaPageHeader, SaSpinner } from '../_components/sa-ui';

export const dynamic = 'force-dynamic';

const EMPTY = { name: '', commissionPct: '10', ownerName: '', ownerEmail: '', contactPhone: '', refCode: '' };

export default function SuperAdminAgenciesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<AdminAgencyRow[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: number; email: string; password: string; refCode: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await adminAgencies());
      setError('');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        router.replace('/super-admin/login');
        return;
      }
      setError(e instanceof ApiError ? e.userMessage : 'Failed to load agencies');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await adminCreateAgency({
        name: form.name.trim(),
        commissionPct: Number(form.commissionPct) || 0,
        ownerName: form.ownerName.trim(),
        ownerEmail: form.ownerEmail.trim(),
        contactPhone: form.contactPhone.trim() || undefined,
        refCode: form.refCode.trim() || undefined,
      });
      setCreating(false);
      setForm(EMPTY);
      setCreated({ id: res.id, email: res.owner.email, password: res.owner.tempPassword, refCode: res.refCode });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Could not create the agency');
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="sa-content">
      <SaPageHeader
        title="Agencies"
        subtitle="Partners who bring clients. Each agency sees only its own clients and earns commission on paid invoices. Agencies apply at /partner/apply; new applications show at the top."
        actions={<button className="sa-btn primary" onClick={() => setCreating(true)}><Plus size={14} /> New agency</button>}
      />

      {error && <div className="sa-alert-error">{error}</div>}

      <SaCard bodyClassName="">
        {!rows ? (
          <SaSpinner />
        ) : rows.length === 0 ? (
          <div className="sa-faint" style={{ padding: 40, textAlign: 'center' }}>No agencies yet. Create one to give a partner their own portal and signup link.</div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>Agency</th><th>Commission</th><th className="n">Clients</th><th className="n">Active</th>
                  <th>Active MRR</th><th>Commission owed</th><th>Paid out</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/super-admin/agencies/${a.id}`)}>
                    <td>
                      <Link href={`/super-admin/agencies/${a.id}`} style={{ fontWeight: 600 }} onClick={(e) => e.stopPropagation()}>{a.name}</Link>
                      <div className="sa-faint" style={{ fontSize: 12 }}>Code {a.refCode} · {a.logins} login{a.logins === 1 ? '' : 's'}</div>
                    </td>
                    <td>{a.commissionPct}%</td>
                    <td className="n">{a.clients.total}</td>
                    <td className="n">{a.clients.active}</td>
                    <td className="sa-muted">{moneyList(a.mrrByCurrency, formatMoney)}</td>
                    <td style={{ fontWeight: 600 }}>{moneyList(Object.fromEntries(Object.entries(a.commission).map(([c, t]) => [c, t.earned])), formatMoney)}</td>
                    <td className="sa-muted">{moneyList(Object.fromEntries(Object.entries(a.commission).map(([c, t]) => [c, t.paid])), formatMoney)}</td>
                    <td>
                      <span className={`sa-pill ${a.status === 'active' ? 'good' : a.status === 'pending' ? 'warn' : 'slate'}`} style={{ textTransform: 'capitalize' }}>
                        {a.status === 'pending' ? 'Application — review' : a.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SaCard>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="New agency"
        footer={
          <>
            <button className="sa-btn" onClick={() => setCreating(false)}>Cancel</button>
            <button className="sa-btn primary" onClick={create} disabled={busy || !form.name.trim() || !form.ownerEmail.trim()}>
              {busy ? 'Creating…' : 'Create agency'}
            </button>
          </>
        }
      >
        <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'grid', gap: 12, background: 'transparent', minHeight: 0 }}>
          {([
            ['name', 'Agency name'],
            ['commissionPct', 'Commission % on paid invoices'],
            ['ownerName', 'Owner name (their first login)'],
            ['ownerEmail', 'Owner email'],
            ['contactPhone', 'Phone (optional)'],
            ['refCode', 'Referral code (optional — blank = random)'],
          ] as const).map(([k, label]) => (
            <label key={k} className="sa-muted" style={{ fontSize: 13 }}>
              <span style={{ display: 'block', marginBottom: 4 }}>{label}</span>
              <input
                className="sa-input"
                type={k === 'commissionPct' ? 'number' : k === 'ownerEmail' ? 'email' : 'text'}
                min={k === 'commissionPct' ? 0 : undefined}
                max={k === 'commissionPct' ? 100 : undefined}
                step={k === 'commissionPct' ? 0.5 : undefined}
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </Modal>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="Agency created"
        footer={<button className="sa-btn primary" onClick={() => created && router.push(`/super-admin/agencies/${created.id}`)}>Open agency</button>}
      >
        {created && (
          <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'grid', gap: 10, background: 'transparent', minHeight: 0, fontSize: 14 }}>
            <p style={{ margin: 0 }}>Send these to the agency owner. The password is shown only once.</p>
            <pre style={{ margin: 0, padding: 12, borderRadius: 8, background: 'rgba(0,0,0,.05)', fontSize: 12, whiteSpace: 'pre-wrap' }}>
{`Partner portal: ${origin}/partner/login
Email: ${created.email}
Password: ${created.password}
Client signup link: ${origin}/register?agency=${created.refCode}`}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
