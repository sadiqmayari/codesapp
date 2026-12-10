'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { SaCard, SaPageHeader, SaSpinner } from '../_components/sa-ui';

export const dynamic = 'force-dynamic';

interface Data {
  period: string;
  providers: Record<string, string>;
  defaultCapCents: number;
  tenants: Array<{ companyId: number; name: string; capCents: number | null; costMicros: number; byProvider: Record<string, number> }>;
}

const LABEL: Record<string, string> = {
  heygen: 'HeyGen (avatar video)',
  higgsfield: 'Higgsfield (product video)',
  elevenlabs: 'ElevenLabs (voice)',
  openai: 'AI images',
  adlibrary: 'Competitor ad data',
};
const usd = (m: number) => `$${(m / 1e6).toFixed(2)}`;

/** Growth Lab generation: provider kill switches, default cap, cost per tenant + per-tenant ceiling. */
export default function SuperAdminGrowthLabPage() {
  const router = useRouter();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [cap, setCap] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<Data>('/super-admin/growth-lab', { noOnboardingRedirect: true });
      setD(r);
      setCap(String(Math.round(r.defaultCapCents / 100)));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        router.replace('/super-admin/login');
        return;
      }
      setError(e instanceof ApiError ? e.userMessage : 'Failed to load');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async (body: Record<string, unknown>) => {
    try {
      setD(await apiFetch<Data>('/super-admin/growth-lab', { method: 'PATCH', body, noOnboardingRedirect: true }));
    } catch (e) {
      setError(e instanceof ApiError ? e.userMessage : 'Failed to save');
    }
  };

  const setTenantCap = async (companyId: number, dollars: string) => {
    const v = dollars.trim() === '' ? null : Math.round(Number(dollars) * 100);
    await apiFetch(`/super-admin/clients/${companyId}/growth-lab-cap`, { method: 'PATCH', body: { capCents: v }, noOnboardingRedirect: true }).catch(() => null);
    void load();
  };

  return (
    <div className="sa-content">
      <SaPageHeader title="Growth Lab" subtitle="Creative generation runs on CodesApp's provider keys and is billed to each tenant (raw cost × AI price multiplier)." />
      {error && <p style={{ color: 'var(--sa-crit)' }}>{error}</p>}
      {!d ? (
        <SaSpinner />
      ) : (
        <>
          <SaCard title="Providers">
            <div style={{ display: 'grid', gap: 8 }}>
              {Object.entries(d.providers).map(([k, v]) => (
                <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="checkbox" checked={v !== 'off'} onChange={(e) => save({ providers: { [k]: e.target.checked ? 'on' : 'off' } })} />
                  <span>{LABEL[k] ?? k}</span>
                  <span className="sa-faint">{v !== 'off' ? 'on' : 'off'}</span>
                </label>
              ))}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <span>Default monthly cap per tenant (USD)</span>
                <input className="sa-input" style={{ width: 110 }} value={cap} onChange={(e) => setCap(e.target.value)} />
                <button className="sa-btn primary" onClick={() => save({ defaultCapCents: Math.round(Number(cap) * 100) })}>Save</button>
              </div>
            </div>
          </SaCard>
          <SaCard title={`Cost this month (${d.period})`} bodyClassName="">
            <div className="sa-table-wrap">
              <table className="sa-table" style={{ minWidth: 720 }}>
                <thead>
                  <tr>
                    <th>Tenant</th>
                    <th className="n">Raw cost</th>
                    <th>By provider</th>
                    <th>Cap (USD, blank = default)</th>
                  </tr>
                </thead>
                <tbody>
                  {d.tenants.map((t) => (
                    <tr key={t.companyId}>
                      <td>{t.name} <span className="sa-faint">#{t.companyId}</span></td>
                      <td className="n">{usd(t.costMicros)}</td>
                      <td className="sa-faint">{Object.entries(t.byProvider).map(([p, m]) => `${p} ${usd(m)}`).join(' · ')}</td>
                      <td>
                        <input
                          className="sa-input"
                          style={{ width: 100 }}
                          defaultValue={t.capCents == null ? '' : String(t.capCents / 100)}
                          onBlur={(e) => void setTenantCap(t.companyId, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                  {!d.tenants.length && (
                    <tr>
                      <td colSpan={4} className="sa-faint">No generation this month.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SaCard>
        </>
      )}
    </div>
  );
}
