import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmService } from '../ai/llm.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import { OgService } from '../og/og.service';
import type { CardSpec, CardTemplate, MockupScreen } from './studio-cards';
import type { StudioFact } from './studio-data.service';
import { CHANNEL_LABEL, CHANNEL_RULES, Channel, Kind, cleanForChannel, channelLength, isChannel } from './studio-math';

export interface WriterInput {
  kind: Kind;
  topic: string | null;
  notes: string | null;
  saying: { id: number; text: string } | null;
  facts: StudioFact[];
  links: string[];
  channels: Channel[];
  recentHooks: string[];
  voices: Partial<Record<Channel, string>>;
  ownerName: string;
  ownerRole: string;
  extraInstructions?: string | null;
}

export interface WriterOutput {
  hook: string;
  factKeys: string[];
  card: CardSpec;
  imageBrief: string;
  variants: Partial<Record<Channel, { text: string; title: string | null }>>;
  costMicros: number;
}

/** True CodesApp features the model may mention — nothing else. */
const CODESAPP_FEATURES = [
  'one shared WhatsApp inbox for a team, with an AI agent that answers customers and hands off to people',
  'automatic WhatsApp order confirmation for cash-on-delivery orders, written back to Shopify as tags',
  'one-click courier booking and tracking for TCS, Leopards, PostEx, Trax, M&P, Rocket, RapidXpk and DEX',
  'return (RTO) scanning at the warehouse and courier COD statement reconciliation',
  'abandoned-cart recovery on WhatsApp',
  'Growth reporting: ad spend from Meta, Google and TikTok against real delivered sales and profit',
  'inventory with FIFO cost, team attendance and payroll, agent performance and commissions',
  'works with Shopify and WooCommerce; built in Pakistan by Codentra',
];

const KIND_BRIEF: Record<Kind, string> = {
  market:
    'A market insight about e-commerce, WhatsApp commerce, COD, couriers, returns or online retail in Pakistan / South Asia. Teach something useful. Mention CodesApp at most in one light closing line, or not at all.',
  data: 'A data post built on the REAL anonymised numbers given. Lead with the most surprising number. Explain what it means for a store owner. One closing line may mention that the numbers come from stores on CodesApp.',
  product:
    'A CodesApp post: show one concrete feature solving one concrete problem a store owner has. Specific, not salesy. End with a soft call to action (a demo, or "link in comments" is NOT allowed — say "message us" or similar).',
  story: "A founder story in the owner's own voice: a lesson from building Codentra / CodesApp or from working with store owners. Personal, honest, short sentences.",
};

const DEFAULT_VOICE: Record<Channel, string> = {
  linkedin_page: 'Company voice ("we"), professional and clear, short paragraphs, 120–220 words, up to 3 hashtags at the end.',
  linkedin_profile: 'First person ("I"), the founder speaking, a strong first line, short paragraphs, 120–220 words, up to 3 hashtags at the end.',
  facebook: 'Friendly and plain, 60–120 words, 1–3 hashtags.',
  instagram: 'Caption for an image post: a punchy first line, 40–100 words, line breaks, up to 8 hashtags at the end.',
  x: 'One tweet, under 260 characters including hashtags, no thread, at most 2 hashtags. NO links or web addresses at all (not even codentra.pk) — X charges far more for posts with links.',
  tiktok: 'Caption for a photo post: casual, 20–60 words, up to 5 hashtags. Also give a title under 80 characters.',
};

const TEMPLATES: CardTemplate[] = ['stat', 'bars', 'quote', 'mockup'];
const SCREENS: MockupScreen[] = ['inbox', 'orders', 'dashboard'];

function fmtFact(f: StudioFact): string {
  if (f.unit === '%') return `${Math.round(f.value)}%`;
  if (f.unit === 'hour') {
    const h = Math.round(f.value) % 24;
    const ampm = h < 12 ? 'am' : 'pm';
    return `${h % 12 === 0 ? 12 : h % 12}${ampm}`;
  }
  return Math.round(f.value).toLocaleString('en-US');
}

