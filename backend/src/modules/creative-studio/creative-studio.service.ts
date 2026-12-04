import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, StudioAccount } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { MailService } from '../../common/services/mail.service';
import { escapeHtml } from '../../common/utils/escape-html';
import { runsBackground } from '../../common/utils/process-role';
import { ChannelAccount, ChannelAuthError, ChannelPublisher } from './channels/channel.types';
import { LinkedInPublisher } from './channels/linkedin.publisher';
import { MetaPublisher } from './channels/meta.publisher';
import { XPublisher } from './channels/x.publisher';
import { TikTokPublisher } from './channels/tiktok.publisher';
import type { CardSpec, CardTemplate } from './studio-cards';
import { StudioDataService, StudioFact } from './studio-data.service';
import { StudioImage, StudioImageService } from './studio-image.service';
import { StudioOAuthService, TokenSet } from './studio-oauth.service';
import { StudioWriterService } from './studio-writer.service';
import {
  Aspect,
  CHANNELS,
  CHANNEL_LABEL,
  CHANNEL_RULES,
  Channel,
  DEFAULT_MIX,
  ImageMode,
  KINDS,
  Kind,
  Mix,
  PKT_OFFSET_MIN,
  Slot,
  chooseImageSource,
  cleanForChannel,
  freshFacts,
  isChannel,
  isKind,
  nextSlots,
  parseHHMM,
  pickKind,
  pickSaying,
  rollupStatus,
  variantProblems,
} from './studio-math';

export const CREATIVE_PUBLISH_QUEUE = 'creative-publish';
const TICK_MS = 10 * 60_000;
const MAX_COMPOSE_PER_TICK = 2;

export interface StudioConfigData {
  /** Master switch: draft ahead for the schedule slots. Approved posts publish regardless. */
  enabled: boolean;
  slots: Slot[];
  horizonDays: number;
  mix: Mix;
  voices: Partial<Record<Channel, string>>;
  imageMode: ImageMode;
  imageModel: string;
  /** Name couriers in data posts (default: "Courier A/B/C"). */
  nameCouriers: boolean;
  digestEmail: string;
  ownerName: string;
  ownerRole: string;
  /** Share of non-story posts built around a saying (0–100). */
  sayingShare: number;
  lastDigestDay?: string;
}

const DEFAULT_CONFIG: StudioConfigData = {
  enabled: false,
  slots: [
    { id: 'weekday-morning', days: [1, 2, 3, 4, 5], time: '11:00', channels: ['linkedin_page', 'linkedin_profile', 'facebook', 'instagram', 'x'] },
    { id: 'tue-thu-evening', days: [2, 4], time: '19:30', channels: ['tiktok', 'instagram'] },
  ],
  horizonDays: 3,
  mix: DEFAULT_MIX,
  voices: {},
  imageMode: 'auto',
  imageModel: 'gpt-image-2',
  nameCouriers: false,
  digestEmail: '',
  ownerName: 'Sadiq',
  ownerRole: 'Founder, Codentra',
  sayingShare: 60,
};

export interface ComposeInput {
  kind?: string;
  topic?: string;
  notes?: string;
  sayingId?: number | null;
  /** false = do not use a saying even if some exist. */
  useSaying?: boolean;
  links?: string[];
  imageMode?: string;
  channels?: string[];
  scheduledFor?: string | null;
  instruction?: string;
}

