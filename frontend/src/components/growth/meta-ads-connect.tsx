'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Plug } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useToast } from '@/components/toast';
import { Modal } from '@/components/ui/modal';
import { growthApi, type MetaAdAccountChoice } from '@/lib/growth';
import { facebookAdsLogin } from '@/lib/meta-connect';

type Cfg = Awaited<ReturnType<typeof growthApi.metaOAuthConfig>>;
type Pick = { pickId: string; accounts: MetaAdAccountChoice[]; canManage: boolean; missing: string[] };

import { useDesign } from '@/lib/design';

const err = (e: unknown, fb: string) => (e instanceof ApiError ? e.userMessage : e instanceof Error ? e.message : fb);

/**
 * "Connect with Facebook" for Meta ad accounts — CodesApp's own Meta app.
 * Popup (Facebook Login for Business, ads configuration) → server swaps the
 * code and lists the granted ad accounts → the owner picks which to bring in.
 * Renders nothing when the server has no ads configuration (manual form stays).
 */
export function MetaAdsConnect({ connectedIds, onConnected }: { connectedIds: string[]; onConnected: () => void }) {
  const toast = useToast();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [stores, setStores] = useState<Array<{ id: number; label: string }>>([]);
  const [storeId, setStoreId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const isNew = useDesign() === 'new';

  useEffect(() => {
    growthApi.metaOAuthConfig().then(setCfg).catch(() => setCfg(null));
  }, []);

  if (!cfg?.available) return null;

  const start = async () => {
    setBusy(true);
    try {
      const code = await facebookAdsLogin(cfg);
      const r = await growthApi.metaExchange(code);
      setPick(r);
      setChosen(new Set(r.accounts.filter((a) => a.active).map((a) => a.id)));
      apiFetch<Array<{ id: number; label: string }>>('/shopify/stores').then((s) => setStores(Array.isArray(s) ? s : [])).catch(() => setStores([]));
    } catch (e) {
      toast.error(err(e, 'Facebook sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    if (!pick || chosen.size === 0) return;
    setSaving(true);
    try {
      const r = await growthApi.metaConnect({ pickId: pick.pickId, accountIds: Array.from(chosen), storeId });
      if (r.connected) toast.success(`Connected ${r.connected} Meta ad account${r.connected === 1 ? '' : 's'} — pulling the last 90 days`);
      for (const f of r.failed) toast.error(`${f.accountId}: ${f.error}`);
      if (r.connected) {
        setPick(null);
        onConnected();
      }
    } catch (e) {
      toast.error(err(e, 'Could not connect'));
    } finally {
      setSaving(false);
    }
  };

  const already = new Set(connectedIds);

  const modalEl = (
      <Modal open={!!pick} onClose={() => setPick(null)} title="Choose Meta ad accounts"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPick(null)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink">Cancel</button>
            <button type="button" disabled={saving || chosen.size === 0} onClick={() => void connect()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} Connect {chosen.size || ''}
            </button>
          </div>
        }>
        {pick && (
          <div className="space-y-3">
            {!pick.canManage && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                Facebook gave read-only access (no ads_management), so reports will work but editing and creating ads won&apos;t. Connect again and allow managing ads to turn that on.
              </p>
            )}
            {pick.accounts.length === 0 ? (
              <p className="text-sm text-muted">This Facebook login has no ad accounts. Sign in with a person who has access in Ads Manager, and tick the ad accounts on Facebook&apos;s screen.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {pick.accounts.map((a) => (
                  <li key={a.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                      <input type="checkbox" checked={chosen.has(a.id)} onChange={(e) => {
                        const next = new Set(chosen);
                        if (e.target.checked) next.add(a.id); else next.delete(a.id);
                        setChosen(next);
                      }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{a.name ?? 'Meta ad account'}</span>
                        <span className="block truncate text-xs text-muted">
                          {a.id}{a.business ? ` · ${a.business}` : ''}{a.currency ? ` · ${a.currency}` : ''}
                        </span>
                      </span>
                      {already.has(a.id) && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">Connected</span>}
                      {a.status && !a.active && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">{a.status}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {stores.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-ink">
                Store
                <select value={storeId ?? ''} onChange={(e) => setStoreId(e.target.value ? Number(e.target.value) : null)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm">
                  <option value="">All stores</option>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            )}
            <p className="text-xs text-muted">Picking an account that is already connected switches it to this Facebook login.</p>
          </div>
        )}
      </Modal>
  );

  if (isNew) {
    return (
      <div>
        <p className="nka-sm nka-muted">Sign in with Facebook and tick the ad accounts CodesApp may use. There is no token to copy.</p>
        <div className="nka-foot">
          <button type="button" className="nka-btn ink nka-grow" disabled={busy} onClick={() => void start()}>{busy ? 'Opening Facebook…' : 'Connect with Facebook'}</button>
        </div>
        {modalEl}
      </div>
    );
  }

  return (
    <div className="sm:col-start-2">
      <p className="mb-2 text-sm text-muted">
        Sign in with Facebook and tick the ad accounts CodesApp may use. Spend, campaigns and results sync into Growth, and you can edit and create ads from CodesApp. No token to copy.
      </p>
      <button type="button" disabled={busy} onClick={() => void start()}
        className="inline-flex items-center gap-2 rounded-lg bg-[#1877f2] px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <FacebookF />} Connect with Facebook
      </button>
      <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Or connect with an ad account id and a System User token below.</p>

      {modalEl}
    </div>
  );
}

function FacebookF() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.7V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1v2.4H7.7V14h2.7v8h3.1z" />
    </svg>
  );
}
