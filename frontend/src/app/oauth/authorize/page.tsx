'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { ApiError, apiFetch } from '@/lib/api';
import { AuthPage } from '@/components/outside/auth';
import '@/components/outside/pages.css';

interface Info {
  clientName: string;
  redirectHost: string;
  workspace: string;
  user: string;
  requestedScope: 'read' | 'publish';
  publishAllowed: boolean;
  denyUrl: string;
  redirectError?: string;
}

const KEYS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const;

/**
 * OAuth consent for the CodesApp MCP server — what claude.ai (or another MCP
 * app) shows when someone adds CodesApp as a connector. The person picks
 * read-only or publish access; nothing is shared until they press Allow.
 */
export default function OAuthAuthorizePage() {
  const { user, loading } = useAuth();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<'read' | 'publish'>('read');
  const [busy, setBusy] = useState(false);

  const params = useMemo(() => {
    if (typeof window === 'undefined') return {} as Record<string, string>;
    const q = new URLSearchParams(window.location.search);
    return Object.fromEntries(KEYS.map((k) => [k, q.get(k) ?? '']).filter(([, v]) => v !== '')) as Record<string, string>;
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      window.location.assign(`/login?next=${encodeURIComponent(`/oauth/authorize${window.location.search}`)}`);
      return;
    }
    apiFetch<Info>('/oauth/authorize', { params, noOnboardingRedirect: true })
      .then((r) => {
        if (r.redirectError) {
          window.location.assign(r.redirectError);
          return;
        }
        setInfo(r);
        setScope(r.requestedScope === 'publish' && r.publishAllowed ? 'publish' : 'read');
      })
      .catch((e) => setError(e instanceof ApiError ? e.userMessage : 'This connection request could not be checked.'));
  }, [loading, user, params]);

  const allow = async () => {
    setBusy(true);
    try {
      const r = await apiFetch<{ redirect: string }>('/oauth/authorize', { method: 'POST', body: { ...params, grant_scope: scope }, noOnboardingRedirect: true });
      window.location.assign(r.redirect);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError ? e.userMessage : 'Could not connect. Try again.');
    }
  };

  if (error) {
    return (
      <AuthPage title="This app can't connect" sub={error}>
        <a href="/dashboard" className="ou-btn ink full">Go to CodesApp</a>
      </AuthPage>
    );
  }
  if (!info) return <div className="ou ou-desk ou-wait" role="status" aria-label="Loading"><i /></div>;

  return (
    <AuthPage title={`${info.clientName} wants to use CodesApp`} sub={<>As <b>{info.user}</b> in <b>{info.workspace}</b>.</>}>
      <div className="ou-opts" role="radiogroup" aria-label="What it may do">
        <button type="button" role="radio" aria-checked={scope === 'read'} onClick={() => setScope('read')}>
          <b>Read and preview</b>
          <span>Your ads and sales numbers, rules, playbooks. It can preview ad changes but never makes them.</span>
        </button>
        <button type="button" role="radio" aria-checked={scope === 'publish'} disabled={!info.publishAllowed} onClick={() => setScope('publish')}>
          <b>Also change ads</b>
          <span>
            {info.publishAllowed
              ? 'Change budgets, pause or turn on ads, only after you say yes in the chat. At most 10 changes at a time and 10 an hour, each one logged with Undo.'
              : 'Not available: ad publishing is off for this workspace or you can’t manage ads.'}
          </span>
        </button>
      </div>
      <p className="ou-mut">No passwords or customer chats are shared. Disconnect any time in Growth, Connections. You will go back to {info.redirectHost}.</p>
      <div className="ou-row">
        <button type="button" className="ou-btn ou-grow" disabled={busy} onClick={() => window.location.assign(info.denyUrl)}>Cancel</button>
        <button type="button" className="ou-btn go ou-grow" disabled={busy} onClick={allow}>{busy ? 'Connecting…' : 'Allow'}</button>
      </div>
    </AuthPage>
  );
}
