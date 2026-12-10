import { Injectable, Logger } from '@nestjs/common';
import { LlmService } from '../../ai/llm.service';
import { AiMeteringService } from '../../ai/ai-metering.service';
import type { ModelTier } from '../../ai/ai.constants';
import { GL_AI_FEATURE, GL_PROMPT_VERSION } from '../growth-lab.constants';
import type { GlBrand } from '../gl-settings';

export interface BrainCall {
  companyId: number;
  tier: ModelTier;
  /** The job ("You are the Strategist…"). Stable per role → cached. */
  role: string;
  brand: GlBrand;
  /** Lessons + never-do lines (memory layer 3). */
  lessons: string[];
  /** Fact lines the model may quote. */
  facts: string;
  /** What to do now + the JSON shape to return. */
  task: string;
  images?: Array<{ mime: string; dataBase64: string }>;
  maxTokens?: number;
}

/** What CodesApp can really do for the brand (the model must not promise anything else). */
const CAPABILITIES = [
  'Facebook + Instagram posts and reels (scheduled through the store\'s own Page)',
  'Meta / Google / TikTok ad changes through Growth (always previewed, undoable)',
  'WhatsApp broadcasts with approved templates to customer groups',
  'Product descriptions, FAQ pages and blog posts on the Shopify store',
  'AI images, avatar and product videos, voice-overs',
].join('; ');

/**
 * The team's writer + critic. ONE place a Growth Lab prompt is built: brand,
 * lessons and facts are wrapped in tags, the model must answer JSON, every
 * call is gated (AI spend) and metered as feature `growth_lab`.
 */
@Injectable()
export class GlBrainService {
  private readonly logger = new Logger(GlBrainService.name);

  constructor(
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
  ) {}

  async json<T>(c: BrainCall): Promise<T> {
    await this.metering.assertAllowed(c.companyId);
    const system = [
      c.role,
      'Rules you never break:',
      '- Quote ONLY numbers, prices and products that appear in <facts>. Never invent statistics, prices, discounts, stock or reviews.',
      '- Never promise free delivery, guarantees or results unless <facts> says so.',
      '- Never copy a competitor\'s words, logo, images or name. Learn the pattern, write your own.',
      '- Follow the owner\'s lessons and "never do" rules exactly.',
      `- What CodesApp can do: ${CAPABILITIES}.`,
      '- Answer with ONE JSON object only, no markdown fences, no text around it.',
    ].join('\n');
    const brand = brandBlock(c.brand);
    const userText = [
      `<brand>\n${brand}\n</brand>`,
      c.lessons.length ? `<lessons>\n${c.lessons.map((l) => `- ${l}`).join('\n')}\n</lessons>` : '',
      `<facts>\n${c.facts}\n</facts>`,
      c.task,
    ]
      .filter(Boolean)
      .join('\n\n');
    const r = await this.llm.complete({
      tier: c.tier,
      task: c.tier === 'smart' ? 'growth_lab_plan' : 'growth_lab_draft',
      system: [{ text: system, cache: true }],
      userText,
      images: c.images,
      maxTokens: c.maxTokens ?? 2400,
      thinking: 'off',
    });
    void this.metering
      .recordUsage(c.companyId, null, GL_AI_FEATURE, r.provider, c.tier, r.usage, { modelId: r.modelId, promptVersion: GL_PROMPT_VERSION })
      .catch(() => undefined);
    return parseJson<T>(r.text);
  }

  /**
   * Second pair of eyes: checks a draft against the brand + lessons. Returns
   * the problems found (empty = pass) and an optional fixed version.
   */
  async critic(companyId: number, brand: GlBrand, lessons: string[], facts: string, draft: string): Promise<{ ok: boolean; problems: string[]; fixed?: string | null }> {
    try {
      const r = await this.json<{ ok?: boolean; problems?: unknown; fixed?: unknown }>({
        companyId,
        tier: 'fast',
        role: 'You are the brand editor of a marketing team. You check one draft before customers see it.',
        brand,
        lessons,
        facts,
        task: [
          'Check this draft. Problems = anything off-brand, banned words, a number/price/claim not in <facts>, a promise the store does not make, a broken lesson, spelling, or text that would embarrass the brand.',
          'Return {"ok": boolean, "problems": string[], "fixed": string|null} — "fixed" = the corrected draft when you can fix it without inventing facts.',
          `<draft>\n${draft.slice(0, 6000)}\n</draft>`,
        ].join('\n'),
        maxTokens: 1600,
      });
      const problems = Array.isArray(r.problems) ? r.problems.map(String).filter(Boolean).slice(0, 8) : [];
      return { ok: r.ok !== false && problems.length === 0, problems, fixed: typeof r.fixed === 'string' && r.fixed.trim() ? r.fixed : null };
    } catch (e) {
      // A critic that can't run never blocks silently — the item goes to a person.
      this.logger.warn(`gl critic co=${companyId}: ${(e as Error).message}`);
      return { ok: false, problems: ['The brand check could not run — please review'], fixed: null };
    }
  }
}

export function brandBlock(b: GlBrand): string {
  return [
    `name: ${b.name}`,
    b.oneLiner && `one-liner: ${b.oneLiner}`,
    b.category && `category: ${b.category}`,
    b.audience && `audience: ${b.audience}`,
    b.voice && `voice: ${b.voice}`,
    b.usps.length && `selling points: ${b.usps.join('; ')}`,
    b.pricePoint && `price point: ${b.pricePoint}`,
    b.cities.length && `cities: ${b.cities.join(', ')}`,
    b.languages.length && `languages: ${b.languages.join(', ')}`,
    b.bannedWords.length && `banned words: ${b.bannedWords.join(', ')}`,
    b.neverDo.length && `never do: ${b.neverDo.join('; ')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseJson<T>(text: string): T {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('The AI returned no JSON');
  try {
    return JSON.parse(m[0]) as T;
  } catch {
    // Trailing commas are the usual slip.
    return JSON.parse(m[0].replace(/,\s*([}\]])/g, '$1')) as T;
  }
}
