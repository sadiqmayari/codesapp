'use client';

import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useDesign } from '@/lib/design';
import { patchProfile, ROLE_HINT, ROLE_LABEL, walletCampaigns, type Autonomy, type GlOverview, type GlRole, type GlSettings, type GlWallet } from '@/lib/growth-lab';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LEVELS: Array<{ key: Autonomy; label: string; hint: string }> = [
  { key: 'suggest', label: 'Suggest', hint: 'Only ideas — you do it' },
  { key: 'approve', label: 'Approve', hint: 'Drafts wait for your OK' },
  { key: 'auto', label: 'Auto', hint: 'Acts alone within limits' },
];

export function SettingsTab({ data, onSaved }: { data: GlOverview; onSaved: (d: GlOverview) => void }) {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [s, setS] = useState<GlSettings>(data.profile.settings);
  const [sprint, setSprint] = useState(data.profile.sprint);
  const [w, setW] = useState<GlWallet>(data.profile.wallet);
  const [camps, setCamps] = useState<Awaited<ReturnType<typeof walletCampaigns>> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void walletCampaigns().then(setCamps).catch(() => setCamps({ currency: data.currency, campaigns: [] }));
  }, [data.currency]);

  const save = async () => {
    setSaving(true);
    try {
      await patchProfile('settings', s as unknown as Record<string, unknown>);
      await patchProfile('sprint', sprint as unknown as Record<string, unknown>);
      const d = await patchProfile('wallet', { ...w, currency: camps?.currency ?? w.currency } as unknown as Record<string, unknown>);
      onSaved(d);
      toast.success('Settings saved');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const g = s.guardrails;
  const num = (label: string, value: number, set: (n: number) => void, hint?: string) => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input type="number" min={0} value={value} onChange={(e) => set(Number(e.target.value) || 0)} className={field} />
      {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
    </label>
  );

  const levels = Object.values(s.autonomy) as Autonomy[];
  const cnt = (k: Autonomy) => levels.filter((x) => x === k).length;
  const NEW_LABEL: Record<Autonomy, string> = { suggest: 'Only suggests', approve: 'Asks first', auto: 'Acts alone' };

  return (
    <div className="space-y-4" data-nka="labform">
      {isNew && (
        <p className="nka-say">
          {s.enabled ? 'The team is on.' : 'The team is off. Nothing is planned or drafted.'} {cnt('auto')} role{cnt('auto') === 1 ? ' acts' : 's act'} alone, {cnt('approve')} ask{cnt('approve') === 1 ? 's' : ''} first, {cnt('suggest')} only suggest{cnt('suggest') === 1 ? 's' : ''}. Turning ads on and anything that fails a check always asks you.
        </p>
      )}
      <Card>
        <CardHeader
          title="Growth Lab"
          description="When on, the team plans every week, drafts work, checks it and asks you before anything risky."
          action={<Switch checked={s.enabled} onChange={(v) => setS({ ...s, enabled: v })} label="Growth Lab on" />}
        />
      </Card>

      <Card>
        <CardHeader title="How much each role may do alone" description="Turning ads on, new campaigns, avatars, a first message to a new group and anything that failed a check ALWAYS ask you — whatever you pick here." />
        <CardBody className="space-y-2">
          {(Object.keys(s.autonomy) as GlRole[]).map((r) => (
            <div key={r} className="flex flex-col gap-2 rounded-lg border border-line p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{ROLE_LABEL[r]}</p>
                <p className="text-xs text-muted">{ROLE_HINT[r]}</p>
                {isNew && <p className="text-xs font-semibold text-ink">{LEVELS.find((l) => l.key === s.autonomy[r])?.hint}</p>}
              </div>
              <div className="inline-flex rounded-lg border border-line p-0.5" data-nka="levels" role="group" aria-label={`How much ${ROLE_LABEL[r]} may do alone`}>
                {LEVELS.map((l) => (
                  <button
                    key={l.key}
                    title={l.hint}
                    type="button"
                    aria-pressed={s.autonomy[r] === l.key}
                    onClick={() => setS({ ...s, autonomy: { ...s.autonomy, [r]: l.key } })}
                    className={cn('rounded-md px-3 py-1 text-xs font-semibold', s.autonomy[r] === l.key ? 'bg-violet-600 text-white' : 'text-muted hover:text-ink')}
                  >
                    {isNew ? NEW_LABEL[l.key] : l.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Limits the team can never pass" />
        <CardBody className="grid gap-3 sm:grid-cols-3">
          {num('Max budget change per step (%)', g.maxBudgetStepPct, (n) => setS({ ...s, guardrails: { ...g, maxBudgetStepPct: n } }), 'Meta resets learning above ~20%')}
          {num('Max new ad spend per week', g.maxWeeklyNewSpend, (n) => setS({ ...s, guardrails: { ...g, maxWeeklyNewSpend: n } }), '0 = no cap (still asks)')}
          {num('Max discount it may offer (%)', g.maxDiscountPct, (n) => setS({ ...s, guardrails: { ...g, maxDiscountPct: n } }))}
          {num('Days between WhatsApp broadcasts', g.broadcastGapDays, (n) => setS({ ...s, guardrails: { ...g, broadcastGapDays: n } }))}
          {num('Max posts per day', g.maxPostsPerDay, (n) => setS({ ...s, guardrails: { ...g, maxPostsPerDay: n } }))}
          {num('Monthly creative budget (USD)', Math.round(s.monthlyGenCapCents / 100), (n) => setS({ ...s, monthlyGenCapCents: n * 100 }), `0 = CodesApp’s limit ($${(data.usage.capCents / 100).toFixed(0)}). Billed on your invoice.`)}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Weekly rhythm" />
        <CardBody className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted">Plan day</span>
            <select value={s.planDay} onChange={(e) => setS({ ...s, planDay: Number(e.target.value) })} className={field}>
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </label>
          {num('Plan hour (0–23)', s.planHour, (n) => setS({ ...s, planHour: Math.min(23, n) }))}
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted">Posting times</span>
            <input defaultValue={s.postTimes.join(', ')} onBlur={(e) => setS({ ...s, postTimes: e.target.value.split(',').map((x) => x.trim()).filter((x) => /^\d{2}:\d{2}$/.test(x)) })} className={field} />
          </label>
          {num('Videos per week', s.videosPerWeek, (n) => setS({ ...s, videosPerWeek: n }))}
          {num('Images per week', s.imagesPerWeek, (n) => setS({ ...s, imagesPerWeek: n }))}
          {num('Posts per week', s.postsPerWeek, (n) => setS({ ...s, postsPerWeek: n }))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="90-day sprint" description="Set a monthly net sales target and a start date; the Strategist paces every week against it." action={<Switch checked={sprint.enabled} onChange={(v) => setSprint({ ...sprint, enabled: v })} label="Sprint on" />} />
        {sprint.enabled && (
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted">Start date</span>
              <input type="date" value={sprint.startDate ?? ''} onChange={(e) => setSprint({ ...sprint, startDate: e.target.value || null })} className={field} />
            </label>
            {num(`Monthly net sales target (${data.currency})`, sprint.monthlyTarget, (n) => setSprint({ ...sprint, monthlyTarget: n }))}
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Growth wallet"
          description="Give the team a budget and one campaign. It tests creatives, pauses losers, and grows the budget only from profit after returns."
          action={<Switch checked={w.enabled} onChange={(v) => setW({ ...w, enabled: v })} label="Wallet on" />}
        />
        {w.enabled && (
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-muted">Campaign it manages</span>
              <select value={w.campaignId ?? ''} onChange={(e) => setW({ ...w, campaignId: e.target.value || null })} className={field}>
                <option value="">Pick a campaign</option>
                {camps?.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · {c.platform} · {c.status ?? ''} · spent {c.spend30} in 30d</option>
                ))}
              </select>
            </label>
            {num(`Starting budget (${camps?.currency ?? w.currency})`, w.budget, (n) => setW({ ...w, budget: n }), 'e.g. 10000')}
            {num(`Monthly ceiling (${camps?.currency ?? w.currency})`, w.monthlyCeiling, (n) => setW({ ...w, monthlyCeiling: n }), '0 = no ceiling')}
            {num('Reinvest % of profit', w.reinvestPct, (n) => setW({ ...w, reinvestPct: Math.min(100, n) }))}
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted">Scaling</span>
              <select value={w.mode} onChange={(e) => setW({ ...w, mode: e.target.value as 'auto' | 'approve' })} className={field}>
                <option value="approve">Ask me before raising budgets</option>
                <option value="auto">Raise budgets on proof (within limits)</option>
              </select>
            </label>
          </CardBody>
        )}
      </Card>

      <div className={isNew ? 'nka-savebar' : 'flex justify-end'}>
        <Button onClick={save} loading={saving}>Save settings</Button>
      </div>
    </div>
  );
}
