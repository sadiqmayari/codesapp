import type { Segment } from './crm-types';

/** `seg: …` tags are stamped by the smart-segment sync — read-only in the UI. */
export const isSegTag = (t: string) => t.toLowerCase().startsWith('seg:');

/** Segments worth offering in a picker (keeps the selected one even if hidden). */
export function pickableSegments(list: Segment[], keepId?: number | null) {
  const show = (s: Segment) => (s.enabled !== false && !s.stale) || s.id === keepId;
  return {
    smart: list.filter((s) => s.kind === 'system' && show(s)),
    mine: list.filter((s) => s.kind !== 'system' && show(s)),
  };
}

export const segmentLabel = (s: Segment) =>
  s.last_count != null ? `${s.name} (${s.last_count.toLocaleString()})` : s.name;

export interface ProductOption {
  key: string;
  title: string;
  buyers: number;
}

export interface SmartSettings {
  enabled: boolean;
  autoTags: boolean;
  overrides: Partial<Record<ThresholdKey, number>>;
  computed: (Thresholds & { buyers: number; repeatBuyers: number; currency: string | null; computedAt: string }) | null;
  refreshedAt: string | null;
  thresholds: Thresholds;
}
export interface Thresholds {
  vipLtv: number | null;
  atRiskDays: number;
  lostDays: number;
  newDays: number;
  highReturnRate: number;
}
export type ThresholdKey = keyof Thresholds;
