import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PrismaService } from '../../../prisma/prisma.service';
import { JobQueueService } from '../../../common/services/job-queue.service';
import { MediaService } from '../../../common/services/media.service';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import { StudioImageService } from '../../creative-studio/studio-image.service';
import { GL_GEN_QUEUE, type GlGenJob } from '../growth-lab.constants';
import { ElevenLabsClient, ELEVEN_MICROS_PER_CHAR } from '../providers/elevenlabs.client';
import { HeyGenClient, HEYGEN_MICROS_PER_SEC } from '../providers/heygen.client';
import { HiggsfieldClient, HIGGSFIELD_MICROS_PER_SEC } from '../providers/higgsfield.client';
import { captionCues, chooseStyle, estimateVideoMicros, type VideoStyle } from '../video-plan';
import { GlActionsService, type ActionRow, type Actor } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';
import { GlGenMeteringService } from './gl-gen-metering.service';

interface VideoScript {
  angle: string;
  hooks: string[];
  script: string;
  visualPrompt: string;
}

interface AssetSpec {
  style: VideoStyle;
  script: string;
  hook: string;
  variantId: string | null;
  productImage: string | null;
  avatarId: string | null;
  voiceId: string;
  visualPrompt: string;
  brandName: string;
  logoWebPath: string | null;
  color: string | null;
}

interface AssetSteps {
  stage: 'voice' | 'visual' | 'poll' | 'assemble' | 'done';
  audio?: string;
  audioSec?: number;
  providerJob?: string;
  clip?: string;
  polls?: number;
}

const DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL';
const W = 1080;
const H = 1920;

/**
 * Producer role: scripts → voice (ElevenLabs) → visuals (HeyGen avatar /
 * Higgsfield product clip / product-photo slides) → ffmpeg assembly with
 * burned captions + brand mark → QA. Runs on the growth-lab-gen queue in the
 * worker, one video at a time (8 GB VPS).
 */
