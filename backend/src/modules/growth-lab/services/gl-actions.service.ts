import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { GL_QUEUE, type GlJob } from '../growth-lab.constants';
import { fingerprint, isRepeat, lessonsForPrompt, type GlKind, type HistoryItem } from '../memory';
import { resolveAutonomy, type RiskFlags } from '../autonomy';
import type { CheckResult } from '../marketing-rules';
import type { GlRole } from '../gl-settings';
import { GlProfileService } from './gl-profile.service';

export type ActionRow = Prisma.GlActionGetPayload<Record<string, never>>;
export type Actor = { companyId: number; userId: number | null };

/** What an executor did: links to the real objects + optional note. */
export interface ExecResult {
  links: Record<string, unknown>;
  note?: string;
}

export interface Executor {
  execute(a: ActionRow, actor: Actor): Promise<ExecResult>;
  undo?(a: ActionRow, actor: Actor): Promise<void>;
}

export interface ProposeInput {
  companyId: number;
  role: GlRole;
  kind: GlKind;
  title: string;
  target?: string | number | null;
  angle?: string | null;
  payload: Record<string, unknown>;
  checks?: CheckResult;
  factsUsed?: string[];
  risk?: RiskFlags;
  taskId?: number | null;
}

export type ProposeResult =
  | { status: 'created'; action: ActionRow }
  | { status: 'repeat'; reason: string; freeAt: Date | null };

/**
 * The ONE action pipeline: memory check → code checks → autonomy gate →
 * execute through the registered executor → log → undo. No role service
 * writes gl_actions or calls a platform without going through here.
 */
