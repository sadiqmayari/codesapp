'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Eye, Loader2, ShieldAlert, Zap } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { ApiError, apiFetch } from '@/lib/api';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { cn } from '@/lib/utils';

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

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-sunken px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <div className="mb-5 flex justify-center"><CodesAppLogo /></div>
        {error ? (
          <div className="text-center">
            <ShieldAlert className="mx-auto mb-2 text-red-500" size={28} />
            <h1 className="text-base font-bold text-ink">Can&apos;t connect</h1>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <a href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-violet-600 hover:underline">Go to CodesApp</a>
          </div>
        ) : !info ? (
          <div className="flex justify-center py-10 text-muted"><Loader2 className="animate-spin" size={22} /></div>
        ) : (
          <>
            <h1 className="text-center text-lg font-bold text-ink"><span className="text-violet-600">{info.clientName}</span> wants to use CodesApp</h1>
            <p className="mt-1 text-center text-sm text-muted">
              As <b className="text-ink">{info.user}</b> in <b className="text-ink">{info.workspace}</b>
            </p>

            <div className="mt-5 space-y-2">
              <button type="button" onClick={() => setScope('read')}
                className={cn('flex w-full items-start gap-3 rounded-xl border p-3 text-left', scope === 'read' ? 'border-violet-400 bg-violet-50/60 dark:bg-violet-950/30' : 'border-line')}>
                <Eye size={18} className="mt-0.5 shrink-0 text-violet-500" />
                <span>
                  <span className="block text-sm font-semibold text-ink">Read and preview</span>
                  <span className="block text-xs text-muted">Your ads and sales numbers, rules, playbooks. It can preview ad changes but never makes them.</span>
                </span>
              </button>
              <button type="button" disabled={!info.publishAllowed} onClick={() => setScope('publish')}
                className={cn('flex w-full items-start gap-3 rounded-xl border p-3 text-left disabled:opacity-50', scope === 'publish' ? 'border-amber-400 bg-amber-50/60 dark:bg-amber-950/30' : 'border-line')}>
                <Zap size={18} className="mt-0.5 shrink-0 text-amber-500" />
                <span>
                  <span className="block text-sm font-semibold text-ink">Also change ads</span>
                  <span className="block text-xs text-muted">
                    {info.publishAllowed
                      ? 'Change budgets, pause or turn on ads — only after you say yes in the chat. Max 10 changes at a time, 10 an hour, each one logged with Undo.'
                      : 'Not available: ad publishing is off for this workspace or you can’t manage ads.'}
                  </span>
                </span>
              </button>
            </div>

            <ul className="mt-4 space-y-1 text-xs text-muted">
              <li className="flex gap-1.5"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" />No passwords or customer chats are shared.</li>
              <li className="flex gap-1.5"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" />Disconnect any time in Growth → Connections.</li>
              <li className="flex gap-1.5"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" />You&apos;ll go back to {info.redirectHost}.</li>
            </ul>

            <div className="mt-5 flex gap-2">
              <button type="button" disabled={busy} onClick={() => window.location.assign(info.denyUrl)}
                className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50">Cancel</button>
              <button type="button" disabled={busy} onClick={allow}
                className="flex-1 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
                {busy ? 'Connecting…' : 'Allow'}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
