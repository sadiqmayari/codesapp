'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { Modal } from '@/components/ui/modal';
import {
  adminAddAgencyUser,
  adminAgency,
  adminAgencyCommissions,
  adminAgencyPayout,
  adminAgencyUserAction,
  adminApproveAgency,
  adminRejectAgency,
  adminUpdateAgency,
  type AdminAgencyDetail,
  type CommissionList,
} from '@/lib/agency';
import { SaCard, SaPageHeader, SaSpinner } from '../../_components/sa-ui';

export const dynamic = 'force-dynamic';

export default function SuperAdminAgencyPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const router = useRouter();
  const [a, setA] = useState<AdminAgencyDetail | null>(null);
  const [form, setForm] = useState({ name: '', commissionPct: '', contactEmail: '', contactPhone: '', notes: '', refCode: '' });
  const [comm, setComm] = useState<CommissionList | null>(null);
  const [commStatus, setCommStatus] = useState('earned');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [payoutRef, setPayoutRef] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: 'agency_member' as 'agency_member' | 'agency_owner' });
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const [approvePct, setApprovePct] = useState('10');
  const [rejectReason, setRejectReason] = useState('');

  const fill = (d: AdminAgencyDetail) => {
    setA(d);
    setForm({
      name: d.name,
      commissionPct: String(d.commission_pct),
      contactEmail: d.contact_email ?? '',
      contactPhone: d.contact_phone ?? '',
      notes: d.notes ?? '',
      refCode: d.ref_code,
    });
  };

  const load = useCallback(async () => {
    try {
      fill(await adminAgency(id));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        router.replace('/super-admin/login');
        return;
      }
      setError(e instanceof ApiError ? e.userMessage : 'Failed to load the agency');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const loadComm = useCallback(async () => {
    try {
      setComm(await adminAgencyCommissions(id, { status: commStatus || undefined, page: 1 }));
      setPicked(new Set());
    } catch {
      setComm(null);
    }
  }, [id, commStatus]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadComm(); }, [loadComm]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await fn();
      if (ok) setNote(ok);
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      fill(
        await adminUpdateAgency(id, {
          name: form.name,
          commissionPct: Number(form.commissionPct),
          contactEmail: form.contactEmail || null,
          contactPhone: form.contactPhone || null,
          notes: form.notes || null,
          refCode: form.refCode,
        }),
      );
    }, 'Saved. A new commission % applies to invoices paid from now on.');

  const setStatus = (status: 'active' | 'suspended') =>
    run(async () => fill(await adminUpdateAgency(id, { status })), status === 'suspended' ? 'Agency suspended — its logins are signed out. Its clients keep working.' : 'Agency active again.');

  const approve = () =>
    run(async () => fill(await adminApproveAgency(id, Number(approvePct))), 'Approved — the agency was emailed and can sign in now.');
  const reject = () =>
    run(async () => fill(await adminRejectAgency(id, rejectReason.trim())), 'Rejected — the applicant was emailed.');

  const userAction = (userId: number, action: 'reset_password' | 'suspend' | 'activate' | 'delete', email: string) =>
    run(async () => {
      const res = await adminAgencyUserAction(id, userId, action);
      if (res.tempPassword) setSecret({ email, password: res.tempPassword });
      await load();
    });

  const addUser = () =>
    run(async () => {
      const u = await adminAddAgencyUser(id, newUser);
      setAdding(false);
      setNewUser({ name: '', email: '', role: 'agency_member' });
      setSecret({ email: u.email, password: u.tempPassword });
      await load();
    });

  const payout = () =>
    run(async () => {
      const res = await adminAgencyPayout(id, Array.from(picked), payoutRef.trim());
      setPayoutRef('');
      await loadComm();
      setNote(`${res.paid} commission${res.paid === 1 ? '' : 's'} marked paid.`);
    });

  if (!a) return <div className="sa-content">{error ? <div className="sa-alert-error">{error}</div> : <SaSpinner />}</div>;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pickedTotal = (comm?.rows ?? []).filter((r) => picked.has(r.id)).reduce<Record<string, number>>((m, r) => ({ ...m, [r.currency]: (m[r.currency] ?? 0) + r.amount }), {});

  return (
    <div className="sa-content">
      <Link href="/super-admin/agencies" className="sa-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
        <ArrowLeft size={14} /> Agencies
      </Link>
      <SaPageHeader
        title={a.name}
        subtitle={`Signup link: ${origin}/register?agency=${a.ref_code} · Portal: ${origin}/partner/login`}
        actions={
          a.status === 'pending' || a.status === 'rejected' ? undefined : a.status === 'active' ? (
            <button className="sa-btn" disabled={busy} onClick={() => setStatus('suspended')}>Suspend agency</button>
          ) : (
            <button className="sa-btn primary" disabled={busy} onClick={() => setStatus('active')}>Reactivate agency</button>
          )
        }
      />
      {error && <div className="sa-alert-error">{error}</div>}
      {note && <div className="sa-muted" style={{ fontSize: 13 }}>{note}</div>}

      {(a.status === 'pending' || a.status === 'rejected') && (
        <SaCard title={a.status === 'pending' ? 'Partner application — waiting for you' : 'Rejected application'}>
          <pre style={{ margin: '0 0 12px', fontFamily: 'inherit', whiteSpace: 'pre-wrap', fontSize: 13 }}>
            {[a.users[0] ? `${a.users[0].name} · ${a.users[0].email}` : null, a.contact_phone, a.notes].filter(Boolean).join('\n')}
          </pre>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label className="sa-muted" style={{ fontSize: 13 }}>
              <span style={{ display: 'block', marginBottom: 4 }}>Commission %</span>
              <input className="sa-input" style={{ width: 110 }} type="number" min={0} max={100} step={0.5} value={approvePct} onChange={(e) => setApprovePct(e.target.value)} />
            </label>
            <button className="sa-btn primary" disabled={busy || approvePct === ''} onClick={approve}>Approve</button>
            {a.status === 'pending' && (
              <>
                <input className="sa-input" style={{ width: 280 }} placeholder="Reason (optional, emailed)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                <button className="sa-btn" disabled={busy} onClick={reject}>Reject</button>
              </>
            )}
          </div>
        </SaCard>
      )}

      <SaCard title="Details">
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {([
            ['name', 'Agency name'],
            ['commissionPct', 'Commission %'],
            ['refCode', 'Referral code'],
            ['contactEmail', 'Contact email'],
            ['contactPhone', 'Contact phone'],
          ] as const).map(([k, label]) => (
            <label key={k} className="sa-muted" style={{ fontSize: 13 }}>
              <span style={{ display: 'block', marginBottom: 4 }}>{label}</span>
              <input className="sa-input" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </label>
          ))}
          <label className="sa-muted" style={{ fontSize: 13, gridColumn: '1 / -1' }}>
            <span style={{ display: 'block', marginBottom: 4 }}>Notes (only you see these)</span>
            <textarea className="sa-input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <button className="sa-btn primary" disabled={busy} onClick={save}>Save</button>
          <span className="sa-faint" style={{ fontSize: 12, alignSelf: 'center' }}>Changing the referral code stops the old signup link from working.</span>
        </div>
      </SaCard>

      <SaCard title="Portal logins" right={<button className="sa-btn" onClick={() => setAdding(true)}><UserPlus size={14} /> Add login</button>}>
        <div className="sa-table-wrap">
          <table className="sa-table" style={{ minWidth: 640 }}>
            <thead><tr><th>Name</th><th>Role</th><th>Last sign-in</th><th>Status</th><th className="n">Actions</th></tr></thead>
            <tbody>
              {a.users.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.name}</b><div className="sa-faint" style={{ fontSize: 12 }}>{u.email}</div></td>
                  <td>{u.role === 'agency_owner' ? 'Owner' : 'Member'}</td>
                  <td className="sa-muted">{u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never'}</td>
                  <td><span className={`sa-pill ${u.status === 'active' ? 'good' : 'slate'}`}>{u.status}</span></td>
                  <td className="n">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button className="sa-btn" style={{ padding: '4px 9px', fontSize: 12 }} disabled={busy} onClick={() => userAction(u.id, 'reset_password', u.email)}>Reset password</button>
                      <button className="sa-btn" style={{ padding: '4px 9px', fontSize: 12 }} disabled={busy} onClick={() => userAction(u.id, u.status === 'active' ? 'suspend' : 'activate', u.email)}>
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SaCard>

      <SaCard title={`Clients (${a.clients.length})`} right={<span className="sa-faint" style={{ fontSize: 12 }}>Link more from a client’s page → Agency</span>}>
        {a.clients.length === 0 ? (
          <div className="sa-faint">No clients yet.</div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table" style={{ minWidth: 560 }}>
              <thead><tr><th>Client</th><th>Plan</th><th>Status</th><th>Linked</th></tr></thead>
              <tbody>
                {a.clients.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/super-admin/clients/${c.id}`} style={{ fontWeight: 600 }}>{c.name}</Link></td>
                    <td className="sa-muted" style={{ textTransform: 'capitalize' }}>{c.plan ?? '—'}</td>
                    <td><span className={`sa-pill ${c.status === 'active' ? 'good' : c.status === 'pending' ? 'warn' : 'slate'}`}>{c.status}</span></td>
                    <td className="sa-muted">{c.linkedAt ? fmtDate(c.linkedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SaCard>

      <SaCard
        title="Commissions"
        right={
          <select className="sa-input" style={{ width: 'auto' }} value={commStatus} onChange={(e) => setCommStatus(e.target.value)}>
            <option value="earned">Owed</option>
            <option value="paid">Paid out</option>
            <option value="">All</option>
          </select>
        }
      >
        {!comm ? (
          <SaSpinner />
        ) : comm.rows.length === 0 ? (
          <div className="sa-faint">Nothing here.</div>
        ) : (
          <>
            <div className="sa-table-wrap">
              <table className="sa-table" style={{ minWidth: 700 }}>
                <thead>
                  <tr>
                    <th style={{ width: 28 }}>
                      {commStatus === 'earned' && (
                        <input
                          type="checkbox"
                          aria-label="Select all"
                          checked={comm.rows.length > 0 && comm.rows.every((r) => picked.has(r.id))}
                          onChange={(e) => setPicked(e.target.checked ? new Set(comm.rows.map((r) => r.id)) : new Set())}
                        />
                      )}
                    </th>
                    <th>Date</th><th>Client</th><th>Invoice</th><th className="n">Invoice amount</th><th className="n">Commission</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {comm.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.status === 'earned' && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.invoiceNumber ?? r.id}`}
                            checked={picked.has(r.id)}
                            onChange={(e) => {
                              const n = new Set(picked);
                              if (e.target.checked) n.add(r.id); else n.delete(r.id);
                              setPicked(n);
                            }}
                          />
                        )}
                      </td>
                      <td className="sa-muted">{fmtDate(r.createdAt)}</td>
                      <td>{r.clientName}</td>
                      <td className="sa-muted">{r.invoiceNumber ?? '—'}</td>
                      <td className="n">{formatMoney(r.invoiceAmount, r.currency)}</td>
                      <td className="n" style={{ fontWeight: 600 }}>{formatMoney(r.amount, r.currency)} <span className="sa-faint">({r.pct}%)</span></td>
                      <td>
                        <span className={`sa-pill ${r.status === 'paid' ? 'good' : r.status === 'void' ? 'slate' : 'warn'}`}>{r.status === 'earned' ? 'owed' : r.status}</span>
                        {r.payoutRef && <div className="sa-faint" style={{ fontSize: 11 }}>{r.payoutRef}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {picked.size > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13 }}>
                  {picked.size} selected · {Object.entries(pickedTotal).map(([c, v]) => formatMoney(v, c)).join(' · ')}
                </span>
                <input className="sa-input" style={{ width: 240 }} placeholder="Payout reference (bank ref, note)" value={payoutRef} onChange={(e) => setPayoutRef(e.target.value)} />
                <button className="sa-btn primary" disabled={busy} onClick={payout}>Mark paid out</button>
              </div>
            )}
          </>
        )}
      </SaCard>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a portal login"
        footer={
          <>
            <button className="sa-btn" onClick={() => setAdding(false)}>Cancel</button>
            <button className="sa-btn primary" disabled={busy || !newUser.name.trim() || !newUser.email.trim()} onClick={addUser}>Add</button>
          </>
        }
      >
        <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'grid', gap: 12, background: 'transparent', minHeight: 0 }}>
          <label className="sa-muted" style={{ fontSize: 13 }}>
            <span style={{ display: 'block', marginBottom: 4 }}>Name</span>
            <input className="sa-input" value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} />
          </label>
          <label className="sa-muted" style={{ fontSize: 13 }}>
            <span style={{ display: 'block', marginBottom: 4 }}>Email</span>
            <input className="sa-input" type="email" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
          </label>
          <label className="sa-muted" style={{ fontSize: 13 }}>
            <span style={{ display: 'block', marginBottom: 4 }}>Role</span>
            <select className="sa-input" value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'agency_member' | 'agency_owner' })}>
              <option value="agency_member">Member — sees clients and commissions</option>
              <option value="agency_owner">Owner — also adds and removes people</option>
            </select>
          </label>
        </div>
      </Modal>

      <Modal open={!!secret} onClose={() => setSecret(null)} title="Sign-in details" footer={<button className="sa-btn primary" onClick={() => setSecret(null)}>Done</button>}>
        {secret && (
          <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'grid', gap: 8, background: 'transparent', minHeight: 0, fontSize: 14 }}>
            <p style={{ margin: 0 }}>Shown only once — send it to them now.</p>
            <pre style={{ margin: 0, padding: 12, borderRadius: 8, background: 'rgba(0,0,0,.05)', fontSize: 12, whiteSpace: 'pre-wrap' }}>
{`Portal: ${origin}/partner/login
Email: ${secret.email}
Password: ${secret.password}`}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
