/**
 * AI tasks — the ONE list of "jobs" the platform gives a text model, and the
 * per-task model override the super-admin sets (AI Control Center → Models).
 *
 * Every LlmService call names its task; when a task has an override, that
 * model (and effort / backup model) is used instead of the platform tier
 * model. No override = old behaviour (active provider × fast/smart tier).
 *
 * Stored per task in `platform_settings` key `ai_task_<task>` as a short JSON
 * `{"m":"<model id>","e":"low|medium|high","b":"<backup model id>"}`
 * (platform_settings.value is VARCHAR(255) — keep it short).
 *
 * Pure + unit-tested (ai-tasks.spec.ts). Model ids must be in MODEL_CATALOG.
 */
import { AiFeature, AiProviderName, MODEL_CATALOG, ModelSpec, ModelTier } from './ai.constants';

export type AiTask =
  | 'agent'
  | 'copilot'
  | 'summarize'
  | 'knowledge'
  | 'address_check'
  | 'growth_brief'
  | 'growth_ask'
  | 'growth_rules'
  | 'competitor_intel'
  | 'growth_lab_plan'
  | 'growth_lab_draft'
  | 'creative'
  | 'sales'
  | 'performance'
  | 'inventory';

export type TaskEffort = 'low' | 'medium' | 'high';

export interface AiTaskDef {
  key: AiTask;
  label: string;
  group: string;
  /** Which tier the task uses when no override is set. 'tenant' = per tenant. */
  defaultTier: ModelTier | 'tenant';
  /** ai_usage_log.feature values that belong to this task (30-day stats). */
  features: AiFeature[];
  /** Only these providers can do the task (e.g. PDF reading = Anthropic). */
  providers?: AiProviderName[];
  /** Plain note shown under the row. */
  note?: string;
  /** "Try it" sample. */
  sample: { system: string; user: string };
}

