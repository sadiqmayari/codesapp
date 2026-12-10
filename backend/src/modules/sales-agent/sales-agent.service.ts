import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as https from 'https';
import * as nodemailer from 'nodemailer';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../../common/services/mail.service';
import { runsBackground } from '../../common/utils/process-role';
import { canonContactPhone, isValidContactPhone } from '../../common/utils/contact-phone';
import { OgService } from '../og/og.service';
import { LlmService } from '../ai/llm.service';
import { AiMeteringService } from '../ai/ai-metering.service';
import {
  LEAD_STAGES,
  LeadStage,
  STOP_STAGES,
  extractSignals,
  followupDue,
  hostOf,
  isExcludedHost,
  scoreLead,
  textToHtml,
  unsubToken,
  verifyUnsubToken,
  waLink,
} from './sales-math';

const TICK_MS = 15 * 60_000;
const PKT_OFFSET_MS = 5 * 3_600_000;
const LEAD_TAG = 'lead: sales-agent';

export interface SalesConfigData {
  /** Master switch for the automatic cycle (discover, check, draft, send). */
  enabled: boolean;
  /** Search queries rotated through, a few per day. */
  queries: string[];
  queriesPerDay: number;
  /** Common Crawl index pages scanned per day (free, ~13 .pk stores per page). */
  ccPagesPerDay: number;
  /** Max outreach emails per PKT day (first messages + follow-ups). */
  dailyCap: number;
  /** Drafts are written only for leads at or above this score. */
  minScore: number;
  /** Days after the first email for follow-up 1, 2. */
  followupDays: number[];
  /** Send window, PKT hours [from, to). */
  sendHours: [number, number];
  fromName: string;
  fromEmail: string;
  signature: string;
  // bookkeeping
  queryCursor?: number;
  ccCollection?: string;
  ccPage?: number;
  ccPages?: number;
  ccDay?: string;
  ccDone?: number;
  lastDiscoverDay?: string;
  lastSummaryDay?: string;
}

const DEFAULT_CONFIG: SalesConfigData = {
  enabled: false,
  queries: [
    'lawn suits online Pakistan cash on delivery',
    'women clothing brand Pakistan online store COD',
    'skincare brand Pakistan online order cash on delivery',
    'cosmetics online store Pakistan free delivery COD',
    'men shoes online Pakistan cash on delivery',
    'ladies bags online Pakistan cash on delivery',
    'kids clothing online Pakistan COD',
    'home decor online store Pakistan cash on delivery',
    'perfume brand Pakistan online order',
    'jewellery online store Pakistan cash on delivery',
    'organic food online store Pakistan delivery',
    'abaya hijab online store Pakistan',
  ],
  queriesPerDay: 4,
  ccPagesPerDay: 24,
  dailyCap: 20,
  minScore: 3,
  followupDays: [3, 7],
  sendHours: [10, 18],
  fromName: 'Sadiq from CodesApp',
  fromEmail: 'sadiq@codentra.pk',
  signature: 'Sadiq\nCodesApp by Codentra\napps.codentra.pk',
};

type LeadRow = Prisma.SalesLeadGetPayload<object>;

const pktDay = (d = new Date()) => new Date(d.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 10);
const pktHour = (d = new Date()) => new Date(d.getTime() + PKT_OFFSET_MS).getUTCHours();
const pktDayStart = (d = new Date()) => new Date(Date.parse(`${pktDay(d)}T00:00:00Z`) - PKT_OFFSET_MS);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 250);

/**
 * Sales autopilot (super-admin). Finds Pakistani D2C stores, checks their site,
 * scores fit, drafts outreach with the platform AI, and — only after the
 * operator approves the first message — sends email from SALES_FROM_EMAIL
 * inside a daily cap, with an unsubscribe link and automatic follow-ups that
 * stop on reply/unsubscribe. WhatsApp is never sent: it is a wa.me
 * click-to-send link for the operator's own phone.
 *
 * Worker-only scheduler (runsBackground), 15-minute tick.
 */
