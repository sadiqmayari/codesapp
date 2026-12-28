'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { SaveBar } from '@/components/ui/save-bar';
import { SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { ALERT_KINDS, ALERT_LABEL, getSettings, saveSettings, type CiSettings } from '@/lib/competitors';
import { fieldCls } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { SettingsNew } from '@/components/new/competitors/settings-new';

export default function CompetitorSettingsPage() {
  const toast = useToast();
  const design = useDesign();
  const [saved, setSaved] = useState<CiSettings | null>(null);
  const [s, setS] = useState<CiSettings | null>(null);
  const [kw, setKw] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getSettings()
      .then((r) => {
        setSaved(r);
        setS(r);
      })
      .catch(() => toast.error('Could not load settings'));
  }, [toast]);

  if (!s || !saved) return <SkeletonCards count={3} />;
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const patch = (p: Partial<CiSettings>) => setS((cur) => (cur ? { ...cur, ...p } : cur));
  const addKw = () => {
    const k = kw.trim().toLowerCase();
    if (!k || s.keywords.includes(k) || s.keywords.length >= 10) return;
    patch({ keywords: [...s.keywords, k] });
    setKw('');
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveSettings(s);
      setSaved(r);
      setS(r);
      toast.success('Saved');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  if (design === 'new')
    return (
      <>
        <SettingsNew s={s} kw={kw} onKw={setKw} onAddKw={addKw} onPatch={patch} />
        <SaveBar dirty={dirty} saving={busy} onSave={() => void save()} onDiscard={() => setS(saved)} />
      </>
    );

  const row = (title: string, desc: string, control: React.ReactNode) => (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-xs text-muted">{desc}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );

  return (
    <div className="max-w-3xl space-y-4">
      <Card>
        <CardHeader title="What is read" description="Store pages and home pages are free. Ads and TikTok/Facebook pages use a paid data service, billed with your Growth Lab / creative usage." />
        <CardBody className="divide-y divide-line">
          {row(
            'Read their stores every',
            'More often = better "selling fast" estimates.',
            <select className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" value={s.storeEveryHours} onChange={(e) => patch({ storeEveryHours: Number(e.target.value) })} aria-label="Store read interval">
              {[1, 3, 6, 12].map((h) => (
                <option key={h} value={h}>
                  {h} hour{h === 1 ? '' : 's'}
                </option>
              ))}
            </select>,
          )}
          {row('Competitor ads', 'Read every competitor\'s Facebook/Instagram ads once a day (paid).', <Switch checked={s.ads} onChange={(v) => patch({ ads: v })} label="Competitor ads" />)}
          {row('Social pages', 'Followers and best posts once a day. Instagram is free through your own Instagram business account; TikTok and Facebook are paid.', <Switch checked={s.social} onChange={(v) => patch({ social: v })} label="Social pages" />)}
          {row('Weekly discovery', 'Look for new brands advertising the same products (paid, ~3 searches a week).', <Switch checked={s.discovery} onChange={(v) => patch({ discovery: v })} label="Weekly discovery" />)}
          {row('Market view', 'Compare your delivery, returns and order size with other CodesApp stores (anonymous, 3+ stores).', <Switch checked={s.market} onChange={(v) => patch({ market: v })} label="Market view" />)}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Discovery keywords" description="Words your customers would search for. Empty = taken from your best-selling products." />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {s.keywords.map((k) => (
              <span key={k} className="inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-ink">
                {k}
                <button aria-label={`Remove ${k}`} onClick={() => patch({ keywords: s.keywords.filter((x) => x !== k) })}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {!s.keywords.length && <span className="text-xs text-muted">Automatic</span>}
          </div>
          <div className="flex gap-2">
            <input
              className={fieldCls}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addKw();
                }
              }}
              placeholder="e.g. lawn suits"
              maxLength={40}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Alerts" description="Which changes pop up as a notification. Everything still shows in What changed." />
        <CardBody className="divide-y divide-line">
          {ALERT_KINDS.map((k) => (
            <div key={k} className="flex items-center justify-between py-2.5">
              <span className="text-sm text-ink">{ALERT_LABEL[k]}</span>
              <Switch size="sm" checked={s.alerts[k]} onChange={(v) => patch({ alerts: { ...s.alerts, [k]: v } })} label={ALERT_LABEL[k]} />
            </div>
          ))}
        </CardBody>
      </Card>

      <SaveBar dirty={dirty} saving={busy} onSave={() => void save()} onDiscard={() => setS(saved)} />
    </div>
  );
}