export const AI_TASKS: AiTaskDef[] = [
  {
    key: 'agent',
    label: 'Inbox agent replies',
    group: 'Inbox',
    defaultTier: 'tenant',
    features: ['agent', 'autoreply', 'triage', 'draft_order', 'shadow', 'playground', 'eval'],
    note: 'Setting a model here replaces every tenant\'s fast/smart choice for auto-replies.',
    sample: {
      system: 'You are the WhatsApp assistant of a clothing store in Pakistan. Reply briefly and politely, in the customer\'s language. Delivery is 3–5 days, Rs 200 nationwide, cash on delivery available.',
      user: 'Assalam o alaikum, Lahore delivery kitne din me hogi aur charges kya hain?',
    },
  },
  {
    key: 'copilot',
    label: 'Copilot — suggest, rewrite, translate',
    group: 'Inbox',
    defaultTier: 'fast',
    features: ['suggest_reply', 'rewrite', 'translate'],
    sample: {
      system: 'Rewrite the agent\'s draft so it is friendly, clear and short. Keep the meaning. Reply with the rewritten text only.',
      user: 'ur order will come late sorry courier issue',
    },
  },
  {
    key: 'summarize',
    label: 'Copilot — chat summary',
    group: 'Inbox',
    defaultTier: 'smart',
    features: ['summarize'],
    sample: {
      system: 'Summarise this customer chat in 3 bullet points: what they want, what was promised, what is still open.',
      user: 'Customer: I ordered 2 shirts, size M, got L.\nAgent: Sorry! We will send M, please keep the L ready for the rider.\nCustomer: When?\nAgent: Booking today, 3 days.',
    },
  },
  {
    key: 'knowledge',
    label: 'Knowledge import (PDF reading)',
    group: 'Inbox',
    defaultTier: 'fast',
    features: ['knowledge'],
    providers: ['anthropic'],
    note: 'PDF reading needs an Anthropic model.',
    sample: {
      system: 'Turn this policy text into clean plain text for a knowledge base. No commentary.',
      user: 'RETURNS — 7 days from delivery. Item unused, tags on. Refund to bank in 5 working days. Sale items: exchange only.',
    },
  },
  {
    key: 'address_check',
    label: 'Courier address check',
    group: 'Orders',
    defaultTier: 'fast',
    features: ['address_quality'],
    sample: {
      system: 'You check Pakistani courier delivery addresses for completeness. Reply with strict JSON only: {"ok": true|false, "reason": "<short reason if not ok>"}.',
      user: 'City: Karachi\nAddress: near big masjid',
    },
  },
  {
    key: 'growth_brief',
    label: 'Growth — brief + target coach',
    group: 'Growth',
    defaultTier: 'fast',
    features: ['growth'],
    note: 'Growth brief and Ask Growth share one usage label, so the cost shown covers both rows.',
    sample: {
      system: 'You write a 2-sentence marketing brief for a store owner from the numbers given. Plain words, no jargon.',
      user: 'Last 7 days: net sales Rs 1.2M (+8%), ad spend Rs 310k, ROAS 3.9, return rate 21% (Karachi 29%).',
    },
  },
  {
    key: 'growth_ask',
    label: 'Growth — Ask Growth (with tools)',
    group: 'Growth',
    defaultTier: 'smart',
    features: ['growth'],
    sample: {
      system: 'You answer a store owner\'s question about their ads and sales in 2–3 short sentences.',
      user: 'Should I raise the budget on my best campaign? It has ROAS 4.1 at Rs 20k/day and break-even ROAS is 2.6.',
    },
  },
  {
    key: 'growth_rules',
    label: 'Growth — turn a written rule into a check',
    group: 'Growth',
    defaultTier: 'smart',
    features: ['growth_rules'],
    sample: {
      system: 'Turn the store owner\'s rule into one sentence that says exactly what will be checked and what happens. Plain words.',
      user: 'Pause any ad with ROAS under 1.2 after Rs 5,000 spend in the last 7 days.',
    },
  },
  {
    key: 'competitor_intel',
    label: 'Competitor intel — explain a competitor ad, weekly summary',
    group: 'Growth',
    defaultTier: 'fast',
    features: ['competitor_intel'],
    sample: {
      system: 'You explain in plain words why a competitor\'s ad is working: hook, angle, offer, format. Patterns only.',
      user: 'Ad copy: "Winter sale is LIVE — flat 40% off all shawls. Cash on delivery across Pakistan." Running 64 days, 11 copies.',
    },
  },
  {
    key: 'growth_lab_plan',
    label: 'Growth Lab — plan, review, scripts',
    group: 'Growth Lab',
    defaultTier: 'smart',
    features: ['growth_lab'],
    note: 'Growth Lab plan and draft share one usage label, so the cost shown covers both rows.',
    sample: {
      system: 'You are the strategist of a small fashion brand. Write a 3-line plan for next week (posts, one broadcast, one ad test). Plain words.',
      user: 'Best seller: Lawn 3-piece (Rs 4,500, 120 in stock). Repeat buyers: 340. Last broadcast: 12 days ago.',
    },
  },
  {
    key: 'growth_lab_draft',
    label: 'Growth Lab — drafts, checks, image tags',
    group: 'Growth Lab',
    defaultTier: 'fast',
    features: ['growth_lab'],
    sample: {
      system: 'Write one Instagram caption (max 3 lines, 3 hashtags) for the product. No prices that are not given.',
      user: 'Product: Lawn 3-piece, Rs 4,500, new summer prints.',
    },
  },
  {
    key: 'creative',
    label: 'Creative studio (CodesApp posts)',
    group: 'CodesApp',
    defaultTier: 'smart',
    features: ['creative'],
    sample: {
      system: 'Write a short LinkedIn post (4 lines) for CodesApp, a WhatsApp CRM for online stores in Pakistan. No invented numbers.',
      user: 'Fact: 31% of COD parcels in the sample came back. Topic: confirming orders on WhatsApp before booking.',
    },
  },
  {
    key: 'sales',
    label: 'Sales autopilot (outreach drafts)',
    group: 'CodesApp',
    defaultTier: 'fast',
    features: ['sales'],
    sample: {
      system: 'Write a 3-sentence first email from CodesApp to an online store owner. Friendly, specific, no hype.',
      user: 'Store: a Shopify clothing store in Lahore, sells on COD, uses WhatsApp for orders.',
    },
  },
  {
    key: 'performance',
    label: 'Performance coach',
    group: 'Team',
    defaultTier: 'fast',
    features: ['performance'],
    sample: {
      system: 'Rewrite this coaching tip for a sales agent in one friendly sentence.',
      user: 'Return rate 34% vs team 22%, mostly Karachi, reason "customer refused".',
    },
  },
  {
    key: 'inventory',
    label: 'Product descriptions',
    group: 'Commerce',
    defaultTier: 'fast',
    features: ['inventory'],
    sample: {
      system: 'Write a short product description in HTML (one <p> and a <ul> of 3 points).',
      user: 'Men\'s cotton kurta, white, sizes S–XL, breathable, machine wash.',
    },
  },
];

