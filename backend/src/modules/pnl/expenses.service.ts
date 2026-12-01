import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../../common/services/media.service';
import { PnlService } from './pnl.service';
import { dayInMonth, dueMonths } from './pnl-math';

const n = (v: unknown) => Number(v ?? 0) || 0;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const GROUPS = ['marketing', 'fulfillment', 'payroll', 'operating', 'other'] as const;

/** Seeded for every tenant the first time they open Expenses. */
export const DEFAULT_CATEGORIES: Array<{ name: string; group: (typeof GROUPS)[number] }> = [
  { name: 'Rent', group: 'operating' },
  { name: 'Utilities', group: 'operating' },
  { name: 'Packaging', group: 'fulfillment' },
  { name: 'Software', group: 'operating' },
  { name: 'PR & gifts', group: 'marketing' },
  { name: 'Office', group: 'operating' },
  { name: 'Bank charges', group: 'other' },
  { name: 'Other', group: 'other' },
];

export interface ExpenseInput {
  categoryId: number;
  amount: number;
  incurredOn: string;
  paidOn?: string | null;
  vendor?: string | null;
  note?: string | null;
  storeId?: number | null;
  receiptUrl?: string | null;
}

export interface RecurringInput {
  categoryId: number;
  amount: number;
  dayOfMonth?: number;
  startsOn: string;
  endsOn?: string | null;
  vendor?: string | null;
  note?: string | null;
  storeId?: number | null;
  autoPaid?: boolean;
  active?: boolean;
}

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const clean = (s: string | null | undefined, max: number) => {
  const t = (s ?? '').trim();
  return t ? t.slice(0, max) : null;
};

/**
 * Expenses CodesApp can't see on its own (rent, packaging, software…), their
 * categories and recurring monthly bills. Every write bumps the P&L cache.
 */
