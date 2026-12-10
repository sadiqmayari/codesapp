/**
 * 90-day sprint + launch mode — the stage the brand is in and whether it is on
 * pace. Pure, unit-tested.
 */

export type SprintPhase = 'test' | 'scale' | 'expand' | 'done';

export interface SprintConfig {
  enabled: boolean;
  /** YYYY-MM-DD, tenant clock. */
  startDate: string | null;
  /** Monthly NET sales target the sprint paces against. */
  monthlyTarget: number;
}

export function resolveSprint(raw: unknown): SprintConfig {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const t = Number(r.monthlyTarget);
  return {
    enabled: r.enabled === true,
    startDate: typeof r.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.startDate) ? r.startDate : null,
    monthlyTarget: Number.isFinite(t) && t > 0 ? t : 0,
  };
}

const DAY = 86_400_000;

/** Day 1..90 of the sprint and its phase (days 1–30 test, 31–60 scale, 61–90 expand). */
export function sprintDay(startDate: string, todayYmd: string): { day: number; week: number; phase: SprintPhase } {
  const d = Math.floor((Date.parse(`${todayYmd}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY) + 1;
  const day = Math.max(0, d);
  const phase: SprintPhase = day > 90 ? 'done' : day > 60 ? 'expand' : day > 30 ? 'scale' : 'test';
  return { day, week: Math.max(1, Math.ceil(Math.min(day, 91) / 7)), phase };
}

export const PHASE_FOCUS: Record<SprintPhase, string> = {
  test: 'Fix setup gaps and test many new creatives every week; start WhatsApp flows and SEO basics.',
  scale: 'Move budget to proven winners step by step, make variants of them, answer competitor moves.',
  expand: 'Add channels (Google, TikTok), bundles for bigger baskets, repeat-buyer campaigns.',
  done: 'Sprint finished: keep scaling winners and start the next sprint.',
};

export interface PaceResult {
  /** Net sales so far this month vs where the target line is today. */
  expectedSoFar: number;
  ratio: number | null;
  status: 'ahead' | 'on_track' | 'behind' | 'no_target';
  neededPerDay: number | null;
}

export function pace(monthlyTarget: number, netSoFar: number, dayOfMonth: number, daysInMonth: number): PaceResult {
  if (!monthlyTarget) return { expectedSoFar: 0, ratio: null, status: 'no_target', neededPerDay: null };
  const expectedSoFar = (monthlyTarget * dayOfMonth) / daysInMonth;
  const ratio = expectedSoFar > 0 ? netSoFar / expectedSoFar : null;
  const left = Math.max(1, daysInMonth - dayOfMonth);
  const status = ratio == null ? 'on_track' : ratio >= 1.05 ? 'ahead' : ratio >= 0.95 ? 'on_track' : 'behind';
  return { expectedSoFar, ratio, status, neededPerDay: Math.max(0, (monthlyTarget - netSoFar) / left) };
}

// ── Launch mode (brand from zero) ──────────────────────────────────────────

export const LAUNCH_STAGES = [
  {
    key: 'foundation',
    title: 'Foundation',
    steps: [
      { key: 'intake', label: 'Founder interview: product, cost, price, customer, cities, budget', auto: false },
      { key: 'market_scan', label: 'Market scan of competitors in the category', auto: true },
      { key: 'positioning', label: 'Positioning brief: audience, 3 angles, price point, margin check', auto: true },
      { key: 'brand_kit', label: 'Brand kit: logo, colours, voice, banned words', auto: true },
    ],
  },
  {
    key: 'store',
    title: 'Store and content',
    steps: [
      { key: 'store_connected', label: 'Shopify store connected', auto: false },
      { key: 'meta_connected', label: 'Facebook Page, Instagram and ad account connected', auto: false },
      { key: 'whatsapp_connected', label: 'WhatsApp number connected', auto: false },
      { key: 'courier_connected', label: 'Courier account connected', auto: false },
      { key: 'product_copy', label: 'Product titles, descriptions and FAQ written', auto: true },
      { key: 'seed_creatives', label: 'Starting library of 10–15 creatives', auto: true },
    ],
  },
  {
    key: 'prelaunch',
    title: 'Pre-launch demand',
    steps: [
      { key: 'teasers', label: 'Teaser posts scheduled', auto: true },
      { key: 'waitlist_ads', label: 'Click-to-WhatsApp waitlist ads running', auto: true },
      { key: 'influencers', label: 'Influencer gifting list and brief', auto: true },
    ],
  },
  {
    key: 'launch',
    title: 'Launch and first tests',
    steps: [
      { key: 'launch_offer', label: 'Launch-day offer and waitlist broadcast', auto: true },
      { key: 'first_tests', label: 'First creative tests live', auto: true },
      { key: 'first_orders', label: 'First 20 orders', auto: false },
    ],
  },
] as const;

export type LaunchStageKey = (typeof LAUNCH_STAGES)[number]['key'];

export interface LaunchState {
  enabled: boolean;
  intake: Record<string, string>;
  done: Record<string, string>;
}

export function resolveLaunch(raw: unknown): LaunchState {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rec = (v: unknown): Record<string, string> => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'string' && k.length <= 40) out[k] = x.slice(0, 2000);
    return out;
  };
  return { enabled: r.enabled === true, intake: rec(r.intake), done: rec(r.done) };
}

/** The first stage with an unfinished step (each stage unlocks the next). */
export function launchProgress(done: Record<string, string>) {
  const stages = LAUNCH_STAGES.map((s) => {
    const total = s.steps.length;
    const complete = s.steps.filter((st) => !!done[st.key]).length;
    return { key: s.key as LaunchStageKey, title: s.title, total, complete, steps: s.steps.map((st) => ({ ...st, done: !!done[st.key], at: done[st.key] ?? null })) };
  });
  const current = stages.find((s) => s.complete < s.total)?.key ?? null;
  const all = stages.reduce((a, s) => a + s.total, 0);
  const finished = stages.reduce((a, s) => a + s.complete, 0);
  return { stages, current, pct: Math.round((finished / all) * 100) };
}

/** Bayesian blend of a category benchmark with the brand's own numbers (k = prior weight in records). */
export function blendRate(prior: number | null, own: number | null, ownN: number, k = 30): number | null {
  if (prior == null) return own;
  if (own == null || ownN <= 0) return prior;
  return (prior * k + own * ownN) / (k + ownN);
}
