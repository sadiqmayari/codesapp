'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { KPI_LABEL, KPI_ORDER, marketingPlanApi, PLAN_BASIS_LABEL, REACH_LABEL, type Kpi, type PlanBasis, type PlanSettings, type PlanSettingsView, type ReachSource } from '@/lib/marketing-plan';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { SideSheet } from '@/components/ui/side-sheet';
import { SkeletonRows } from '@/components/ui/skeleton';
import { NumCell, td, th } from '@/components/growth/targets/parts';

const sel = 'mt-1 block h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink';
const BASIS_HINT: Record<PlanBasis, string> = {
  gross: 'Every order placed, before discounts. Known on the day.',
  net: 'After discounts, cancelled and returned orders, in the month of the order.',
  ship: 'Shipped in the month minus returns received in it, as in Profit and loss.',
};
const REACH_HINT: Record<ReachSource, string> = {
  reach: 'How many people saw posts, reels and stories. Instagram only.',
  views: 'How often they were seen. Instagram and Facebook.',
  accounts: 'What the Instagram app calls accounts reached. Mostly ads.',
  typed: 'Somebody types the number every month.',
};
const pct = (v: number) => Math.round(v * 1000) / 10;

/** Weights, limits, who owns a goal and who writes learnings. */
export function SettingsSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<PlanSettingsView | null>(null);
  const [s, setS] = useState<PlanSettings | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setS(null);
    marketingPlanApi.settings().then((r) => { setV(r); setS(r.settings); }).catch(() => { toast.error('Could not load the settings.'); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const total = s ? KPI_ORDER.reduce((a, k) => a + pct(s.weights[k]), 0) : 100;
  const off = Math.abs(total - 100) > 0.05;
  const save = async () => {
    if (!s) return;
    setSaving(true);
    try {
      await marketingPlanApi.saveSettings(s);
      toast.success('Settings saved');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the settings.');
    } finally {
      setSaving(false);
    }
  };
  const num = (key: 'weights' | 'tolerance', k: Kpi) => (x: number | null) => setS((o) => o && { ...o, [key]: { ...o[key], [k]: (x ?? 0) / 100 } });

  return (
    <SideSheet open={open} onClose={onClose} title="Scorecard settings" width="lg" footer={<div className="flex items-center justify-between gap-3">{off ? <span className="text-sm font-semibold text-red-600">Weights make {total.toFixed(1)}%, not 100%</span> : <span />}<Button loading={saving} disabled={!s || off} onClick={() => void save()}>Save settings</Button></div>}>
      {!s || !v ? <SkeletonRows rows={8} /> : (
        <div className="space-y-6">
          <section>
            <h3 className="text-sm font-bold text-ink">Sales figure</h3>
            <div className="mt-2 space-y-2">
              {(Object.keys(PLAN_BASIS_LABEL) as PlanBasis[]).map((b) => (
                <label key={b} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-[:checked]:border-ink">
                  <input type="radio" name="basis" checked={s.basis === b} onChange={() => setS({ ...s, basis: b })} className="mt-0.5 h-5 w-5 accent-brand-600" />
                  <span className="text-sm text-ink"><b>{PLAN_BASIS_LABEL[b]}</b><span className="block text-muted">{BASIS_HINT[b]}</span></span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">Your sales target is converted to this figure by itself. Closed months keep the figure they were closed with.</p>
          </section>
          <section>
            <h3 className="text-sm font-bold text-ink">Goals</h3>
            <div className="mt-1 overflow-x-auto">
              <table data-keep-table className="w-full" style={{ minWidth: 480 }}>
                <thead><tr><th className={th}>Goal</th><th className={th}>Weight</th><th className={th}>Hit if short by up to</th><th className={th}>Owner</th></tr></thead>
                <tbody>
                  {KPI_ORDER.map((k) => (
                    <tr key={k}>
                      <td className={td}>{KPI_LABEL[k]}</td>
                      <td className={td}><NumCell id={`w-${k}`} label={`Weight, ${KPI_LABEL[k]}`} narrow suffix="%" value={pct(s.weights[k])} onChange={num('weights', k)} /></td>
                      <td className={td}><NumCell id={`x-${k}`} label={`Limit, ${KPI_LABEL[k]}`} narrow suffix="%" value={pct(s.tolerance[k])} onChange={num('tolerance', k)} /></td>
                      <td className={td}>
                        <select aria-label={`Owner of ${KPI_LABEL[k]}`} value={s.owners[k] ?? ''} onChange={(e) => setS({ ...s, owners: { ...s.owners, [k]: e.target.value ? Number(e.target.value) : undefined } })} className="h-10 w-36 rounded-lg border border-line bg-surface px-2 text-sm text-ink">
                          <option value="">Nobody</option>{v.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm text-ink">Close counts up to <span className="w-24"><NumCell id="close" label="Close margin" narrow suffix="%" value={pct(s.close)} onChange={(x) => setS({ ...s, close: (x ?? 0) / 100 })} /></span> further below.</div>
          </section>
          <section>
            <h3 className="text-sm font-bold text-ink">Organic reach</h3>
            <p className="text-xs text-muted">Use the same number your target was made with. The reach goal on the scorecard shows all three for each month.</p>
            <div className="mt-2 space-y-2">
              {(['reach', 'views', 'accounts', 'typed'] as ReachSource[]).map((k) => (
                <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-[:checked]:border-ink">
                  <input type="radio" name="reach" checked={s.reachSource === k} onChange={() => setS({ ...s, reachSource: k })} className="mt-0.5 h-5 w-5 accent-brand-600" />
                  <span className="text-sm text-ink"><b>{REACH_LABEL[k]}</b><span className="block text-muted">{REACH_HINT[k]}</span></span>
                </label>
              ))}
            </div>
            {s.reachSource !== 'typed' && !v.pages.length && <p className="mt-2 text-sm text-muted">No Facebook or Instagram account is connected yet. Connect one in Settings.</p>}
            {s.reachSource !== 'typed' && v.brands.length > 1 && v.pages.map((p) => (
              <label key={p.id} className="mt-3 block text-xs font-semibold text-muted">{p.name} counts for
                <select value={s.reachBrands[p.id] ?? p.brandId ?? 0} onChange={(e) => setS({ ...s, reachBrands: { ...s.reachBrands, [p.id]: Number(e.target.value) } })} className={sel}><option value={0}>All brands together only</option>{v.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
              </label>
            ))}
          </section>
          <section>
            <h3 className="text-sm font-bold text-ink">PR and content budget</h3>
            <p className="text-xs text-muted">A share of the sales target. What was spent comes from Expenses.</p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              {([['prRatio', 'prCategoryId', 'PR'], ['creativeRatio', 'creativeCategoryId', 'Content creation']] as const).map(([r, c, label]) => (
                <div key={r}>
                  <span className="text-sm font-semibold text-ink">{label}</span>
                  <div className="mt-1"><NumCell id={r} label={`${label}, percent of sales target`} suffix="%" value={pct(s[r])} onChange={(x) => setS({ ...s, [r]: (x ?? 0) / 100 })} /></div>
                  <label className="mt-2 block text-xs font-semibold text-muted">Expense category
                    <select value={s[c] ?? ''} onChange={(e) => setS({ ...s, [c]: e.target.value ? Number(e.target.value) : null })} className={sel}><option value="">Find it by name</option>{v.categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                  </label>
                </div>
              ))}
            </div>
          </section>
          <section>
            <h3 className="text-sm font-bold text-ink">Who writes learnings</h3>
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {v.people.map((p) => (
                <li key={p.id}><label className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 text-sm text-ink"><input type="checkbox" checked={s.learners.includes(p.id)} onChange={(e) => setS({ ...s, learners: e.target.checked ? [...s.learners, p.id] : s.learners.filter((x) => x !== p.id) })} className="h-5 w-5 accent-brand-600" />{p.name}</label></li>
              ))}
            </ul>
            <div className="mt-3 flex items-center gap-2 text-sm text-ink">Each writes <span className="w-20"><NumCell id="per" label="Learnings a month" narrow value={s.perLearner} onChange={(x) => setS({ ...s, perLearner: Math.max(1, Math.round(x ?? 1)) })} /></span> a month.</div>
          </section>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink"><input type="checkbox" checked={s.weekly} onChange={(e) => setS({ ...s, weekly: e.target.checked })} className="h-5 w-5 accent-brand-600" />Send the review to owners and admins by email, Mondays at 9:00</label>
        </div>
      )}
    </SideSheet>
  );
}
