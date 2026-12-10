/**
 * Growth Lab — roles, autonomy levels and the ONE reader of gl_profiles.settings
 * and gl_profiles.brand. Pure, unit-tested (growth-lab.spec.ts).
 */

export const GL_ROLES = ['strategist', 'producer', 'ads', 'social', 'crm', 'seo', 'radar'] as const;
export type GlRole = (typeof GL_ROLES)[number];
export const isGlRole = (v: unknown): v is GlRole => typeof v === 'string' && (GL_ROLES as readonly string[]).includes(v);

export const GL_ROLE_LABEL: Record<GlRole, string> = {
  strategist: 'Strategist',
  producer: 'Producer',
  ads: 'Media buyer',
  social: 'Social',
  crm: 'CRM',
  seo: 'SEO / GEO',
  radar: 'Competitor radar',
};

export const AUTONOMY = ['suggest', 'approve', 'auto'] as const;
export type Autonomy = (typeof AUTONOMY)[number];
export const isAutonomy = (v: unknown): v is Autonomy => typeof v === 'string' && (AUTONOMY as readonly string[]).includes(v);

export interface Guardrails {
  /** Max budget change per object per day, in % (Meta resets learning above ~20%). */
  maxBudgetStepPct: number;
  /** Max total ad spend per day across Growth Lab-managed objects (tenant currency). 0 = no cap. */
  maxDailySpend: number;
  /** Max new spend added per week by Growth Lab (tenant currency). 0 = no cap. */
  maxWeeklyNewSpend: number;
  /** Max discount the team may offer, in % of price. */
  maxDiscountPct: number;
  /** Days a contact is protected after a marketing broadcast. */
  broadcastGapDays: number;
  /** Max posts per day per channel. */
  maxPostsPerDay: number;
}

export interface GlSettings {
  enabled: boolean;
  autonomy: Record<GlRole, Autonomy>;
  guardrails: Guardrails;
  /** Monthly AI + generation budget the tenant allows Growth Lab (USD cents). 0 = use the platform ceiling. */
  monthlyGenCapCents: number;
  /** Weekly plan day (0 = Sunday … 1 = Monday) and hour, tenant clock. */
  planDay: number;
  planHour: number;
  /** Posting times (tenant clock, HH:MM). */
  postTimes: string[];
  /** Videos the Producer may make per week. */
  videosPerWeek: number;
  /** Image/carousel creatives per week. */
  imagesPerWeek: number;
  /** Organic posts per week. */
  postsPerWeek: number;
}

export const DEFAULT_GUARDRAILS: Guardrails = {
  maxBudgetStepPct: 20,
  maxDailySpend: 0,
  maxWeeklyNewSpend: 0,
  maxDiscountPct: 20,
  broadcastGapDays: 7,
  maxPostsPerDay: 2,
};

export const DEFAULT_SETTINGS: GlSettings = {
  enabled: false,
  autonomy: { strategist: 'approve', producer: 'approve', ads: 'approve', social: 'approve', crm: 'approve', seo: 'approve', radar: 'auto' },
  guardrails: DEFAULT_GUARDRAILS,
  monthlyGenCapCents: 0,
  planDay: 1,
  planHour: 9,
  postTimes: ['13:00', '20:00'],
  videosPerWeek: 6,
  imagesPerWeek: 8,
  postsPerWeek: 5,
};

const num = (v: unknown, def: number, min: number, max: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const hhmm = (v: unknown): string | null => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim()) ? v.trim() : null);

