import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { LlmService } from '../../ai/llm.service';
import { AiMeteringService } from '../../ai/ai-metering.service';
import { FeatureService } from '../../../common/services/feature.service';
import { MailService } from '../../../common/services/mail.service';
import { runsBackground } from '../../../common/utils/process-role';
import { escapeHtml } from '../../../common/utils/escape-html';
import { GrowthExploreService, ExploreResult } from './growth-explore.service';
import { AdManageService } from './ad-manage.service';
import { AskProposal, buildProposal } from './proposal-preview';
import { catalogText, METRICS_X } from '../explore/explore';
import {
  actionIds, changesFor, CHECK_EVERY_MIN, COOLDOWN_HOURS, describeRule, MAX_MATCHES, MAX_RULES, matchKey, normalizeRule,
  RuleError, RuleSpec, ruleSchemaText, shouldFire, toExploreSpec,
} from '../explore/rules';
import { localYmd, offsetMinutes, zoneOffset } from '../growth.util';

const TICK_MS = 10 * 60_000;
const LEVEL_OF: Record<string, string> = { campaign: 'campaign', adset: 'adset', ad: 'ad' };

export interface RuleCheck {
  result: ExploreResult;
  /** Rows after dropping objects that are no longer running (pause/budget rules and ad-level alerts). */
  matched: number;
  changes: number;
}

export interface CompiledRule {
  name: string;
  summary: string;
  described: string;
  spec: RuleSpec;
  preview: RuleCheck;
}

type RuleRow = Prisma.GrowthRuleGetPayload<object>;

/**
 * Growth rules: the tenant writes a rule in plain words, the AI compiles it
 * ONCE into a RuleSpec (explore/rules.ts — validated by code), and the worker
 * checks it on its schedule with the Explore engine. A firing stores what
 * matched and, for pause/budget rules, a PROPOSAL the person publishes
 * (nothing is ever applied automatically). Alerts: socket `growth.rule` to
 * owners/admins + optional email.
 */
