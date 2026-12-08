'use client';

import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { useToast } from '@/components/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import {
  partnerAddMember,
  partnerChangePassword,
  partnerRemoveMember,
  partnerTeam,
  type AgencyLogin,
} from '@/lib/agency';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none';

export default function PartnerTeamPage() {
  const me = usePartner();
  const toast = useToast();
  const isOwner = me?.user.role === 'agency_owner';
  const [rows, setRows] = useState<AgencyLogin[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [removing, setRemoving] = useState<AgencyLogin | null>(null);
  const [pw, setPw] = useState({ current: '', next: '' });

  const load = useCallback(() => {
    partnerTeam().then(setRows).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    setBusy(true);
    try {
      const u = await partnerAddMember({ name: form.name.trim(), email: form.email.trim() });
      setAdding(false);
      setForm({ name: '', email: '' });
      setCreated({ email: u.email, password: u.tempPassword });
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not add the person');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await partnerRemoveMember(removing.id);
      setRemoving(null);
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not remove');
    } finally {
      setBusy(false);
    }
  };

  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await partnerChangePassword(pw.current, pw.next);
      setPw({ current: '', next: '' });
      toast.success('Password changed. Sign in again on your other devices.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.userMessage : 'Could not change the password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-ink">Team</h1>
          <p className="text-sm text-muted">People at your agency who can sign in to this portal.</p>
        </div>
        {isOwner && (
          <Button size="sm" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> Add person</Button>
        )}
      </div>

      <Card className="overflow-hidden">
        {!rows ? (
          <div className="p-4"><SkeletonRows rows={3} /></div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-sunken text-left text-xs font-semibold uppercase tracking-wide text-muted">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="hidden px-4 py-2.5 sm:table-cell">Last sign-in</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-medium text-ink">{u.name}{u.id === me?.user.id && <span className="text-xs text-muted"> (you)</span>}</div>
                    <div className="text-xs text-muted">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={u.role === 'agency_owner' ? 'violet' : 'neutral'}>{u.role === 'agency_owner' ? 'Owner' : 'Member'}</Badge>
                    {u.status !== 'active' && <Badge tone="danger" className="ml-1">Suspended</Badge>}
                  </td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never'}</td>
                  <td className="px-4 py-3 text-right">
                    {isOwner && u.role !== 'agency_owner' && (
                      <button onClick={() => setRemoving(u)} className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${u.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card>
        <CardHeader title="Your password" description="Changing it signs you out everywhere else." />
        <CardBody>
          <form onSubmit={changePw} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink">Current password</span>
              <input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={field} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink">New password</span>
              <input type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={field} />
            </label>
            <Button type="submit" loading={busy} disabled={!pw.current || pw.next.length < 8}><KeyRound className="h-4 w-4" /> Change</Button>
          </form>
        </CardBody>
      </Card>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a person"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button>
            <Button onClick={add} loading={busy} disabled={!form.name.trim() || !form.email.trim()}>Add</Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Name</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Email</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={field} />
          </label>
          <p className="text-xs text-muted">They can see your clients and commissions, and open client workspaces. Only you can add or remove people.</p>
        </div>
      </Modal>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="Person added"
        footer={<Button onClick={() => setCreated(null)}>Done</Button>}
      >
        {created && (
          <div className="space-y-2 text-sm">
            <p className="text-ink">Send these sign-in details to them. The password is shown only once.</p>
            <div className="rounded-lg bg-sunken p-3 font-mono text-xs text-ink">
              <div>Sign-in: {typeof window !== 'undefined' ? `${window.location.origin}/partner/login` : '/partner/login'}</div>
              <div>Email: {created.email}</div>
              <div>Password: {created.password}</div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        title="Remove this person?"
        message={`${removing?.name ?? ''} will no longer be able to sign in to the partner portal.`}
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
