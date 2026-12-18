import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LlmService } from '../../ai/llm.service';
import { AiMeteringService } from '../../ai/ai-metering.service';
import { FeatureService } from '../../../common/services/feature.service';
import { MailService } from '../../../common/services/mail.service';
import { runsBackground } from '../../../common/utils/process-role';
import { escapeHtml } from '../../../common/utils/escape-html';
import { AdManageService } from './ad-manage.service';
import { GrowthRulesService } from './growth-rules.service';
import { ExploreResult } from './growth-explore.service';
import { AskProposal, buildProposal } from './proposal-preview';
import { catalogText } from '../explore/explore';
import { actionIds, changesFor, describeRule, ruleSchemaText } from '../explore/rules';
import {
  describeSchedule, fallbackSummary, isDue, MAX_PLAYBOOKS, mergeChanges, normalizeSchedule, normalizeSteps, PLAYBOOK_TEMPLATES,
  PlaybookError, PlaybookSchedule, PlaybookStep, StepOutcome,
} from '../explore/playbooks';
import { offsetMinutes, zoneOffset } from '../growth.util';

const TICK_MS = 10 * 60_000;

export interface RunStep {
  title: string;
  described: string;
  isRule: boolean;
  action: string;
  matched: number;
  result: ExploreResult | null;
  error?: string;
}

type PlaybookRow = Prisma.GrowthPlaybookGetPayload<object>;

/**
 * Growth playbooks: a saved routine of steps (reports + rules) compiled ONCE
 * by the AI from plain text, run by code on a schedule (tenant clock) or on
 * demand. A run = every step's table, ONE combined proposal (one change per
 * object, max 10 — the person publishes it, nothing applies automatically)
 * and a short summary (AI when allowed, rules text otherwise).
 */