/** Turns the model's image choice into a card built ONLY from real facts (pure). */
export function cardFromChoice(
  choice: Record<string, unknown> | undefined,
  facts: StudioFact[],
  saying: { text: string } | null,
  owner: { name: string; role: string },
  kind: Kind,
): CardSpec {
  const byKey = new Map(facts.map((f) => [f.key, f]));
  const str = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  let template = TEMPLATES.includes(choice?.template as CardTemplate) ? (choice!.template as CardTemplate) : null;
  const headline = str(choice?.headline, 90);
  const sub = str(choice?.sub, 140) || undefined;
  const sample = (fs: StudioFact[]) => {
    const tenants = Math.max(...fs.map((f) => f.tenants));
    const n = Math.max(...fs.map((f) => f.sample));
    return `Anonymised data · ${tenants} stores · ${n.toLocaleString('en-US')}+ records · CodesApp`;
  };

  if (template === 'stat') {
    const f = byKey.get(String(choice?.big_fact ?? ''));
    if (f) return { template: 'stat', headline: headline || f.label, sub: sub ?? f.text, big: fmtFact(f), source: sample([f]) };
    template = null;
  }
  if (template === 'bars') {
    const keys = Array.isArray(choice?.bar_facts) ? (choice!.bar_facts as unknown[]).map(String) : [];
    const fs = keys.map((k) => byKey.get(k)).filter((f): f is StudioFact => !!f && f.unit === '%').slice(0, 6);
    if (fs.length >= 2) {
      return {
        template: 'bars',
        headline: headline || 'By the numbers',
        sub,
        rows: fs.map((f) => ({ label: f.label, value: f.value, display: fmtFact(f) })),
        source: sample(fs),
      };
    }
    template = null;
  }
  if (template === 'mockup' || (!template && kind === 'product')) {
    const screen = SCREENS.includes(choice?.mockup as MockupScreen) ? (choice!.mockup as MockupScreen) : 'inbox';
    return { template: 'mockup', headline: headline || 'CodesApp', sub, mockup: screen };
  }
  if (saying && (template === 'quote' || !template)) {
    return { template: 'quote', headline: headline || '', quote: saying.text.slice(0, 260), author: owner.name, authorRole: owner.role };
  }
  // Fallback: the strongest fact as a stat, else a plain headline card.
  const best = facts.find((f) => f.unit === '%') ?? facts[0];
  if (best) return { template: 'stat', headline: headline || best.label, sub: sub ?? best.text, big: fmtFact(best), source: sample([best]) };
  return { template: 'quote', headline: '', quote: headline || 'Built for stores that sell on WhatsApp.', author: owner.name, authorRole: owner.role };
}

/**
 * One model call per idea: a hook, the facts it used, an image choice and one
 * version of the text per channel. Numbers only ever come from `facts`.
 */
@Injectable()
export class StudioWriterService {
  private readonly logger = new Logger(StudioWriterService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
    private readonly og: OgService,
  ) {}

  private meterCompany(): number {
    return Number(this.config.get<string>('PUBLIC_LEADS_COMPANY_ID')) || 0;
  }

  /** Throws 503 when the platform AI is off or no provider key is set. */
  async assertAvailable(): Promise<void> {
    if (!(await this.llm.isConfigured())) throw new ServiceUnavailableException('No AI provider key is set');
    const co = this.meterCompany();
    if (co && (await this.metering.blockReason(co)) === 'platform_off') {
      throw new ServiceUnavailableException('AI is switched off for the platform (AI Control Center)');
    }
  }

  /** Title + description of up to 3 links, fetched SSRF-safe. */
  private async readLinks(links: string[]): Promise<string> {
    const out: string[] = [];
    for (const url of links.slice(0, 3)) {
      try {
        const p = await this.og.fetchPage(url);
        if (!p.ok) continue;
        const title = p.body.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1] ?? '';
        const desc =
          p.body.match(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]+content=["']([^"']{1,400})/i)?.[1] ?? '';
        const text = p.body
          .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .slice(0, 1500);
        out.push(`<source url="${url}">\nTitle: ${title}\nSummary: ${desc}\n${text}\n</source>`);
      } catch {
        /* skip */
      }
    }
    return out.join('\n');
  }