@Injectable()
export class GlProducerService implements OnModuleInit {
  private readonly logger = new Logger(GlProducerService.name);
  readonly eleven: ElevenLabsClient;
  readonly heygen: HeyGenClient;
  readonly higgs: HiggsfieldClient;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly media: MediaService,
    private readonly shopify: ShopifyService,
    private readonly images: StudioImageService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
    private readonly gen: GlGenMeteringService,
  ) {
    this.eleven = new ElevenLabsClient(config.get<string>('ELEVENLABS_API_KEY'));
    this.heygen = new HeyGenClient(config.get<string>('HEYGEN_API_KEY'));
    this.higgs = new HiggsfieldClient(config.get<string>('HIGGSFIELD_API_KEY'), config.get<string>('HIGGSFIELD_API_SECRET'), config.get<string>('HIGGSFIELD_VIDEO_MODEL') || undefined);
  }

  onModuleInit() {
    this.jobs.registerWorker(GL_GEN_QUEUE, (p) => this.process(p as GlGenJob), 1, 1800);
    this.actions.register(['video'], {
      execute: async (a, actor) => {
        const asset = await this.startAsset(a, actor);
        return { links: { assetId: asset.id }, note: 'Video is being made — it appears in Studio when ready' };
      },
    });
    this.actions.register(['image'], {
      execute: async (a, actor) => {
        const id = await this.makeImage(a, actor);
        return { links: { assetId: id } };
      },
    });
  }

  providers() {
    return { elevenlabs: this.eleven.available(), heygen: this.heygen.available(), higgsfield: this.higgs.available(), openai: this.images.aiAvailable() };
  }

  /** Write a short vertical video script and propose it. */
  async draftVideo(companyId: number, brief: { variantId?: string; angle?: string; style?: VideoStyle; note?: string }, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    if (!this.eleven.available() || !(await this.gen.providerOn('elevenlabs'))) return { status: 'skipped' as const, reason: 'Voice-over provider is not switched on' };
    const product = this.ctxSvc.product(ctx, brief.variantId) ?? ctx.facts.products.find((p) => (p.available ?? 1) > 0) ?? null;
    const productImage = product ? (await this.shopify.getVariantImages(companyId, [product.variantId]).catch(() => new Map<string, string>())).get(product.variantId) ?? null : null;
    const style = chooseStyle({
      wanted: brief.style ?? null,
      avatarId: ctx.profile.brand.avatarId,
      heygen: this.heygen.available() && (await this.gen.providerOn('heygen')),
      higgsfield: this.higgs.available() && (await this.gen.providerOn('higgsfield')),
      hasProductImage: !!productImage,
    });
    if (!style) return { status: 'skipped' as const, reason: 'No product photo and no avatar picked — nothing to film' };

    const recipe = ctx.lessons.filter((l) => /^Winning /.test(l));
    const d = await this.brain.json<VideoScript>({
      companyId,
      tier: 'smart',
      role: 'You are the creative director of this brand. You write short vertical video ads (Reels / TikTok) that stop the scroll in the first 2 seconds and sell.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        product ? `Product: ${product.title} (live price ${product.price ?? 'unknown'}${product.available === 0 ? ', out of stock — do not push buying' : ''}).` : 'Brand video (no single product).',
        `Video style: ${style === 'avatar' ? 'a presenter talking to camera (UGC style)' : style === 'product' ? 'product b-roll with a voice-over' : 'product photos with motion and a voice-over'}.`,
        brief.angle ? `Angle: ${brief.angle}` : '',
        recipe.length ? `Our winning recipe so far:\n${recipe.join('\n')}` : '',
        brief.note ? `Plan note: ${brief.note}` : '',
        this.ctxSvc.avoidAngles(ctx, ['video', 'ad_test']),
        `Language: ${ctx.profile.brand.languages[0]} written in Latin letters. Script 45–80 spoken words (~20–30 s): hook in the first sentence, then benefit, proof from facts only, then a clear call to action.`,
        'Return {"angle": short angle, "hooks": [3 alternative first lines], "script": full spoken script starting with hooks[0], "visualPrompt": one sentence describing the motion/scene for the video model}',
      ]
        .filter(Boolean)
        .join('\n'),
    });
    if (!d?.script) return { status: 'skipped' as const, reason: 'The writer returned nothing' };
    const { text, checks } = await this.ctxSvc.checkText(ctx, d.script, { products: product ? [product] : [] });
    const spec: AssetSpec = {
      style,
      script: text.slice(0, 1200),
      hook: (d.hooks?.[0] ?? '').slice(0, 200),
      variantId: product?.variantId ?? null,
      productImage,
      avatarId: ctx.profile.brand.avatarId,
      voiceId: ctx.profile.brand.voiceId || DEFAULT_VOICE,
      visualPrompt: (d.visualPrompt ?? '').slice(0, 400),
      brandName: ctx.profile.brand.name,
      logoWebPath: ctx.profile.brand.logoWebPath,
      color: ctx.profile.brand.colors[0] ?? null,
    };
    const estimate = estimateVideoMicros(style, spec.script);
    return this.actions.propose({
      companyId,
      role: 'producer',
      kind: 'video',
      title: `Video (${style}): ${d.angle || 'new concept'}${product ? ` · ${product.title}` : ''}`.slice(0, 255),
      target: product?.variantId ?? null,
      angle: d.angle,
      payload: { spec, hooks: (d.hooks ?? []).slice(0, 3), estimateMicros: estimate } as unknown as Record<string, unknown>,
      checks,
      risk: { usesLikeness: style === 'avatar' },
      taskId,
    });
  }

  private async startAsset(a: ActionRow, actor: Actor) {
    const p = a.payload as unknown as { spec: AssetSpec; estimateMicros: number };
    const profile = await this.ctxSvc.load(actor.companyId).then((c) => c.profile);
    await this.gen.assertBudget(actor.companyId, p.estimateMicros ?? 0, profile.settings.monthlyGenCapCents);
    const asset = await this.prisma.glAsset.create({
      data: {
        company_id: actor.companyId,
        action_id: a.id,
        kind: 'video',
        concept: (a.title ?? '').slice(0, 191),
        status: 'queued',
        spec: p.spec as unknown as Prisma.InputJsonValue,
        steps: { stage: 'voice' } as Prisma.InputJsonValue,
      },
    });
    await this.enqueue(actor.companyId, asset.id);
    return asset;
  }

  private async enqueue(companyId: number, assetId: number, delayMs = 0) {
    const job: GlGenJob = { kind: 'asset', companyId, assetId };
    await this.jobs.enqueue(GL_GEN_QUEUE, job, { delayMs, maxAttempts: 2, dedupKey: `gl:asset:${assetId}:${Date.now() + delayMs}` });
  }

  /** One static image creative (AI picture with the brand mark). */
  private async makeImage(a: ActionRow, actor: Actor): Promise<number> {
    const p = a.payload as { brief: string; aspects?: Array<'1:1' | '4:5' | '9:16'> };
    const ctx = await this.ctxSvc.load(actor.companyId);
    if (!this.images.aiAvailable() || !(await this.gen.providerOn('openai'))) throw new Error('AI images are not switched on');
    const aspects = p.aspects?.length ? p.aspects : (['4:5', '9:16', '1:1'] as const).slice();
    await this.gen.assertBudget(actor.companyId, 80_000 * 2, ctx.profile.settings.monthlyGenCapCents);
    const r = await this.images.ai(p.brief, aspects, 'gpt-image-2', {
      companyId: actor.companyId,
      name: ctx.profile.brand.name,
      color: ctx.profile.brand.colors[0],
      logoWebPath: ctx.profile.brand.logoWebPath ?? undefined,
      style: ctx.profile.brand.visualStyle || undefined,
    });
    const asset = await this.prisma.glAsset.create({
      data: {
        company_id: actor.companyId,
        action_id: a.id,
        kind: 'image',
        concept: a.title.slice(0, 191),
        status: 'done',
        spec: p as unknown as Prisma.InputJsonValue,
        outputs: { files: r.images.map((i) => ({ webPath: i.webPath, aspect: i.aspect, type: 'image' })) } as Prisma.InputJsonValue,
        cost_micros: BigInt(Math.round(r.costMicros)),
      },
    });
    await this.gen.record(actor.companyId, 'openai', 'image', r.images.length, r.costMicros, asset.id);
    return asset.id;
  }

  // ── pipeline ──────────────────────────────────────────────────────────────

  private abs(webPath: string) {
    return path.join(process.cwd(), '..', webPath.replace(/^\/+/, ''));
  }

  private publicUrl(webPath: string) {
    const origin = (this.config.get<string>('APP_URL') || 'https://apps.codentra.pk').replace(/\/+$/, '');
    return `${origin}${webPath}`;
  }

  async process(job: GlGenJob) {
    const asset = await this.prisma.glAsset.findFirst({ where: { id: job.assetId, company_id: job.companyId } });
    if (!asset || asset.status === 'done' || asset.status === 'failed') return;
    const spec = asset.spec as unknown as AssetSpec;
    const steps = (asset.steps ?? { stage: 'voice' }) as unknown as AssetSteps;
    const save = (s: Partial<AssetSteps>, extra: Prisma.GlAssetUpdateInput = {}) =>
      this.prisma.glAsset.update({ where: { id: asset.id }, data: { steps: { ...steps, ...s } as unknown as Prisma.InputJsonValue, status: 'running', ...extra } });
    try {
      if (steps.stage === 'voice') {
        const mp3 = await this.eleven.speak(spec.voiceId, spec.script);
        const cost = spec.script.length * ELEVEN_MICROS_PER_CHAR;
        await this.gen.record(job.companyId, 'elevenlabs', 'voice', spec.script.length, cost, asset.id);
        const saved = this.media.saveBuffer(mp3, 'audio/mpeg', job.companyId, 'voice.mp3');
        const sec = await this.probeDuration(saved.path);
        await save({ stage: 'visual', audio: saved.webPath, audioSec: sec }, { cost_micros: { increment: BigInt(cost) } });
        return this.enqueue(job.companyId, asset.id);
      }
      if (steps.stage === 'visual') {
        if (spec.style === 'avatar' && spec.avatarId && steps.audio) {
          const id = await this.heygen.generate(spec.avatarId, this.publicUrl(steps.audio), { width: W, height: H });
          await save({ stage: 'poll', providerJob: id, polls: 0 });
          return this.enqueue(job.companyId, asset.id, 60_000);
        }
        if (spec.style === 'product' && spec.productImage) {
          const id = await this.higgs.imageToVideo(spec.productImage, spec.visualPrompt || 'slow cinematic product shot, soft light', 10, '9:16');
          await save({ stage: 'poll', providerJob: id, polls: 0 });
          return this.enqueue(job.companyId, asset.id, 45_000);
        }
        await save({ stage: 'assemble' });
        return this.enqueue(job.companyId, asset.id);
      }
      if (steps.stage === 'poll' && steps.providerJob) {
        const st = spec.style === 'avatar' ? await this.heygen.status(steps.providerJob) : await this.higgs.status(steps.providerJob);
        const polls = (steps.polls ?? 0) + 1;
        if (/fail|error|nsfw/i.test(st.status)) throw new Error(`Video provider failed: ${st.error ?? st.status}`);
        if (!st.url || !/complet|succe|done/i.test(st.status)) {
          if (polls > 40) throw new Error('Video provider took too long');
          await save({ polls });
          return this.enqueue(job.companyId, asset.id, 45_000);
        }
        const res = await fetch(st.url, { signal: AbortSignal.timeout(180_000) });
        if (!res.ok) throw new Error(`Download failed ${res.status}`);
        const saved = this.media.saveBuffer(Buffer.from(await res.arrayBuffer()), 'video/mp4', job.companyId, 'clip.mp4');
        const cost =
          spec.style === 'avatar'
            ? Math.round((steps.audioSec ?? 20) * HEYGEN_MICROS_PER_SEC)
            : 10 * HIGGSFIELD_MICROS_PER_SEC;
        await this.gen.record(job.companyId, spec.style === 'avatar' ? 'heygen' : 'higgsfield', spec.style === 'avatar' ? 'avatar_video' : 'product_clip', spec.style === 'avatar' ? steps.audioSec ?? 20 : 10, cost, asset.id);
        await save({ stage: 'assemble', clip: saved.webPath, polls }, { cost_micros: { increment: BigInt(cost) } });
        return this.enqueue(job.companyId, asset.id);
      }
      if (steps.stage === 'assemble') {
        const files = await this.assemble(job.companyId, spec, steps);
        const qa = await this.qa(this.abs(files[0].webPath), steps.audioSec ?? 0);
        await this.prisma.glAsset.update({
          where: { id: asset.id },
          data: { status: qa.ok ? 'done' : 'review', steps: { ...steps, stage: 'done' } as unknown as Prisma.InputJsonValue, outputs: { files } as Prisma.InputJsonValue, qa: qa as unknown as Prisma.InputJsonValue },
        });
      }
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      this.logger.warn(`gl asset #${asset.id} co=${job.companyId} ${steps.stage}: ${msg}`);
      await this.prisma.glAsset.update({ where: { id: asset.id }, data: { status: 'failed', error: msg } });
    }
  }

  /** ffmpeg: visual + voice + burned captions + brand mark → 9:16 and 4:5 MP4s. */
  private async assemble(companyId: number, spec: AssetSpec, steps: AssetSteps) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-'));
    try {
      const dur = Math.max(4, steps.audioSec ?? 20);
      const audio = steps.audio ? this.abs(steps.audio) : null;
      let visualArgs: string[];
      if (steps.clip) {
        visualArgs = ['-stream_loop', '-1', '-i', this.abs(steps.clip)];
      } else if (spec.productImage) {
        const res = await fetch(spec.productImage, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error('Product photo download failed');
        const img = path.join(dir, 'product.jpg');
        fs.writeFileSync(img, Buffer.from(await res.arrayBuffer()));
        visualArgs = ['-loop', '1', '-i', img];
      } else {
        throw new Error('No visual for this video');
      }
      const cues = captionCues(spec.script, dur);
      const capFiles: string[] = [];
      for (let i = 0; i < cues.length; i++) {
        const f = path.join(dir, `c${i}.png`);
        fs.writeFileSync(f, await this.images.captionPng(cues[i].text, W));
        capFiles.push(f);
      }
      const mark = path.join(dir, 'mark.png');
      fs.writeFileSync(
        mark,
        await this.images.brandMarkPng({ companyId, name: spec.brandName, color: spec.color ?? undefined, logoWebPath: spec.logoWebPath ?? undefined }),
      );

      // Inputs: 0 visual, 1 audio, 2 mark, 3.. captions.
      const inputs = [...visualArgs, ...(audio ? ['-i', audio] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']), '-i', mark, ...capFiles.flatMap((f) => ['-i', f])];
      const still = !steps.clip;
      const base = still
        ? `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0009,1.25)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=30,setsar=1[v0]`
        : `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,setsar=1[v0]`;
      const filters = [base, `[2:v]scale=${Math.round(W * 0.28)}:-1[mk]`, `[v0][mk]overlay=W-w-40:60[v1]`];
      let last = 'v1';
      cues.forEach((c, i) => {
        const next = `v${i + 2}`;
        filters.push(`[${last}][${i + 3}:v]overlay=0:H-h-${Math.round(H * 0.18)}:enable='between(t,${c.start},${c.end})'[${next}]`);
        last = next;
      });
      const out916 = path.join(dir, 'v916.mp4');
      await this.ffmpeg([
        '-y',
        ...inputs,
        '-filter_complex', filters.join(';'),
        '-map', `[${last}]`, '-map', '1:a',
        '-t', String(dur),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
        '-threads', '2',
        out916,
      ], 600_000);
      const out45 = path.join(dir, 'v45.mp4');
      await this.ffmpeg(['-y', '-i', out916, '-vf', `crop=${W}:${Math.round((W * 5) / 4)}:0:${Math.round((H - (W * 5) / 4) / 2)}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'copy', '-movflags', '+faststart', '-threads', '2', out45], 300_000);
      const files = [
        { webPath: this.media.saveBuffer(fs.readFileSync(out916), 'video/mp4', companyId, 'reel.mp4').webPath, aspect: '9:16', type: 'video' as const },
        { webPath: this.media.saveBuffer(fs.readFileSync(out45), 'video/mp4', companyId, 'feed.mp4').webPath, aspect: '4:5', type: 'video' as const },
      ];
      await this.gen.record(companyId, 'render', 'ffmpeg', dur, 0);
      return files;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  private ffmpeg(args: string[], timeoutMs: number, bin = 'ffmpeg'): Promise<string> {
    return new Promise((resolve, reject) => {
      const ff = spawn(bin, args);
      let err = '';
      let out = '';
      const killer = setTimeout(() => {
        ff.kill('SIGKILL');
        reject(new Error(`${bin} timed out`));
      }, timeoutMs);
      ff.stdout.on('data', (d) => (out += d.toString()));
      ff.stderr.on('data', (d) => {
        err += d.toString();
        if (err.length > 6000) err = err.slice(-6000);
      });
      ff.on('error', (e) => {
        clearTimeout(killer);
        reject(e);
      });
      ff.on('close', (code) => {
        clearTimeout(killer);
        if (code === 0) resolve(out);
        else reject(new Error(`${bin} failed: ${err.slice(-400)}`));
      });
    });
  }

  private async probeDuration(file: string): Promise<number> {
    const out = await this.ffmpeg(['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], 30_000, 'ffprobe').catch(() => '');
    const n = Number(out.trim());
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 20;
  }

  /** Video QA: has picture + sound, right shape, length close to the voice-over. */
  private async qa(file: string, voiceSec: number) {
    const out = await this.ffmpeg(['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file], 30_000, 'ffprobe').catch(() => '{}');
    const j = JSON.parse(out || '{}') as { streams?: Array<{ codec_type: string; width?: number; height?: number }>; format?: { duration?: string } };
    const v = j.streams?.find((s) => s.codec_type === 'video');
    const hasAudio = !!j.streams?.some((s) => s.codec_type === 'audio');
    const dur = Number(j.format?.duration ?? 0);
    const problems: string[] = [];
    if (!v) problems.push('No picture');
    if (!hasAudio) problems.push('No sound');
    if (v && (v.width !== W || v.height !== H)) problems.push(`Wrong size ${v.width}×${v.height}`);
    if (voiceSec && Math.abs(dur - voiceSec) > 2) problems.push(`Length ${dur.toFixed(1)}s vs voice ${voiceSec.toFixed(1)}s`);
    return { ok: problems.length === 0, problems, duration: dur };
  }

  async list(companyId: number, page = 1) {
    const take = 24;
    const [rows, total] = await Promise.all([
      this.prisma.glAsset.findMany({ where: { company_id: companyId }, orderBy: { created_at: 'desc' }, take, skip: (Math.max(1, page) - 1) * take }),
      this.prisma.glAsset.count({ where: { company_id: companyId } }),
    ]);
    return { rows: rows.map((r) => ({ ...r, cost_micros: Number(r.cost_micros) })), total, page };
  }

  /** Re-run a failed video from its last finished step. */
  async retryAsset(companyId: number, id: number) {
    const a = await this.prisma.glAsset.findFirst({ where: { id, company_id: companyId } });
    if (!a || a.status !== 'failed') return null;
    await this.prisma.glAsset.update({ where: { id }, data: { status: 'queued', error: null } });
    await this.enqueue(companyId, id);
    return { ok: true };
  }
}