@Injectable()
export class GrowthPlaybooksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrowthPlaybooksService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly inFlight = new Set<number>();
  private gateway?: { emitToPrivileged(companyId: number, event: string, payload: unknown): void } | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
    private readonly rules: GrowthRulesService,
    private readonly manage: AdManageService,
    private readonly feature: FeatureService,
    private readonly mail: MailService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`tick: ${e}`)), TICK_MS);
    setTimeout(() => void this.tick().catch((e) => this.logger.warn(`tick: ${e}`)), 150_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  templates() {
    return PLAYBOOK_TEMPLATES.map((t) => ({ ...t, scheduleText: describeSchedule(t.schedule) }));
  }

  // ── compile ────────────────────────────────────────────────────────────────
  async compile(companyId: number, userId: number, text: string) {
    const body = text.trim();
    if (body.length < 8) throw new BadRequestException('Describe the steps of the playbook');
    if (body.length > 3000) throw new BadRequestException('Keep the playbook under 3000 characters');
    await this.metering.assertAllowed(companyId);
    const system = [
      {
        text:
          'You turn a store owner\'s routine (a list of things to check about their ads and sales) into JSON playbook steps that code runs on a schedule. ' +
          'One step per thing they listed, in their order, max 8. Each step has a short title and a RuleSpec. ' +
          'A REPORT step ("top 10 ads by ROAS", "show spend and net sales") has "having": [] , "action": {"type":"alert"}, "limit" (default 10) and optional "sort":{"metric","dir"}. ' +
          'A "top N … among …" step is a report WITH conditions: put the filter in "having" and keep "limit" + "sort". A RULE step has conditions in "having"; pause → action pause + by ["ad"|"adset"|"campaign"]; budget → action scale + by ["campaign"]; anything else → alert. ' +
          'ROAS = "roas" (net after returns ÷ spend); "platformRoas" only when they mean what Meta/TikTok report. If no period is given use 7 days. ' +
          'If a step can\'t be expressed, leave it out and say why in "skipped".\n' +
          `${ruleSchemaText()} Optional extra keys for report steps: "limit":1-50, "sort":{"metric":id,"dir":"asc|desc"}.\n${catalogText()}`,
      },
    ];
    let userText = `Routine:\n${body}\nReply with JSON only: {"name":"<max 6 words>","steps":[{"title":"<max 8 words>","spec":{…}}],"skipped":["<plain reason>"]}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.llm.complete({ tier: 'smart', task: 'growth_rules', system, userText, maxTokens: 2000, temperature: 0 });
      await this.metering.recordUsage(companyId, userId, 'growth_rules', res.provider, 'smart', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      let parsed: { name?: string; steps?: unknown; skipped?: unknown };
      try {
        parsed = JSON.parse(res.text.replace(/^```(?:json)?|```$/gm, '').trim());
      } catch {
        userText += '\nYour last reply was not valid JSON. Reply with the JSON object only.';
        continue;
      }
      try {
        const steps = normalizeSteps(parsed.steps);
        return {
          name: String(parsed.name ?? '').trim().slice(0, 120) || 'My playbook',
          steps: steps.map((s) => ({ ...s, described: describeRule(s.spec) })),
          skipped: (Array.isArray(parsed.skipped) ? parsed.skipped : []).map((x) => String(x).slice(0, 200)).slice(0, 8),
        };
      } catch (e) {
        if (!(e instanceof PlaybookError)) throw e;
        userText += `\nThose steps were refused: ${e.message}. Fix them and reply with the JSON object only.`;
      }
    }
    throw new BadRequestException('I could not turn that into playbook steps. Put each check on its own line with the number and the limit.');
  }

  // ── CRUD ───────────────────────────────────────────────────────────────────
  private view(p: PlaybookRow) {
    let steps: Array<PlaybookStep & { described: string }> = [];
    let schedule: PlaybookSchedule = { every: 'manual' };
    try {
      steps = normalizeSteps(p.steps).map((s) => ({ ...s, described: describeRule(s.spec) }));
      schedule = normalizeSchedule(p.schedule);
    } catch {
      /* shown as stored; a run reports the problem */
    }
    return {
      id: p.id, name: p.name, text: p.text, steps, schedule, scheduleText: describeSchedule(schedule), storeId: p.store_id,
      notifyEmail: p.notify_email, enabled: p.enabled, templateKey: p.template_key, lastRunAt: p.last_run_at, lastError: p.last_error, createdAt: p.created_at,
    };
  }

  async list(companyId: number) {
    const rows = await this.prisma.growthPlaybook.findMany({ where: { company_id: companyId }, orderBy: { id: 'desc' } });
    return rows.map((r) => this.view(r));
  }

  private bad<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof PlaybookError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  async create(companyId: number, userId: number, input: { name: string; text: string; steps: unknown; schedule: unknown; storeId?: number | null; notifyEmail?: boolean; templateKey?: string }) {
    if ((await this.prisma.growthPlaybook.count({ where: { company_id: companyId } })) >= MAX_PLAYBOOKS) {
      throw new BadRequestException(`At most ${MAX_PLAYBOOKS} playbooks — delete one first`);
    }
    const steps = this.bad(() => normalizeSteps(input.steps));
    const schedule = this.bad(() => normalizeSchedule(input.schedule));
    const storeId = await this.ownStore(companyId, input.storeId);
    const row = await this.prisma.growthPlaybook.create({
      data: {
        company_id: companyId,
        name: String(input.name ?? '').trim().slice(0, 120) || 'My playbook',
        text: String(input.text ?? '').slice(0, 3000),
        steps: steps as unknown as Prisma.InputJsonValue,
        schedule: schedule as unknown as Prisma.InputJsonValue,
        store_id: storeId,
        notify_email: !!input.notifyEmail,
        template_key: PLAYBOOK_TEMPLATES.some((t) => t.key === input.templateKey) ? input.templateKey : null,
        created_by: userId,
      },
    });
    return this.view(row);
  }

  async update(companyId: number, id: number, input: { name?: string; enabled?: boolean; schedule?: unknown; notifyEmail?: boolean }) {
    await this.get(companyId, id);
    const row = await this.prisma.growthPlaybook.update({
      where: { id },
      data: {
        ...(input.name != null ? { name: String(input.name).trim().slice(0, 120) || 'My playbook' } : {}),
        ...(input.enabled != null ? { enabled: !!input.enabled } : {}),
        ...(input.notifyEmail != null ? { notify_email: !!input.notifyEmail } : {}),
        // A new schedule counts from now, so changing it never fires a missed slot at once.
        ...(input.schedule != null ? { schedule: this.bad(() => normalizeSchedule(input.schedule)) as unknown as Prisma.InputJsonValue, last_run_at: new Date() } : {}),
      },
    });
    return this.view(row);
  }

  async remove(companyId: number, id: number) {
    await this.get(companyId, id);
    await this.prisma.$transaction([
      this.prisma.growthPlaybookRun.deleteMany({ where: { company_id: companyId, playbook_id: id } }),
      this.prisma.growthPlaybook.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  private async get(companyId: number, id: number): Promise<PlaybookRow> {
    const p = await this.prisma.growthPlaybook.findFirst({ where: { id, company_id: companyId } });
    if (!p) throw new NotFoundException('Playbook not found');
    return p;
  }

  private async ownStore(companyId: number, storeId?: number | null): Promise<number | null> {
    if (!storeId) return null;
    const s = await this.prisma.shopifyStore.findFirst({ where: { id: Number(storeId), company_id: companyId }, select: { id: true } });
    if (!s) throw new BadRequestException('Unknown store');
    return s.id;
  }

  // ── runs ───────────────────────────────────────────────────────────────────
  async runs(companyId: number, q: { playbookId?: number; status?: string; limit?: number }) {
    const rows = await this.prisma.growthPlaybookRun.findMany({
      where: {
        company_id: companyId,
        ...(q.playbookId ? { playbook_id: Number(q.playbookId) } : {}),
        ...(q.status && ['open', 'published', 'dismissed'].includes(q.status) ? { status: q.status } : {}),
      },
      orderBy: { id: 'desc' },
      take: Math.min(50, Math.max(1, Number(q.limit) || 20)),
    });
    const names = new Map(
      (await this.prisma.growthPlaybook.findMany({ where: { company_id: companyId, id: { in: [...new Set(rows.map((r) => r.playbook_id))] } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]),
    );
    return rows.map((r) => ({
      id: r.id, playbookId: r.playbook_id, playbookName: names.get(r.playbook_id) ?? 'Deleted playbook', startedAt: r.started_at, finishedAt: r.finished_at,
      trigger: r.trigger, summary: r.summary, steps: r.steps, proposal: r.proposal, status: r.status, handledAt: r.handled_at,
    }));
  }

  async setRunStatus(companyId: number, userId: number, id: number, status: string) {
    if (!['open', 'published', 'dismissed'].includes(status)) throw new BadRequestException('status must be open, published or dismissed');
    const r = await this.prisma.growthPlaybookRun.findFirst({ where: { id, company_id: companyId }, select: { id: true } });
    if (!r) throw new NotFoundException('Run not found');
    await this.prisma.growthPlaybookRun.update({
      where: { id },
      data: { status, handled_by: status === 'open' ? null : userId, handled_at: status === 'open' ? null : new Date() },
    });
    return { ok: true };
  }

  async runNow(companyId: number, id: number) {
    const p = await this.get(companyId, id);
    if (this.inFlight.has(p.id)) throw new BadRequestException('This playbook is already running');
    return this.execute(p, 'manual');
  }

  private async execute(p: PlaybookRow, trigger: 'manual' | 'schedule') {
    this.inFlight.add(p.id);
    const started = new Date();
    try {
      let steps: PlaybookStep[];
      try {
        steps = normalizeSteps(p.steps);
      } catch (e) {
        const msg = (e as Error).message.slice(0, 500);
        await this.prisma.growthPlaybook.update({ where: { id: p.id }, data: { last_run_at: started, last_error: msg } });
        if (trigger === 'manual') throw new BadRequestException(msg);
        return null;
      }
      const out: RunStep[] = [];
      const outcomes: StepOutcome[] = [];
      const changeLists = [];
      for (const s of steps) {
        const isRule = s.spec.having.length > 0;
        const base = { title: s.title, described: describeRule(s.spec), isRule, action: s.spec.action.type };
        try {
          const c = await this.rules.check(p.company_id, s.spec, p.store_id);
          out.push({ ...base, matched: c.matched, result: c.result });
          outcomes.push({ title: s.title, isRule, matched: c.matched, topLabels: c.result.rows.slice(0, 3).map((r) => r.labels.join(' · ') || 'Store') });
          changeLists.push(changesFor(s.spec, actionIds(s.spec, c.result.rows)));
        } catch (e) {
          const error = (e as Error).message.slice(0, 300);
          out.push({ ...base, matched: 0, result: null, error });
          outcomes.push({ title: s.title, isRule, matched: 0, topLabels: [], error });
        }
      }
      const changes = mergeChanges(changeLists);
      let proposal: AskProposal | null = null;
      if (changes.length) {
        try {
          proposal = (await buildProposal(this.manage, p.company_id, changes, `Playbook "${p.name}"`)).proposal;
        } catch (e) {
          this.logger.warn(`playbook ${p.id} proposal: ${(e as Error).message}`);
        }
      }
      const summary = await this.summarize(p, out, proposal?.changes.length ?? 0, outcomes);
      const run = await this.prisma.growthPlaybookRun.create({
        data: {
          company_id: p.company_id,
          playbook_id: p.id,
          started_at: started,
          finished_at: new Date(),
          trigger,
          summary,
          steps: out as unknown as Prisma.InputJsonValue,
          proposal: proposal ? (proposal as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
          // Nothing to act on = nothing waiting.
          status: proposal ? 'open' : 'dismissed',
        },
      });
      const failed = out.filter((s) => s.error).length;
      await this.prisma.growthPlaybook.update({
        where: { id: p.id },
        data: { last_run_at: started, last_error: failed === out.length ? out[0]?.error ?? 'Every step failed' : null },
      });
      this.notify(p, run.id, summary, proposal?.changes.length ?? 0);
      return { runId: run.id, summary, changes: proposal?.changes.length ?? 0 };
    } finally {
      this.inFlight.delete(p.id);
    }
  }

  /** 2–4 sentences from the step tables; rules text when AI is off, capped or fails. */
  private async summarize(p: PlaybookRow, steps: RunStep[], changes: number, outcomes: StepOutcome[]): Promise<string> {
    const fallback = fallbackSummary(outcomes, changes);
    try {
      await this.metering.assertAllowed(p.company_id);
      const compact = steps.map((s) => ({
        step: s.title, check: s.described, matched: s.matched, error: s.error,
        rows: s.result?.rows.slice(0, 5).map((r) => ({ name: r.labels.join(' · ') || 'Store', ...r.values })),
        currency: s.result?.currency,
      }));
      const res = await this.llm.complete({
        tier: 'fast',
        task: 'growth_brief',
        system: [{ text: 'You summarise a store owner\'s routine check of their ads and sales. Use ONLY the numbers given. Plain words, no jargon, no disclaimers. Name the ad/campaign/city and the number. Never say a change was made — suggested changes wait for the owner.' }],
        userText: `Playbook "${p.name}" results:\n${JSON.stringify(compact).slice(0, 12_000)}\nSuggested changes waiting: ${changes}.\nWrite 2-4 sentences (max 90 words): what stands out and the single most useful next step. Plain text only.`,
        maxTokens: 300,
        temperature: 0.2,
      });
      await this.metering.recordUsage(p.company_id, null, 'growth', res.provider, 'fast', res.usage, { modelId: res.modelId, latencyMs: res.latencyMs });
      const t = res.text.trim();
      return t ? t.slice(0, 1200) : fallback;
    } catch (e) {
      this.logger.debug(`playbook ${p.id} summary fallback: ${(e as Error).message}`);
      return fallback;
    }
  }

  private notify(p: PlaybookRow, runId: number, summary: string, changes: number) {
    try {
      if (this.gateway === undefined) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { InboxGateway } = require('../../inbox/inbox.gateway');
        this.gateway = this.moduleRef.get(InboxGateway, { strict: false }) ?? null;
      }
      this.gateway?.emitToPrivileged(p.company_id, 'growth.playbook', { playbookId: p.id, runId, name: p.name, changes });
    } catch (e) {
      this.gateway = null;
      this.logger.debug(`growth.playbook emit skipped: ${(e as Error).message}`);
    }
    if (p.notify_email) void this.email(p, summary, changes).catch((e) => this.logger.warn(`playbook ${p.id} email: ${e}`));
  }

  private async email(p: PlaybookRow, summary: string, changes: number) {
    const users = await this.prisma.user.findMany({
      where: { company_id: p.company_id, role: { in: ['owner', 'admin'] }, status: 'active' },
      select: { email: true },
    });
    const to = [...new Set(users.map((u) => u.email).filter(Boolean))].slice(0, 10);
    const html =
      `<p><b>${escapeHtml(p.name)}</b></p><p>${escapeHtml(summary)}</p>` +
      (changes ? `<p>${changes} suggested change${changes === 1 ? ' is' : 's are'} waiting for you. Nothing was changed on your ads.</p>` : '') +
      `<p><a href="${escapeHtml((process.env.APP_URL ?? '').replace(/\/$/, ''))}/growth/playbooks">Open the full report</a></p>`;
    for (const addr of to) await this.mail.send(addr, `Playbook: ${p.name}`, html);
  }

  /** Worker tick: run every due playbook of tenants with Growth, one at a time. */
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const granted = await this.feature.companiesWith('growth');
      if (!granted.size) return;
      const rows = await this.prisma.growthPlaybook.findMany({ where: { enabled: true, company_id: { in: [...granted] } }, take: 500 });
      if (!rows.length) return;
      const tz = new Map(
        (await this.prisma.company.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.company_id))] } }, select: { id: true, timezone: true } }))
          .map((c) => [c.id, offsetMinutes(zoneOffset(c.timezone ?? null))]),
      );
      const now = new Date();
      for (const p of rows) {
        let schedule: PlaybookSchedule;
        try {
          schedule = normalizeSchedule(p.schedule);
        } catch {
          continue;
        }
        if (!isDue(schedule, { now, offMin: tz.get(p.company_id) ?? 300, lastRunAt: p.last_run_at, createdAt: p.created_at })) continue;
        if (this.inFlight.has(p.id)) continue;
        try {
          await this.execute(p, 'schedule');
        } catch (e) {
          this.logger.warn(`playbook ${p.id}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
