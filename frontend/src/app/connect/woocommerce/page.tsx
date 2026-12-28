'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/auth-context';
import { ApiError, apiFetch } from '@/lib/api';
import { AuthPage } from '@/components/outside/auth';
import '@/components/outside/pages.css';

interface Info {
  site: string;
  workspace: string;
  reconnect: boolean;
}

const KEYS = ['site', 'name', 'return', 'state', 'challenge'] as const;

/**
 * Approval page of the CodesApp WordPress plugin: the store owner checks which
 * store joins which workspace, then goes back to their own wp-admin.
 */
export default function ConnectWooCommercePage() {
  const { user, loading } = useAuth();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const params = useMemo(() => {
    if (typeof window === 'undefined') return {} as Record<string, string>;
    const q = new URLSearchParams(window.location.search);
    return Object.fromEntries(KEYS.map((k) => [k, q.get(k) ?? ''])) as Record<string, string>;
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      window.location.assign(`/login?next=${encodeURIComponent(`/connect/woocommerce${window.location.search}`)}`);
      return;
    }
    apiFetch<Info>('/shopify/woo-plugin/connect', {
      params: { site: params.site, return: params.return },
      noOnboardingRedirect: true,
    })
      .then(setInfo)
      .catch((e) =>
        setError(
          e instanceof ApiError && e.status === 403
            ? 'Only an owner or admin of the workspace can connect a store.'
            : e instanceof ApiError
              ? e.userMessage
              : 'This connection request could not be checked.',
        ),
      );
  }, [loading, user, params]);

  const approve = async () => {
    setBusy(true);
    try {
      const r = await apiFetch<{ redirect: string }>('/shopify/woo-plugin/connect', {
        method: 'POST',
        body: params,
        noOnboardingRedirect: true,
      });
      window.location.assign(r.redirect);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError ? e.userMessage : 'Could not connect. Try again.');
    }
  };

  if (error) {
    return (
      <AuthPage title="This store can't connect" sub={error}>
        <a href="/dashboard" className="ou-btn ink full">Go to CodesApp</a>
      </AuthPage>
    );
  }
  if (!info) return <div className="ou ou-desk ou-wait" role="status" aria-label="Loading"><i /></div>;

  const host = info.site.replace(/^https:\/\//, '');
  // `return` was checked by the server to be this site's own wp-admin.
  const cancel = `${params.return}${params.return.includes('?') ? '&' : '?'}ca_state=${encodeURIComponent(params.state)}`;

  return (
    <AuthPage title={info.reconnect ? 'Connect this store again?' : 'Connect this store?'} sub={<><b>{host}</b> will join <b>{info.workspace}</b>.</>}>
      <p className="ou-mut">
        CodesApp will read and change this store&apos;s products, stock, orders and customers. Orders from the last 30 days
        are copied now, and new ones arrive on their own. No WhatsApp messages are sent for the copied orders.
      </p>
      <p className="ou-mut">Only connect a store you own. You can disconnect any time from WordPress.</p>
      <div className="ou-row">
        <button type="button" className="ou-btn ou-grow" disabled={busy} onClick={() => window.location.assign(cancel)}>Cancel</button>
        <button type="button" className="ou-btn go ou-grow" disabled={busy} onClick={approve}>{busy ? 'Connecting…' : 'Connect store'}</button>
      </div>
    </AuthPage>
  );
}