@Injectable()
export class GlActionsService {
  private readonly logger = new Logger(GlActionsService.name);
  private readonly executors = new Map<string, Executor>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly profiles: GlProfileService,
  ) {}

  register(kinds: GlKind[], ex: Executor) {
    for (const k of kinds) this.executors.set(k, ex);
  }

  async history(companyId: number, days = 120): Promise<HistoryItem[]> {
    return this.prisma.glAction.findMany({
      where: { company_id: companyId, created_at: { gte: new Date(Date.now() - days * 86_400_000) } },
      select: { fingerprint: true, status: true, created_at: true },
      orderBy: { created_at: 'desc' },
      take: 2000,
    });
  }

  /** Lessons + never-do lines for prompts (memory layer 3). */
  async lessons(companyId: number): Promise<string[]> {
    const rows = await this.prisma.glLearning.findMany({ where: { company_id: companyId }, orderBy: { updated_at: 'desc' }, take: 200 });
    return lessonsForPrompt(rows, new Date()).map((r) => (r.kind === 'never_do' ? `NEVER: ${r.text}` : r.text));
  }

  async propose(p: ProposeInput): Promise<ProposeResult> {
    const fp = fingerprint({ kind: p.kind, target: p.target, angle: p.angle });
    const rep = isRepeat(fp, await this.history(p.companyId), new Date());
    if (rep.repeat) return { status: 'repeat', reason: rep.reason ?? 'Done recently', freeAt: rep.freeAt };

    const profile = await this.profiles.get(p.companyId);
    const level = profile.settings.autonomy[p.role] ?? 'approve';
    const checks = p.checks ?? { ok: true, problems: [] };
    const gate = resolveAutonomy(level, { ...(p.risk ?? {}), failedChecks: !checks.ok || p.risk?.failedChecks });
    const action = await this.prisma.glAction.create({
      data: {
        company_id: p.companyId,
        task_id: p.taskId ?? null,
        role: p.role,
        kind: p.kind,
        fingerprint: fp,
        title: p.title.slice(0, 255),
        payload: p.payload as Prisma.InputJsonValue,
        checks: checks as unknown as Prisma.InputJsonValue,
        facts_used: (p.factsUsed ?? []) as Prisma.InputJsonValue,
        status: gate.mode === 'auto' ? 'approved' : 'proposed',
        autonomy: gate.mode === 'suggest' ? 'suggest' : level,
        ask_reason: gate.reason?.slice(0, 255) ?? null,
      },
    });
    if (gate.mode === 'auto') await this.enqueueExecute(p.companyId, action.id);
    return { status: 'created', action };
  }

  private async enqueueExecute(companyId: number, actionId: number) {
    const job: GlJob = { kind: 'execute', companyId, actionId };
    await this.jobs.enqueue(GL_QUEUE, job, { dedupKey: `gl:exec:${actionId}`, maxAttempts: 1, serialKey: `gl:${companyId}` });
  }

  async get(companyId: number, id: number): Promise<ActionRow> {
    const a = await this.prisma.glAction.findFirst({ where: { id, company_id: companyId } });
    if (!a) throw new NotFoundException('Action not found');
    return a;
  }

  /** Approve (optionally with an edited payload). Executes in the background. */
  async approve(actor: Actor & { userId: number }, id: number, edits?: Record<string, unknown>) {
    const a = await this.get(actor.companyId, id);
    if (a.status !== 'proposed') throw new BadRequestException(`This item is already ${a.status}`);
    const payload = edits ? { ...(a.payload as Record<string, unknown>), ...edits, editedByOwner: true } : undefined;
    const r = await this.prisma.glAction.updateMany({
      where: { id, company_id: actor.companyId, status: 'proposed' },
      data: { status: 'approved', decided_by_user_id: actor.userId, decided_at: new Date(), ...(payload ? { payload: payload as Prisma.InputJsonValue } : {}) },
    });
    if (!r.count) throw new BadRequestException('Someone else already decided this item');
    await this.enqueueExecute(actor.companyId, id);
    return this.get(actor.companyId, id);
  }

  /** Reject; a reason becomes a lesson so the team does not propose it again. */
  async reject(actor: Actor & { userId: number }, id: number, reason?: string) {
    const a = await this.get(actor.companyId, id);
    if (a.status !== 'proposed') throw new BadRequestException(`This item is already ${a.status}`);
    await this.prisma.glAction.update({
      where: { id },
      data: { status: 'rejected', decided_by_user_id: actor.userId, decided_at: new Date(), error: reason?.slice(0, 500) ?? null },
    });
    const text = reason?.trim();
    if (text && text.length >= 6) {
      await this.prisma.glLearning.create({
        data: {
          company_id: actor.companyId,
          kind: 'lesson',
          text: `Owner rejected "${a.title.slice(0, 120)}": ${text}`.slice(0, 500),
          evidence: { actionId: id } as Prisma.InputJsonValue,
          confidence: 80,
          source: 'owner',
          expires_at: new Date(Date.now() + 180 * 86_400_000),
        },
      });
    }
    return this.get(actor.companyId, id);
  }

  /** Run an approved action (worker). Claim approved → running so it runs once. */
  async execute(companyId: number, id: number) {
    const claim = await this.prisma.glAction.updateMany({ where: { id, company_id: companyId, status: 'approved' }, data: { status: 'running' } });
    if (!claim.count) return;
    const a = await this.get(companyId, id);
    const ex = this.executors.get(a.kind);
    if (!ex) {
      await this.prisma.glAction.update({ where: { id }, data: { status: 'done', executed_at: new Date(), links: { note: 'Nothing to run — kept as a record' } } });
      return;
    }
    try {
      const r = await ex.execute(a, { companyId, userId: a.decided_by_user_id });
      await this.prisma.glAction.update({
        where: { id },
        data: { status: 'done', executed_at: new Date(), links: { ...r.links, ...(r.note ? { note: r.note } : {}) } as Prisma.InputJsonValue, error: null },
      });
      if (a.task_id) await this.prisma.glTask.updateMany({ where: { id: a.task_id, company_id: companyId }, data: { status: 'done' } });
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 500) || 'Failed';
      this.logger.warn(`gl execute #${id} co=${companyId} ${a.kind}: ${msg}`);
      await this.prisma.glAction.update({ where: { id }, data: { status: 'failed', error: msg } });
    }
  }

  async undo(actor: Actor & { userId: number }, id: number) {
    const a = await this.get(actor.companyId, id);
    if (a.status !== 'done') throw new BadRequestException('Only done items can be undone');
    const ex = this.executors.get(a.kind);
    if (!ex?.undo) throw new BadRequestException('This kind of item cannot be undone automatically');
    await ex.undo(a, actor);
    await this.prisma.glAction.update({ where: { id }, data: { status: 'undone', decided_by_user_id: actor.userId, decided_at: new Date() } });
    return this.get(actor.companyId, id);
  }

  /** Retry a failed action (keeps its fingerprint; re-runs the executor). */
  async retry(actor: Actor & { userId: number }, id: number) {
    const r = await this.prisma.glAction.updateMany({ where: { id, company_id: actor.companyId, status: 'failed' }, data: { status: 'approved', error: null } });
    if (!r.count) throw new BadRequestException('Only failed items can be retried');
    await this.enqueueExecute(actor.companyId, id);
    return this.get(actor.companyId, id);
  }

  async list(companyId: number, opts: { status?: string; role?: string; kind?: string; page?: number }) {
    const where: Prisma.GlActionWhereInput = { company_id: companyId };
    if (opts.status === 'waiting') where.status = 'proposed';
    else if (opts.status) where.status = opts.status;
    if (opts.role) where.role = opts.role;
    if (opts.kind) where.kind = opts.kind;
    const take = 30;
    const page = Math.max(1, opts.page ?? 1);
    const [rows, total, waiting] = await Promise.all([
      this.prisma.glAction.findMany({ where, orderBy: { created_at: 'desc' }, take, skip: (page - 1) * take }),
      this.prisma.glAction.count({ where }),
      this.prisma.glAction.count({ where: { company_id: companyId, status: 'proposed' } }),
    ]);
    return { rows, total, page, waiting };
  }
}
