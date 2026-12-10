import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
// sharp's module shape differs by version (CJS `module.exports = fn` vs a
// default export) and so do its types; a plain default import compiled to
// `sharp_1.default` = undefined at runtime. Resolve both shapes explicitly.
type SharpModule = typeof import('sharp');
type SharpFn = SharpModule extends (...args: never[]) => unknown
  ? SharpModule
  : SharpModule extends { default: infer D }
    ? D
    : never;
const sharpModule = require('sharp') as SharpFn & { default?: SharpFn };
const sharp: SharpFn = sharpModule.default ?? sharpModule;
import { MediaService } from '../../common/services/media.service';
import { buildCard, type CardSpec } from './studio-cards';
import { ASPECT_SIZE, type Aspect } from './studio-math';

/** Studio files live under /storage/media/0/... (platform, not a tenant). */
export const STUDIO_MEDIA_COMPANY = 0;

export interface StudioImage {
  webPath: string;
  source: 'card' | 'ai' | 'upload';
  aspect: Aspect;
  template?: string;
}

/**
 * Whose image this is. Absent = CodesApp's own (Creative studio): saved under
 * company 0 with the "codesapp" wordmark. Growth Lab passes the tenant: saved
 * under its company folder with its own logo (or a wordmark of its name).
 */
export interface ImageBrand {
  companyId: number;
  name: string;
  /** Hex colour for the wordmark plate when there is no logo. */
  color?: string | null;
  /** Tenant logo web path (/storage/branding/...). */
  logoWebPath?: string | null;
  /** Style line for AI images (replaces the default business-post style). */
  style?: string | null;
}

type FontDef = { name: string; data: Buffer; weight: 400 | 600 | 800; style: 'normal' };

/** OpenAI image prices (micro-dollars per image, medium quality). */
const AI_IMAGE_COST: Record<string, number> = { '1024x1024': 42_000, '1024x1536': 63_000 };

/**
 * Renders Creative studio images: branded cards (satori → resvg, fonts
 * embedded — no system fonts needed) and AI images (OpenAI Images API, the
 * platform OPENAI_API_KEY). Every image is saved as a public /storage path,
 * since Meta and TikTok fetch media by URL.
 */
@Injectable()
export class StudioImageService {
  private readonly logger = new Logger(StudioImageService.name);
  private fonts?: FontDef[];
  private logo?: Buffer;
  private readonly brandLogos = new Map<string, Buffer>();

  constructor(
    private readonly config: ConfigService,
    private readonly media: MediaService,
  ) {}

  aiAvailable(): boolean {
    return !!this.config.get<string>('OPENAI_API_KEY');
  }

  private loadFonts(): FontDef[] {
    if (!this.fonts) {
      this.fonts = ([400, 600, 800] as const).map((w) => ({
        name: 'Manrope',
        data: fs.readFileSync(require.resolve(`@fontsource/manrope/files/manrope-latin-${w}-normal.woff`)),
        weight: w,
        style: 'normal' as const,
      }));
    }
    return this.fonts;
  }