@Injectable()
export class GrowthRulesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrowthRulesService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private gateway?: { emitToPrivileged(companyId: number, event: string, payload: unknown): void } | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
    private readonly explore: GrowthExploreService,
    private readonly manage: AdManageService,
    private readonly feature: FeatureService,
    private readonly mail: MailService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`tick: ${e}`)), TICK_MS);
    setTimeout(() => void this.tick().catch((e) => this.logger.warn(`tick: ${e}`)), 120_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── compile ────────────────────────────────────────────────────────────────
  async compile(companyId: number, userId: number, text: string, storeId?: number): Promise<CompiledRule> {
    const rule = text.trim();
    if (rule.length < 8) throw new BadRequestException('Describe the rule in a sentence');
    if (rule.length > 1000) throw new BadRequestException('Keep the rule under 1000 characters');
    await this.metering.assertAllowed(companyId);
    const system = [
      {
        text:
          'You turn a store owner\'s plain-language rule about their ads and sales into a JSON RuleSpec that code will check on a schedule. ' +
          'Pick the metric ids that mean what the owner said. ROAS of an ad/campaign = "roas" (net sales after returns ÷ spend); ' +
          '"platformRoas" only when they explicitly mean what Meta/TikTok report. Spend = "spend". If no period is given, use 7 days. ' +
          'Pause rules: action pause + by ["ad"] / ["adset"] / ["campaign"]. Budget rules: action scale + by ["campaign"]. ' +
          'Anything else (notify, warn, tell me) = action alert. Never invent a condition the owner did not state, except a minimum ' +
          'spend or order count when they say "after"/"once it has". If the rule cannot be expressed, return {"error":"<why, plain words>"}.\n' +
          `${ruleSchemaText()}\n${catalogText()}`,
      },
    ];
    let userText = `Rule: ${rule}\nReply with JSON only: {"name":"<max 6 words>","summary":"<one sentence, what is checked and what happens>","spec":{…}}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.llm.complete({ tier: 'smart', task: 'growth_rules', system, userText, maxTokens: 700, temperature: 0 });
      await this.metering.recordUsage(companyId, userId, 'growth_rules', res.provider, 'smart', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      let parsed: { name?: string; summary?: string; spec?: unknown; error?: string };
      try {
        parsed = JSON.parse(res.text.replace(/^```(?:json)?|```$/gm, '').trim());
      } catch {
        userText += '\nYour last reply was not valid JSON. Reply with the JSON object only.';
        continue;
      }
      if (parsed.error) throw new BadRequestException(String(parsed.error).slice(0, 300));
      try {
        const spec = normalizeRule(parsed.spec);
        const preview = await this.check(companyId, spec, storeId);
        return {
          name: String(parsed.name ?? '').trim().slice(0, 120) || 'My rule',
          summary: String(parsed.summary ?? '').trim().slice(0, 500),
          described: describeRule(spec),
          spec,
          preview,
        };
      } catch (e) {
        if (!(e instanceof RuleError) && !(e instanceof BadRequestException)) throw e;
        userText += `\nThat spec was refused: ${(e as Error).message}. Fix it and reply with the JSON object only.`;
      }
    }
    throw new BadRequestException('I could not turn that into a rule. Try naming the number and the limit, e.g. "ROAS below 1.2".');
  }

  // ── check ──────────────────────────────────────────────────────────────────
  private async today(companyId: number): Promise<string> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    return localYmd(new Date(), offsetMinutes(zoneOffset(c?.timezone ?? null)));
  }

  /** Run the rule's question now; drop ad objects that aren't running any more. */
  async check(companyId: number, spec: RuleSpec, storeId?: number | null): Promise<RuleCheck> {
    let result: ExploreResult;
    try {
      result = await this.explore.run(companyId, toExploreSpec(spec, await this.today(companyId), storeId ?? undefined));
    } catch (e) {
      if (e instanceof BadRequestException) throw new RuleError((e as Error).message);
      throw e;
    }
    const level = spec.by.length === 1 ? LEVEL_OF[spec.by[0]] : undefined;
    if (level) {
      const ids = [...new Set(result.rows.map((r) => r.keys[0]).filter(Boolean))];
      const live = new Set(
        (
          await this.prisma.adEntity.findMany({
            where: { company_id: companyId, level, external_id: { in: ids } },
            select: { external_id: true, status: true, configured_status: true },
          })
        )
          .filter((e) => (e.configured_status ?? e.status ?? '').toUpperCase() !== 'PAUSED' && !/(PAUSED|DELETED|ARCHIVED|DISABLE)/i.test(e.status ?? ''))
          .map((e) => e.external_id),
      );
      // Residual campaign-grain rows (c:…) and unknown ids stay for alerts; actions need a live object.
      result = { ...result, rows: result.rows.filter((r) => r.keys[0]?.startsWith('c:') || live.has(r.keys[0]) || (spec.action.type === 'alert' && !ids.includes(r.keys[0]))) };
    }
    const rows = result.rows.slice(0, MAX_MATCHES);
    return { result: { ...result, rows, matched: result.rows.length }, matched: result.rows.length, changes: Math.min(10, actionIds(spec, result.rows).length) };
  }

  // ── CRUD ───────────────────────────────────────────────────────────────────
  private view(r: RuleRow) {
    let described = '';
    try {
      described = describeRule(normalizeRule(r.spec));
    } catch {
      described = '';
    }
    return {
      id: r.id, name: r.name, text: r.text, summary: r.summary, described, spec: r.spec, storeId: r.store_id,
      checkEveryMin: r.check_every_min, cooldownHours: r.cooldown_hours, notifyEmail: r.notify_email, enabled: r.enabled,
      lastCheckedAt: r.last_checked_at, lastFiredAt: r.last_fired_at, lastMatched: r.last_matched, lastError: r.last_error, createdAt: r.created_at,
    };
  }

  async list(companyId: number) {
    const rows = await this.prisma.growthRule.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' } });
    return rows.map((r) => this.view(r));
  }

  private opts(input: { checkEveryMin?: number; cooldownHours?: number }) {
    const out: { check_every_min?: number; cooldown_hours?: number } = {};
    if (input.checkEveryMin != null) {
      if (!(CHECK_EVERY_MIN as readonly number[]).includes(Number(input.checkEveryMin))) throw new BadRequestException('Check every 1, 4, 12 or 24 hours');
      out.check_every_min = Number(input.checkEveryMin);
    }
    if (input.cooldownHours != null) {
      if (!(COOLDOWN_HOURS as readonly number[]).includes(Number(input.cooldownHours))) throw new BadRequestException('Repeat after 6 hours, 1, 3 or 7 days');
      out.cooldown_hours = Number(input.cooldownHours);
    }
    return out;
  }

  async create(
    companyId: number,
    userId: number,
    input: { name: string; text: string; summary?: string; spec: unknown; storeId?: number | null; checkEveryMin?: number; cooldownHours?: number; notifyEmail?: boolean },
  ) {
    const count = await this.prisma.growthRule.count({ where: { company_id: companyId } });
    if (count >= MAX_RULES) throw new BadRequestException(`At most ${MAX_RULES} rules — delete one first`);
    const spec = this.safeSpec(input.spec);
    const storeId = await this.ownStore(companyId, input.storeId);
    const row = await this.prisma.growthRule.create({
      data: {
        company_id: companyId,
        name: String(input.name ?? '').trim().slice(0, 120) || 'My rule',
        text: String(input.text ?? '').trim().slice(0, 1000),
        summary: input.summary ? String(input.summary).slice(0, 500) : null,
        spec: spec as unknown as Prisma.InputJsonValue,
        store_id: storeId,
        notify_email: !!input.notifyEmail,
        created_by: userId,
        ...this.opts(input),
      },
    });
    return this.view(row);
  }

  async update(companyId: number, id: number, input: { name?: string; enabled?: boolean; checkEveryMin?: number; cooldownHours?: number; notifyEmail?: boolean }) {
    await this.get(companyId, id);
    const row = await this.prisma.growthRule.update({
      where: { id },
      data: {
        ...(input.name != null ? { name: String(input.name).trim().slice(0, 120) || 'My rule' } : {}),
        ...(input.enabled != null ? { enabled: !!input.enabled } : {}),
        ...(input.notifyEmail != null ? { notify_email: !!input.notifyEmail } : {}),
        ...this.opts(input),
      },
    });
    return this.view(row);
  }

  async remove(companyId: number, id: number) {
    await this.get(companyId, id);
    await this.prisma.$transaction([
      this.prisma.growthRuleEvent.deleteMany({ where: { company_id: companyId, rule_id: id } }),
      this.prisma.growthRule.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  private async get(companyId: number, id: number): Promise<RuleRow> {
    const r = await this.prisma.growthRule.findFirst({ where: { id, company_id: companyId } });
    if (!r) throw new NotFoundException('Rule not found');
    return r;
  }

  private safeSpec(raw: unknown): RuleSpec {
    try {
      return normalizeRule(raw);
    } catch (e) {
      if (e instanceof RuleError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  private async ownStore(companyId: number, storeId?: number | null): Promise<number | null> {
    if (!storeId) return null;
    const s = await this.prisma.shopifyStore.findFirst({ where: { id: Number(storeId), company_id: companyId }, select: { id: true } });
    if (!s) throw new BadRequestException('Unknown store');
    return s.id;
  }

  // ── events ─────────────────────────────────────────────────────────────────
  async events(companyId: number, q: { status?: string; ruleId?: number; limit?: number }) {
    const rows = await this.prisma.growthRuleEvent.findMany({
      where: {
        company_id: companyId,
        ...(q.status && ['open', 'published', 'dismissed'].includes(q.status) ? { status: q.status } : {}),
        ...(q.ruleId ? { rule_id: Number(q.ruleId) } : {}),
      },
      orderBy: { id: 'desc' },
      take: Math.min(100, Math.max(1, Number(q.limit) || 30)),
    });
    const names = new Map(
      (await this.prisma.growthRule.findMany({ where: { company_id: companyId, id: { in: [...new Set(rows.map((r) => r.rule_id))] } }, select: { id: true, name: true } })).map((r) => [r.id, r.name]),
    );
    const open = await this.prisma.growthRuleEvent.count({ where: { company_id: companyId, status: 'open' } });
    return {
      open,
      rows: rows.map((e) => ({
        id: e.id, ruleId: e.rule_id, ruleName: names.get(e.rule_id) ?? 'Deleted rule', firedAt: e.fired_at, matched: e.matched,
        result: e.result, proposal: e.proposal, status: e.status, handledAt: e.handled_at,
      })),
    };
  }

  async setEventStatus(companyId: number, userId: number, id: number, status: string) {
    if (!['open', 'published', 'dismissed'].includes(status)) throw new BadRequestException('status must be open, published or dismissed');
    const e = await this.prisma.growthRuleEvent.findFirst({ where: { id, company_id: companyId }, select: { id: true } });
    if (!e) throw new NotFoundException('Alert not found');
    await this.prisma.growthRuleEvent.update({
      where: { id },
      data: { status, handled_by: status === 'open' ? null : userId, handled_at: status === 'open' ? null : new Date() },
    });
    return { ok: true };
  }

  // ── run ────────────────────────────────────────────────────────────────────
  /** Check one rule now ("Run now"). Fires (stores + notifies) only when shouldFire says so, unless `force`. */
  async runNow(companyId: number, id: number) {
    const rule = await this.get(companyId, id);
    return this.runRule(rule, true);
  }

  private async runRule(rule: RuleRow, manual = false): Promise<{ matched: number; fired: boolean; eventId: number | null; error?: string }> {
    const now = new Date();
    let spec: RuleSpec;
    let check: RuleCheck;
    try {
      spec = normalizeRule(rule.spec);
      check = await this.check(rule.company_id, spec, rule.store_id);
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      await this.prisma.growthRule.update({ where: { id: rule.id }, data: { last_checked_at: now, last_error: msg } });
      if (manual && e instanceof RuleError) throw new BadRequestException(msg);
      return { matched: 0, fired: false, eventId: null, error: msg };
    }
    const key = createHash('sha1').update(matchKey(check.result.rows)).digest('hex');
    const fire = shouldFire({ matched: check.matched, key, lastKey: rule.last_match_key, lastFiredAt: rule.last_fired_at, cooldownHours: rule.cooldown_hours, now })
      || (manual && check.matched > 0);
    let eventId: number | null = null;
    if (fire) {
      let proposal: AskProposal | null = null;
      const changes = changesFor(spec, actionIds(spec, check.result.rows));
      if (changes.length) {
        try {
          proposal = (await buildProposal(this.manage, rule.company_id, changes, `Rule "${rule.name}": ${describeRule(spec)}`)).proposal;
        } catch (e) {
          this.logger.warn(`rule ${rule.id} proposal: ${(e as Error).message}`);
        }
      }
      const ev = await this.prisma.growthRuleEvent.create({
        data: {
          company_id: rule.company_id,
          rule_id: rule.id,
          fired_at: now,
          matched: check.matched,
          result: check.result as unknown as Prisma.InputJsonValue,
          proposal: proposal ? (proposal as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
        },
      });
      eventId = ev.id;
      this.notify(rule, check, ev.id, !!proposal);
    }
    await this.prisma.growthRule.update({
      where: { id: rule.id },
      data: {
        last_checked_at: now,
        last_matched: check.matched,
        last_error: null,
        ...(fire ? { last_fired_at: now, last_match_key: key } : check.matched === 0 ? { last_match_key: null } : {}),
      },
    });
    return { matched: check.matched, fired: fire, eventId };
  }

  private notify(rule: RuleRow, check: RuleCheck, eventId: number, hasProposal: boolean) {
    try {
      if (this.gateway === undefined) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { InboxGateway } = require('../../inbox/inbox.gateway');
        this.gateway = this.moduleRef.get(InboxGateway, { strict: false }) ?? null;
      }
      this.gateway?.emitToPrivileged(rule.company_id, 'growth.rule', { ruleId: rule.id, eventId, name: rule.name, matched: check.matched, hasProposal });
    } catch (e) {
      this.gateway = null;
      this.logger.debug(`growth.rule emit skipped: ${(e as Error).message}`);
    }
    if (rule.notify_email) void this.email(rule, check, hasProposal).catch((e) => this.logger.warn(`rule ${rule.id} email: ${e}`));
  }

  private async email(rule: RuleRow, check: RuleCheck, hasProposal: boolean) {
    const users = await this.prisma.user.findMany({
      where: { company_id: rule.company_id, role: { in: ['owner', 'admin'] }, status: 'active' },
      select: { email: true },
    });
    const to = [...new Set(users.map((u) => u.email).filter(Boolean))].slice(0, 10);
    if (!to.length) return;
    const r = check.result;
    const metricCols = r.columns.filter((c) => c.kind === 'metric');
    const fmt = (v: number | null, f?: string) => (v == null ? '—' : f === 'pct' ? `${v.toFixed(1)}%` : f === 'ratio' ? `${v.toFixed(2)}×` : Math.round(v).toLocaleString('en-US'));
    const lines = r.rows.slice(0, 10).map((row) =>
      `<tr><td style="padding:4px 8px">${escapeHtml(row.labels.join(' · ') || 'Store')}</td>${metricCols.map((c) => `<td style="padding:4px 8px;text-align:right">${fmt(row.values[c.id], c.format)}</td>`).join('')}</tr>`,
    );
    const html =
      `<p>Your Growth rule <b>${escapeHtml(rule.name)}</b> matched ${check.matched} ${check.matched === 1 ? 'row' : 'rows'}.</p>` +
      `<table style="border-collapse:collapse;font-size:13px"><tr><th style="text-align:left;padding:4px 8px"></th>${metricCols.map((c) => `<th style="padding:4px 8px;text-align:right">${escapeHtml(METRICS_X[c.id]?.label ?? c.label)}</th>`).join('')}</tr>${lines.join('')}</table>` +
      (hasProposal ? '<p>A suggested change is waiting for you. Nothing was changed on your ads.</p>' : '') +
      `<p><a href="${escapeHtml((process.env.APP_URL ?? '').replace(/\/$/, ''))}/growth/rules">Open Growth rules</a></p>`;
    for (const addr of to) await this.mail.send(addr, `Growth rule: ${rule.name}`, html);
  }

  /** Worker tick: check every due rule of tenants with the Growth module. Sequential + gentle. */
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const granted = await this.feature.companiesWith('growth');
      if (!granted.size) return;
      const rules = await this.prisma.growthRule.findMany({ where: { enabled: true, company_id: { in: [...granted] } }, orderBy: { last_checked_at: 'asc' }, take: 200 });
      const now = Date.now();
      for (const r of rules) {
        if (r.last_checked_at && now - r.last_checked_at.getTime() < r.check_every_min * 60_000 - 60_000) continue;
        try {
          await this.runRule(r);
        } catch (e) {
          this.logger.warn(`rule ${r.id}: ${(e as Error).message}`);
        }
        await new Promise((res) => setTimeout(res, 300));
      }
    } finally {
      this.running = false;
    }
  }
}