@Injectable()
export class SalesAgentService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SalesAgentService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private salesMailer?: nodemailer.Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly og: OgService,
    private readonly llm: LlmService,
    private readonly metering: AiMeteringService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    setTimeout(() => void this.tick(), 120_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── config ──────────────────────────────────────────────────────────────

  async getConfig(): Promise<SalesConfigData> {
    const row = await this.prisma.salesConfig.findUnique({ where: { id: 1 } });
    const data = (row?.data ?? {}) as Partial<SalesConfigData>;
    const envFrom = this.config.get<string>('SALES_FROM_EMAIL');
    return { ...DEFAULT_CONFIG, ...(envFrom ? { fromEmail: envFrom } : {}), ...data };
  }

  private async saveConfig(patch: Partial<SalesConfigData>): Promise<SalesConfigData> {
    const next = { ...(await this.getConfig()), ...patch };
    const data = next as unknown as Prisma.InputJsonValue;
    await this.prisma.salesConfig.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
    return next;
  }

  async updateConfig(input: Partial<SalesConfigData>): Promise<SalesConfigData> {
    const p: Partial<SalesConfigData> = {};
    if (typeof input.enabled === 'boolean') p.enabled = input.enabled;
    if (Array.isArray(input.queries)) {
      p.queries = input.queries.map((q) => String(q).trim().slice(0, 150)).filter(Boolean).slice(0, 60);
    }
    const int = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v))));
    if (input.queriesPerDay != null) p.queriesPerDay = int(input.queriesPerDay, 0, 20);
    if (input.ccPagesPerDay != null) p.ccPagesPerDay = int(input.ccPagesPerDay, 0, 96);
    if (input.dailyCap != null) p.dailyCap = int(input.dailyCap, 0, 50);
    if (input.minScore != null) p.minScore = int(input.minScore, 1, 5);
    if (Array.isArray(input.followupDays)) {
      p.followupDays = input.followupDays.map((d) => int(d, 1, 30)).slice(0, 3).sort((a, b) => a - b);
    }
    if (Array.isArray(input.sendHours) && input.sendHours.length === 2) {
      const [a, b] = input.sendHours.map((h) => int(h, 0, 24));
      if (a < b) p.sendHours = [a, b];
    }
    if (typeof input.fromName === 'string') p.fromName = input.fromName.trim().slice(0, 80);
    if (typeof input.fromEmail === 'string') {
      const e = input.fromEmail.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e)) throw new BadRequestException('From email is not valid');
      p.fromEmail = e;
    }
    if (typeof input.signature === 'string') p.signature = input.signature.slice(0, 500);
    return this.saveConfig(p);
  }

  readiness() {
    return {
      search: true,
      brave: !!this.config.get<string>('BRAVE_SEARCH_API_KEY'),
      email: !!(this.config.get<string>('RESEND_API_KEY') || this.config.get<string>('SMTP_HOST')),
      crmWorkspace: Number(this.config.get<string>('PUBLIC_LEADS_COMPANY_ID')) || null,
      appUrl: !!this.config.get<string>('APP_URL'),
    };
  }

  // ── scheduler ───────────────────────────────────────────────────────────

  async tick(force = false): Promise<{ found: number; checked: number; drafted: number; sent: number }> {
    if (this.running) return { found: 0, checked: 0, drafted: 0, sent: 0 };
    this.running = true;
    const out = { found: 0, checked: 0, drafted: 0, sent: 0 };
    try {
      const cfg = await this.getConfig();
      if (!cfg.enabled && !force) return out;
      if (this.config.get<string>('BRAVE_SEARCH_API_KEY') && (force || cfg.lastDiscoverDay !== pktDay())) out.found = await this.discover(cfg);
      out.found += await this.discoverCommonCrawl(await this.getConfig(), force);
      out.checked = await this.enrichBatch(cfg, 25);
      out.drafted = await this.draftBatch(cfg, 15);
      if (cfg.enabled) out.sent = await this.sendDue(await this.getConfig());
      if (cfg.enabled && pktHour() >= 19 && cfg.lastSummaryDay !== pktDay()) await this.sendSummary();
    } catch (e) {
      this.logger.error(`sales tick failed: ${errMsg(e)}`);
    } finally {
      this.running = false;
    }
    return out;
  }

  // ── 1. discover ─────────────────────────────────────────────────────────

  private braveSearch(q: string, offset: number): Promise<Array<{ url: string; title: string }>> {
    const key = this.config.get<string>('BRAVE_SEARCH_API_KEY');
    if (!key) return Promise.resolve([]);
    const path = `/res/v1/web/search?q=${encodeURIComponent(q)}&count=20&offset=${offset}&country=pk`;
    return new Promise((resolve) => {
      const req = https.request(
        { hostname: 'api.search.brave.com', path, method: 'GET', headers: { Accept: 'application/json', 'X-Subscription-Token': key }, timeout: 15_000 },
        (res) => {
          let data = '';
          res.on('data', (d) => (data += d));
          res.on('end', () => {
            try {
              if ((res.statusCode ?? 0) >= 300) throw new Error(`HTTP ${res.statusCode}: ${data.slice(0, 120)}`);
              const j = JSON.parse(data) as { web?: { results?: Array<{ url?: string; title?: string }> } };
              resolve((j.web?.results ?? []).filter((r) => r.url).map((r) => ({ url: String(r.url), title: String(r.title ?? '') })));
            } catch (e) {
              this.logger.warn(`brave search "${q}" failed: ${errMsg(e)}`);
              resolve([]);
            }
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', (e) => {
        this.logger.warn(`brave search error: ${errMsg(e)}`);
        resolve([]);
      });
      req.end();
    });
  }

  private async discover(cfg: SalesConfigData): Promise<number> {
    let found = 0;
    let cursor = cfg.queryCursor ?? 0;
    const n = Math.min(cfg.queriesPerDay, cfg.queries.length);
    for (let i = 0; i < n; i++) {
      const idx = cursor % cfg.queries.length;
      const round = Math.floor(cursor / cfg.queries.length);
      const q = cfg.queries[idx];
      cursor++;
      const results = await this.braveSearch(q, Math.min(round, 9));
      for (const r of results) {
        if ((await this.addLead(r.url, q, r.title)) != null) found++;
      }
    }
    await this.saveConfig({ queryCursor: cursor, lastDiscoverDay: pktDay() });
    if (found) this.logger.log(`sales: ${found} new leads`);
    return found;
  }

  // ── 1b. discover via Common Crawl (free, no key) ────────────────────────
  // The public Common Crawl URL index lists every crawled .pk page. A host
  // with /products/, /collections/ or /product/ URLs is almost always a
  // Shopify or WooCommerce store. One index page per tick, gently (the index
  // is a shared free service and returns 502/504 under load — retried next tick).

  private httpGetText(url: string, timeoutMs: number): Promise<{ status: number; body: string }> {
    return new Promise((resolve) => {
      const req = https.get(url, { headers: { 'User-Agent': 'CodesApp-lead-finder/1.0' }, timeout: timeoutMs }, (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (d: Buffer) => {
          size += d.length;
          if (size <= 20_000_000) chunks.push(d);
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', () => resolve({ status: 0, body: '' }));
    });
  }

  private async discoverCommonCrawl(cfg: SalesConfigData, force: boolean): Promise<number> {
    const day = pktDay();
    const done = cfg.ccDay === day ? cfg.ccDone ?? 0 : 0;
    if (!force && done >= cfg.ccPagesPerDay) return 0;
    try {
      let collection = cfg.ccCollection;
      let page = cfg.ccPage ?? 0;
      let pages = cfg.ccPages ?? 0;
      // Pick up a newer monthly crawl once the current one is finished (or on first run).
      if (!collection || page >= pages) {
        const info = await this.httpGetText('https://index.commoncrawl.org/collinfo.json', 30_000);
        const latest = (JSON.parse(info.body) as Array<{ id: string }>)[0]?.id;
        if (!latest) return 0;
        if (latest !== collection) {
          const np = await this.httpGetText(`https://index.commoncrawl.org/${latest}-index?url=*.pk&output=json&showNumPages=true`, 60_000);
          const n = Number((JSON.parse(np.body) as { pages?: number }).pages) || 0;
          if (!n) return 0;
          collection = latest;
          page = 0;
          pages = n;
          await this.saveConfig({ ccCollection: collection, ccPage: 0, ccPages: n });
        } else {
          return 0; // finished this crawl; wait for the next monthly one
        }
      }
      const r = await this.httpGetText(
        `https://index.commoncrawl.org/${collection}-index?url=*.pk&output=json&fl=url&page=${page}`,
        110_000,
      );
      if (r.status !== 200) {
        this.logger.warn(`common crawl page ${page} HTTP ${r.status}; retry next tick`);
        return 0;
      }
      const stores = new Set<string>();
      for (const line of r.body.split('\n')) {
        const m = line.match(/"url":\s*"([^"]+)"/);
        if (!m || !/\/(products|collections|product)\//i.test(m[1])) continue;
        const h = hostOf(m[1]);
        if (h && !isExcludedHost(h)) stores.add(h);
      }
      let found = 0;
      for (const h of stores) if ((await this.addLead(`https://${h}`, `commoncrawl ${collection}`)) != null) found++;
      await this.saveConfig({ ccPage: page + 1, ccDay: day, ccDone: done + 1 });
      if (found) this.logger.log(`sales: common crawl page ${page}/${pages} → ${found} new stores`);
      return found;
    } catch (e) {
      this.logger.warn(`common crawl discovery failed: ${errMsg(e)}`);
      return 0;
    }
  }

  /** Add a store URL as a lead (null when excluded or already known). */
  async addLead(rawUrl: string, sourceQuery: string | null, title?: string): Promise<number | null> {
    const host = hostOf(rawUrl);
    if (!host || isExcludedHost(host)) return null;
    try {
      const row = await this.prisma.salesLead.create({
        data: {
          host,
          url: `https://${host}`,
          name: title ? title.split(/[|–—-]/)[0].trim().slice(0, 120) || null : null,
          source_query: sourceQuery?.slice(0, 190) ?? null,
        },
      });
      return row.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return null;
      throw e;
    }
  }

  // ── 2. check + score ────────────────────────────────────────────────────

  private async enrichBatch(cfg: SalesConfigData, limit: number): Promise<number> {
    const leads = await this.prisma.salesLead.findMany({ where: { stage: 'new' }, orderBy: { id: 'asc' }, take: limit });
    for (const l of leads) await this.enrich(l, cfg).catch((e) => this.logger.warn(`enrich ${l.host}: ${errMsg(e)}`));
    return leads.length;
  }

  async enrich(lead: LeadRow, cfg?: SalesConfigData): Promise<void> {
    const c = cfg ?? (await this.getConfig());
    const page = await this.og.fetchPage(lead.url);
    if (!page.ok) {
      await this.prisma.salesLead.update({
        where: { id: lead.id },
        data: { stage: 'skipped', error: `Site not reachable (${page.reason ?? 'error'})`, checked_at: new Date() },
      });
      return;
    }
    const sig = extractSignals(page.body, page.url);
    // Contact page often holds the email the homepage hides.
    if (!sig.emails.length) {
      for (const p of sig.platform === 'shopify' ? ['/pages/contact', '/pages/contact-us'] : ['/contact', '/contact-us']) {
        const cp = await this.og.fetchPage(`https://${lead.host}${p}`);
        if (cp.ok) {
          const more = extractSignals(cp.body, cp.url);
          sig.emails.push(...more.emails);
          if (!sig.whatsapp.length) sig.whatsapp.push(...more.whatsapp);
          if (sig.emails.length) break;
        }
      }
      sig.emails = [...new Set(sig.emails)].slice(0, 4);
    }
    let productCount: number | null = null;
    if (sig.platform === 'shopify') {
      productCount = 0;
      for (let p = 1; p <= 8; p++) {
        const r = await this.og.fetchPage(`https://${lead.host}/products.json?limit=250&page=${p}`);
        if (!r.ok) break;
        try {
          const n = (JSON.parse(r.body) as { products?: unknown[] }).products?.length ?? 0;
          productCount += n;
          if (n < 250) break;
        } catch {
          break;
        }
      }
    }
    const { score, reasons } = scoreLead({ ...sig, productCount });
    const name = lead.name || sig.title?.split(/[|–—-]/)[0].trim().slice(0, 120) || lead.host;
    await this.prisma.salesLead.update({
      where: { id: lead.id },
      data: {
        name,
        platform: sig.platform,
        product_count: productCount,
        emails: sig.emails,
        whatsapp: sig.whatsapp,
        instagram: sig.instagram,
        couriers: sig.couriers,
        cod: sig.cod,
        score,
        reasons,
        stage: score >= c.minScore ? 'enriched' : 'skipped',
        error: score >= c.minScore ? null : score === 0 ? reasons[0] ?? 'Not a fit' : `Low fit (${score}/5)`,
        checked_at: new Date(),
      },
    });
  }

  // ── 3. draft ────────────────────────────────────────────────────────────

  private async draftBatch(cfg: SalesConfigData, limit: number): Promise<number> {
    if (!(await this.llm.isConfigured())) return 0;
    const leads = await this.prisma.salesLead.findMany({
      where: { stage: 'enriched', score: { gte: cfg.minScore } },
      orderBy: [{ score: 'desc' }, { id: 'asc' }],
      take: limit,
    });
    let n = 0;
    for (const l of leads) {
      try {
        await this.draft(l, cfg);
        n++;
      } catch (e) {
        this.logger.warn(`draft ${l.host}: ${errMsg(e)}`);
      }
    }
    return n;
  }

  async draft(lead: LeadRow, cfg?: SalesConfigData): Promise<void> {
    const c = cfg ?? (await this.getConfig());
    const emails = arr(lead.emails).filter((e) => !e.includes('noreply'));
    const was = arr(lead.whatsapp);
    if (!emails.length && !was.length) {
      await this.prisma.salesLead.update({ where: { id: lead.id }, data: { stage: 'skipped', error: 'No email or WhatsApp' } });
      return;
    }
    const facts = [
      `Store: ${lead.name ?? lead.host} (${lead.host})`,
      `Platform: ${lead.platform ?? 'unknown'}`,
      lead.product_count != null ? `Products: ${lead.product_count >= 2000 ? '2000+' : lead.product_count}` : null,
      `Cash on delivery: ${lead.cod ? 'yes' : 'unknown'}`,
      was.length ? 'Takes orders on WhatsApp' : null,
      arr(lead.couriers).length ? `Couriers mentioned: ${arr(lead.couriers).join(', ')}` : null,
      lead.instagram ? `Instagram: @${lead.instagram}` : null,
    ].filter(Boolean).join('\n');

    const system = [
      'You write short, honest B2B cold outreach for CodesApp, a WhatsApp CRM for Pakistani online stores (Shopify + WooCommerce), made by Codentra.',
      'What CodesApp really does (only claim these): automatic WhatsApp order confirmation for COD orders with Shopify tags; one shared WhatsApp inbox for the team with AI replies; one-click courier booking and tracking for TCS, Leopards, PostEx, Trax, M&P, Rocket and RapidXpk; return (RTO) scanning and courier COD statement reconciliation; abandoned-cart WhatsApp recovery; ad ROAS reporting.',
      'Rules: never invent numbers, results, customers or prices. Mention one or two things that fit THIS store. Plain English, friendly, no hype, no emojis, no exclamation marks. The first message ends with one easy question (a 15-minute demo on their own store). Email body under 110 words, no greeting line beyond "Hi <store> team,". Do not include a signature. WhatsApp text under 60 words, may start with "Assalam o Alaikum".',
      'Answer with JSON only: {"subject":"…(max 60 chars)","email":"…","whatsapp":"…","followup1":"short email reply nudge, under 50 words","followup2":"last short email, under 40 words, says you will not write again"}',
    ].join('\n');

    const r = await this.llm.complete({
      tier: 'fast',
      task: 'sales',
      system: [{ text: system, cache: true }],
      userText: facts,
      maxTokens: 700,
      thinking: 'off',
    });
    const companyId = Number(this.config.get<string>('PUBLIC_LEADS_COMPANY_ID'));
    if (companyId) {
      void this.metering.recordUsage(companyId, null, 'sales', r.provider, 'fast', r.usage, { modelId: r.modelId }).catch(() => undefined);
    }
    const m = r.text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI returned no JSON');
    const j = JSON.parse(m[0]) as Record<string, string>;
    const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max);
    const subject = clean(j.subject, 120) || `WhatsApp orders at ${lead.name ?? lead.host}`;
    const rows: Prisma.SalesMessageCreateManyInput[] = [];
    if (emails.length && j.email) {
      rows.push({ lead_id: lead.id, channel: 'email', step: 0, to_address: emails[0], subject, body: clean(j.email, 4000) });
      if (j.followup1) rows.push({ lead_id: lead.id, channel: 'email', step: 1, to_address: emails[0], subject: `Re: ${subject}`, body: clean(j.followup1, 2000), status: 'pending' });
      if (j.followup2) rows.push({ lead_id: lead.id, channel: 'email', step: 2, to_address: emails[0], subject: `Re: ${subject}`, body: clean(j.followup2, 2000), status: 'pending' });
    }
    if (was.length && j.whatsapp) {
      rows.push({ lead_id: lead.id, channel: 'whatsapp', step: 0, to_address: was[0], body: clean(j.whatsapp, 1500) });
    }
    await this.prisma.$transaction([
      this.prisma.salesMessage.deleteMany({ where: { lead_id: lead.id, status: { in: ['draft', 'pending'] } } }),
      this.prisma.salesMessage.createMany({ data: rows }),
      this.prisma.salesLead.update({ where: { id: lead.id }, data: { stage: 'drafted', error: null } }),
    ]);
    void c;
  }

  // ── 4. approve queue ────────────────────────────────────────────────────

  async queue() {
    const rows = await this.prisma.salesMessage.findMany({
      where: { status: 'draft', step: 0 },
      include: { lead: true },
      orderBy: [{ lead: { score: 'desc' } }, { id: 'asc' }],
      take: 100,
    });
    return rows.map((m) => this.messageOut(m));
  }

  private messageOut(m: Prisma.SalesMessageGetPayload<{ include: { lead: true } }>) {
    return {
      id: m.id,
      channel: m.channel,
      step: m.step,
      to: m.to_address,
      subject: m.subject,
      body: m.body,
      status: m.status,
      sentAt: m.sent_at,
      error: m.error,
      waLink: m.channel === 'whatsapp' ? waLink(m.to_address, m.body) : null,
      lead: this.leadOut(m.lead),
    };
  }

  private leadOut(l: LeadRow) {
    return {
      id: l.id,
      host: l.host,
      url: l.url,
      name: l.name,
      platform: l.platform,
      productCount: l.product_count,
      emails: arr(l.emails),
      whatsapp: arr(l.whatsapp),
      instagram: l.instagram,
      couriers: arr(l.couriers),
      cod: l.cod,
      score: l.score,
      reasons: arr(l.reasons),
      stage: l.stage,
      error: l.error,
      notes: l.notes,
      sourceQuery: l.source_query,
      firstSentAt: l.first_sent_at,
      lastSentAt: l.last_sent_at,
      followupStep: l.followup_step,
      createdAt: l.created_at,
    };
  }

  async editMessage(id: number, input: { subject?: string; body?: string }) {
    const m = await this.prisma.salesMessage.findUnique({ where: { id } });
    if (!m || !['draft', 'pending', 'approved'].includes(m.status)) throw new NotFoundException('Message not found or already sent');
    const body = typeof input.body === 'string' ? input.body.trim().slice(0, 4000) : undefined;
    if (body === '') throw new BadRequestException('Message is empty');
    await this.prisma.salesMessage.update({
      where: { id },
      data: { ...(body ? { body } : {}), ...(typeof input.subject === 'string' ? { subject: input.subject.trim().slice(0, 120) } : {}) },
    });
    return { ok: true };
  }

  /** Approve first messages. Email → sent by the worker within the cap; WhatsApp → wa.me link. */
  async approve(ids: number[]) {
    const r = await this.prisma.salesMessage.updateMany({
      where: { id: { in: ids.slice(0, 200) }, status: 'draft' },
      data: { status: 'approved', approved_at: new Date() },
    });
    return { approved: r.count };
  }

  async skip(ids: number[]) {
    const msgs = await this.prisma.salesMessage.findMany({ where: { id: { in: ids.slice(0, 200) }, status: 'draft' }, select: { id: true, lead_id: true } });
    await this.prisma.salesMessage.updateMany({ where: { id: { in: msgs.map((m) => m.id) } }, data: { status: 'skipped' } });
    // A lead with nothing left to send is skipped entirely.
    for (const leadId of [...new Set(msgs.map((m) => m.lead_id))]) {
      const left = await this.prisma.salesMessage.count({ where: { lead_id: leadId, step: 0, status: { in: ['draft', 'approved'] } } });
      if (!left) {
        await this.prisma.salesMessage.updateMany({ where: { lead_id: leadId, status: 'pending' }, data: { status: 'skipped' } });
        await this.prisma.salesLead.update({ where: { id: leadId }, data: { stage: 'skipped', error: 'Skipped by you' } });
      }
    }
    return { skipped: msgs.length };
  }

  /** Operator tapped send on the WhatsApp link. */
  async markWhatsappSent(id: number) {
    const m = await this.prisma.salesMessage.findUnique({ where: { id }, include: { lead: true } });
    if (!m || m.channel !== 'whatsapp') throw new NotFoundException('Message not found');
    const now = new Date();
    await this.prisma.salesMessage.update({ where: { id }, data: { status: 'sent', sent_at: now } });
    await this.markContacted(m.lead, now, 'whatsapp');
    return { ok: true };
  }

  // ── 5. send ─────────────────────────────────────────────────────────────

  private async sentToday(): Promise<number> {
    return this.prisma.salesMessage.count({ where: { channel: 'email', status: 'sent', sent_at: { gte: pktDayStart() } } });
  }

  private async sendDue(cfg: SalesConfigData): Promise<number> {
    const h = pktHour();
    if (h < cfg.sendHours[0] || h >= cfg.sendHours[1]) return 0;
    if (!this.readiness().email || !this.config.get<string>('APP_URL')) return 0;
    let budget = cfg.dailyCap - (await this.sentToday());
    let sent = 0;
    // Follow-ups first (they keep a conversation alive), then new first messages.
    const contacted = await this.prisma.salesLead.findMany({
      where: { stage: 'contacted', first_sent_at: { not: null }, followup_step: { lt: cfg.followupDays.length } },
      take: 100,
    });
    for (const l of contacted) {
      if (budget <= 0) break;
      if (!followupDue(l.followup_step + 1, l.first_sent_at!, cfg.followupDays)) continue;
      const m = await this.prisma.salesMessage.findFirst({
        where: { lead_id: l.id, channel: 'email', step: l.followup_step + 1, status: 'pending' },
        include: { lead: true },
      });
      if (!m) {
        await this.prisma.salesLead.update({ where: { id: l.id }, data: { followup_step: l.followup_step + 1 } });
        continue;
      }
      if (await this.sendEmail(m, cfg)) { sent++; budget--; }
    }
    if (budget > 0) {
      const firsts = await this.prisma.salesMessage.findMany({
        where: { channel: 'email', step: 0, status: 'approved' },
        include: { lead: true },
        orderBy: { approved_at: 'asc' },
        take: budget,
      });
      for (const m of firsts) {
        if (await this.sendEmail(m, cfg)) sent++;
      }
    }
    return sent;
  }

  private async sendEmail(m: Prisma.SalesMessageGetPayload<{ include: { lead: true } }>, cfg: SalesConfigData): Promise<boolean> {
    const to = m.to_address.toLowerCase();
    if (STOP_STAGES.includes(m.lead.stage as LeadStage) || (await this.prisma.salesSuppression.findUnique({ where: { address: to } }))) {
      await this.prisma.salesMessage.update({ where: { id: m.id }, data: { status: 'skipped', error: 'Stopped (reply, unsubscribe or closed)' } });
      return false;
    }
    const appUrl = (this.config.get<string>('APP_URL') ?? '').replace(/\/$/, '');
    const unsub = `${appUrl}/api/public/sales/unsubscribe?t=${encodeURIComponent(unsubToken(this.unsubSecret(), to))}`;
    const text = `${m.body}\n\n${cfg.signature}`;
    const html =
      `<div style="font:15px/1.55 Arial,sans-serif;color:#111">${textToHtml(text)}` +
      `<p style="margin:18px 0 0;font-size:12px;color:#777">Not relevant? <a href="${unsub}" style="color:#777">Unsubscribe</a> and we won't email again.</p></div>`;
    try {
      const opts = {
        replyTo: cfg.fromEmail,
        text: `${text}\n\nUnsubscribe: ${unsub}`,
        headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      };
      const sender = this.senderFor(cfg);
      if (sender.mailer) {
        await sender.mailer.sendMail({ from: sender.from, to, subject: m.subject ?? 'CodesApp', html, ...opts });
      } else {
        await this.mail.sendOrThrow(to, m.subject ?? 'CodesApp', html, { from: sender.from, ...opts });
      }
    } catch (e) {
      await this.prisma.salesMessage.update({ where: { id: m.id }, data: { status: 'failed', error: errMsg(e) } });
      this.logger.warn(`sales email to ${to} failed: ${errMsg(e)}`);
      return false;
    }
    const now = new Date();
    await this.prisma.salesMessage.update({ where: { id: m.id }, data: { status: 'sent', sent_at: now, error: null } });
    if (m.step === 0) await this.markContacted(m.lead, now, 'email');
    else await this.prisma.salesLead.update({ where: { id: m.lead_id }, data: { followup_step: m.step, last_sent_at: now } });
    return true;
  }

  /**
   * Who the email is sent as. SMTP providers (Hostinger) only send as the
   * logged-in mailbox, so: own SALES_SMTP_USER/PASS mailbox when set →
   * Resend (any verified address) → the platform SMTP mailbox with the
   * sales address as Reply-To.
   */
  private senderFor(cfg: SalesConfigData): { from: string; mailer?: nodemailer.Transporter } {
    const user = this.config.get<string>('SALES_SMTP_USER');
    const pass = this.config.get<string>('SALES_SMTP_PASS');
    if (user && pass) {
      if (!this.salesMailer) {
        const port = Number(this.config.get<string>('SALES_SMTP_PORT') ?? this.config.get<string>('SMTP_PORT') ?? 465);
        this.salesMailer = nodemailer.createTransport({
          host: this.config.get<string>('SALES_SMTP_HOST') ?? this.config.get<string>('SMTP_HOST'),
          port,
          secure: port === 465,
          auth: { user, pass },
        });
      }
      return { from: `${cfg.fromName} <${user}>`, mailer: this.salesMailer };
    }
    if (this.config.get<string>('RESEND_API_KEY')) return { from: `${cfg.fromName} <${cfg.fromEmail}>` };
    const platform = this.config.get<string>('SMTP_FROM') ?? this.config.get<string>('SMTP_USER') ?? cfg.fromEmail;
    return { from: `${cfg.fromName} <${platform.replace(/^.*<|>.*$/g, '')}>` };
  }

  /** Which mailbox the outreach goes out from (shown on the page). */
  senderInfo(cfg: SalesConfigData) {
    const own = !!(this.config.get<string>('SALES_SMTP_USER') && this.config.get<string>('SALES_SMTP_PASS'));
    return { from: this.senderFor(cfg).from, replyTo: cfg.fromEmail, ownMailbox: own || !!this.config.get<string>('RESEND_API_KEY') };
  }

  private unsubSecret(): string {
    return this.config.get<string>('SALES_UNSUB_SECRET') || `${this.config.get<string>('JWT_SECRET')}:sales-unsub`;
  }

  private async markContacted(lead: LeadRow, at: Date, channel: 'email' | 'whatsapp') {
    const first = !lead.first_sent_at;
    await this.prisma.salesLead.update({
      where: { id: lead.id },
      data: {
        stage: STOP_STAGES.includes(lead.stage as LeadStage) ? undefined : 'contacted',
        first_sent_at: lead.first_sent_at ?? at,
        last_sent_at: at,
      },
    });
    if (first) await this.syncContact(lead, `sales: contacted (${channel})`);
  }

  /** Mirror the lead into Codentra's own CodesApp workspace (best-effort). */
  private async syncContact(lead: LeadRow, stageTag: string) {
    const companyId = Number(this.config.get<string>('PUBLIC_LEADS_COMPANY_ID'));
    if (!companyId) return;
    try {
      const phone = canonContactPhone(arr(lead.whatsapp)[0] ?? '');
      const email = arr(lead.emails)[0] ?? null;
      const fields = {
        lead_source: 'sales-agent',
        lead_site: lead.url,
        lead_platform: lead.platform ?? '',
        lead_score: String(lead.score),
        ...(lead.instagram ? { lead_instagram: `@${lead.instagram}` } : {}),
      };
      const existing = lead.contact_id
        ? await this.prisma.contact.findFirst({ where: { id: lead.contact_id, company_id: companyId } })
        : null;
      const tags = (t: unknown) => {
        const keep = arr(t).filter((x) => !x.startsWith('sales: '));
        return [...new Set([...keep, LEAD_TAG, stageTag])];
      };
      if (existing) {
        await this.prisma.contact.update({ where: { id: existing.id }, data: { tags: tags(existing.tags) } });
        return;
      }
      const created = await this.prisma.contact.create({
        data: {
          company_id: companyId,
          name: (lead.name ?? lead.host).slice(0, 190),
          phone: isValidContactPhone(phone) ? phone : '',
          email,
          tags: tags([]),
          custom_fields: fields,
        },
      });
      await this.prisma.salesLead.update({ where: { id: lead.id }, data: { contact_id: created.id } });
    } catch (e) {
      this.logger.warn(`sales contact sync ${lead.host}: ${errMsg(e)}`);
    }
  }

  // ── leads ───────────────────────────────────────────────────────────────

  async listLeads(q: { stage?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(10, Number(q.limit) || 50));
    const where: Prisma.SalesLeadWhereInput = {};
    if (q.stage && (LEAD_STAGES as readonly string[]).includes(q.stage)) where.stage = q.stage;
    const s = (q.search ?? '').trim().slice(0, 100);
    if (s) {
      const like = s;
      where.OR = [{ host: { contains: like } }, { name: { contains: like } }];
    }
    const [rows, total] = await Promise.all([
      this.prisma.salesLead.findMany({ where, orderBy: [{ updated_at: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.prisma.salesLead.count({ where }),
    ]);
    return { items: rows.map((l) => this.leadOut(l)), meta: { page, limit, total } };
  }

  async getLead(id: number) {
    const l = await this.prisma.salesLead.findUnique({ where: { id }, include: { messages: { orderBy: [{ step: 'asc' }, { id: 'asc' }] } } });
    if (!l) throw new NotFoundException('Lead not found');
    return {
      ...this.leadOut(l),
      messages: l.messages.map((m) => ({
        id: m.id, channel: m.channel, step: m.step, to: m.to_address, subject: m.subject, body: m.body,
        status: m.status, sentAt: m.sent_at, error: m.error,
        waLink: m.channel === 'whatsapp' ? waLink(m.to_address, m.body) : null,
      })),
    };
  }

  async updateLead(id: number, input: { stage?: string; notes?: string }) {
    const l = await this.prisma.salesLead.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lead not found');
    const data: Prisma.SalesLeadUpdateInput = {};
    if (input.stage) {
      if (!(LEAD_STAGES as readonly string[]).includes(input.stage)) throw new BadRequestException('Unknown stage');
      data.stage = input.stage;
      if (input.stage === 'new') { data.error = null; data.score = 0; }
    }
    if (typeof input.notes === 'string') data.notes = input.notes.slice(0, 5000);
    await this.prisma.salesLead.update({ where: { id }, data });
    if (input.stage && STOP_STAGES.includes(input.stage as LeadStage)) {
      await this.prisma.salesMessage.updateMany({ where: { lead_id: id, status: { in: ['pending', 'approved'] } }, data: { status: 'skipped', error: `Lead moved to ${input.stage}` } });
    }
    if (input.stage && l.contact_id) await this.syncContact({ ...l, stage: input.stage }, `sales: ${input.stage}`);
    return { ok: true };
  }

  /** Add one or more store URLs by hand; checked + drafted on the next run. */
  async addManual(urls: string[]) {
    let added = 0;
    for (const u of urls.slice(0, 100)) if ((await this.addLead(u, 'manual')) != null) added++;
    return { added };
  }

  async redraft(id: number) {
    const l = await this.prisma.salesLead.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lead not found');
    if (l.first_sent_at) throw new BadRequestException('Already contacted');
    await this.draft(l);
    return { ok: true };
  }

  // ── overview + summary ──────────────────────────────────────────────────

  async overview() {
    const [byStage, queue, sentToday, sentWeek, cfg] = await Promise.all([
      this.prisma.salesLead.groupBy({ by: ['stage'], _count: { _all: true } }),
      this.prisma.salesMessage.count({ where: { status: 'draft', step: 0 } }),
      this.sentToday(),
      this.prisma.salesMessage.count({ where: { status: 'sent', sent_at: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
      this.getConfig(),
    ]);
    const stages = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0])) as Record<string, number>;
    for (const r of byStage) stages[r.stage] = r._count._all;
    const waApproved = await this.prisma.salesMessage.count({ where: { channel: 'whatsapp', status: 'approved' } });
    const { queryCursor, lastDiscoverDay, lastSummaryDay, ccCollection, ccPage, ccPages, ccDay, ccDone, ...config } = cfg;
    void queryCursor; void lastSummaryDay; void ccCollection; void ccDay;
    const crawl = { page: ccPage ?? 0, pages: ccPages ?? null, today: ccDay === pktDay() ? ccDone ?? 0 : 0 };
    return { stages, queue, waToSend: waApproved, sentToday, sentWeek, config, sender: this.senderInfo(cfg), crawl, lastDiscoverDay: lastDiscoverDay ?? null, readiness: this.readiness() };
  }

  async whatsappToSend() {
    const rows = await this.prisma.salesMessage.findMany({ where: { channel: 'whatsapp', status: 'approved' }, include: { lead: true }, orderBy: { approved_at: 'asc' }, take: 100 });
    return rows.map((m) => this.messageOut(m));
  }

  private async sendSummary() {
    const to = this.config.get<string>('SUPER_ADMIN_EMAIL');
    await this.saveConfig({ lastSummaryDay: pktDay() });
    if (!to) return;
    const o = await this.overview();
    const appUrl = (this.config.get<string>('APP_URL') ?? '').replace(/\/$/, '');
    const s = o.stages;
    const html = textToHtml(
      [
        `Sales autopilot, ${pktDay()}`,
        `Waiting for your OK: ${o.queue} messages${o.waToSend ? ` · WhatsApp to tap send: ${o.waToSend}` : ''}`,
        `Emails sent today: ${o.sentToday} of ${o.config.dailyCap} · last 7 days: ${o.sentWeek}`,
        `Pipeline: contacted ${s.contacted}, replied ${s.replied}, demo ${s.demo}, signed up ${s.signed_up}, won ${s.won}`,
        `Open: ${appUrl}/super-admin/sales`,
      ].join('\n\n'),
    );
    await this.mail.send(to, `Sales autopilot: ${o.queue} to approve`, html);
  }

  // ── unsubscribe (public) ────────────────────────────────────────────────

  async unsubscribe(token: string): Promise<boolean> {
    const email = verifyUnsubToken(this.unsubSecret(), token);
    if (!email) return false;
    await this.prisma.salesSuppression.upsert({ where: { address: email }, create: { address: email, reason: 'unsubscribed' }, update: {} });
    const msgs = await this.prisma.salesMessage.findMany({ where: { to_address: email }, select: { lead_id: true } });
    const leadIds = [...new Set(msgs.map((m) => m.lead_id))];
    await this.prisma.salesMessage.updateMany({ where: { to_address: email, status: { in: ['draft', 'pending', 'approved'] } }, data: { status: 'skipped', error: 'Unsubscribed' } });
    if (leadIds.length) await this.prisma.salesLead.updateMany({ where: { id: { in: leadIds } }, data: { stage: 'unsubscribed' } });
    return true;
  }
}