  async renderPng(spec: CardSpec, aspect: Aspect): Promise<Buffer> {
    const [w, h] = ASPECT_SIZE[aspect];
    // satori's element type is React's; our plain objects have the same shape.
    const svg = await satori(buildCard(spec, aspect) as unknown as Parameters<typeof satori>[0], {
      width: w,
      height: h,
      fonts: this.loadFonts(),
    });
    return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng());
  }

  private save(buf: Buffer, ext: 'png' | 'jpg', companyId = STUDIO_MEDIA_COMPANY): string {
    const name = companyId === STUDIO_MEDIA_COMPANY ? `studio.${ext}` : `creative.${ext}`;
    return this.media.saveBuffer(buf, ext === 'png' ? 'image/png' : 'image/jpeg', companyId, name).webPath;
  }

  /** The tenant's corner mark: its uploaded logo on a soft plate, else its name as a wordmark. */
  private async brandLogoPng(brand: ImageBrand): Promise<Buffer> {
    const key = `${brand.companyId}:${brand.logoWebPath ?? ''}:${brand.name}:${brand.color ?? ''}`;
    const hit = this.brandLogos.get(key);
    if (hit) return hit;
    let out: Buffer | null = null;
    if (brand.logoWebPath) {
      try {
        const raw = this.readWebPath(brand.logoWebPath);
        const fitted = await sharp(raw).resize(260, 72, { fit: 'inside' }).png().toBuffer();
        const m = await sharp(fitted).metadata();
        out = await sharp({ create: { width: (m.width ?? 260) + 40, height: (m.height ?? 72) + 24, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.85 } } })
          .composite([{ input: fitted, left: 20, top: 12 }])
          .png()
          .toBuffer();
      } catch (e) {
        this.logger.warn(`brand logo unreadable for company ${brand.companyId}: ${(e as Error).message}`);
      }
    }
    if (!out) {
      const name = brand.name.trim().slice(0, 18) || 'Brand';
      const plate = brand.color && /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : 'rgba(14,26,43,0.82)';
      const el = {
        type: 'div',
        props: {
          style: { display: 'flex', width: 300, height: 84, alignItems: 'center', justifyContent: 'center', background: plate, borderRadius: 18, fontFamily: 'Manrope', fontSize: name.length > 12 ? 28 : 38, fontWeight: 800, color: '#fff' },
          children: name,
        },
      };
      const svg = await satori(el as unknown as Parameters<typeof satori>[0], { width: 300, height: 84, fonts: this.loadFonts() });
      out = Buffer.from(new Resvg(svg).render().asPng());
    }
    if (this.brandLogos.size > 200) this.brandLogos.clear();
    this.brandLogos.set(key, out);
    return out;
  }

  /** Public: the brand corner mark as PNG (Growth Lab video end cards). */
  async brandMarkPng(brand: ImageBrand): Promise<Buffer> {
    return this.brandLogoPng(brand);
  }

  /**
   * A burned-in caption as a transparent PNG (white bold text on a dark pill),
   * rendered with the embedded font — ffmpeg in the container has no fonts.
   */
  async captionPng(text: string, width: number): Promise<Buffer> {
    const t = text.trim().slice(0, 140);
    const size = t.length > 60 ? 44 : 54;
    const height = Math.round(size * (t.length > 34 ? 3.4 : 2.2));
    const el = {
      type: 'div',
      props: {
        style: { display: 'flex', width, height, alignItems: 'center', justifyContent: 'center' },
        children: {
          type: 'div',
          props: {
            style: { display: 'flex', maxWidth: width - 80, padding: '14px 28px', background: 'rgba(0,0,0,0.62)', borderRadius: 22, color: '#fff', fontFamily: 'Manrope', fontWeight: 800, fontSize: size, lineHeight: 1.15, textAlign: 'center', justifyContent: 'center' },
            children: t,
          },
        },
      },
    };
    const svg = await satori(el as unknown as Parameters<typeof satori>[0], { width, height, fonts: this.loadFonts() });
    return Buffer.from(new Resvg(svg).render().asPng());
  }

  async card(spec: CardSpec, aspect: Aspect): Promise<StudioImage> {
    const png = await this.renderPng(spec, aspect);
    // JPEG keeps files small for Meta/LinkedIn; cards are flat colours so quality 90 is clean.
    const jpg = await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
    return { webPath: this.save(jpg, 'jpg'), source: 'card', aspect, template: spec.template };
  }

  /** Small "codesapp" wordmark for the corner of AI images. */
  private async logoPng(): Promise<Buffer> {
    if (this.logo) return this.logo;
    const el = {
      type: 'div',
      props: {
        style: { display: 'flex', width: 300, height: 84, alignItems: 'center', justifyContent: 'center', background: 'rgba(14,26,43,0.82)', borderRadius: 18, fontFamily: 'Manrope', fontSize: 40, fontWeight: 800, color: '#fff' },
        children: ['codes', { type: 'span', props: { style: { color: '#12B76A' }, children: 'app' } }],
      },
    };
    const svg = await satori(el as unknown as Parameters<typeof satori>[0], { width: 300, height: 84, fonts: this.loadFonts() });
    this.logo = Buffer.from(new Resvg(svg).render().asPng());
    return this.logo;
  }

  /** Default when the configured model is retired / not on this key. */
  static readonly FALLBACK_IMAGE_MODEL = 'gpt-image-2';

  private async openAiImage(prompt: string, size: '1024x1024' | '1024x1536', model: string): Promise<Buffer> {
    try {
      return await this.openAiImageOnce(prompt, size, model);
    } catch (e) {
      // OpenAI retires image models (gpt-image-1 → gone by Dec-2026); an old
      // saved setting must not break every AI image.
      const fb = StudioImageService.FALLBACK_IMAGE_MODEL;
      if (model !== fb && /does not exist|not found|not have access|deprecated/i.test((e as Error).message)) {
        return this.openAiImageOnce(prompt, size, fb);
      }
      throw e;
    }
  }

  private async openAiImageOnce(prompt: string, size: '1024x1024' | '1024x1536', model: string): Promise<Buffer> {
    const key = this.config.get<string>('OPENAI_API_KEY');
    if (!key) throw new Error('AI images need OPENAI_API_KEY');
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, prompt, size, quality: 'medium', n: 1 }),
      signal: AbortSignal.timeout(180_000),
    });
    const j = (await res.json().catch(() => ({}))) as { data?: Array<{ b64_json?: string; url?: string }>; error?: { message?: string } };
    if (!res.ok) throw new Error(`OpenAI image: ${j.error?.message ?? `HTTP ${res.status}`}`);
    const d = j.data?.[0];
    if (d?.b64_json) return Buffer.from(d.b64_json, 'base64');
    if (d?.url) {
      const r = await fetch(d.url, { signal: AbortSignal.timeout(60_000) });
      return Buffer.from(await r.arrayBuffer());
    }
    throw new Error('OpenAI returned no image');
  }

  /**
   * One AI picture per needed shape: a square (1:1) and a portrait (4:5, 9:16
   * are cropped from it). Returns the images + their cost in micro-dollars.
   */
  async ai(brief: string, aspects: Aspect[], model: string, brand?: ImageBrand): Promise<{ images: StudioImage[]; costMicros: number }> {
    const style = brand?.style?.trim()
      || 'Style: clean, modern editorial illustration or photo for a business social post in Pakistan; warm natural light';
    const prompt = [brief, `${style}; no text, no letters, no logos, no watermarks, no UI screenshots.`].join('\n');
    const needSquare = aspects.some((a) => a === '1:1' || a === '16:9');
    const needTall = aspects.some((a) => a === '4:5' || a === '9:16');
    const [sq, tall] = await Promise.all([
      needSquare ? this.openAiImage(prompt, '1024x1024', model) : Promise.resolve(null),
      needTall ? this.openAiImage(prompt, '1024x1536', model) : Promise.resolve(null),
    ]);
    const logo = brand ? await this.brandLogoPng(brand) : await this.logoPng();
    const images: StudioImage[] = [];
    for (const a of aspects) {
      const [w, h] = ASPECT_SIZE[a];
      const src = a === '1:1' || a === '16:9' ? sq : tall;
      if (!src) continue;
      let base: ReturnType<typeof sharp>;
      if (a === '16:9') {
        // Square picture centred on a blurred copy of itself.
        const bg = await sharp(src).resize(w, h, { fit: 'cover' }).blur(40).toBuffer();
        const fg = await sharp(src).resize(h, h).toBuffer();
        base = sharp(bg).composite([{ input: fg, left: Math.round((w - h) / 2), top: 0 }]);
      } else {
        base = sharp(src).resize(w, h, { fit: 'cover', position: 'attention' });
      }
      const scaled = await sharp(logo).resize(Math.round(w * 0.2)).toBuffer();
      const meta = await sharp(scaled).metadata();
      const out = await sharp(await base.toBuffer())
        .composite([{ input: scaled, left: w - (meta.width ?? 0) - Math.round(w * 0.04), top: h - (meta.height ?? 0) - Math.round(w * 0.04) }])
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();
      images.push({ webPath: this.save(out, 'jpg', brand?.companyId), source: 'ai', aspect: a });
    }
    const costMicros = (sq ? AI_IMAGE_COST['1024x1024'] : 0) + (tall ? AI_IMAGE_COST['1024x1536'] : 0);
    return { images, costMicros };
  }

  /** An uploaded image fitted to one channel shape (cover crop). */
  async fitUpload(buffer: Buffer, aspect: Aspect, companyId = STUDIO_MEDIA_COMPANY): Promise<StudioImage> {
    const [w, h] = ASPECT_SIZE[aspect];
    const out = await sharp(buffer).rotate().resize(w, h, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90 }).toBuffer();
    return { webPath: this.save(out, 'jpg', companyId), source: 'upload', aspect };
  }

  /** Absolute path of a stored web path (for uploads to LinkedIn / X). */
  readWebPath(webPath: string): Buffer {
    if (!/^\/storage\/(media|branding)\/[\w/.-]+$/.test(webPath) || webPath.includes('..')) throw new Error('Bad image path');
    // Same root MediaService writes to: <cwd>/../storage/media/...
    return fs.readFileSync(path.join(process.cwd(), '..', webPath));
  }
}