/** The ONE reader of gl_profiles.settings — merges over defaults and clamps. */
export function resolveSettings(raw: unknown): GlSettings {
  const r = obj(raw);
  const a = obj(r.autonomy);
  const g = obj(r.guardrails);
  const autonomy = { ...DEFAULT_SETTINGS.autonomy };
  for (const role of GL_ROLES) if (isAutonomy(a[role])) autonomy[role] = a[role] as Autonomy;
  const times = Array.isArray(r.postTimes) ? (r.postTimes.map(hhmm).filter(Boolean) as string[]).slice(0, 6) : [];
  return {
    enabled: r.enabled === true,
    autonomy,
    guardrails: {
      maxBudgetStepPct: num(g.maxBudgetStepPct, DEFAULT_GUARDRAILS.maxBudgetStepPct, 5, 50),
      maxDailySpend: num(g.maxDailySpend, 0, 0, 100_000_000),
      maxWeeklyNewSpend: num(g.maxWeeklyNewSpend, 0, 0, 100_000_000),
      maxDiscountPct: num(g.maxDiscountPct, DEFAULT_GUARDRAILS.maxDiscountPct, 0, 90),
      broadcastGapDays: num(g.broadcastGapDays, DEFAULT_GUARDRAILS.broadcastGapDays, 1, 60),
      maxPostsPerDay: num(g.maxPostsPerDay, DEFAULT_GUARDRAILS.maxPostsPerDay, 1, 10),
    },
    monthlyGenCapCents: Math.round(num(r.monthlyGenCapCents, 0, 0, 10_000_000)),
    planDay: Math.round(num(r.planDay, 1, 0, 6)),
    planHour: Math.round(num(r.planHour, 9, 0, 23)),
    postTimes: times.length ? times : DEFAULT_SETTINGS.postTimes,
    videosPerWeek: Math.round(num(r.videosPerWeek, DEFAULT_SETTINGS.videosPerWeek, 0, 60)),
    imagesPerWeek: Math.round(num(r.imagesPerWeek, DEFAULT_SETTINGS.imagesPerWeek, 0, 60)),
    postsPerWeek: Math.round(num(r.postsPerWeek, DEFAULT_SETTINGS.postsPerWeek, 0, 30)),
  };
}

export interface GlBrand {
  name: string;
  oneLiner: string;
  audience: string;
  voice: string;
  usps: string[];
  bannedWords: string[];
  neverDo: string[];
  languages: string[];
  colors: string[];
  logoWebPath: string | null;
  /** HeyGen avatar id + ElevenLabs voice id picked for this brand. */
  avatarId: string | null;
  voiceId: string | null;
  /** Visual style line for AI images and video. */
  visualStyle: string;
  category: string;
  pricePoint: string;
  cities: string[];
}

const strList = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((x) => (typeof x === 'string' ? x.trim().slice(0, len) : '')).filter(Boolean))].slice(0, max)
    : typeof v === 'string'
      ? strList(v.split(/[,\n]/), max, len)
      : [];
const str = (v: unknown, len: number, def = ''): string => (typeof v === 'string' ? v.trim().slice(0, len) : def);

/** The ONE reader of gl_profiles.brand. */
export function resolveBrand(raw: unknown, fallbackName = ''): GlBrand {
  const r = obj(raw);
  const logo = str(r.logoWebPath, 300);
  return {
    name: str(r.name, 80) || fallbackName,
    oneLiner: str(r.oneLiner, 200),
    audience: str(r.audience, 500),
    voice: str(r.voice, 500),
    usps: strList(r.usps, 8, 160),
    bannedWords: strList(r.bannedWords, 50, 40).map((w) => w.toLowerCase()),
    neverDo: strList(r.neverDo, 20, 200),
    languages: strList(r.languages, 4, 24).length ? strList(r.languages, 4, 24) : ['English'],
    colors: strList(r.colors, 4, 7).filter((c) => /^#[0-9a-f]{6}$/i.test(c)),
    logoWebPath: /^\/storage\/[\w/.-]+$/.test(logo) && !logo.includes('..') ? logo : null,
    avatarId: str(r.avatarId, 80) || null,
    voiceId: str(r.voiceId, 80) || null,
    visualStyle: str(r.visualStyle, 300),
    category: str(r.category, 80),
    pricePoint: str(r.pricePoint, 80),
    cities: strList(r.cities, 12, 40),
  };
}
