'use client';

import { useCallback, useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { Waiting } from '@/components/partner/parts';
import { TextField } from '@/components/outside/auth';
import { useToast } from '@/components/toast';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import {
  partnerAddMember,
  partnerChangePassword,
  partnerRemoveMember,
  partnerTeam,
  type AgencyLogin,
} from '@/lib/agency';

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
    <>
      <div className="ou-ph ou-client">
        <div><h1>Team</h1><p>People at your agency who can sign in here.</p></div>
        {isOwner && <button type="button" className="ou-btn go" onClick={() => setAdding(true)}><UserPlus size={19} /> Add person</button>}
      </div>

      <div className="ou-twos">
        <section className="ou-card">
          {!rows ? <Waiting /> : (
            <ul className="ou-rows">
              {rows.map((u) => (
                <li key={u.id}>
                  <span className="ou-av" aria-hidden="true">{u.name.trim().charAt(0).toUpperCase()}</span>
                  <span className="ou-grow">
                    <b>{u.name}{u.id === me?.user.id ? ' (you)' : ''}</b>
                    <span className="ou-mut ou-any">{u.email}</span>
                    <span className="ou-mut">{u.role === 'agency_owner' ? 'Owner' : 'Member'}{u.status !== 'active' ? ', suspended' : ''}. {u.last_login_at ? `Last here ${fmtDateTime(u.last_login_at)}` : 'Has not signed in yet'}</span>
                  </span>
                  {isOwner && u.role !== 'agency_owner' && (
                    <button type="button" onClick={() => setRemoving(u)} className="ou-ib stop" aria-label={`Remove ${u.name}`}><Trash2 size={20} /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ou-card">
          <h2>Your password</h2>
          <p className="ou-mut">Changing it signs you out everywhere else.</p>
          <form onSubmit={changePw} className="ou-fields">
            <TextField id="pw-now" label="Current password" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <TextField id="pw-new" label="New password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <button type="submit" className="ou-btn ink" disabled={busy || !pw.current || pw.next.length < 8}>Change password</button>
          </form>
        </section>
      </div>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a person"
        footer={
          <>
            <button type="button" className="ou-btn sm" onClick={() => setAdding(false)}>Cancel</button>
            <button type="button" className="ou-btn go sm" onClick={add} disabled={busy || !form.name.trim() || !form.email.trim()}>{busy ? 'Adding…' : 'Add person'}</button>
          </>
        }
      >
        <div className="ou-fields">
          <TextField id="add-name" label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextField id="add-email" label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <p className="ou-mut">They can see your clients and commission, and open client workspaces. Only you can add or remove people.</p>
        </div>
      </Modal>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="Person added"
        footer={<button type="button" className="ou-btn go sm" onClick={() => setCreated(null)}>Done</button>}
      >
        {created && (
          <div className="ou-fields">
            <p>Send these sign-in details to them. The password is shown only once.</p>
            <dl className="ou-creds">
              <div><dt>Sign in at</dt><dd>{typeof window !== 'undefined' ? `${window.location.origin}/partner/login` : '/partner/login'}</dd></div>
              <div><dt>Email</dt><dd>{created.email}</dd></div>
              <div><dt>Password</dt><dd>{created.password}</dd></div>
            </dl>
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
    </>
  );
}