/** Model settings for the jobs that don't use a chat model (display only). */
export const FIXED_AI_JOBS: Array<{ key: string; label: string; model: string; features: AiFeature[]; note: string }> = [
  { key: 'embedding', label: 'Knowledge search (embeddings)', model: 'text-embedding-3-small', features: ['embedding'], note: 'Changing it would need every tenant\'s knowledge re-indexed (vector size changes).' },
  { key: 'transcription', label: 'Voice-note transcription', model: 'whisper-1', features: ['transcription'], note: 'Only OpenAI Whisper is wired.' },
  { key: 'images', label: 'AI images (Creative studio, Growth Lab)', model: 'gpt-image-2', features: [], note: 'Set in Creative studio → Settings.' },
];

export const TASK_KEYS = new Set<string>(AI_TASKS.map((t) => t.key));
export const taskDef = (k: AiTask): AiTaskDef | undefined => AI_TASKS.find((t) => t.key === k);
export const AI_TASK_KEY = (t: AiTask): string => `ai_task_${t}`;

export interface TaskSetting {
  model: string | null;
  effort: TaskEffort | null;
  backup: string | null;
}

export const EMPTY_TASK_SETTING: TaskSetting = { model: null, effort: null, backup: null };

const catalogModel = (id: unknown): ModelSpec | undefined =>
  typeof id === 'string' ? MODEL_CATALOG.find((m) => m.id === id) : undefined;
const effortOf = (v: unknown): TaskEffort | null =>
  v === 'low' || v === 'medium' || v === 'high' ? v : null;

/** Read a stored value. Bad JSON / unknown model → treated as "no override". */
export function parseTaskSetting(raw: string | null | undefined): TaskSetting {
  if (!raw) return { ...EMPTY_TASK_SETTING };
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    const model = catalogModel(j.m)?.id ?? null;
    const backup = catalogModel(j.b)?.id ?? null;
    return {
      model,
      effort: model ? effortOf(j.e) : null,
      backup: model && backup !== model ? backup : null,
    };
  } catch {
    return { ...EMPTY_TASK_SETTING };
  }
}

/** Validate an incoming setting; returns the problems (empty = ok). */
export function validateTaskSetting(task: AiTask, s: Partial<TaskSetting>): string[] {
  const def = taskDef(task);
  if (!def) return ['Unknown task'];
  const errs: string[] = [];
  const m = s.model ? catalogModel(s.model) : undefined;
  if (s.model && !m) errs.push(`Unknown model ${s.model}`);
  if (m && def.providers && !def.providers.includes(m.provider)) errs.push(`${def.label} needs a ${def.providers.join('/')} model`);
  if (s.effort && !effortOf(s.effort)) errs.push('Effort must be low, medium or high');
  const b = s.backup ? catalogModel(s.backup) : undefined;
  if (s.backup && !b) errs.push(`Unknown backup model ${s.backup}`);
  if (b && def.providers && !def.providers.includes(b.provider)) errs.push(`${def.label} needs a ${def.providers.join('/')} backup model`);
  if (s.backup && !s.model) errs.push('Pick a model before a backup');
  if (s.backup && s.backup === s.model) errs.push('Backup must be a different model');
  return errs;
}

/** Stored form ('' = clear the override). */
export function serializeTaskSetting(s: Partial<TaskSetting>): string {
  if (!s.model) return '';
  const o: Record<string, string> = { m: s.model };
  if (s.effort) o.e = s.effort;
  if (s.backup) o.b = s.backup;
  return JSON.stringify(o);
}

/** Which task a legacy `feature` belongs to (AiService copilot/agent paths). */
export function taskForFeature(f: AiFeature): AiTask | undefined {
  if (f === 'summarize') return 'summarize';
  for (const t of AI_TASKS) if (t.features.includes(f) && t.key !== 'growth_ask' && t.key !== 'growth_lab_plan') return t.key;
  return undefined;
}
