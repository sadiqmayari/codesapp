'use client';

import { useEffect, useRef, useState } from 'react';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { cn } from '@/lib/utils';

type EChartsCore = typeof import('echarts/core');
let loader: Promise<EChartsCore> | null = null;

/** Lazy, tree-shaken ECharts (only the chart types Growth uses). */
function loadECharts(): Promise<EChartsCore> {
  if (!loader) {
    loader = (async () => {
      const [core, charts, comps, renderers] = await Promise.all([
        import('echarts/core'),
        import('echarts/charts'),
        import('echarts/components'),
        import('echarts/renderers'),
      ]);
      core.use([
        charts.BarChart, charts.LineChart, charts.PieChart, charts.SankeyChart, charts.FunnelChart,
        charts.HeatmapChart, charts.ScatterChart, charts.TreemapChart,
        comps.GridComponent, comps.TooltipComponent, comps.LegendComponent, comps.DataZoomComponent,
        comps.MarkLineComponent, comps.MarkPointComponent, comps.MarkAreaComponent, comps.VisualMapComponent,
        comps.ToolboxComponent, comps.AriaComponent,
        renderers.CanvasRenderer,
      ]);
      return core;
    })();
  }
  return loader;
}

/** Design tokens as concrete colours (tokens are stored as "R G B" channels). */
export interface ChartTheme {
  ink: string;
  muted: string;
  line: string;
  surface: string;
  sunken: string;
  brand: string;
  brandSoft: string;
  good: string;
  bad: string;
  warn: string;
  violet: string;
  blue: string;
  amber: string;
  cyan: string;
  dark: boolean;
  /** Set only under the new design (`<html data-design="new">`); legacy leaves them undefined. */
  design?: 'new';
  /** Concrete font stack for the canvas (new design only). */
  font?: string;
  /** One-hue ramp for heat grids (new design only). */
  ramp?: string[];
  /** Zoom slider fill (new design only). */
  zoomFill?: string;
}

export function readTheme(): ChartTheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => {
    const raw = cs.getPropertyValue(n).trim();
    return raw ? `rgb(${raw.split(/\s+/).join(',')})` : fb;
  };
  const dark = document.documentElement.classList.contains('dark');
  if (document.documentElement.getAttribute('data-design') === 'new') {
    // New design palette (design/redesign-preview KIT.md, charts): ink carries the
    // main series, cyan "move" is second, amber = waiting, red = problem and
    // green ONLY for money that arrived. Text never uses a series colour.
    const ink = v('--ink', '#0e1a2b');
    const css = (n: string, fb: string) => cs.getPropertyValue(n).trim() || fb;
    const move = css('--nf-move', '#22b8cf');
    return {
      ink,
      muted: v('--muted', '#56657a'),
      line: v('--line', '#d5dde2'),
      surface: v('--surface', '#ffffff'),
      sunken: v('--sunken', '#f4f7f8'),
      brand: ink,
      brandSoft: dark ? '#3a4a61' : '#c3ced6',
      good: css('--nf-go', '#12b76a'),
      bad: dark ? '#f97066' : '#d92d20',
      warn: '#f5a524',
      violet: move,
      blue: dark ? '#6c7c90' : '#8a97a6',
      amber: '#f5a524',
      cyan: dark ? '#5ad3e6' : '#0b7285',
      dark,
      design: 'new',
      font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
      ramp: dark ? ['#131d2b', '#12414b', '#14697a', '#1c9ab0', '#5ad3e6'] : ['#f4f7f8', '#cdeef4', '#8fdbe8', '#22b8cf', '#0b7285'],
      zoomFill: dark ? 'rgba(234,240,245,0.10)' : 'rgba(14,26,43,0.08)',
    };
  }
  return {
    ink: v('--ink', '#111827'),
    muted: v('--muted', '#6b7280'),
    line: v('--line', '#e5e7eb'),
    surface: v('--surface', '#ffffff'),
    sunken: v('--sunken', '#f9fafb'),
    brand: v('--brand-600', '#16a34a'),
    brandSoft: v('--brand-200', '#bbf7d0'),
    good: dark ? '#4ade80' : '#15803d',
    bad: dark ? '#f87171' : '#dc2626',
    warn: dark ? '#fbbf24' : '#b45309',
    violet: dark ? '#a78bfa' : '#7c3aed',
    blue: dark ? '#818cf8' : '#4f46e5',
    amber: dark ? '#fbbf24' : '#d97706',
    cyan: dark ? '#22d3ee' : '#0891b2',
    dark,
  };
}

/** Shared chart chrome so every Growth chart looks like one system. */
export function baseOption(t: ChartTheme) {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: t.font ?? 'var(--font-sans), Manrope, system-ui, sans-serif', color: t.muted },
    animationDuration: 450,
    aria: { enabled: true },
    tooltip: {
      backgroundColor: t.surface,
      borderColor: t.line,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: t.ink, fontSize: 12 },
      extraCssText: t.design === 'new' ? 'border-radius:8px;box-shadow:0 2px 10px rgba(14,26,43,.16);' : 'border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.14);',
    },
  };
}

export function axis(t: ChartTheme) {
  // New design: no axis line, thin solid hairlines (kit charts.jsx).
  if (t.design === 'new') {
    return {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: t.muted, fontSize: 12 },
      splitLine: { lineStyle: { color: t.line, type: 'solid' as const, width: 1 } },
    };
  }
  return {
    axisLine: { lineStyle: { color: t.line } },
    axisTick: { show: false },
    axisLabel: { color: t.muted, fontSize: 12 },
    splitLine: { lineStyle: { color: t.line, type: 'dashed' as const } },
  };
}

/** Watches the theme class on <html> so charts re-colour on light/dark switches. */
export function useChartTheme(): ChartTheme | null {
  const [t, setT] = useState<ChartTheme | null>(null);
  useEffect(() => {
    setT(readTheme());
    const obs = new MutationObserver(() => setT(readTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-design'] });
    return () => obs.disconnect();
  }, []);
  return t;
}

export function EChart({
  option,
  height = 300,
  className,
  onClick,
  ariaLabel,
}: {
  option: EChartsCoreOption | null;
  height?: number;
  className?: string;
  onClick?: (p: { name?: string; seriesName?: string; dataIndex?: number; data?: unknown }) => void;
  ariaLabel?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const inst = useRef<ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    void loadECharts().then((ec) => {
      if (disposed || !el.current) return;
      inst.current = ec.init(el.current, undefined, { renderer: 'canvas' });
      inst.current.on('click', (p) => clickRef.current?.(p as never));
      if (option) inst.current.setOption(option, true);
      ro = new ResizeObserver(() => inst.current?.resize());
      ro.observe(el.current);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      inst.current?.dispose();
      inst.current = null;
    };
    // init once; option updates are handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (inst.current && option) inst.current.setOption(option, true);
  }, [option]);

  return (
    <div
      ref={el}
      role="img"
      aria-label={ariaLabel}
      className={cn('w-full', className)}
      style={{ height }}
    />
  );
}
