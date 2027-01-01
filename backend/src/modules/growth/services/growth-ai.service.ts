import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../../common/services/cache.service';
import { LlmService } from '../../ai/llm.service';
import { PlanBriefService } from '../targets/plan-brief.service';
import { AiMeteringService } from '../../ai/ai-metering.service';
import { AgentMessage, ToolDef } from '../../ai/providers/llm-provider.interface';
import { GrowthQueryService, RangeQuery } from './growth-query.service';
import { GrowthOpportunityService } from './growth-opportunity.service';
import { GrowthForecastService } from './growth-forecast.service';
import { GrowthVersionService } from './growth-version.service';
import { METRICS } from '../metrics/catalog';
import { MODELS, Model } from '../attribution/attribution';
import { GrowthExploreService, ExploreResult } from './growth-explore.service';
import { AdManageService } from './ad-manage.service';
import { catalogText, DIMENSIONS, METRIC_IDS } from '../explore/explore';
import { ProposalError, ProposedChange, sanitizeProposal } from '../explore/proposal';
import { AskProposal, buildProposal } from './proposal-preview';
import { PROFIT_METRICS, PROFIT_REFUSED, stripProfit, usesProfit } from '../../../common/auth/profit';

export type { AskProposal };

export interface BriefAction {
  label: string;
  tone: 'good' | 'bad' | 'warn' | 'info';
}

export interface Brief {
  source: 'ai' | 'rules';
  headline: string;
  body: string;
  actions: BriefAction[];
  generatedAt: string;
}

export interface ChartSpec {
  type: 'line' | 'bar';
  title: string;
  x: string[];
  series: Array<{ name: string; data: number[] }>;
}

const SYSTEM = `You are CodesApp Growth, an e-commerce growth analyst for a cash-on-delivery store.
Rules:
- Use ONLY numbers returned by the tools or given in the facts. Never invent figures, campaigns or causes.
- Speak in Gross sales (before discounts) and Net sales (after discounts, cancellations and returns). ROAS = net sales ÷ spend; "platform ROAS" is what Meta reports on placed orders. Never use the words "expected net" or "expected ROAS" with the user.
- Money is in the store currency given in the facts. Round sensibly (e.g. Rs 1.24M, Rs 48.2K).
- Be direct and specific: name the campaign, the number and the action. No fluff, no disclaimers.`;

/** Added for people whose role hides cost and profit; the tools don't return those numbers to them either. */
const NO_PROFIT = `The person asking does not see product cost, delivery cost, payment fees or profit. Never state, estimate or work out any of them. If asked, say their role does not include it.`;

interface AskOutputs {
  table: ExploreResult | null;
  proposal: AskProposal | null;
}

const fmt = (v: number | null | undefined, cur = '') => {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v.toFixed(0);
  return `${cur ? `${cur} ` : ''}${s}`;
};
const pctChange = (a: number | null, b: number | null) => (a != null && b ? ((a - b) / Math.abs(b)) * 100 : null);

/**
 * Growth AI: a daily narrative brief and "Ask Growth" chat. Numbers come from
 * the deterministic services (tool calls); the model only explains them.
 * Gated + metered like every other AI feature (feature 'growth'). When AI is
 * off or unavailable the brief falls back to a rules-based summary.
 */
@Injectable()
export class GrowthAiService {
  private readonly logger = new Logger(GrowthAiService.name);

  constructor(
    private readonly cache: CacheService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
    private readonly query: GrowthQueryService,
    private readonly opps: GrowthOpportunityService,
    private readonly forecast: GrowthForecastService,
    private readonly version: GrowthVersionService,
    private readonly explore: GrowthExploreService,
    private readonly manage: AdManageService,
    private readonly planBrief: PlanBriefService,
  ) {}

  private async facts(companyId: number, q: RangeQuery) {
    const [ov, camps, opps] = await Promise.all([
      this.query.overview(companyId, { ...q, compare: 'prev' }),
      this.query.campaigns(companyId, q),
      this.opps.list(companyId, q),
    ]);
    const k = ov.kpis;
    const pick = (id: string) => ({ value: k[id]?.value ?? null, prev: k[id]?.prev ?? null });
    return {
      currency: ov.currency,
      range: ov.range,
      kpis: Object.fromEntries(['gross', 'net', 'realized', 'spend', 'roas', 'platformRoas', 'breakEvenRoas',
        'orders', 'aov', 'newCustomers', 'ncac', 'rtoRate', 'netProfit'].map((id) => [id, pick(id)])),
      topCampaigns: (camps.rows as Array<Record<string, unknown>>).slice(0, 8).map((c) => ({
        name: c.name, spend: c.spend, roas: c.roas, platformRoas: c.platformRoas, firstRoas: c.firstRoas,
        lastRoas: c.lastRoas, frequency: c.frequency, status: c.status,
      })),
      channels: ov.channels.slice(0, 6).map((c) => ({ channel: c.label, net: c.net, spend: c.spend, roas: c.spend > 0 ? c.net / c.spend : null })),
      opportunities: opps.slice(0, 6).map((o) => ({ title: o.title, detail: o.detail, impact: o.impact, kind: o.kind })),
      anomalies: ov.anomalies.slice(0, 5),
    };
  }