const pktDay = (d = new Date()) => new Date(d.getTime() + PKT_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
const pktHour = (d = new Date()) => new Date(d.getTime() + PKT_OFFSET_MIN * 60_000).getUTCHours();
const asImage = (v: unknown): StudioImage | null => (v && typeof v === 'object' && 'webPath' in (v as object) ? (v as StudioImage) : null);

/**
 * Creative studio — CodesApp's own multichannel posting (super-admin only).
 * One idea → one version per channel + a native-shape image per channel.
 * Drafts never post until approved; each channel publishes on its own and a
 * retry only re-runs the channels that failed.
 */
@Injectable()
export class CreativeStudioService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CreativeStudioService.name);
  private timer?: NodeJS.Timeout;
  private ticking = false;
  private readonly publishers: Record<Channel, ChannelPublisher>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
    private readonly jobs: JobQueueService,
    private readonly mail: MailService,
    private readonly data: StudioDataService,
    private readonly images: StudioImageService,
    private readonly writer: StudioWriterService,
    private readonly oauth: StudioOAuthService,
  ) {
    const li = new LinkedInPublisher(this.oauth.linkedinVersion());
    this.publishers = {
      linkedin_page: li,
      linkedin_profile: li,
      facebook: new MetaPublisher(this.oauth.graphVersion(), 'facebook'),
      instagram: new MetaPublisher(this.oauth.graphVersion(), 'instagram'),
      x: new XPublisher(),
      tiktok: new TikTokPublisher(),
    };
  }

  onModuleInit() {
    this.jobs.registerWorker(CREATIVE_PUBLISH_QUEUE, (payload) => this.processPublish(payload as PublishJob), 2, 600);
    if (!runsBackground()) return;
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.warn(`studio tick: ${(e as Error).message}`)), TICK_MS);
    setTimeout(() => void this.tick().catch(() => undefined), 90_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── config ──────────────────────────────────────────────────────────────

  async getConfig(): Promise<StudioConfigData> {
    const row = await this.prisma.studioConfig.findUnique({ where: { id: 1 } });
    const data = (row?.data ?? {}) as Partial<StudioConfigData>;
    const cfg = { ...DEFAULT_CONFIG, ...data };
    if (!cfg.digestEmail) cfg.digestEmail = this.config.get<string>('SUPER_ADMIN_EMAIL') ?? '';
    return cfg;
  }

  private async saveConfig(patch: Partial<StudioConfigData>): Promise<StudioConfigData> {
    const next = { ...(await this.getConfig()), ...patch };
    const data = next as unknown as Prisma.InputJsonValue;
    await this.prisma.studioConfig.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
    return next;
  }

  async updateConfig(input: Partial<StudioConfigData>): Promise<StudioConfigData> {
    const p: Partial<StudioConfigData> = {};
    const int = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
    const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
    if (typeof input.enabled === 'boolean') p.enabled = input.enabled;
    if (typeof input.nameCouriers === 'boolean') p.nameCouriers = input.nameCouriers;
    if (input.horizonDays != null) p.horizonDays = int(input.horizonDays, 1, 7);
    if (input.sayingShare != null) p.sayingShare = int(input.sayingShare, 0, 100);
    if (input.imageMode && ['auto', 'card', 'ai', 'none'].includes(input.imageMode)) p.imageMode = input.imageMode;
    if (input.imageModel != null) p.imageModel = str(input.imageModel, 60) || DEFAULT_CONFIG.imageModel;
    if (input.digestEmail != null) p.digestEmail = str(input.digestEmail, 191);
    if (input.ownerName != null) p.ownerName = str(input.ownerName, 80) || DEFAULT_CONFIG.ownerName;
    if (input.ownerRole != null) p.ownerRole = str(input.ownerRole, 120);
    if (input.mix && typeof input.mix === 'object') {
      const mix = { ...DEFAULT_MIX };
      for (const k of KINDS) mix[k] = int((input.mix as Mix)[k] ?? 0, 0, 100);
      if (KINDS.some((k) => mix[k] > 0)) p.mix = mix;
    }
    if (input.voices && typeof input.voices === 'object') {
      const v: Partial<Record<Channel, string>> = {};
      for (const c of CHANNELS) {
        const s = str((input.voices as Record<string, unknown>)[c], 600);
        if (s) v[c] = s;
      }
      p.voices = v;
    }
    if (Array.isArray(input.slots)) {
      const slots: Slot[] = [];
      for (const [i, raw] of input.slots.slice(0, 20).entries()) {
        const s = raw as Partial<Slot>;
        const time = str(s.time, 5);
        if (parseHHMM(time) == null) throw new BadRequestException(`Slot ${i + 1}: time must be HH:MM`);
        const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter((d) => d >= 0 && d <= 6))] : [];
        const channels = Array.isArray(s.channels) ? [...new Set(s.channels.filter(isChannel))] : [];
        if (!days.length || !channels.length) throw new BadRequestException(`Slot ${i + 1}: pick at least one day and one channel`);
        slots.push({ id: str(s.id, 40) || `slot-${i + 1}-${time.replace(':', '')}`, days, time, channels });
      }
      p.slots = slots;
    }
    return this.saveConfig(p);
  }

  // ── accounts ────────────────────────────────────────────────────────────

  private accountOut(a: StudioAccount) {
    const soon = (d: Date | null) => !!d && d.getTime() < Date.now() + 7 * 86_400_000;
    const expired = !!a.expires_at && a.expires_at.getTime() < Date.now() && !a.refresh_token_encrypted;
    return {
      channel: a.channel,
      label: isChannel(a.channel) ? CHANNEL_LABEL[a.channel] : a.channel,
      name: a.name,
      avatarUrl: a.avatar_url,
      externalId: a.external_id,
      enabled: a.enabled,
      mode: a.mode,
      expiresAt: a.expires_at,
      refreshExpiresAt: a.refresh_expires_at,
      needsReconnect: expired || !!a.last_error?.includes('reconnect'),
      expiresSoon: a.refresh_token_encrypted ? soon(a.refresh_expires_at) : soon(a.expires_at),
      lastError: a.last_error,
      connectedAt: a.created_at,
    };
  }

  async listAccounts() {
    const rows = await this.prisma.studioAccount.findMany({ orderBy: { id: 'asc' } });
    return { accounts: rows.map((a) => this.accountOut(a)), available: this.oauth.available() };
  }

  async connect(pickId: string, picks: Array<{ channel: string; externalId: string }>, userId: number) {
    const pick = await this.oauth.takePick(pickId, userId);
    if (!picks.length) throw new BadRequestException('Pick at least one account');
    const saved: string[] = [];
    for (const sel of picks) {
      const opt = pick.options.find((o) => o.channel === sel.channel && o.externalId === sel.externalId);
      if (!opt) continue;
      const token = opt.token ?? pick.tokens.accessToken;
      const data = {
        external_id: opt.externalId,
        name: opt.name.slice(0, 191),
        avatar_url: opt.avatarUrl?.slice(0, 500) ?? null,
        access_token_encrypted: this.encryption.encrypt(token),
        refresh_token_encrypted: pick.tokens.refreshToken ? this.encryption.encrypt(pick.tokens.refreshToken) : null,
        expires_at: opt.token ? null : pick.tokens.expiresAt,
        refresh_expires_at: pick.tokens.refreshExpiresAt,
        scopes: pick.tokens.scopes?.slice(0, 500) ?? null,
        enabled: true,
        last_error: null,
        warned_at: null,
      };
      await this.prisma.studioAccount.upsert({
        where: { channel: opt.channel },
        create: { channel: opt.channel, ...data, mode: opt.channel === 'tiktok' ? 'inbox' : null },
        update: data,
      });
      saved.push(opt.channel);
    }
    if (!saved.length) throw new BadRequestException('Those accounts are not in this sign-in. Start again.');
    return { connected: saved };
  }

  async updateAccount(channel: string, input: { enabled?: boolean; mode?: string }) {
    if (!isChannel(channel)) throw new BadRequestException('Unknown channel');
    const data: Prisma.StudioAccountUpdateInput = {};
    if (typeof input.enabled === 'boolean') data.enabled = input.enabled;
    if (channel === 'tiktok' && (input.mode === 'inbox' || input.mode === 'direct')) data.mode = input.mode;
    const a = await this.prisma.studioAccount.update({ where: { channel }, data }).catch(() => null);
    if (!a) throw new NotFoundException('Not connected');
    return this.accountOut(a);
  }

  async disconnect(channel: string) {
    if (!isChannel(channel)) throw new BadRequestException('Unknown channel');
    await this.prisma.studioAccount.deleteMany({ where: { channel } });
    return { ok: true };
  }

  /** Decrypted account, refreshed when it expires within 10 minutes. */
  private async liveAccount(channel: Channel): Promise<ChannelAccount> {
    let a = await this.prisma.studioAccount.findUnique({ where: { channel } });
    if (!a) throw new Error(`${CHANNEL_LABEL[channel]} is not connected`);
    if (!a.enabled) throw new Error(`${CHANNEL_LABEL[channel]} is switched off`);
    if (a.expires_at && a.expires_at.getTime() < Date.now() + 10 * 60_000) {
      a = await this.refreshAccount(a);
    }
    return { channel, externalId: a.external_id, accessToken: this.encryption.decrypt(a.access_token_encrypted), mode: a.mode };
  }

  private async refreshAccount(a: StudioAccount): Promise<StudioAccount> {
    if (!a.refresh_token_encrypted || !isChannel(a.channel)) {
      if (a.expires_at && a.expires_at.getTime() < Date.now()) {
        throw new ChannelAuthError(`${a.name ?? a.channel}: sign-in expired (reconnect)`);
      }
      return a;
    }
    let t: TokenSet | null;
    try {
      t = await this.oauth.refresh(a.channel, this.encryption.decrypt(a.refresh_token_encrypted));
    } catch (e) {
      const msg = `Could not renew sign-in — reconnect (${(e as Error).message})`.slice(0, 500);
      await this.prisma.studioAccount.update({ where: { id: a.id }, data: { last_error: msg } });
      throw new ChannelAuthError(msg);
    }
    if (!t) return a;
    return this.prisma.studioAccount.update({
      where: { id: a.id },
      data: {
        access_token_encrypted: this.encryption.encrypt(t.accessToken),
        refresh_token_encrypted: t.refreshToken ? this.encryption.encrypt(t.refreshToken) : a.refresh_token_encrypted,
        expires_at: t.expiresAt,
        refresh_expires_at: t.refreshExpiresAt ?? a.refresh_expires_at,
        last_error: null,
      },
    });
  }

  // ── sayings + topics ────────────────────────────────────────────────────

  async listSayings() {
    return this.prisma.studioSaying.findMany({ where: { archived: false }, orderBy: [{ id: 'desc' }], take: 500 });
  }

  async addSayings(text: string) {
    const lines = String(text ?? '')
      .split(/\n\s*\n|\r?\n/)
      .map((s) => s.trim().replace(/^[-•*]\s*/, ''))
      .filter((s) => s.length >= 8)
      .slice(0, 200);
    if (!lines.length) throw new BadRequestException('Write at least one saying (one per line)');
    await this.prisma.studioSaying.createMany({ data: lines.map((t) => ({ text: t.slice(0, 2000) })) });
    return { added: lines.length };
  }

  async updateSaying(id: number, input: { text?: string; archived?: boolean }) {
    const data: Prisma.StudioSayingUpdateInput = {};
    if (input.text != null) {
      const t = String(input.text).trim();
      if (t.length < 3) throw new BadRequestException('Too short');
      data.text = t.slice(0, 2000);
    }
    if (typeof input.archived === 'boolean') data.archived = input.archived;
    return this.prisma.studioSaying.update({ where: { id }, data });
  }

  async deleteSaying(id: number) {
    await this.prisma.studioSaying.update({ where: { id }, data: { archived: true } });
    return { ok: true };
  }

  async listTopics() {
    return this.prisma.studioTopic.findMany({ where: { archived: false }, orderBy: [{ used_at: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }], take: 500 });
  }

  async addTopics(input: { topic?: string; notes?: string; kind?: string; csv?: string }) {
    const rows: Prisma.StudioTopicCreateManyInput[] = [];
    if (input.csv) {
      for (const line of String(input.csv).split(/\r?\n/).slice(0, 1000)) {
        const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()) ?? [];
        const topic = cells[0];
        if (!topic || /^topic$/i.test(topic) || topic.length < 4) continue;
        rows.push({ topic: topic.slice(0, 500), notes: cells[1]?.slice(0, 2000) || null, kind: isKind(cells[2]) ? cells[2] : null });
      }
    } else if (input.topic) {
      const t = String(input.topic).trim();
      if (t.length < 4) throw new BadRequestException('Topic too short');
      rows.push({ topic: t.slice(0, 500), notes: input.notes?.trim().slice(0, 2000) || null, kind: isKind(input.kind) ? input.kind : null });
    }
    if (!rows.length) throw new BadRequestException('Nothing to add');
    await this.prisma.studioTopic.createMany({ data: rows });
    return { added: rows.length };
  }

  async deleteTopic(id: number) {
    await this.prisma.studioTopic.update({ where: { id }, data: { archived: true } });
    return { ok: true };
  }

  // ── facts ───────────────────────────────────────────────────────────────

  async facts() {
    const cfg = await this.getConfig();
    return this.data.facts(cfg.nameCouriers);
  }

  // ── compose ─────────────────────────────────────────────────────────────

  private async connectedChannels(): Promise<Channel[]> {
    const rows = await this.prisma.studioAccount.findMany({ where: { enabled: true }, select: { channel: true } });
    return rows.map((r) => r.channel).filter(isChannel);
  }

  /** Images for every shape the channels need. */
  private async makeImages(
    kind: Kind,
    mode: ImageMode,
    card: CardSpec,
    brief: string,
    channels: Channel[],
    model: string,
  ): Promise<{ byAspect: Partial<Record<Aspect, StudioImage>>; costMicros: number; note: string | null }> {
    const aspects = [...new Set(channels.map((c) => CHANNEL_RULES[c].aspect))];
    const source = chooseImageSource(kind, mode, this.images.aiAvailable());
    const byAspect: Partial<Record<Aspect, StudioImage>> = {};
    if (!source || !aspects.length) return { byAspect, costMicros: 0, note: null };
    let note: string | null = null;
    let costMicros = 0;
    if (source === 'ai') {
      try {
        const r = await this.images.ai(brief, aspects, model);
        for (const img of r.images) byAspect[img.aspect] = img;
        costMicros = r.costMicros;
      } catch (e) {
        note = `AI image failed (${(e as Error).message.slice(0, 160)}) — used a branded card instead`;
        this.logger.warn(`studio ai image: ${(e as Error).message}`);
      }
    }
    for (const a of aspects) {
      if (!byAspect[a]) byAspect[a] = await this.images.card(card, a);
    }
    return { byAspect, costMicros, note };
  }

  async compose(input: ComposeInput, createdBy: 'auto' | 'manual' = 'manual') {
    const cfg = await this.getConfig();
    const recent = await this.prisma.studioPost.findMany({
      where: { status: { notIn: ['rejected', 'cancelled'] } },
      orderBy: { id: 'desc' },
      take: 12,
      select: { kind: true, hook: true, saying_id: true, facts: true },
    });
    const kind: Kind = isKind(input.kind) ? input.kind : pickKind(cfg.mix, recent.map((r) => r.kind).filter(isKind), Math.random());
    let channels = (input.channels ?? []).filter(isChannel);
    if (!channels.length) {
      const live = await this.connectedChannels();
      channels = live.length ? live : ['linkedin_page', 'linkedin_profile'];
    }
    channels = [...new Set(channels)];

    // Saying: chosen, or automatic (always for stories, sayingShare % otherwise).
    let saying: { id: number; text: string } | null = null;
    if (input.sayingId) {
      saying = await this.prisma.studioSaying.findFirst({ where: { id: input.sayingId, archived: false }, select: { id: true, text: true } });
    } else if (input.useSaying !== false && (kind === 'story' || Math.random() * 100 < cfg.sayingShare)) {
      const all = await this.prisma.studioSaying.findMany({ where: { archived: false }, select: { id: true, text: true, used_count: true, last_used_at: true } });
      const s = pickSaying(all, recent.map((r) => r.saying_id).filter((x): x is number => !!x).slice(0, 4));
      saying = s ? { id: s.id, text: s.text } : null;
    }

    // Topic: given, or the next unused one (market / story).
    let topic = input.topic?.trim().slice(0, 500) || null;
    let notes = input.notes?.trim().slice(0, 2000) || null;
    let topicId: number | null = null;
    if (!topic && (kind === 'market' || kind === 'story')) {
      const t = await this.prisma.studioTopic.findFirst({
        where: { archived: false, used_at: null, OR: [{ kind: null }, { kind }] },
        orderBy: { id: 'asc' },
      });
      if (t) {
        topic = t.topic;
        notes = notes ?? t.notes;
        topicId = t.id;
      }
    }

    const factSet = await this.data.facts(cfg.nameCouriers).catch(() => ({ window: '', facts: [] as StudioFact[] }));
    // Leave out numbers (and themes) the last posts already told — two posts in a row
    // must not both be about e.g. the 3 pm messaging peak.
    const recentFactKeys = recent.map((r) => (((r.facts ?? {}) as { used?: StudioFact[] }).used ?? []).map((f) => f.key));
    const offered = freshFacts(factSet.facts, recentFactKeys);
    const facts = kind === 'story' ? offered.slice(0, 6) : offered.slice(0, 30);
    const links = (input.links ?? []).map((l) => String(l).trim()).filter((l) => /^https?:\/\//i.test(l)).slice(0, 3);

    const w = await this.writer.write({
      kind,
      topic,
      notes,
      saying,
      facts,
      links,
      channels,
      recentHooks: recent.map((r) => r.hook).filter((h): h is string => !!h).slice(0, 10),
      voices: cfg.voices,
      ownerName: cfg.ownerName,
      ownerRole: cfg.ownerRole,
      extraInstructions: input.instruction ?? null,
    });
    const imageMode: ImageMode = (['auto', 'card', 'ai', 'none'] as const).includes(input.imageMode as ImageMode) ? (input.imageMode as ImageMode) : cfg.imageMode;
    const img = await this.makeImages(kind, imageMode, w.card, w.imageBrief, channels, cfg.imageModel);
    const usedFacts = facts.filter((f) => w.factKeys.includes(f.key));
    const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : null;
    if (scheduledFor && Number.isNaN(scheduledFor.getTime())) throw new BadRequestException('Bad schedule time');

    const post = await this.prisma.$transaction(async (tx) => {
      const p = await tx.studioPost.create({
        data: {
          kind,
          topic,
          hook: w.hook.slice(0, 300),
          saying_id: saying?.id ?? null,
          topic_id: topicId,
          facts: { used: usedFacts, card: w.card, imageBrief: w.imageBrief, notes } as unknown as Prisma.InputJsonValue,
          links: links as unknown as Prisma.InputJsonValue,
          image_mode: imageMode,
          scheduled_for: scheduledFor,
          cost_micros: w.costMicros + img.costMicros,
          created_by: createdBy,
          error: img.note,
        },
      });
      await tx.studioVariant.createMany({
        data: channels.map((c) => ({
          post_id: p.id,
          channel: c,
          text: w.variants[c]?.text ?? '',
          title: w.variants[c]?.title ?? null,
          image: (img.byAspect[CHANNEL_RULES[c].aspect] ?? null) as unknown as Prisma.InputJsonValue,
          enabled: !!w.variants[c]?.text,
        })),
      });
      if (saying) await tx.studioSaying.update({ where: { id: saying.id }, data: { used_count: { increment: 1 }, last_used_at: new Date() } });
      if (topicId) await tx.studioTopic.update({ where: { id: topicId }, data: { used_at: new Date() } });
      return p;
    });
    return this.getPost(post.id);
  }

  // ── read ────────────────────────────────────────────────────────────────

  private postOut(p: Prisma.StudioPostGetPayload<{ include: { variants: true } }>) {
    const meta = (p.facts ?? {}) as { used?: StudioFact[]; card?: CardSpec; imageBrief?: string; notes?: string };
    return {
      id: p.id,
      kind: p.kind,
      topic: p.topic,
      hook: p.hook,
      sayingId: p.saying_id,
      facts: meta.used ?? [],
      card: meta.card ?? null,
      imageBrief: meta.imageBrief ?? null,
      notes: meta.notes ?? null,
      links: (p.links ?? []) as string[],
      imageMode: p.image_mode,
      status: p.status,
      scheduledFor: p.scheduled_for,
      approvedAt: p.approved_at,
      publishedAt: p.published_at,
      costMicros: p.cost_micros,
      createdBy: p.created_by,
      error: p.error,
      createdAt: p.created_at,
      variants: [...p.variants]
        .sort((a, b) => CHANNELS.indexOf(a.channel as Channel) - CHANNELS.indexOf(b.channel as Channel))
        .map((v) => {
          const ch = v.channel as Channel;
          const image = asImage(v.image);
          return {
            id: v.id,
            channel: v.channel,
            label: isChannel(ch) ? CHANNEL_LABEL[ch] : v.channel,
            text: v.text,
            title: v.title,
            image,
            enabled: v.enabled,
            status: v.status,
            externalId: v.external_id,
            permalink: v.permalink,
            error: v.error,
            publishedAt: v.published_at,
            stats: v.stats,
            problems: isChannel(ch) ? variantProblems(ch, v.text, !!image) : [],
            maxChars: isChannel(ch) ? CHANNEL_RULES[ch].maxChars : 0,
          };
        }),
    };
  }

  async getPost(id: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
    if (!p) throw new NotFoundException('Post not found');
    return this.postOut(p);
  }

  async listPosts(status?: string, page = 1) {
    const groups: Record<string, string[]> = {
      queue: ['draft', 'approved', 'publishing'],
      published: ['published', 'partial', 'failed'],
      closed: ['rejected', 'expired', 'cancelled'],
    };
    const where: Prisma.StudioPostWhereInput = status && groups[status] ? { status: { in: groups[status] } } : status ? { status } : {};
    const take = 20;
    const skip = (Math.max(1, page) - 1) * take;
    const orderBy: Prisma.StudioPostOrderByWithRelationInput[] =
      status === 'queue' ? [{ scheduled_for: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }] : [{ id: 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.studioPost.findMany({ where, include: { variants: true }, orderBy, take, skip }),
      this.prisma.studioPost.count({ where }),
    ]);
    return { rows: rows.map((p) => this.postOut(p)), total, page: Math.max(1, page), limit: take };
  }

  async overview() {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - PKT_OFFSET_MIN * 60_000);
    const [cfg, accounts, drafts, approved, publishedMonth, failed, statsRows, costRow] = await Promise.all([
      this.getConfig(),
      this.listAccounts(),
      this.prisma.studioPost.count({ where: { status: 'draft' } }),
      this.prisma.studioPost.count({ where: { status: { in: ['approved', 'publishing'] } } }),
      this.prisma.studioPost.count({ where: { status: { in: ['published', 'partial'] }, published_at: { gte: monthStart } } }),
      this.prisma.studioVariant.count({ where: { status: 'failed', updated_at: { gte: new Date(now.getTime() - 14 * 86_400_000) } } }),
      this.prisma.studioVariant.findMany({
        where: { status: 'published', published_at: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
        select: { stats: true },
      }),
      this.prisma.studioPost.aggregate({ _sum: { cost_micros: true }, where: { created_at: { gte: monthStart } } }),
    ]);
    let reactions = 0;
    let comments = 0;
    for (const r of statsRows) {
      const s = (r.stats ?? {}) as Record<string, number>;
      reactions += Number(s.reactions ?? 0);
      comments += Number(s.comments ?? 0);
    }
    return {
      enabled: cfg.enabled,
      accounts: accounts.accounts,
      available: accounts.available,
      counts: { drafts, approved, publishedMonth, failed },
      engagement30d: { posts: statsRows.length, reactions, comments },
      costMonthMicros: costRow._sum.cost_micros ?? 0,
      nextSlots: nextSlots(cfg.slots, now, cfg.horizonDays).slice(0, 8),
      aiImages: this.images.aiAvailable(),
    };
  }

  // ── edit ────────────────────────────────────────────────────────────────

  private editable(status: string) {
    if (!['draft', 'approved'].includes(status)) throw new BadRequestException('This post can no longer be edited');
  }

  async updatePost(id: number, input: { scheduledFor?: string | null }) {
    const p = await this.prisma.studioPost.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Post not found');
    this.editable(p.status);
    if (input.scheduledFor === undefined) return this.getPost(id);
    const at = input.scheduledFor ? new Date(input.scheduledFor) : null;
    if (at && Number.isNaN(at.getTime())) throw new BadRequestException('Bad schedule time');
    await this.prisma.studioPost.update({ where: { id }, data: { scheduled_for: at, version: { increment: 1 } } });
    if (p.status === 'approved') await this.enqueuePost(id);
    return this.getPost(id);
  }

  async updateVariant(id: number, input: { text?: string; title?: string | null; enabled?: boolean }) {
    const v = await this.prisma.studioVariant.findUnique({ where: { id }, include: { post: true } });
    if (!v) throw new NotFoundException('Not found');
    this.editable(v.post.status);
    if (v.status !== 'pending' && v.status !== 'failed') throw new BadRequestException('This channel already posted');
    const data: Prisma.StudioVariantUpdateInput = {};
    if (input.text != null) {
      const t = String(input.text).replace(/\r\n/g, '\n').trim();
      if (!t) throw new BadRequestException('Text is empty');
      data.text = t.slice(0, 6000);
    }
    if (input.title !== undefined) data.title = input.title ? String(input.title).slice(0, 90) : null;
    if (typeof input.enabled === 'boolean') data.enabled = input.enabled;
    await this.prisma.studioVariant.update({ where: { id }, data });
    return this.getPost(v.post_id);
  }

  async rewriteVariant(id: number, instruction: string) {
    const v = await this.prisma.studioVariant.findUnique({ where: { id }, include: { post: true } });
    if (!v || !isChannel(v.channel)) throw new NotFoundException('Not found');
    this.editable(v.post.status);
    const cfg = await this.getConfig();
    const facts = ((v.post.facts ?? {}) as { used?: StudioFact[] }).used ?? [];
    const r = await this.writer.rewriteOne(v.channel, v.text, String(instruction ?? '').slice(0, 500), facts, cfg.voices[v.channel]);
    if (!r.text) throw new BadRequestException('The AI returned nothing');
    await this.prisma.$transaction([
      this.prisma.studioVariant.update({ where: { id }, data: { text: r.text } }),
      this.prisma.studioPost.update({ where: { id: v.post_id }, data: { cost_micros: { increment: r.costMicros } } }),
    ]);
    return this.getPost(v.post_id);
  }

  /** Re-write the whole idea (new text for every channel; images kept unless asked). */
  async rewritePost(id: number, input: { instruction?: string; images?: boolean }) {
    const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
    if (!p) throw new NotFoundException('Post not found');
    this.editable(p.status);
    const cfg = await this.getConfig();
    const meta = (p.facts ?? {}) as { used?: StudioFact[]; notes?: string };
    const saying = p.saying_id ? await this.prisma.studioSaying.findUnique({ where: { id: p.saying_id }, select: { id: true, text: true } }) : null;
    const channels = p.variants.map((v) => v.channel).filter(isChannel);
    const facts = (await this.data.facts(cfg.nameCouriers).catch(() => ({ facts: [] as StudioFact[] }))).facts.slice(0, 30);
    const w = await this.writer.write({
      kind: isKind(p.kind) ? p.kind : 'market',
      topic: p.topic,
      notes: meta.notes ?? null,
      saying,
      facts: facts.length ? facts : meta.used ?? [],
      links: ((p.links ?? []) as string[]).slice(0, 3),
      channels,
      recentHooks: p.hook ? [p.hook] : [],
      voices: cfg.voices,
      ownerName: cfg.ownerName,
      ownerRole: cfg.ownerRole,
      extraInstructions: input.instruction ?? 'Take a different angle from the previous version.',
    });
    let img: Awaited<ReturnType<CreativeStudioService['makeImages']>> | null = null;
    if (input.images) img = await this.makeImages(isKind(p.kind) ? p.kind : 'market', p.image_mode as ImageMode, w.card, w.imageBrief, channels, cfg.imageModel);
    await this.prisma.$transaction(async (tx) => {
      await tx.studioPost.update({
        where: { id },
        data: {
          hook: w.hook.slice(0, 300),
          facts: { used: facts.filter((f) => w.factKeys.includes(f.key)), card: w.card, imageBrief: w.imageBrief, notes: meta.notes ?? null } as unknown as Prisma.InputJsonValue,
          cost_micros: { increment: w.costMicros + (img?.costMicros ?? 0) },
          error: img?.note ?? null,
          version: { increment: 1 },
        },
      });
      for (const v of p.variants) {
        if (!isChannel(v.channel) || v.status === 'published') continue;
        const nv = w.variants[v.channel];
        const data: Prisma.StudioVariantUpdateInput = {};
        if (nv?.text) {
          data.text = nv.text;
          data.title = nv.title;
        }
        if (img) data.image = (img.byAspect[CHANNEL_RULES[v.channel].aspect] ?? null) as unknown as Prisma.InputJsonValue;
        await tx.studioVariant.update({ where: { id: v.id }, data });
      }
    });
    if (p.status === 'approved') await this.enqueuePost(id);
    return this.getPost(id);
  }

  /** New image for every channel of a post: card (optionally another template) or AI. */
  async regenerateImage(id: number, input: { source?: string; template?: string; brief?: string }) {
    const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
    if (!p) throw new NotFoundException('Post not found');
    this.editable(p.status);
    const cfg = await this.getConfig();
    const meta = (p.facts ?? {}) as { used?: StudioFact[]; card?: CardSpec; imageBrief?: string; notes?: string };
    let card: CardSpec = meta.card ?? { template: 'quote', headline: '', quote: p.hook ?? 'CodesApp', author: cfg.ownerName, authorRole: cfg.ownerRole };
    const tmpl = input.template as CardTemplate | undefined;
    if (tmpl && tmpl !== card.template) {
      if (tmpl === 'mockup') card = { template: 'mockup', headline: card.headline || 'CodesApp', sub: card.sub, mockup: card.mockup ?? 'inbox' };
      else if (tmpl === 'quote') {
        const saying = p.saying_id ? await this.prisma.studioSaying.findUnique({ where: { id: p.saying_id } }) : null;
        card = { template: 'quote', headline: '', quote: (saying?.text ?? p.hook ?? '').slice(0, 260), author: cfg.ownerName, authorRole: cfg.ownerRole };
      } else if (tmpl === 'stat' && meta.used?.length) {
        const f = meta.used[0];
        card = { template: 'stat', headline: f.label, sub: f.text, big: f.unit === '%' ? `${Math.round(f.value)}%` : Math.round(f.value).toLocaleString('en-US'), source: card.source };
      }
    } else if (card.template === 'mockup') {
      const screens = ['inbox', 'orders', 'dashboard'] as const;
      card = { ...card, mockup: screens[(screens.indexOf(card.mockup ?? 'inbox') + 1) % screens.length] };
    }
    const source: ImageMode = input.source === 'ai' ? 'ai' : 'card';
    const brief = input.brief?.trim().slice(0, 600) || meta.imageBrief || p.topic || 'Online shopping in Pakistan';
    const channels = p.variants.filter((v) => v.status !== 'published').map((v) => v.channel).filter(isChannel);
    const img = await this.makeImages(source === 'ai' ? 'market' : 'data', source, card, brief, channels, cfg.imageModel);
    if (source === 'ai' && img.note) throw new BadRequestException(img.note);
    await this.prisma.$transaction(async (tx) => {
      await tx.studioPost.update({
        where: { id },
        data: {
          facts: { ...meta, card, imageBrief: brief } as unknown as Prisma.InputJsonValue,
          cost_micros: { increment: img.costMicros },
          error: null,
        },
      });
      for (const v of p.variants) {
        if (!isChannel(v.channel) || v.status === 'published') continue;
        await tx.studioVariant.update({ where: { id: v.id }, data: { image: (img.byAspect[CHANNEL_RULES[v.channel].aspect] ?? null) as unknown as Prisma.InputJsonValue } });
      }
    });
    return this.getPost(id);
  }

  /** Own picture → fitted to each channel's shape (all channels, or one). */
  async uploadImage(postId: number, buffer: Buffer, variantId?: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id: postId }, include: { variants: true } });
    if (!p) throw new NotFoundException('Post not found');
    this.editable(p.status);
    const targets = p.variants.filter((v) => v.status !== 'published' && isChannel(v.channel) && (!variantId || v.id === variantId));
    if (!targets.length) throw new BadRequestException('No channel to update');
    const byAspect: Partial<Record<Aspect, StudioImage>> = {};
    for (const v of targets) {
      const a = CHANNEL_RULES[v.channel as Channel].aspect;
      if (!byAspect[a]) byAspect[a] = await this.images.fitUpload(buffer, a);
      await this.prisma.studioVariant.update({ where: { id: v.id }, data: { image: byAspect[a] as unknown as Prisma.InputJsonValue } });
    }
    return this.getPost(postId);
  }

  async removeImage(variantId: number) {
    const v = await this.prisma.studioVariant.findUnique({ where: { id: variantId }, include: { post: true } });
    if (!v) throw new NotFoundException('Not found');
    this.editable(v.post.status);
    await this.prisma.studioVariant.update({ where: { id: variantId }, data: { image: Prisma.DbNull } });
    return this.getPost(v.post_id);
  }

  // ── approve / publish ───────────────────────────────────────────────────

  async approve(ids: number[], postNow = false) {
    let n = 0;
    const problems: Array<{ id: number; error: string }> = [];
    for (const id of ids.slice(0, 50)) {
      const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
      if (!p || !['draft', 'approved', 'failed', 'partial'].includes(p.status)) continue;
      const on = p.variants.filter((v) => v.enabled && v.status !== 'published');
      if (!on.length) {
        problems.push({ id, error: 'No channel is ticked' });
        continue;
      }
      const bad = on.flatMap((v) => (isChannel(v.channel) ? variantProblems(v.channel, v.text, !!asImage(v.image)).map((e) => `${CHANNEL_LABEL[v.channel as Channel]}: ${e}`) : []));
      if (bad.length) {
        problems.push({ id, error: bad.join(' · ') });
        continue;
      }
      const scheduledFor = postNow || !p.scheduled_for || p.scheduled_for.getTime() < Date.now() ? new Date() : p.scheduled_for;
      await this.prisma.studioPost.update({
        where: { id },
        data: { status: 'approved', approved_at: new Date(), scheduled_for: scheduledFor, version: { increment: 1 }, error: null },
      });
      await this.enqueuePost(id);
      n += 1;
    }
    return { approved: n, problems };
  }

  /** One job per channel still to post; the job no-ops if the post changed since. */
  private async enqueuePost(id: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
    if (!p || p.status !== 'approved') return;
    const at = p.scheduled_for ?? new Date();
    const delayMs = Math.max(0, at.getTime() - Date.now());
    for (const v of p.variants) {
      if (!v.enabled || v.status === 'published' || v.status === 'publishing') continue;
      await this.jobs.enqueue(
        CREATIVE_PUBLISH_QUEUE,
        { variantId: v.id, postId: p.id, version: p.version } satisfies PublishJob,
        { delayMs, maxAttempts: 1, dedupKey: `creative:${v.id}:${p.version}`, serialKey: `creative:${v.channel}` },
      );
    }
  }

  async reject(id: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Post not found');
    if (!['draft', 'approved'].includes(p.status)) throw new BadRequestException('Too late to reject this post');
    await this.prisma.studioPost.update({ where: { id }, data: { status: p.status === 'draft' ? 'rejected' : 'cancelled', version: { increment: 1 } } });
    return { ok: true };
  }

  /** Back to draft (approved but not yet posted). */
  async unapprove(id: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id } });
    if (!p || p.status !== 'approved') throw new BadRequestException('Only an approved post that has not posted yet');
    await this.prisma.studioPost.update({ where: { id }, data: { status: 'draft', approved_at: null, version: { increment: 1 } } });
    return this.getPost(id);
  }

  /** Re-run only the channels that failed. */
  async retry(id: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id }, include: { variants: true } });
    if (!p) throw new NotFoundException('Post not found');
    const failed = p.variants.filter((v) => v.enabled && v.status === 'failed');
    if (!failed.length) throw new BadRequestException('Nothing failed');
    await this.prisma.$transaction([
      this.prisma.studioVariant.updateMany({ where: { id: { in: failed.map((v) => v.id) } }, data: { status: 'pending', error: null } }),
      this.prisma.studioPost.update({ where: { id }, data: { status: 'approved', scheduled_for: new Date(), version: { increment: 1 }, error: null } }),
    ]);
    await this.enqueuePost(id);
    return this.getPost(id);
  }

  private publicUrl(webPath: string): string {
    const origin = (this.config.get<string>('APP_URL') || 'https://apps.codentra.pk').replace(/\/+$/, '');
    return `${origin}${webPath}`;
  }

  private async processPublish(job: PublishJob): Promise<void> {
    const v = await this.prisma.studioVariant.findUnique({ where: { id: job.variantId }, include: { post: true } });
    if (!v || !isChannel(v.channel)) return;
    const post = v.post;
    if (post.version !== job.version || !['approved', 'publishing'].includes(post.status)) return;
    if (!v.enabled || v.status === 'published' || v.status === 'publishing') return;
    if (post.scheduled_for && post.scheduled_for.getTime() > Date.now() + 60_000) return; // moved later — a newer job exists
    const claimed = await this.prisma.studioVariant.updateMany({ where: { id: v.id, status: { in: ['pending', 'failed'] } }, data: { status: 'publishing', error: null } });
    if (!claimed.count) return;
    await this.prisma.studioPost.update({ where: { id: post.id }, data: { status: 'publishing' } });

    const channel = v.channel;
    try {
      const acc = await this.liveAccount(channel);
      const image = asImage(v.image);
      const text = cleanForChannel(channel, v.text);
      const res = await this.publishers[channel].publish(acc, {
        text,
        title: v.title,
        imageUrl: image ? this.publicUrl(image.webPath) : null,
        imageBytes: image ? () => this.images.readWebPath(image.webPath) : null,
        imageAlt: post.hook ?? post.topic ?? 'CodesApp',
      });
      await this.prisma.studioVariant.update({
        where: { id: v.id },
        data: {
          status: 'published',
          external_id: res.externalId.slice(0, 191),
          permalink: res.permalink?.slice(0, 500) ?? null,
          error: res.note?.slice(0, 500) ?? null,
          published_at: new Date(),
        },
      });
      await this.prisma.studioAccount.updateMany({ where: { channel }, data: { last_error: null } });
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      this.logger.warn(`studio publish ${channel} post=${post.id}: ${msg}`);
      await this.prisma.studioVariant.update({ where: { id: v.id }, data: { status: 'failed', error: msg } });
      if (e instanceof ChannelAuthError) await this.prisma.studioAccount.updateMany({ where: { channel }, data: { last_error: msg } });
    }
    await this.rollup(post.id);
  }

  private async rollup(postId: number) {
    const p = await this.prisma.studioPost.findUnique({ where: { id: postId }, include: { variants: true } });
    if (!p) return;
    const status = rollupStatus(p.variants);
    if (status === 'publishing') return;
    const firstOk = p.variants.filter((v) => v.published_at).map((v) => v.published_at!.getTime());
    await this.prisma.studioPost.update({
      where: { id: postId },
      data: { status, published_at: firstOk.length ? new Date(Math.min(...firstOk)) : null },
    });
    if (status !== 'published') {
      const cfg = await this.getConfig();
      const failed = p.variants.filter((v) => v.status === 'failed');
      if (cfg.digestEmail && failed.length) {
        const rows = failed.map((v) => `<li><b>${escapeHtml(CHANNEL_LABEL[v.channel as Channel] ?? v.channel)}</b>: ${escapeHtml(v.error ?? '')}</li>`).join('');
        void this.mail
          .send(cfg.digestEmail, `Creative studio: ${failed.length} channel(s) did not post`, `<p>Post #${p.id} “${escapeHtml(p.hook ?? '')}”.</p><ul>${rows}</ul><p>Open Super-admin → Creative studio → Published and press Retry.</p>`)
          .catch(() => undefined);
      }
    }
  }

  // ── worker tick ─────────────────────────────────────────────────────────

  async tick(force = false): Promise<{ composed: number; expired: number; refreshed: number; stats: number }> {
    const out = { composed: 0, expired: 0, refreshed: 0, stats: 0 };
    if (this.ticking) return out;
    this.ticking = true;
    try {
      const cfg = await this.getConfig();
      const now = new Date();
      const exp = await this.prisma.studioPost.updateMany({ where: { status: 'draft', scheduled_for: { lt: now } }, data: { status: 'expired' } });
      out.expired = exp.count;
      // Free the topics of expired drafts so they come back.
      if (exp.count) {
        const ids = await this.prisma.studioPost.findMany({ where: { status: 'expired', topic_id: { not: null }, updated_at: { gte: new Date(now.getTime() - 60_000) } }, select: { topic_id: true } });
        const topicIds = ids.map((r) => r.topic_id!).filter(Boolean);
        if (topicIds.length) await this.prisma.studioTopic.updateMany({ where: { id: { in: topicIds } }, data: { used_at: null } });
      }
      if (cfg.enabled || force) out.composed = await this.fillSlots(cfg);
      out.refreshed = await this.refreshTokens(cfg);
      out.stats = await this.pullStats();
      await this.digest(cfg);
    } finally {
      this.ticking = false;
    }
    return out;
  }

  private async fillSlots(cfg: StudioConfigData): Promise<number> {
    const now = new Date();
    const slots = nextSlots(cfg.slots, now, cfg.horizonDays);
    if (!slots.length) return 0;
    const live = new Set(await this.connectedChannels());
    const taken = await this.prisma.studioPost.findMany({
      where: { scheduled_for: { gte: now }, status: { notIn: ['cancelled'] } },
      select: { scheduled_for: true },
    });
    const takenAt = new Set(taken.map((t) => t.scheduled_for!.getTime()));
    let n = 0;
    for (const s of slots) {
      if (n >= MAX_COMPOSE_PER_TICK) break;
      if (takenAt.has(s.at.getTime())) continue;
      const channels = s.channels.filter((c) => live.has(c));
      if (!channels.length) continue;
      try {
        await this.compose({ channels, scheduledFor: s.at.toISOString() }, 'auto');
        n += 1;
      } catch (e) {
        this.logger.warn(`studio auto-compose for ${s.at.toISOString()}: ${(e as Error).message}`);
        break;
      }
    }
    return n;
  }

  private async refreshTokens(cfg: StudioConfigData): Promise<number> {
    const soon = new Date(Date.now() + 2 * 86_400_000);
    const rows = await this.prisma.studioAccount.findMany({ where: { enabled: true } });
    let n = 0;
    for (const a of rows) {
      if (a.refresh_token_encrypted && a.expires_at && a.expires_at < soon) {
        try {
          await this.refreshAccount(a);
          n += 1;
        } catch {
          /* last_error is set */
        }
      }
      // Warn 7 days before a sign-in can no longer be renewed.
      const end = a.refresh_token_encrypted ? a.refresh_expires_at : a.expires_at;
      const warn = end && end.getTime() < Date.now() + 7 * 86_400_000 && (!a.warned_at || a.warned_at.getTime() < Date.now() - 3 * 86_400_000);
      const broken = !!a.last_error?.includes('reconnect') && (!a.warned_at || a.warned_at.getTime() < Date.now() - 86_400_000);
      if ((warn || broken) && cfg.digestEmail) {
        const label = isChannel(a.channel) ? CHANNEL_LABEL[a.channel] : a.channel;
        void this.mail
          .send(
            cfg.digestEmail,
            `Creative studio: reconnect ${label}`,
            `<p>${escapeHtml(label)} (${escapeHtml(a.name ?? '')}) ${broken ? 'stopped working' : `sign-in ends on ${end!.toISOString().slice(0, 10)}`}.</p><p>Open Super-admin → Creative studio → Settings and press Connect again. Other channels keep posting.</p>`,
          )
          .catch(() => undefined);
        await this.prisma.studioAccount.update({ where: { id: a.id }, data: { warned_at: new Date() } });
      }
    }
    return n;
  }

  private async pullStats(): Promise<number> {
    const rows = await this.prisma.studioVariant.findMany({
      where: {
        status: 'published',
        external_id: { not: null },
        published_at: { gte: new Date(Date.now() - 14 * 86_400_000) },
        OR: [
          { stats_at: null },
          // X bills every read, so it is checked once a day; the rest every 6 h.
          { channel: 'x', stats_at: { lt: new Date(Date.now() - 24 * 3_600_000) } },
          { channel: { not: 'x' }, stats_at: { lt: new Date(Date.now() - 6 * 3_600_000) } },
        ],
      },
      orderBy: { published_at: 'desc' },
      take: 20,
    });
    let n = 0;
    for (const v of rows) {
      if (!isChannel(v.channel)) continue;
      try {
        const acc = await this.liveAccount(v.channel);
        const stats = await this.publishers[v.channel].stats(acc, v.external_id!);
        await this.prisma.studioVariant.update({
          where: { id: v.id },
          data: { stats_at: new Date(), ...(stats ? { stats: stats as Prisma.InputJsonValue } : {}) },
        });
        n += 1;
      } catch {
        await this.prisma.studioVariant.update({ where: { id: v.id }, data: { stats_at: new Date() } });
      }
    }
    return n;
  }

  private async digest(cfg: StudioConfigData) {
    if (!cfg.digestEmail || pktHour() < 18 || cfg.lastDigestDay === pktDay()) return;
    const drafts = await this.prisma.studioPost.findMany({
      where: { status: 'draft' },
      orderBy: { scheduled_for: { sort: 'asc', nulls: 'last' } },
      take: 10,
      include: { variants: { select: { channel: true, enabled: true } } },
    });
    await this.saveConfig({ lastDigestDay: pktDay() });
    if (!drafts.length) return;
    const origin = (this.config.get<string>('APP_URL') || 'https://apps.codentra.pk').replace(/\/+$/, '');
    const rows = drafts
      .map((d) => {
        const when = d.scheduled_for ? new Date(d.scheduled_for.getTime() + PKT_OFFSET_MIN * 60_000).toISOString().slice(0, 16).replace('T', ' ') + ' PKT' : 'not scheduled';
        const ch = d.variants.filter((v) => v.enabled).map((v) => CHANNEL_LABEL[v.channel as Channel] ?? v.channel).join(', ');
        return `<li><b>${escapeHtml(when)}</b> — ${escapeHtml(d.hook ?? d.topic ?? d.kind)} <span style="color:#667">(${escapeHtml(ch)})</span></li>`;
      })
      .join('');
    void this.mail
      .send(
        cfg.digestEmail,
        `Creative studio: ${drafts.length} post${drafts.length > 1 ? 's' : ''} waiting for approval`,
        `<p>These drafts will NOT post until you approve them:</p><ul>${rows}</ul><p><a href="${origin}/super-admin/creative">Open the Creative studio</a></p>`,
      )
      .catch(() => undefined);
  }
}

interface PublishJob {
  variantId: number;
  postId: number;
  version: number;
}
