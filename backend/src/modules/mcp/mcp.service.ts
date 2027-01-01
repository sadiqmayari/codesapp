import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { AccessService } from '../../common/services/access.service';
import { GrowthExploreService } from '../growth/services/growth-explore.service';
import { GrowthQueryService } from '../growth/services/growth-query.service';
import { GrowthOpportunityService } from '../growth/services/growth-opportunity.service';
import { GrowthRulesService } from '../growth/services/growth-rules.service';
import { GrowthPlaybooksService } from '../growth/services/growth-playbooks.service';
import { PlanBriefService } from '../growth/targets/plan-brief.service';
import { AdManageService } from '../growth/services/ad-manage.service';
import { AdAccountsService } from '../growth/services/ad-accounts.service';
import { buildProposal } from '../growth/services/proposal-preview';
import { DIMENSIONS, DIM_LABEL, METRIC_IDS, METRICS_X, MODELS_X } from '../growth/explore/explore';
import { ProposalError, sanitizeProposal } from '../growth/explore/proposal';
import {
  bearerFrom, checkRange, hashToken, JsonRpcRequest, listShape, makeToken, MAX_TOKENS_PER_COMPANY, negotiateVersion, RPC, rpcError,
  rpcResult, Scope, SCOPES, SERVER_INFO, ToolDef, toolResult, toolsForScope, WindowLimiter,
} from './mcp-protocol';

export interface McpCtx {
  tokenId: number;
  companyId: number;
  userId: number;
  scope: Scope;
}

export class McpAuthError extends Error {}

const range = {
  from: { type: 'string', description: 'First day, YYYY-MM-DD (store clock)' },
  to: { type: 'string', description: 'Last day, YYYY-MM-DD (inclusive)' },
};
const store = { storeId: { type: 'integer', description: 'Optional store id from list_stores' } };
const changes = {
  type: 'array',
  description:
    'Up to 10 changes. {kind:"scale", campaignId, pct} changes a campaign budget by pct (−80…+100, applied to whichever level owns the budget); ' +
    '{kind:"patch", level:"campaign"|"adset"|"ad", entityId, patch:{status?:"ACTIVE"|"PAUSED", name?, dailyBudget?, lifetimeBudget?, bidStrategy?, bidAmount?, roasFloor?, optimizationGoal?, conversionEvent?, attributionWindow?, endTime?}}. ' +
    'Ads accept only status and name. Use ids from explore (keys) or get_ad_settings.',
  items: { type: 'object' },
};

const INSTRUCTIONS =
  'CodesApp is a WhatsApp CRM + growth platform for cash-on-delivery stores. These tools read the store\'s real ads and sales numbers. ' +
  'Net sales = after discounts, cancellations and returns. ROAS (metric "roas") = attributed net sales ÷ ad spend — returns already removed; ' +
  '"platformRoas" is what Meta/TikTok claim on placed orders. Money is in the store\'s base currency. ' +
  'Use explore for any breakdown. Before changing ads, call preview_ad_change and show the owner what will happen. ' +
  'publish_ad_change exists only for tokens with publish access: publish only after the owner clearly agrees. Every publish is logged and can be undone with undo_ad_change.';

/**
 * CodesApp's MCP server (tenant-facing): Growth questions and ad changes from
 * Claude (Desktop / Code / any MCP client) with a personal access token.
 * Every call re-checks the person (active owner/admin), the workspace and the
 * Growth grant; publishing additionally needs a publish-scope token, the
 * `growth_publish` grant and the "Manage ads" right.
 */
