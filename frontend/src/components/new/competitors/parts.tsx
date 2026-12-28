'use client';

import { useState } from 'react';
import { axis, baseOption, type ChartTheme } from '@/components/growth/echart';
import { AD_LABEL_META, EVENT_META, MOMENTUM_META, type AdLabel, type CiEvent, type Momentum } from '@/lib/competitors';
import { ago } from '@/components/competitors/shared';

/** New design: small parts shared by the Competitors views. They only draw. */

type Tone = 'danger' | 'warn' | 'success' | 'info' | 'neutral' | 'violet';
/* Green is kept for "go" (our own actions). A rival's good news is drawn in ink, a rival selling fast as a warning. */
const TONE: Record<Tone, string> = { danger: 'stop', warn: 'wait', success: 'ink', info: 'move', neutral: '', violet: 'move' };

export function Tag({ tone = 'neutral', children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return (
    <span className={`nkq-tag ${TONE[tone]}`} title={title}>
      {children}
    </span>
  );
}

export function MomentumTag({ m }: { m: Momentum }) {
  const meta = MOMENTUM_META[m] ?? MOMENTUM_META.unknown;
  const tone: Tone = m === 'hot' ? 'danger' : m === 'rising' ? 'warn' : m === 'new' || m === 'unknown' ? 'info' : 'neutral';
  return (
    <Tag tone={tone} title={meta.hint}>
      {meta.label}
    </Tag>
  );
}

export function AdLabelTag({ l }: { l: AdLabel | null }) {
  if (!l) return null;
  const meta = AD_LABEL_META[l];
  return (
    <Tag tone={meta.tone} title={meta.hint}>
      {meta.label}
    </Tag>
  );
}

export function Logo({ name, logo, size = 46 }: { name: string; logo?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span className="nkq-logo" style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}>
      {logo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" onError={() => setBroken(true)} referrerPolicy="no-referrer" />
      ) : (
        initials || '?'
      )}
    </span>
  );
}

export function Fig({ k, v, s }: { k: string; v: string; s?: string }) {
  return (
    <div className="nkq-fig">
      <small>{k}</small>
      <b>{v}</b>
      {s ? <span title={s}>{s}</span> : null}
    </div>
  );
}

export function Kv({ k, v, code }: { k: string; v: React.ReactNode; code?: boolean }) {
  return (
    <div className="nkq-kv">
      <span>{k}</span>
      <span className={code ? 'nk-code' : undefined}>{v}</span>
    </div>
  );
}

export function EventRow({ e, showCompetitor }: { e: CiEvent; showCompetitor?: boolean }) {
  const meta = EVENT_META[e.kind] ?? { tone: 'neutral' as const, label: e.kind.replace(/_/g, ' ') };
  const samples = Array.isArray(e.data?.samples) ? (e.data?.samples as string[]) : [];
  return (
    <li className="nkq-ev">
      <Tag tone={meta.tone}>{meta.label}</Tag>
      <span className={e.alert ? 'txt alert' : 'txt'}>
        {showCompetitor && e.competitor ? <span className="nkq-muted">{e.competitor} · </span> : null}
        {e.title}
        {samples.length > 0 && <small>e.g. {samples.slice(0, 3).join(' · ')}</small>}
      </span>
      <time>{ago(e.at)}</time>
    </li>
  );
}

export interface LineSeries {
  name: string;
  data: Array<number | null>;
  color: string;
  step?: boolean;
  dashed?: boolean;
}

/** Plain lines over days, in the shared chart chrome. Colours are passed from the theme reader. */
export function linesOption(t: ChartTheme, x: string[], series: LineSeries[], whole = true) {
  const base = baseOption(t);
  return {
    ...base,
    grid: { left: 4, right: 12, top: 34, bottom: 2, containLabel: true },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 4, itemGap: 14, textStyle: { color: t.muted, fontSize: 12 } },
    tooltip: { ...base.tooltip, trigger: 'axis' },
    xAxis: { type: 'category', data: x, boundaryGap: false, ...axis(t), splitLine: { show: false } },
    yAxis: { type: 'value', scale: !whole, ...(whole ? { minInterval: 1 } : {}), ...axis(t) },
    series: series.map((s) => ({
      type: 'line',
      name: s.name,
      data: s.data,
      showSymbol: false,
      connectNulls: true,
      step: s.step ? 'end' : false,
      lineStyle: { width: 2, color: s.color, type: s.dashed ? 'dashed' : 'solid' },
      itemStyle: { color: s.color },
    })),
  };
}