@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly pnl: PnlService,
  ) {}

  private async audit(companyId: number, userId: number | null, action: string, entityId: number | null, meta?: Record<string, unknown>) {
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action, entity: 'expense', entity_id: entityId, metadata: (meta ?? undefined) as Prisma.InputJsonValue | undefined } })
      .catch((e) => this.logger.warn(`audit ${action}: ${e instanceof Error ? e.message : e}`));
  }

  // ── categories ───────────────────────────────────────────────────────────
  async categories(companyId: number, includeArchived = false) {
    const count = await this.prisma.expenseCategory.count({ where: { company_id: companyId } });
    if (!count) {
      await this.prisma.expenseCategory.createMany({
        data: DEFAULT_CATEGORIES.map((c) => ({ company_id: companyId, name: c.name, group: c.group, is_system: true })),
        skipDuplicates: true,
      });
    }
    return this.prisma.expenseCategory.findMany({
      where: { company_id: companyId, ...(includeArchived ? {} : { archived_at: null }) },
      orderBy: [{ archived_at: 'asc' }, { name: 'asc' }],
    });
  }

  async createCategory(companyId: number, userId: number, name: string, group?: string) {
    const nm = clean(name, 80);
    if (!nm) throw new BadRequestException('Name is required');
    const g = GROUPS.includes(group as (typeof GROUPS)[number]) ? group! : 'operating';
    try {
      const c = await this.prisma.expenseCategory.create({ data: { company_id: companyId, name: nm, group: g } });
      await this.audit(companyId, userId, 'expense.category_created', c.id, { name: nm });
      return c;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException('A category with this name already exists');
      throw e;
    }
  }

  async updateCategory(companyId: number, userId: number, id: number, patch: { name?: string; group?: string; archived?: boolean }) {
    const c = await this.prisma.expenseCategory.findFirst({ where: { id, company_id: companyId } });
    if (!c) throw new NotFoundException('Category not found');
    const data: Prisma.ExpenseCategoryUpdateInput = {};
    if (patch.name !== undefined) {
      const nm = clean(patch.name, 80);
      if (!nm) throw new BadRequestException('Name is required');
      data.name = nm;
    }
    if (patch.group !== undefined && GROUPS.includes(patch.group as (typeof GROUPS)[number])) data.group = patch.group;
    if (patch.archived !== undefined) data.archived_at = patch.archived ? new Date() : null;
    try {
      const out = await this.prisma.expenseCategory.update({ where: { id }, data });
      await this.audit(companyId, userId, 'expense.category_updated', id, patch as Record<string, unknown>);
      this.pnl.bump(companyId);
      return out;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException('A category with this name already exists');
      throw e;
    }
  }

  private async assertCategory(companyId: number, id: number) {
    const c = await this.prisma.expenseCategory.findFirst({ where: { id, company_id: companyId } });
    if (!c) throw new BadRequestException('Pick a category');
    return c;
  }

  // ── expenses ─────────────────────────────────────────────────────────────
  private validate(i: Partial<ExpenseInput>, partial = false) {
    if (!partial || i.amount !== undefined) {
      const a = Number(i.amount);
      if (!Number.isFinite(a) || a <= 0 || a > 1e11) throw new BadRequestException('Enter an amount above 0');
    }
    if (!partial || i.incurredOn !== undefined) {
      if (!i.incurredOn || !DAY_RE.test(i.incurredOn)) throw new BadRequestException('Enter the date of the expense');
    }
    if (i.paidOn && !DAY_RE.test(i.paidOn)) throw new BadRequestException('Paid date must be YYYY-MM-DD');
  }

  async list(companyId: number, q: { from?: string; to?: string; categoryId?: number; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(200, Math.max(1, q.limit ?? 50));
    const where: Prisma.ExpenseWhereInput = { company_id: companyId, deleted_at: null };
    if (q.from && DAY_RE.test(q.from)) where.incurred_on = { ...(where.incurred_on as object), gte: day(q.from) };
    if (q.to && DAY_RE.test(q.to)) where.incurred_on = { ...(where.incurred_on as object), lte: day(q.to) };
    if (q.categoryId) where.category_id = q.categoryId;
    const s = clean(q.search, 100);
    if (s) where.OR = [{ vendor: { contains: s } }, { note: { contains: s } }];
    const [rows, total, sum, cats] = await Promise.all([
      this.prisma.expense.findMany({ where, orderBy: [{ incurred_on: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.prisma.expense.count({ where }),
      this.prisma.expense.aggregate({ where, _sum: { amount: true } }),
      this.prisma.expenseCategory.findMany({ where: { company_id: companyId }, select: { id: true, name: true } }),
    ]);
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    return {
      rows: rows.map((r) => this.view(r, catName.get(r.category_id) ?? '—')),
      total,
      page,
      limit,
      sum: n(sum._sum.amount),
    };
  }

  private view(r: { id: number; category_id: number; store_id: number; amount: Prisma.Decimal; currency: string | null; incurred_on: Date; paid_on: Date | null; vendor: string | null; note: string | null; receipt_url: string | null; recurring_id: number | null; created_at: Date }, category: string) {
    return {
      id: r.id,
      categoryId: r.category_id,
      category,
      storeId: r.store_id || null,
      amount: n(r.amount),
      currency: r.currency,
      incurredOn: ymd(r.incurred_on),
      paidOn: ymd(r.paid_on),
      vendor: r.vendor,
      note: r.note,
      receiptUrl: r.receipt_url,
      recurringId: r.recurring_id,
      createdAt: r.created_at.toISOString(),
    };
  }

  async create(companyId: number, userId: number, i: ExpenseInput) {
    this.validate(i);
    const c = await this.assertCategory(companyId, i.categoryId);
    const row = await this.prisma.expense.create({
      data: {
        company_id: companyId,
        category_id: c.id,
        store_id: i.storeId ?? 0,
        amount: Math.round(Number(i.amount) * 100) / 100,
        incurred_on: day(i.incurredOn),
        paid_on: i.paidOn ? day(i.paidOn) : null,
        vendor: clean(i.vendor, 120),
        note: clean(i.note, 500),
        receipt_url: this.safeReceipt(i.receiptUrl),
        created_by_user_id: userId,
      },
    });
    await this.audit(companyId, userId, 'expense.created', row.id, { amount: n(row.amount), category: c.name });
    this.pnl.bump(companyId);
    return this.view(row, c.name);
  }

  async update(companyId: number, userId: number, id: number, i: Partial<ExpenseInput>) {
    const cur = await this.prisma.expense.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!cur) throw new NotFoundException('Expense not found');
    this.validate(i, true);
    const data: Prisma.ExpenseUpdateInput = {};
    let catName: string | null = null;
    if (i.categoryId !== undefined) {
      const c = await this.assertCategory(companyId, i.categoryId);
      data.category_id = c.id;
      catName = c.name;
    }
    if (i.amount !== undefined) data.amount = Math.round(Number(i.amount) * 100) / 100;
    if (i.incurredOn !== undefined) {
      if (cur.recurring_id && i.incurredOn.slice(0, 7) !== ymd(cur.incurred_on)!.slice(0, 7)) {
        throw new BadRequestException('This row belongs to a monthly expense. To change when it started, edit the monthly expense instead.');
      }
      data.incurred_on = day(i.incurredOn);
    }
    if (i.paidOn !== undefined) data.paid_on = i.paidOn ? day(i.paidOn) : null;
    if (i.vendor !== undefined) data.vendor = clean(i.vendor, 120);
    if (i.note !== undefined) data.note = clean(i.note, 500);
    if (i.storeId !== undefined) data.store_id = i.storeId ?? 0;
    if (i.receiptUrl !== undefined) data.receipt_url = this.safeReceipt(i.receiptUrl);
    const row = await this.prisma.expense.update({ where: { id }, data });
    await this.audit(companyId, userId, 'expense.updated', id, i as Record<string, unknown>);
    this.pnl.bump(companyId);
    if (!catName) catName = (await this.prisma.expenseCategory.findUnique({ where: { id: row.category_id } }))?.name ?? '—';
    return this.view(row, catName);
  }

  async remove(companyId: number, userId: number, ids: number[]) {
    const r = await this.prisma.expense.updateMany({
      where: { company_id: companyId, id: { in: ids.slice(0, 500) }, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    await this.audit(companyId, userId, 'expense.deleted', ids.length === 1 ? ids[0] : null, { ids: ids.slice(0, 500) });
    this.pnl.bump(companyId);
    return { deleted: r.count };
  }

  /** Only our own /storage web paths are accepted as a receipt link. */
  private safeReceipt(url: string | null | undefined): string | null {
    if (!url) return null;
    return /^\/storage\/media\/[\w\-./]+$/.test(url) && !url.includes('..') ? url.slice(0, 500) : null;
  }

  saveReceipt(companyId: number, file: { buffer: Buffer; mimetype: string; originalname?: string; size: number }) {
    const ok = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype);
    if (!ok) throw new BadRequestException('Receipt must be a JPG, PNG, WEBP or PDF');
    if (file.size > 10 * 1024 * 1024) throw new BadRequestException('Receipt is larger than 10 MB');
    const saved = this.media.saveBuffer(file.buffer, file.mimetype, companyId, file.originalname ?? null);
    return { url: saved.webPath };
  }

  /**
   * CSV import: columns date, category, amount, paid to/vendor, note, paid date.
   * Unknown categories are created. Returns per-row errors (max 200).
   */
  async importCsv(companyId: number, userId: number, buffer: Buffer) {
    let records: Record<string, string>[];
    try {
      const text = buffer.toString('utf8').replace(/^﻿/, '');
      const delimiter = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
      records = parse(text, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true, relax_column_count: true, relax_quotes: true, delimiter, trim: true });
    } catch {
      throw new BadRequestException('Could not read the CSV file');
    }
    if (records.length > 5000) throw new BadRequestException('Up to 5,000 rows per file');
    const pick = (r: Record<string, string>, keys: string[]) => keys.map((k) => r[k]).find((v) => v != null && v !== '') ?? '';
    const cats = await this.categories(companyId, true);
    const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]));
    const errors: Array<{ row: number; reason: string }> = [];
    const data: Prisma.ExpenseCreateManyInput[] = [];
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const rowNo = i + 2;
      const date = normDate(pick(r, ['date', 'incurred on', 'incurred_on', 'expense date']));
      const amount = Number(pick(r, ['amount', 'total', 'value']).replace(/[^\d.-]/g, ''));
      const catName = clean(pick(r, ['category', 'type']), 80) ?? 'Other';
      if (!date) { if (errors.length < 200) errors.push({ row: rowNo, reason: 'date missing or not a date' }); continue; }
      if (!Number.isFinite(amount) || amount <= 0) { if (errors.length < 200) errors.push({ row: rowNo, reason: 'amount must be above 0' }); continue; }
      let catId = byName.get(catName.toLowerCase());
      if (!catId) {
        const c = await this.prisma.expenseCategory.upsert({
          where: { company_id_name: { company_id: companyId, name: catName } },
          create: { company_id: companyId, name: catName, group: 'operating' },
          update: {},
        });
        catId = c.id;
        byName.set(catName.toLowerCase(), c.id);
      }
      const paid = normDate(pick(r, ['paid on', 'paid_on', 'paid date', 'paid']));
      data.push({
        company_id: companyId, category_id: catId, amount: Math.round(amount * 100) / 100,
        incurred_on: day(date), paid_on: paid ? day(paid) : null,
        vendor: clean(pick(r, ['paid to', 'vendor', 'payee', 'supplier']), 120),
        note: clean(pick(r, ['note', 'notes', 'description', 'memo']), 500),
        created_by_user_id: userId,
      });
    }
    for (let i = 0; i < data.length; i += 500) await this.prisma.expense.createMany({ data: data.slice(i, i + 500) });
    await this.audit(companyId, userId, 'expense.imported', null, { rows: data.length, errors: errors.length });
    this.pnl.bump(companyId);
    return { imported: data.length, errors };
  }

  // ── recurring ────────────────────────────────────────────────────────────
  async recurring(companyId: number) {
    const [rows, cats] = await Promise.all([
      this.prisma.recurringExpense.findMany({ where: { company_id: companyId }, orderBy: [{ active: 'desc' }, { id: 'desc' }] }),
      this.prisma.expenseCategory.findMany({ where: { company_id: companyId }, select: { id: true, name: true } }),
    ]);
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    return rows.map((r) => ({
      id: r.id,
      categoryId: r.category_id,
      category: catName.get(r.category_id) ?? '—',
      amount: n(r.amount),
      dayOfMonth: r.day_of_month,
      startsOn: ymd(r.starts_on),
      endsOn: ymd(r.ends_on),
      vendor: r.vendor,
      note: r.note,
      storeId: r.store_id || null,
      autoPaid: r.auto_paid,
      active: r.active,
      lastGeneratedMonth: r.last_generated_month,
    }));
  }

  async createRecurring(companyId: number, userId: number, i: RecurringInput) {
    const a = Number(i.amount);
    if (!Number.isFinite(a) || a <= 0) throw new BadRequestException('Enter an amount above 0');
    if (!DAY_RE.test(i.startsOn ?? '')) throw new BadRequestException('Enter the start date');
    if (i.endsOn && (!DAY_RE.test(i.endsOn) || i.endsOn < i.startsOn)) throw new BadRequestException('End date must be after the start date');
    const c = await this.assertCategory(companyId, i.categoryId);
    const row = await this.prisma.recurringExpense.create({
      data: {
        company_id: companyId,
        category_id: c.id,
        store_id: i.storeId ?? 0,
        amount: Math.round(a * 100) / 100,
        day_of_month: Math.min(31, Math.max(1, Math.round(i.dayOfMonth ?? Number(i.startsOn.slice(8, 10))))),
        starts_on: day(i.startsOn),
        ends_on: i.endsOn ? day(i.endsOn) : null,
        vendor: clean(i.vendor, 120),
        note: clean(i.note, 500),
        auto_paid: !!i.autoPaid,
        created_by_user_id: userId,
      },
    });
    await this.audit(companyId, userId, 'expense.recurring_created', row.id, { amount: a, category: c.name });
    await this.generateFor(companyId, row.id);
    return row;
  }

  async updateRecurring(companyId: number, userId: number, id: number, i: Partial<RecurringInput>) {
    const cur = await this.prisma.recurringExpense.findFirst({ where: { id, company_id: companyId } });
    if (!cur) throw new NotFoundException('Recurring expense not found');
    const data: Prisma.RecurringExpenseUpdateInput = {};
    if (i.categoryId !== undefined) data.category_id = (await this.assertCategory(companyId, i.categoryId)).id;
    if (i.amount !== undefined) {
      const a = Number(i.amount);
      if (!Number.isFinite(a) || a <= 0) throw new BadRequestException('Enter an amount above 0');
      data.amount = Math.round(a * 100) / 100;
    }
    if (i.dayOfMonth !== undefined) data.day_of_month = Math.min(31, Math.max(1, Math.round(i.dayOfMonth)));
    const starts = i.startsOn !== undefined ? i.startsOn : ymd(cur.starts_on)!;
    if (i.startsOn !== undefined) {
      if (!DAY_RE.test(i.startsOn)) throw new BadRequestException('Enter the start date');
      data.starts_on = day(i.startsOn);
    }
    const ends = i.endsOn !== undefined ? i.endsOn : ymd(cur.ends_on);
    if (ends && (!DAY_RE.test(ends) || ends < starts)) throw new BadRequestException('End date must be after the start date');
    if (i.endsOn !== undefined) data.ends_on = i.endsOn ? day(i.endsOn) : null;
    if (i.vendor !== undefined) data.vendor = clean(i.vendor, 120);
    if (i.note !== undefined) data.note = clean(i.note, 500);
    if (i.autoPaid !== undefined) data.auto_paid = !!i.autoPaid;
    if (i.active !== undefined) data.active = !!i.active;
    const row = await this.prisma.recurringExpense.update({ where: { id }, data });
    await this.audit(companyId, userId, 'expense.recurring_updated', id, i as Record<string, unknown>);
    // Amount/vendor changes apply to months not created yet; an earlier start
    // date fills the months now missing.
    if (row.active) await this.generateFor(companyId, id);
    return row;
  }

  /**
   * Create the expense rows a recurring bill still owes, up to the tenant's
   * current month. Exactly-once per month: unique (recurring_id, incurred_on) +
   * last_generated_month. Called on create and by the worker tick.
   */
  async generateFor(companyId: number, recurringId?: number): Promise<number> {
    const t = await this.pnl.tenant(companyId);
    const upTo = this.pnl.currentMonth(t.off);
    const rows = await this.prisma.recurringExpense.findMany({
      where: { company_id: companyId, active: true, ...(recurringId ? { id: recurringId } : {}) },
    });
    let made = 0;
    for (const r of rows) {
      // Every month from the start date that has no row of this bill yet
      // (a deleted row counts as handled — the owner removed it on purpose).
      const all = dueMonths({ startsOn: ymd(r.starts_on)!, endsOn: ymd(r.ends_on), last: null, upTo });
      if (!all.length) continue;
      const existing = await this.prisma.expense.findMany({ where: { company_id: companyId, recurring_id: r.id }, select: { incurred_on: true } });
      const have = new Set(existing.map((e) => ymd(e.incurred_on)!.slice(0, 7)));
      const months = all.filter((m) => !have.has(m));
      if (!months.length) {
        if (r.last_generated_month !== all[all.length - 1]) {
          await this.prisma.recurringExpense.update({ where: { id: r.id }, data: { last_generated_month: all[all.length - 1] } });
        }
        continue;
      }
      const data = months.map((m) => {
        const d = dayInMonth(m, r.day_of_month);
        return {
          company_id: companyId, category_id: r.category_id, store_id: r.store_id, amount: r.amount,
          incurred_on: day(d), paid_on: r.auto_paid ? day(d) : null, vendor: r.vendor, note: r.note,
          recurring_id: r.id, created_by_user_id: r.created_by_user_id,
        };
      });
      const res = await this.prisma.expense.createMany({ data, skipDuplicates: true });
      await this.prisma.recurringExpense.update({ where: { id: r.id }, data: { last_generated_month: all[all.length - 1] } });
      made += res.count;
    }
    if (made) this.pnl.bump(companyId);
    return made;
  }
}

/** "2026-11-05", "05/11/2026", "5-11-2026" (day first, PK style) → YYYY-MM-DD. */
function normDate(v: string): string | null {
  const s = (v ?? '').trim();
  if (DAY_RE.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) {
    const [, d, mo, y] = m;
    const out = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return Number.isNaN(Date.parse(`${out}T00:00:00Z`)) ? null : out;
  }
  return null;
}