  async brief(companyId: number, q: RangeQuery, hideProfit = false): Promise<Brief> {
    const key = `growth:${companyId}:${this.version.get(companyId)}:brief:${q.from}:${q.to}:${q.storeId ?? ''}${hideProfit ? ':np' : ''}`;
    const hit = this.cache.get<Brief>(key);
    if (hit) return hit;
    const all = await this.facts(companyId, q);
    const f = hideProfit ? stripProfit(all) : all;
    let brief = this.rulesBrief(f);
    try {
      await this.metering.assertAllowed(companyId);
      const res = await this.llm.complete({
        tier: 'fast',
        task: 'growth_brief',
        system: [{ text: hideProfit ? `${SYSTEM}\n- ${NO_PROFIT}` : SYSTEM }],
        userText:
          `Facts for ${f.range.from} → ${f.range.to} (kpis have value and previous-period value):\n${JSON.stringify(f)}\n\n` +
          'Write the Growth brief. Reply with JSON only: {"headline": "<max 12 words>", "body": "<2-4 sentences, max 90 words, ' +
          'what changed, the main driver, and the single most valuable next step>", "actions": [{"label": "<max 6 words>", ' +
          '"tone": "good|bad|warn|info"}] (2-4 actions, taken from the opportunities)}',
        maxTokens: 400,
        temperature: 0.2,
      });
      await this.metering.recordUsage(companyId, null, 'growth', res.provider, 'fast', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      const parsed = JSON.parse(res.text.replace(/^```(?:json)?|```$/gm, '').trim()) as Partial<Brief>;
      if (parsed.headline && parsed.body) {
        brief = {
          source: 'ai',
          headline: String(parsed.headline).slice(0, 140),
          body: String(parsed.body).slice(0, 900),
          actions: (Array.isArray(parsed.actions) ? parsed.actions : [])
            .slice(0, 4)
            .map((a) => ({ label: String(a.label).slice(0, 60), tone: (['good', 'bad', 'warn', 'info'].includes(a.tone) ? a.tone : 'info') as BriefAction['tone'] })),
          generatedAt: new Date().toISOString(),
        };
      }
    } catch (e) {
      if (!(e instanceof ForbiddenException)) this.logger.debug(`brief AI fallback: ${(e as Error).message}`);
    }
    this.cache.set(key, brief, 3600);
    return brief;
  }

  /** Deterministic brief — used when AI is off, capped or unavailable. */
  private rulesBrief(f: Awaited<ReturnType<GrowthAiService['facts']>>): Brief {
    const cur = f.currency ?? '';
    const net = f.kpis.net as { value: number | null; prev: number | null };
    const spend = f.kpis.spend as { value: number | null; prev: number | null };
    const er = f.kpis.roas as { value: number | null; prev: number | null };
    const be = (f.kpis.breakEvenRoas as { value: number | null }).value;
    const ch = pctChange(net.value, net.prev);
    const top = f.opportunities[0];
    const parts = [
      `Net sales ${ch == null ? 'were' : ch >= 0 ? `rose ${ch.toFixed(1)}% to` : `fell ${Math.abs(ch).toFixed(1)}% to`} ${fmt(net.value, cur)} on ${fmt(spend.value, cur)} of ad spend.`,
      er.value != null ? `ROAS is ${er.value.toFixed(2)}×${be ? ` against a break-even of ${be.toFixed(2)}×` : ''}.` : '',
      top ? `${top.title}.` : '',
    ].filter(Boolean);
    return {
      source: 'rules',
      headline: er.value != null && be ? (er.value >= be ? 'Ads are profitable this period' : 'Ads are below break-even') : 'Store performance summary',
      body: parts.join(' '),
      actions: f.opportunities.slice(0, 3).map((o) => ({
        label: o.title.slice(0, 60),
        tone: (o.kind === 'scale' ? 'good' : o.kind === 'cut' || o.kind === 'geo' ? 'bad' : o.kind === 'fatigue' ? 'warn' : 'info') as BriefAction['tone'],
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  // ── Ask Growth ──────────────────────────────────────────────────────────────
  private tools(hideProfit: boolean): ToolDef[] {
    const metricIds = hideProfit ? METRIC_IDS.filter((m) => !PROFIT_METRICS.has(m)) : METRIC_IDS;
    const range = {
      from: { type: 'string', description: 'Start day YYYY-MM-DD (store timezone)' },
      to: { type: 'string', description: 'End day YYYY-MM-DD inclusive' },
    };
    return [
      { name: 'get_overview', description: 'Headline KPIs (value + previous period), lifecycle funnel, profit waterfall and channels for a range.',
        inputSchema: { type: 'object', properties: range, required: ['from', 'to'] } },
      { name: 'get_daily', description: 'Daily series for one metric: net, realized, expected, spend, gross, orders, roas, newCustomers.',
        inputSchema: { type: 'object', properties: { ...range, metric: { type: 'string' } }, required: ['from', 'to', 'metric'] } },
      { name: 'get_campaigns', description: 'Campaigns with spend, expected/first-click/last-click/platform ROAS, CPA, frequency and CTR.',
        inputSchema: { type: 'object', properties: { ...range, model: { type: 'string', enum: MODELS }, limit: { type: 'number' } }, required: ['from', 'to'] } },
      { name: 'get_attribution', description: 'Net sales per channel and campaign under every attribution model, plus journeys and days-to-convert.',
        inputSchema: { type: 'object', properties: range, required: ['from', 'to'] } },
      { name: 'get_opportunities', description: 'Ranked, rule-based recommendations (scale / cut / fatigue / RTO cities / data gaps) with monthly impact.',
        inputSchema: { type: 'object', properties: range, required: ['from', 'to'] } },
      { name: 'get_forecast', description: 'Month-to-date and projected month-end net sales (open orders counted at their usual delivery share), spend and gross (p10/p50/p90), and how far the same forecast was off in past months.',
        inputSchema: { type: 'object', properties: {} } },
      { name: 'explore',
        description: 'Flexible query: any metrics × up to 3 breakdowns × any period, with filters, conditions, sort and an optional previous-period compare. ' +
          'Use it for every question the other tools do not answer directly (e.g. ROAS by ad, returns by city per campaign, CPA by weekday). ' +
          'Rows carry ids in `keys` (campaign/adset/ad ids) — use those ids for get_ad_settings and propose_ad_change.',
        inputSchema: { type: 'object', properties: {
          ...range,
          metrics: { type: 'array', items: { type: 'string', enum: metricIds }, description: '1-12 metric ids' },
          by: { type: 'array', items: { type: 'string', enum: [...DIMENSIONS] }, description: '0-3 breakdowns' },
          filters: { type: 'array', items: { type: 'object', properties: {
            dim: { type: 'string', enum: [...DIMENSIONS] }, values: { type: 'array', items: { type: 'string' } }, exclude: { type: 'boolean' } },
            required: ['dim', 'values'] }, description: 'Campaign/adset/ad values may be ids or part of the name' },
          having: { type: 'array', items: { type: 'object', properties: {
            metric: { type: 'string', enum: metricIds }, op: { type: 'string', enum: ['>', '>=', '<', '<='] }, value: { type: 'number' } },
            required: ['metric', 'op', 'value'] } },
          sort: { type: 'object', properties: { metric: { type: 'string', enum: metricIds }, dir: { type: 'string', enum: ['asc', 'desc'] } } },
          limit: { type: 'number', description: 'Rows, default 50, max 200' },
          model: { type: 'string', enum: MODELS, description: 'Attribution model for attributed metrics (default last)' },
          win: { type: 'number', enum: [1, 7, 28], description: 'Attribution window days (default 28)' },
          compare: { type: 'string', enum: ['prev', 'none'] },
        }, required: ['from', 'to', 'metrics'] } },
      { name: 'get_marketing_plan', description: 'Sales target of a month: due by now, sold so far, why it is off (parts add up to the gap), unit targets and ad budgets per product, and the next 30 days of campaigns, occasions and quiet days.',
        inputSchema: { type: 'object', properties: { month: { type: 'string', description: 'YYYY-MM, default this month' } } } },
      { name: 'get_ad_settings', description: 'Current settings of one campaign / ad set / ad: status, budget (and which level owns it), bid strategy, goal, end date.',
        inputSchema: { type: 'object', properties: { level: { type: 'string', enum: ['campaign', 'adset', 'ad'] }, entityId: { type: 'string' } }, required: ['level', 'entityId'] } },
      { name: 'propose_ad_change',
        description: 'Propose ad changes for the person to REVIEW and publish themselves. Nothing is published by this tool. ' +
          'Each change is either {kind:"scale", campaignId, pct} (budget up/down by pct, −80…+100, applied to whichever level owns the budget) or ' +
          '{kind:"patch", level, entityId, patch:{status?, name?, dailyBudget?, lifetimeBudget?, bidStrategy?, bidAmount?, roasFloor?, optimizationGoal?, conversionEvent?, attributionWindow?, endTime?}}. ' +
          'Max 10 changes. Only propose when the data supports it, and only once per answer.',
        inputSchema: { type: 'object', properties: {
          reason: { type: 'string', description: 'One or two sentences: why, with the numbers' },
          changes: { type: 'array', items: { type: 'object' } },
        }, required: ['reason', 'changes'] } },
    ];
  }

  private async runTool(companyId: number, name: string, input: Record<string, unknown>, storeId: number | undefined, out: AskOutputs, hideProfit: boolean): Promise<unknown> {
    const r: RangeQuery = { from: String(input.from ?? ''), to: String(input.to ?? ''), storeId };
    switch (name) {
      case 'explore': {
        if (hideProfit && usesProfit(input)) return { error: PROFIT_REFUSED };
        const res = await this.explore.run(companyId, { ...(input as object), storeId });
        out.table = res;
        // The model gets a compact copy (labels + ids + values); the person gets the full table.
        return {
          currency: res.currency, range: res.range, compareRange: res.compareRange, columns: res.columns.map((c) => c.id),
          rows: res.rows.map((x) => ({ labels: x.labels, ids: x.keys, values: x.values, ...(x.prev ? { prev: x.prev } : {}) })),
          total: res.total, matched: res.matched, truncated: res.truncated, notes: res.notes,
        };
      }
      case 'get_marketing_plan':
        return this.planBrief.tool(companyId, input.month ? String(input.month) : undefined);
      case 'get_ad_settings':
        return this.manage.settings(companyId, String(input.level) as 'campaign' | 'adset' | 'ad', String(input.entityId ?? ''));
      case 'propose_ad_change': {
        if (out.proposal) return { error: 'A proposal was already made in this answer.' };
        let changes: ProposedChange[];
        try {
          changes = sanitizeProposal(input.changes);
        } catch (e) {
          if (e instanceof ProposalError) return { error: e.message };
          throw e;
        }
        const { proposal, refused } = await buildProposal(this.manage, companyId, changes, String(input.reason ?? ''));
        if (!proposal) return { error: `None of these changes can be made: ${refused.map((r) => r.error).join('; ')}` };
        out.proposal = proposal;
        const preview = { items: proposal.preview };
        return {
          ok: true,
          note: 'Shown to the person as a proposal card. Tell them to review and press Publish; do not say it is done.',
          items: preview.items.map((i) => ({ name: i.entityName, before: i.before, after: i.after, error: i.error, warnings: i.warnings,
            spendDeltaMonthly: i.spendDeltaMonthly, expectedNetDeltaMonthly: i.expectedNetDeltaMonthly })),
        };
      }
      case 'get_overview': {
        const o = await this.query.overview(companyId, { ...r, compare: 'prev' });
        return { currency: o.currency, kpis: o.kpis, lifecycle: o.lifecycle, waterfall: o.waterfall, channels: o.channels, anomalies: o.anomalies };
      }
      case 'get_daily': {
        const o = await this.query.overview(companyId, { ...r, compare: 'none' });
        if (hideProfit && PROFIT_METRICS.has(String(input.metric))) return { error: PROFIT_REFUSED };
        const m = String(input.metric ?? 'net') as keyof (typeof o.series)[number];
        return o.series.map((d) => ({ date: d.date, value: d[m] ?? null }));
      }
      case 'get_campaigns': {
        const model = (MODELS as string[]).includes(String(input.model)) ? (input.model as Model) : 'last';
        const c = await this.query.campaigns(companyId, { ...r, model });
        const limit = Math.min(25, Math.max(1, Number(input.limit) || 10));
        return (c.rows as Array<Record<string, unknown>>).slice(0, limit).map(({ children: _c, spark: _s, ...rest }) => rest);
      }
      case 'get_attribution': {
        const a = await this.query.attribution(companyId, r);
        return { channels: a.channels, campaigns: a.campaigns.slice(0, 15), lag: a.lag, ctwa: a.ctwa };
      }
      case 'get_opportunities':
        return this.opps.list(companyId, r);
      case 'get_forecast': {
        const f = (await this.forecast.forecast(companyId, storeId)) as Record<string, unknown>;
        const strip = (m: Record<string, unknown>) => ({ mtd: m.mtd, projected: m.projected, lastMonthTotal: m.lastMonthTotal, lastMonthToDate: m.lastMonthToDate, past: m.past });
        return { month: f.month, today: f.today, net: strip(f.net as Record<string, unknown>),
          spend: strip(f.spend as Record<string, unknown>), gross: strip(f.gross as Record<string, unknown>) };
      }
      default:
        return { error: `unknown tool ${name}` };
    }
  }

  async ask(
    companyId: number,
    userId: number,
    question: string,
    ctx: RangeQuery,
    history: Array<{ role: 'user' | 'assistant'; text: string }> = [],
    hideProfit = false,
  ): Promise<{ answer: string; chart: ChartSpec | null; table: ExploreResult | null; proposal: AskProposal | null }> {
    const qText = question.trim();
    if (!qText) throw new BadRequestException('Ask a question');
    await this.metering.assertAllowed(companyId);
    const system = [
      { text: hideProfit ? `${SYSTEM}\n- ${NO_PROFIT}` : SYSTEM },
      {
        text:
          `The user is looking at ${ctx.from} → ${ctx.to}. Today is ${new Date().toISOString().slice(0, 10)}. ` +
          `Metric definitions: ${METRICS.filter((m) => !hideProfit || !PROFIT_METRICS.has(m.id)).map((m) => `${m.id}=${m.formula}`).join('; ')}.\n` +
          `${catalogText()}\n` +
          'Use explore for any breakdown the other tools lack. ROAS for ads/campaigns = attributed net ÷ spend (metric roas); ' +
          'platformRoas is what the ad platform claims. When the data clearly supports a budget/status/bid change, you MAY call propose_ad_change once — ' +
          'the person reviews and publishes it; never say a change was made. Get current settings first when proposing a budget or bid.\n' +
          'Answer in at most 120 words. If a chart would help, end with a fenced block ```chart {"type":"line|bar","title":"…",' +
          '"x":["…"],"series":[{"name":"…","data":[1,2]}]}``` using only tool data (max 3 series, max 60 points).',
      },
    ];
    const messages: AgentMessage[] = [
      ...history.slice(-6).map((h) => (h.role === 'user' ? { role: 'user' as const, text: h.text } : { role: 'assistant' as const, text: h.text })),
      { role: 'user', text: qText.slice(0, 1000) },
    ];
    let text = '';
    const out: AskOutputs = { table: null, proposal: null };
    for (let round = 0; round < 6; round++) {
      const res = await this.llm.completeWithTools({ tier: 'smart', task: 'growth_ask', system, messages, tools: this.tools(hideProfit), maxTokens: 900, temperature: 0.1 });
      await this.metering.recordUsage(companyId, userId, 'growth', res.provider, 'smart', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      if (res.stop !== 'tool_use' || !res.toolCalls.length) {
        text = res.text ?? '';
        break;
      }
      messages.push({ role: 'assistant', text: res.text, toolCalls: res.toolCalls });
      for (const call of res.toolCalls) {
        let content: string;
        try {
          const res = await this.runTool(companyId, call.name, call.input, ctx.storeId, out, hideProfit);
          content = JSON.stringify(hideProfit ? stripProfit(res) : res).slice(0, 24_000);
        } catch (e) {
          content = JSON.stringify({ error: (e as Error).message });
        }
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content });
      }
    }
    let chart: ChartSpec | null = null;
    const m = /```chart\s*([\s\S]*?)```/.exec(text);
    if (m) {
      try {
        const c = JSON.parse(m[1]) as ChartSpec;
        if (Array.isArray(c.x) && Array.isArray(c.series)) {
          chart = {
            type: c.type === 'bar' ? 'bar' : 'line',
            title: String(c.title ?? '').slice(0, 80),
            x: c.x.slice(0, 60).map(String),
            series: c.series.slice(0, 3).map((s) => ({ name: String(s.name).slice(0, 40), data: (s.data ?? []).slice(0, 60).map((v) => Number(v) || 0) })),
          };
        }
      } catch {
        /* ignore a malformed chart block */
      }
      text = text.replace(m[0], '').trim();
    }
    return { answer: text || 'I could not find an answer in your data for that question.', chart, table: out.table, proposal: out.proposal };
  }
}