  async write(input: WriterInput): Promise<WriterOutput> {
    await this.assertAvailable();
    const channels = input.channels.length ? input.channels : (['linkedin_page'] as Channel[]);
    const voiceLines = channels.map((c) => `- ${c} (${CHANNEL_LABEL[c]}): ${input.voices[c]?.trim() || DEFAULT_VOICE[c]}`);
    const system = [
      `You write social media posts for Codentra, the company behind CodesApp. The owner is ${input.ownerName} (${input.ownerRole}).`,
      'CodesApp is a WhatsApp CRM and operations platform for online stores. What it really does (claim ONLY these, never invent others):',
      ...CODESAPP_FEATURES.map((f) => `- ${f}`),
      'Hard rules:',
      '- Use numbers ONLY from <facts>, copied exactly as written. Never invent a statistic, percentage, customer, result, price or quote.',
      '- Never name a store or a customer. Couriers appear only as named in <facts>.',
      '- Plain text. No markdown, no **bold**, no bullet symbols other than "•" or "→", no emojis except at most 2 per post. Use line breaks between short paragraphs.',
      '- Each channel gets its OWN version in its own voice and length (rules below). Same idea, not copy-paste.',
      '- Write in English. The audience is store owners and e-commerce people in Pakistan.',
      '- Do not start with a question about "Did you know". Avoid clichés ("game-changer", "in today\'s fast-paced world", "unlock", "revolutionize").',
      '- Owner sayings, when given, are the heart of the post: build the idea around the saying and keep its meaning; you may quote it.',
      'Channel voices:',
      ...voiceLines,
      'Image: choose ONE card template:',
      '- "stat": one big number. Give big_fact = a fact key.',
      '- "bars": a comparison. Give bar_facts = 2–6 fact keys that are percentages of the same kind.',
      '- "quote": the owner saying on a branded card.',
      '- "mockup": a CodesApp screen (mockup = inbox | orders | dashboard). Use for product posts.',
      'Also write image_brief: a 1–2 sentence description for an AI photo/illustration that fits the post (no text, no logos, no screens, no real people\'s faces in close-up). Used only for market and story posts.',
      'Answer with JSON only:',
      '{"hook":"the first line, max 120 chars","facts_used":["fact keys you used"],"image":{"template":"stat|bars|quote|mockup","headline":"max 70 chars","sub":"max 120 chars","big_fact":"key","bar_facts":["keys"],"mockup":"inbox|orders|dashboard"},"image_brief":"…","variants":{' +
        channels.map((c) => `"${c}":{"text":"…"${c === 'tiktok' ? ',"title":"…"' : ''}}`).join(',') +
        '}}',
    ].join('\n');

    const linkText = input.links.length ? await this.readLinks(input.links) : '';
    const factLines = input.facts.map((f) => `${f.key}: ${f.text}`).join('\n');
    const user = [
      `Post type: ${input.kind}. ${KIND_BRIEF[input.kind]}`,
      input.topic ? `Topic: ${input.topic}` : 'Topic: choose a fresh, useful one that fits the post type.',
      input.notes ? `Notes from the owner: ${input.notes}` : '',
      input.saying ? `<owner_sayings>\n${input.saying.text}\n</owner_sayings>` : '',
      `<facts>\n${factLines || '(no numbers available — write without statistics)'}\n</facts>`,
      linkText ? `News / sources to ground the insight (summarise, do not copy):\n${linkText}` : '',
      input.recentHooks.length ? `Recent hooks — do NOT repeat these angles:\n${input.recentHooks.map((h) => `- ${h}`).join('\n')}` : '',
      input.extraInstructions ? `Extra instruction: ${input.extraInstructions}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    let costMicros = 0;
    const call = async (userText: string) => {
      const r = await this.llm.complete({
        tier: 'smart',
        task: 'creative',
        system: [{ text: system, cache: true }],
        userText,
        maxTokens: 2600,
        thinking: 'off',
      });
      const co = this.meterCompany();
      if (co) {
        void this.metering.recordUsage(co, null, 'creative', r.provider, 'smart', r.usage, { modelId: r.modelId }).catch(() => undefined);
      }
      // Same price list as the AI ledger (MODEL_CATALOG), incl. cache reads/writes.
      costMicros += Math.round(this.metering.computeCostMicros(r.provider, 'smart', r.usage, r.modelId));
      const m = r.text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('The AI returned no JSON');
      return JSON.parse(m[0]) as Record<string, unknown>;
    };

    let j = await call(user);
    const readVariants = (obj: Record<string, unknown>) => {
      const out: WriterOutput['variants'] = {};
      const v = (obj.variants ?? {}) as Record<string, { text?: unknown; title?: unknown } | string>;
      for (const [k, raw] of Object.entries(v)) {
        if (!isChannel(k) || !channels.includes(k)) continue;
        const text = typeof raw === 'string' ? raw : String(raw?.text ?? '');
        const title = typeof raw === 'object' && raw?.title ? String(raw.title).slice(0, CHANNEL_RULES.tiktok.titleMax ?? 90) : null;
        if (text.trim()) out[k] = { text: text.trim(), title };
      }
      return out;
    };
    let variants = readVariants(j);
    const tooLong = channels.filter((c) => variants[c] && channelLength(c, variants[c]!.text) > CHANNEL_RULES[c].maxChars);
    const missing = channels.filter((c) => !variants[c]);
    if (tooLong.length || missing.length) {
      try {
        const fix = await call(
          `${user}\n\nYour previous answer:\n${JSON.stringify(j).slice(0, 6000)}\n\nFix it: ${[
            tooLong.length ? `these versions are too long — shorten them: ${tooLong.map((c) => `${c} (max ${CHANNEL_RULES[c].maxChars} chars)`).join(', ')}` : '',
            missing.length ? `these channels are missing: ${missing.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('; ')}. Return the full JSON again.`,
        );
        const fixed = readVariants(fix);
        variants = { ...variants, ...fixed };
        j = { ...j, ...fix, variants: undefined };
      } catch (e) {
        this.logger.warn(`studio rewrite pass failed: ${(e as Error).message}`);
      }
    }
    for (const c of Object.keys(variants) as Channel[]) {
      variants[c] = { text: cleanForChannel(c, variants[c]!.text), title: variants[c]!.title };
    }

    const factKeys = Array.isArray(j.facts_used) ? (j.facts_used as unknown[]).map(String).filter((k) => input.facts.some((f) => f.key === k)) : [];
    const used = factKeys.length ? input.facts.filter((f) => factKeys.includes(f.key)) : input.facts;
    const card = cardFromChoice(j.image as Record<string, unknown> | undefined, used.length ? used : input.facts, input.saying, { name: input.ownerName, role: input.ownerRole }, input.kind);
    const hook = String(j.hook ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || (Object.values(variants)[0]?.text.split('\n')[0] ?? '').slice(0, 200);
    const imageBrief = String(j.image_brief ?? '').trim().slice(0, 600) || `An editorial photo about ${input.topic ?? 'online shopping in Pakistan'}`;
    return { hook, factKeys, card, imageBrief, variants, costMicros };
  }

  /** Rewrite ONE channel version with an instruction ("shorter", "more personal"). */
  async rewriteOne(channel: Channel, text: string, instruction: string, facts: StudioFact[], voice?: string): Promise<{ text: string; costMicros: number }> {
    await this.assertAvailable();
    const system = [
      'You edit one social media post for Codentra / CodesApp. Keep every number exactly as it is; never add a number that is not in <facts>.',
      'Plain text, no markdown. Keep line breaks between short paragraphs.',
      `Channel: ${CHANNEL_LABEL[channel]}. Voice: ${voice?.trim() || DEFAULT_VOICE[channel]} Max ${CHANNEL_RULES[channel].maxChars} characters.`,
      'Answer with the new post text only.',
    ].join('\n');
    const r = await this.llm.complete({
      tier: 'smart',
      task: 'creative',
      system: [{ text: system, cache: true }],
      userText: `<facts>\n${facts.map((f) => f.text).join('\n') || '(none)'}\n</facts>\n\nPost:\n${text}\n\nInstruction: ${instruction || 'Make it sharper and more engaging.'}`,
      maxTokens: 1200,
      thinking: 'off',
    });
    const co = this.meterCompany();
    if (co) void this.metering.recordUsage(co, null, 'creative', r.provider, 'smart', r.usage, { modelId: r.modelId }).catch(() => undefined);
    return {
      text: cleanForChannel(channel, r.text.replace(/^```[a-z]*\n?|```$/g, '').trim()),
      costMicros: Math.round(this.metering.computeCostMicros(r.provider, 'smart', r.usage, r.modelId)),
    };
  }
}