@Injectable()
export class McpService {
  private readonly logger = new Logger(McpService.name);
  private readonly limiter = new WindowLimiter(120, 60_000);
  private readonly publishLimiter = new WindowLimiter(10, 3_600_000);
  private readonly touched = new Map<number, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly feature: FeatureService,
    private readonly access: AccessService,
    private readonly explore: GrowthExploreService,
    private readonly query: GrowthQueryService,
    private readonly opps: GrowthOpportunityService,
    private readonly rules: GrowthRulesService,
    private readonly playbooks: GrowthPlaybooksService,
    private readonly manage: AdManageService,
    private readonly accounts: AdAccountsService,
    private readonly planBrief: PlanBriefService,
  ) {}

  private async competitors(co: number, competitorId?: number) {
    if (!(await this.feature.enabled(co, 'competitor_intel'))) throw new BadRequestException('Competitor intel is not switched on for this workspace');
    const comps = await this.prisma.glCompetitor.findMany({
      where: { company_id: co, ...(competitorId ? { id: competitorId } : {}) },
      orderBy: { name: 'asc' },
    });
    if (competitorId && !comps.length) throw new BadRequestException('Competitor not found');
    const ids = comps.map((c) => c.id);
    const since = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);
    const [daily, events] = await Promise.all([
      this.prisma.ciDaily.findMany({ where: { company_id: co, competitor_id: { in: ids }, day: { gte: since } }, orderBy: { day: 'desc' } }),
      this.prisma.ciEvent.findMany({
        where: { company_id: co, competitor_id: competitorId ?? { in: ids } },
        orderBy: { at: 'desc' },
        take: competitorId ? 40 : 25,
      }),
    ]);
    const latest = (id: number, k: 'store' | 'ads' | 'offers' | 'social') => daily.find((d) => d.competitor_id === id && d[k])?.[k] ?? null;
    const names = new Map(comps.map((c) => [c.id, c.name]));
    const out: Record<string, unknown> = {
      note: 'Sales figures are estimates from public stock movement; competitor ad spend is never public (ad strength = days running + copies).',
      competitors: comps.map((c) => ({
        id: c.id,
        name: c.name,
        website: c.website,
        store: latest(c.id, 'store'),
        ads: latest(c.id, 'ads'),
        offers: latest(c.id, 'offers'),
        social: latest(c.id, 'social'),
        lastRead: c.ci_store_at,
      })),
      recentChanges: events.map((e) => ({ competitor: names.get(e.competitor_id) ?? null, kind: e.kind, what: e.title, at: e.at })),
    };
    if (competitorId) {
      const [products, ads] = await Promise.all([
        this.prisma.ciProduct.findMany({
          where: { company_id: co, competitor_id: competitorId, removed_at: null },
          orderBy: { est_high_7d: 'desc' },
          take: 40,
        }),
        this.prisma.glCompetitorAd.findMany({ where: { company_id: co, competitor_id: competitorId, active: true }, orderBy: { strength: 'desc' }, take: 10 }),
      ]);
      out.products = products.map((p) => ({
        title: p.title,
        price: p.price == null ? null : Number(p.price),
        wasPrice: p.compare_at == null ? null : Number(p.compare_at),
        momentum: p.momentum,
        estSold7d: `${p.est_low_7d}-${p.est_high_7d}`,
        inStock: p.available_variants > 0,
      }));
      out.strongestAds = ads.map((a) => ({
        copy: (a.body ?? a.title ?? '').slice(0, 300),
        label: a.label,
        strength: a.strength,
        copies: a.copies,
        startedAt: a.started_at,
        breakdown: a.tags,
      }));
    }
    return out;
  }

  // ── auth ───────────────────────────────────────────────────────────────────
  async authenticate(authHeader: string | undefined): Promise<McpCtx> {
    const raw = bearerFrom(authHeader);
    if (!raw) throw new McpAuthError('Missing or malformed CodesApp access token');
    const t = await this.prisma.mcpToken.findUnique({ where: { token_hash: hashToken(raw) } });
    if (!t || t.revoked_at) throw new McpAuthError('This access token is not valid (revoked or unknown)');
    if (t.expires_at && t.expires_at < new Date()) throw new McpAuthError(t.kind === 'oauth' ? 'Access token expired — refresh it' : 'This access token has expired');
    if (!this.limiter.allow(`t:${t.id}`)) throw new ForbiddenException('Too many requests — slow down (120 per minute)');
    const [user, company] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: t.user_id, company_id: t.company_id }, select: { status: true, role: true } }),
      this.prisma.company.findUnique({ where: { id: t.company_id }, select: { activation_status: true } }),
    ]);
    if (!user || user.status !== 'active' || !['owner', 'admin'].includes(String(user.role))) throw new McpAuthError('The person who made this token can no longer use it');
    if (company?.activation_status !== 'active') throw new McpAuthError('This workspace is not active');
    if (!(await this.feature.enabled(t.company_id, 'growth'))) throw new McpAuthError('Growth is not switched on for this workspace');
    const last = this.touched.get(t.id) ?? 0;
    if (Date.now() - last > 60_000) {
      this.touched.set(t.id, Date.now());
      void this.prisma.mcpToken.update({ where: { id: t.id }, data: { last_used_at: new Date() } }).catch(() => undefined);
    }
    return { tokenId: t.id, companyId: t.company_id, userId: t.user_id, scope: SCOPES.includes(t.scope as Scope) ? (t.scope as Scope) : 'read' };
  }

  // ── JSON-RPC ───────────────────────────────────────────────────────────────
  async handle(ctx: McpCtx, req: JsonRpcRequest) {
    const id = req.id ?? null;
    switch (req.method) {
      case 'initialize':
        return rpcResult(id, {
          protocolVersion: negotiateVersion(req.params?.protocolVersion),
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        });
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list':
        return rpcResult(id, listShape(toolsForScope(this.tools(), ctx.scope)));
      case 'tools/call': {
        const name = String(req.params?.name ?? '');
        const tool = toolsForScope(this.tools(), ctx.scope).find((t) => t.name === name);
        if (!tool) return rpcError(id, RPC.INVALID_PARAMS, `Unknown tool: ${name}`);
        const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
        try {
          return rpcResult(id, toolResult(await this.call(ctx, name, args)));
        } catch (e) {
          // Tool failures go back to the model as text so it can fix its input.
          const msg = e instanceof Error ? e.message : 'Something went wrong';
          if (!(e instanceof BadRequestException || e instanceof NotFoundException || e instanceof ForbiddenException || e instanceof ProposalError)) {
            this.logger.warn(`mcp tool ${name} (company ${ctx.companyId}): ${msg}`);
          }
          return rpcResult(id, toolResult({ error: msg }, true));
        }
      }
      default:
        return rpcError(id, RPC.METHOD_NOT_FOUND, `Method not supported: ${req.method}`);
    }
  }

  // ── tools ──────────────────────────────────────────────────────────────────
  tools(): ToolDef[] {
    return [
      {
        name: 'list_stores', title: 'List stores', readOnly: true,
        description: 'The workspace\'s stores (id, name) and base currency. Pass a storeId to other tools to look at one store.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'get_catalog', title: 'Metric catalogue', readOnly: true,
        description: 'Every metric id (with meaning) and breakdown explore accepts, and which breakdowns work with which metrics.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'explore', title: 'Explore numbers', readOnly: true,
        description:
          'Any metric × up to 3 breakdowns × any period (≤ 2 years), with filters, conditions, sorting and previous-period compare. ' +
          'Rows carry ids in `keys` (campaign/ad set/ad ids) for get_ad_settings and change tools. Refuses breakdowns that would give wrong numbers (e.g. ad spend by city).',
        inputSchema: {
          type: 'object',
          properties: {
            ...range,
            metrics: { type: 'array', items: { type: 'string', enum: METRIC_IDS }, description: '1-12 metric ids' },
            by: { type: 'array', items: { type: 'string', enum: [...DIMENSIONS] }, description: '0-3 breakdowns' },
            filters: { type: 'array', items: { type: 'object', properties: { dim: { type: 'string', enum: [...DIMENSIONS] }, values: { type: 'array', items: { type: 'string' } }, exclude: { type: 'boolean' } }, required: ['dim', 'values'] } },
            having: { type: 'array', items: { type: 'object', properties: { metric: { type: 'string', enum: METRIC_IDS }, op: { type: 'string', enum: ['>', '>=', '<', '<='] }, value: { type: 'number' } }, required: ['metric', 'op', 'value'] } },
            sort: { type: 'object', properties: { metric: { type: 'string', enum: METRIC_IDS }, dir: { type: 'string', enum: ['asc', 'desc'] } } },
            limit: { type: 'integer', description: 'Rows, default 50, max 200' },
            model: { type: 'string', enum: [...MODELS_X], description: 'Attribution model (default last)' },
            win: { type: 'integer', enum: [1, 7, 28], description: 'Attribution window in days (default 28)' },
            compare: { type: 'string', enum: ['prev', 'none'] },
            ...store,
          },
          required: ['from', 'to', 'metrics'],
        },
      },
      {
        name: 'get_overview', title: 'Overview', readOnly: true,
        description: 'Headline KPIs for a period vs the previous period: gross/net sales, spend, ROAS, break-even ROAS, profit, returns, plus channels and anomalies.',
        inputSchema: { type: 'object', properties: { ...range, ...store }, required: ['from', 'to'] },
      },
      {
        name: 'get_opportunities', title: 'Opportunities', readOnly: true,
        description: 'CodesApp\'s own findings for a period: campaigns to scale or cut, creative fatigue, high-return cities, data gaps.',
        inputSchema: { type: 'object', properties: { ...range, ...store }, required: ['from', 'to'] },
      },
      {
        name: 'get_marketing_plan', title: 'Marketing plan', readOnly: true,
        description: 'Sales target of a month: due by now, sold so far, why it is off (parts add up to the gap), unit targets and ad budgets per product, and the next 30 days of campaigns, occasions and quiet days (calendar needs the Marketing plan module).',
        inputSchema: { type: 'object', properties: { month: { type: 'string', description: 'YYYY-MM, default this month' } } },
      },
      {
        name: 'get_ad_settings', title: 'Ad settings', readOnly: true,
        description: 'Current settings of one campaign / ad set / ad: status, budget (and which level owns it), bid strategy, goal, end date.',
        inputSchema: { type: 'object', properties: { level: { type: 'string', enum: ['campaign', 'adset', 'ad'] }, entityId: { type: 'string' } }, required: ['level', 'entityId'] },
      },
      {
        name: 'preview_ad_change', title: 'Preview ad change', readOnly: true,
        description: 'Shows exactly what a change would do (before → after, monthly spend and expected net change, warnings) WITHOUT changing anything. Changes the ad platform would refuse are listed separately.',
        inputSchema: { type: 'object', properties: { changes }, required: ['changes'] },
      },
      {
        name: 'get_change_log', title: 'Change log', readOnly: true,
        description: 'Recent ad changes made from CodesApp (who, what, before/after, result, batch id for undo).',
        inputSchema: { type: 'object', properties: { limit: { type: 'integer', description: 'Default 30, max 100' } } },
      },
      {
        name: 'list_rules', title: 'Rules and alerts', readOnly: true,
        description: 'The workspace\'s Growth rules (plain-language checks on a schedule) and their latest alerts.',
        inputSchema: { type: 'object', properties: { alerts: { type: 'string', enum: ['open', 'all'], description: 'Which alerts to include (default open)' } } },
      },
      {
        name: 'list_playbooks', title: 'Playbooks', readOnly: true,
        description: 'Saved routines (e.g. Monday ad review) and their latest reports.',
        inputSchema: { type: 'object', properties: { playbookId: { type: 'integer', description: 'Only this playbook\'s reports' } } },
      },
      {
        name: 'get_competitors', title: 'Competitors', readOnly: true,
        description:
          'Competitor intel (needs the Competitor intel module): tracked competitors with their store size, products on sale, products selling fast (ESTIMATES from public stock movement), live/proven ads, offers and social followers, plus recent changes. Pass competitorId for one competitor\'s products and strongest ads.',
        inputSchema: { type: 'object', properties: { competitorId: { type: 'integer', description: 'One competitor in detail' } } },
      },
      {
        name: 'run_playbook', title: 'Run a playbook',
        description: 'Runs a saved playbook now and returns its report (summary, every step\'s table, suggested changes). Nothing on the ads changes; the report is also saved in CodesApp.',
        inputSchema: { type: 'object', properties: { playbookId: { type: 'integer' } }, required: ['playbookId'] },
      },
      {
        name: 'publish_ad_change', title: 'Publish ad change', publish: true,
        description:
          'CHANGES LIVE ADS. Only after the owner has seen preview_ad_change and clearly agreed. Max 10 changes, budgets −80…+100 % per step. ' +
          'Turning anything ON starts spending and needs startsSpendingOk:true. Logged in CodesApp → Growth → Activity; undo with undo_ad_change(batchId).',
        inputSchema: {
          type: 'object',
          properties: {
            changes,
            reason: { type: 'string', description: 'Why, in one sentence (saved with the change)' },
            ownerAgreed: { type: 'boolean', description: 'Must be true: the owner said yes to exactly these changes' },
            startsSpendingOk: { type: 'boolean', description: 'Required when a change turns something on' },
          },
          required: ['changes', 'ownerAgreed'],
        },
      },
      {
        name: 'undo_ad_change', title: 'Undo ad change', publish: true,
        description: 'Reverts a published batch (budgets/statuses back to before). Created objects are paused, never deleted.',
        inputSchema: { type: 'object', properties: { batchId: { type: 'string' } }, required: ['batchId'] },
      },
    ];
  }

  private storeIdOf(args: Record<string, unknown>): number | undefined {
    const n = Number(args.storeId);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  }

  private async call(ctx: McpCtx, name: string, a: Record<string, unknown>): Promise<unknown> {
    const co = ctx.companyId;
    switch (name) {
      case 'list_stores': {
        const [stores, cur] = await Promise.all([
          this.prisma.shopifyStore.findMany({ where: { company_id: co }, select: { id: true, label: true, shop_domain: true, base_url: true, provider: true } }),
          this.accounts.baseCurrency(co).catch(() => null),
        ]);
        return { currency: cur, stores: stores.map((s) => ({ id: s.id, name: s.label || s.shop_domain || s.base_url || `Store ${s.id}`, platform: s.provider })) };
      }
      case 'get_catalog':
        return {
          metrics: Object.entries(METRICS_X).map(([id, m]) => ({ id, label: m.label, format: m.format, needs: m.needs, meaning: m.desc, lowerIsBetter: !!m.lowerBetter })),
          breakdowns: DIMENSIONS.map((id) => ({ id, label: DIM_LABEL[id] })),
          rules: 'Time breakdowns work everywhere. city/courier/payment/lifecycle/store/customer_type need orders or attributed metrics; channel needs attributed metrics; platform/campaign/adset/ad need ads or attributed metrics; account needs ads metrics.',
        };
      case 'explore': {
        const r = await this.explore.run(co, { ...(a as object), storeId: this.storeIdOf(a) });
        return {
          currency: r.currency, range: r.range, compareRange: r.compareRange, columns: r.columns,
          rows: r.rows.map((x) => ({ name: x.labels, ids: x.keys, values: x.values, ...(x.prev ? { previous: x.prev } : {}) })),
          total: r.total, matched: r.matched, truncated: r.truncated, notes: r.notes,
        };
      }
      case 'get_overview': {
        const o = await this.query.overview(co, { ...checkRange(a.from, a.to), compare: 'prev', storeId: this.storeIdOf(a) });
        return { currency: o.currency, kpis: o.kpis, lifecycle: o.lifecycle, waterfall: o.waterfall, channels: o.channels, anomalies: o.anomalies };
      }
      case 'get_opportunities':
        return this.opps.list(co, { ...checkRange(a.from, a.to), storeId: this.storeIdOf(a) });
      case 'get_marketing_plan':
        return this.planBrief.tool(co, a.month ? String(a.month) : undefined);
      case 'get_ad_settings':
        return this.manage.settings(co, String(a.level) as 'campaign' | 'adset' | 'ad', String(a.entityId ?? ''));
      case 'preview_ad_change': {
        const list = sanitizeProposal(a.changes);
        const { proposal, refused } = await buildProposal(this.manage, co, list, '');
        return {
          nothingChanged: true,
          canPublish: proposal?.changes ?? [],
          startsSpending: proposal?.startsSpend ?? false,
          items: (proposal?.preview ?? []).map((i) => ({
            name: i.entityName, level: i.level, before: i.before, after: i.after, warnings: i.warnings,
            spendChangePerMonth: i.spendDeltaMonthly, expectedNetChangePerMonth: i.expectedNetDeltaMonthly,
          })),
          refused: refused.map((r) => ({ change: r.change, reason: r.error })),
        };
      }
      case 'get_change_log':
        return this.manage.log(co, { limit: Math.min(100, Math.max(1, Number(a.limit) || 30)) });
      case 'list_rules': {
        const [rules, alerts] = await Promise.all([this.rules.list(co), this.rules.events(co, { status: a.alerts === 'all' ? undefined : 'open', limit: 15 })]);
        return {
          rules: rules.map((r) => ({ id: r.id, name: r.name, check: r.described, enabled: r.enabled, everyMinutes: r.checkEveryMin, lastCheckedAt: r.lastCheckedAt, lastMatched: r.lastMatched, lastError: r.lastError })),
          openAlerts: alerts.open,
          alerts: alerts.rows.map((e) => ({ id: e.id, rule: e.ruleName, firedAt: e.firedAt, matched: e.matched, status: e.status, rows: compactTable(e.result), hasSuggestedChange: !!e.proposal })),
        };
      }
      case 'list_playbooks': {
        const pid = Number(a.playbookId) || undefined;
        const [pbs, runs] = await Promise.all([this.playbooks.list(co), this.playbooks.runs(co, { playbookId: pid, limit: 5 })]);
        return {
          playbooks: pbs.map((p) => ({ id: p.id, name: p.name, schedule: p.scheduleText, enabled: p.enabled, steps: p.steps.map((s) => s.described), lastRunAt: p.lastRunAt })),
          reports: runs.map((r) => ({ id: r.id, playbook: r.playbookName, at: r.startedAt, summary: r.summary, status: r.status, hasSuggestedChange: !!r.proposal })),
        };
      }
      case 'get_competitors':
        return this.competitors(co, Number(a.competitorId) || undefined);
      case 'run_playbook': {
        const id = Number(a.playbookId);
        if (!Number.isInteger(id)) throw new BadRequestException('playbookId is required');
        const done = await this.playbooks.runNow(co, id);
        if (!done) throw new BadRequestException('The playbook could not run');
        const run = (await this.playbooks.runs(co, { playbookId: id, limit: 1 }))[0];
        return {
          summary: run?.summary,
          steps: ((run?.steps ?? []) as Array<{ title: string; described: string; matched: number; error?: string; result: unknown }>).map((s) => ({
            title: s.title, check: s.described, matched: s.matched, error: s.error, rows: compactTable(s.result),
          })),
          suggestedChanges: (run?.proposal as { changes?: unknown[] } | null)?.changes ?? [],
          note: 'Nothing was changed. Suggested changes can be published in CodesApp → Growth → Playbooks, or with publish_ad_change if the owner agrees.',
        };
      }
      case 'publish_ad_change':
        return this.publish(ctx, a);
      case 'undo_ad_change': {
        await this.assertCanPublish(ctx);
        const batchId = String(a.batchId ?? '').trim();
        if (!batchId) throw new BadRequestException('batchId is required');
        const r = await this.manage.undo({ companyId: co, userId: ctx.userId }, { batchId });
        await this.audit(ctx, 'mcp.undo', { batchId });
        return r;
      }
      default:
        throw new BadRequestException(`Unknown tool ${name}`);
    }
  }

  private async assertCanPublish(ctx: McpCtx) {
    if (ctx.scope !== 'publish') throw new ForbiddenException('This token can only read. Make a token with publish access in CodesApp.');
    if (!(await this.feature.enabled(ctx.companyId, 'growth_publish'))) throw new ForbiddenException('Ad publishing is not switched on for this workspace');
    const acc = await this.access.forUserId(ctx.userId);
    if (!acc || acc.settings.viewOnly || !(acc.permissions as string[]).includes('growth.manage')) {
      throw new ForbiddenException('The person who made this token is not allowed to manage ads');
    }
  }

  private async publish(ctx: McpCtx, a: Record<string, unknown>) {
    await this.assertCanPublish(ctx);
    if (a.ownerAgreed !== true) throw new BadRequestException('Show the preview to the owner and publish only after they agree (ownerAgreed: true)');
    if (!this.publishLimiter.allow(`p:${ctx.companyId}`)) throw new ForbiddenException('Publish limit reached (10 per hour from Claude). Use CodesApp for bigger edits.');
    const list = sanitizeProposal(a.changes);
    const { proposal, refused } = await buildProposal(this.manage, ctx.companyId, list, String(a.reason ?? ''));
    if (!proposal) throw new BadRequestException(`None of these changes can be made: ${refused.map((r) => r.error).join('; ')}`);
    if (refused.length) {
      throw new BadRequestException(`Some changes would be refused — preview again and publish only these: ${refused.map((r) => r.error).join('; ')}`);
    }
    if (proposal.startsSpend && a.startsSpendingOk !== true) throw new BadRequestException('This turns ads on and starts spending — confirm with startsSpendingOk: true after the owner agrees');
    const result = await this.manage.publish({ companyId: ctx.companyId, userId: ctx.userId }, proposal.changes as never);
    await this.audit(ctx, 'mcp.publish', { batchId: (result as { batchId?: string }).batchId, changes: proposal.changes, reason: String(a.reason ?? '').slice(0, 300) });
    return { ...(result as object), note: 'Logged in CodesApp → Growth → Activity. Undo with undo_ad_change(batchId).' };
  }

  private async audit(ctx: McpCtx, action: string, metadata: Record<string, unknown>) {
    await this.prisma.auditLog
      .create({ data: { company_id: ctx.companyId, user_id: ctx.userId, action, entity: 'mcp_token', entity_id: ctx.tokenId, metadata: metadata as Prisma.InputJsonValue } })
      .catch(() => undefined);
  }

  // ── tokens (managed in the app) ───────────────────────────────────────────
  async listTokens(companyId: number) {
    const rows = (await this.prisma.mcpToken.findMany({ where: { company_id: companyId, revoked_at: null }, orderBy: { id: 'desc' } }))
      // A connected app whose refresh token expired is gone for good.
      .filter((r) => r.kind !== 'oauth' || (r.refresh_expires_at && r.refresh_expires_at > new Date()));
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.user_id) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id, name: r.name, hint: r.kind === 'oauth' ? '' : r.hint, scope: r.scope, kind: r.kind, createdBy: names.get(r.user_id) ?? null,
      lastUsedAt: r.last_used_at, expiresAt: r.kind === 'oauth' ? r.refresh_expires_at : r.expires_at, createdAt: r.created_at,
    }));
  }

  async createToken(companyId: number, userId: number, input: { name: string; scope: string; expiresDays?: number | null }) {
    const scope = SCOPES.includes(input.scope as Scope) ? (input.scope as Scope) : 'read';
    if ((await this.prisma.mcpToken.count({ where: { company_id: companyId, kind: 'personal', revoked_at: null } })) >= MAX_TOKENS_PER_COMPANY) {
      throw new BadRequestException(`At most ${MAX_TOKENS_PER_COMPANY} tokens — revoke one first`);
    }
    if (scope === 'publish') {
      if (!(await this.feature.enabled(companyId, 'growth_publish'))) throw new BadRequestException('Ad publishing is not switched on for this workspace — make a read-only token');
      const acc = await this.access.forUserId(userId);
      if (!acc || acc.settings.viewOnly || !(acc.permissions as string[]).includes('growth.manage')) throw new ForbiddenException('You are not allowed to manage ads');
    }
    const days = input.expiresDays == null ? null : Math.floor(Number(input.expiresDays));
    if (days != null && (!Number.isFinite(days) || days < 1 || days > 365)) throw new BadRequestException('Expiry must be 1–365 days');
    const { token, hash, hint } = makeToken();
    const row = await this.prisma.mcpToken.create({
      data: {
        company_id: companyId, user_id: userId, name: String(input.name ?? '').trim().slice(0, 80) || 'Claude', token_hash: hash, hint, scope,
        expires_at: days ? new Date(Date.now() + days * 86_400_000) : null,
      },
    });
    await this.audit({ tokenId: row.id, companyId, userId, scope }, 'mcp.token_created', { name: row.name, scope });
    return { id: row.id, token, name: row.name, scope, expiresAt: row.expires_at };
  }

  async revokeToken(companyId: number, userId: number, id: number) {
    const row = await this.prisma.mcpToken.findFirst({ where: { id, company_id: companyId, revoked_at: null } });
    if (!row) throw new NotFoundException('Token not found');
    await this.prisma.mcpToken.update({ where: { id }, data: { revoked_at: new Date() } });
    await this.audit({ tokenId: id, companyId, userId, scope: 'read' }, 'mcp.token_revoked', { name: row.name });
    return { ok: true };
  }
}

/** Small table for the model: names + values of the first rows. */
function compactTable(result: unknown) {
  const r = result as { rows?: Array<{ labels: string[]; keys: string[]; values: Record<string, unknown> }> } | null;
  return (r?.rows ?? []).slice(0, 15).map((x) => ({ name: x.labels.join(' · ') || 'Store', ids: x.keys, ...x.values }));
}
