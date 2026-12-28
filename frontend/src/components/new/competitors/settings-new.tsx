'use client';

import { X } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { ALERT_KINDS, ALERT_LABEL, type CiSettings } from '@/lib/competitors';

/** New design: competitor settings. The page owns the draft, the save bar and the request. */
export function SettingsNew({
  s,
  kw,
  onKw,
  onAddKw,
  onPatch,
}: {
  s: CiSettings;
  kw: string;
  onKw: (v: string) => void;
  onAddKw: () => void;
  onPatch: (p: Partial<CiSettings>) => void;
}) {
  const row = (title: string, desc: string, control: React.ReactNode) => (
    <div className="nkq-set">
      <div>
        <b>{title}</b>
        <small>{desc}</small>
      </div>
      <div>{control}</div>
    </div>
  );
  return (
    <div className="nkq-stack nkq-narrow">
      <section className="nk-card nk-flush">
        <div className="nk-card-h">
          <h2>What is read</h2>
        </div>
        <p className="nkq-sm nkq-muted" style={{ padding: '0 16px 10px' }}>
          Store pages and home pages are free. Ads and TikTok/Facebook pages use a paid data service, billed with your Growth Lab / creative usage.
        </p>
        {row(
          'Read their stores every',
          'More often = better "selling fast" estimates.',
          <select className="nkq-field" value={s.storeEveryHours} onChange={(e) => onPatch({ storeEveryHours: Number(e.target.value) })} aria-label="Store read interval">
            {[1, 3, 6, 12].map((h) => (
              <option key={h} value={h}>
                {h} hour{h === 1 ? '' : 's'}
              </option>
            ))}
          </select>,
        )}
        {row('Competitor ads', "Read every competitor's Facebook/Instagram ads once a day (paid).", <Switch checked={s.ads} onChange={(v) => onPatch({ ads: v })} label="Competitor ads" />)}
        {row(
          'Social pages',
          'Followers and best posts once a day. Instagram is free through your own Instagram business account; TikTok and Facebook are paid.',
          <Switch checked={s.social} onChange={(v) => onPatch({ social: v })} label="Social pages" />,
        )}
        {row('Weekly discovery', 'Look for new brands advertising the same products (paid, ~3 searches a week).', <Switch checked={s.discovery} onChange={(v) => onPatch({ discovery: v })} label="Weekly discovery" />)}
        {row('Market view', 'Compare your delivery, returns and order size with other CodesApp stores (anonymous, 3+ stores).', <Switch checked={s.market} onChange={(v) => onPatch({ market: v })} label="Market view" />)}
      </section>

      <section className="nk-card">
        <div className="nk-card-h">
          <h2>Discovery keywords</h2>
          <span className="nkq-sm nkq-muted">{s.keywords.length} of 10</span>
        </div>
        <p className="nkq-sm nkq-muted">Words your customers would search for. Empty = taken from your best-selling products.</p>
        <div className="nkq-row wrap" style={{ marginTop: 10, gap: 8 }}>
          {s.keywords.map((k) => (
            <span key={k} className="nkq-word">
              {k}
              <button type="button" aria-label={`Remove ${k}`} onClick={() => onPatch({ keywords: s.keywords.filter((x) => x !== k) })}>
                <X size={16} />
              </button>
            </span>
          ))}
          {!s.keywords.length && <span className="nkq-tag">Automatic</span>}
        </div>
        <div className="nkq-row" style={{ marginTop: 10 }}>
          <input
            className="nkq-field"
            value={kw}
            onChange={(e) => onKw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddKw();
              }
            }}
            placeholder="e.g. lawn suits"
            maxLength={40}
            aria-label="New keyword"
          />
          <button type="button" className="nkq-btn" onClick={onAddKw} disabled={!kw.trim() || s.keywords.length >= 10}>
            Add
          </button>
        </div>
      </section>

      <section className="nk-card nk-flush">
        <div className="nk-card-h">
          <h2>Alerts</h2>
        </div>
        <p className="nkq-sm nkq-muted" style={{ padding: '0 16px 10px' }}>Which changes pop up as a notification. Everything still shows in What changed.</p>
        {ALERT_KINDS.map((k) => (
          <div key={k} className="nkq-set">
            <b style={{ fontWeight: 600 }}>{ALERT_LABEL[k]}</b>
            <Switch checked={!!s.alerts[k]} onChange={(v) => onPatch({ alerts: { ...s.alerts, [k]: v } })} label={ALERT_LABEL[k]} />
          </div>
        ))}
      </section>
    </div>
  );
}
