import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { lookOf } from '../posts/looks';

// sharp's module shape differs by version (see creative-studio/studio-image.service.ts).
type SharpModule = typeof import('sharp');
type SharpFn = SharpModule extends (...args: never[]) => unknown ? SharpModule : SharpModule extends { default: infer D } ? D : never;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharpModule = require('sharp') as SharpFn & { default?: SharpFn };
const sharp: SharpFn = sharpModule.default ?? sharpModule;

const AT_ONCE = 4;
const MAX_PER_RUN = 3_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** Worker: a small fingerprint of each picture, so ads uploaded elsewhere can be matched to the posts they copy (rules: posts/looks.ts). */
@Injectable()
export class GrowthLooksService {
  private readonly logger = new Logger(GrowthLooksService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Only pictures not seen before. One that can't be fetched now is tried again at the next read. */
  async fill(companyId: number, accountId: number) {
    const [posts, ads] = await Promise.all([
      this.prisma.growthPost.findMany({ where: { company_id: companyId, account_id: accountId, look: null, thumb_url: { startsWith: 'http' } }, select: { id: true, thumb_url: true } }),
      this.prisma.adEntity.findMany({
        where: { company_id: companyId, account_id: accountId, level: 'ad', look: null, ig_media_id: null, creative_thumb_url: { startsWith: 'http' } },
        select: { id: true, creative_thumb_url: true },
        orderBy: { id: 'desc' },
        take: MAX_PER_RUN,
      }),
    ]);
    const todo = [
      ...posts.map((p) => ({ url: p.thumb_url!, save: (look: string) => this.prisma.growthPost.updateMany({ where: { id: p.id }, data: { look } }) })),
      ...ads.map((a) => ({ url: a.creative_thumb_url!, save: (look: string) => this.prisma.adEntity.updateMany({ where: { id: a.id }, data: { look } }) })),
    ];
    let next = 0;
    let missed = 0;
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (next < todo.length) {
          const t = todo[next++];
          try {
            await t.save(await this.look(t.url));
          } catch {
            missed++;
          }
        }
      }),
    );
    if (todo.length) this.logger.log(`account ${accountId}: ${todo.length - missed} of ${todo.length} pictures read`);
  }

  private async look(url: string): Promise<string> {
    // TikTok writes some picture links as http://.
    const r = await fetch(url.replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(8_000) });
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error(`picture ${r.status}`);
    // The platforms cut ad pictures to a square: do the same to the post's before comparing.
    const square = await sharp(Buffer.from(await r.arrayBuffer())).resize(256, 256, { fit: 'cover' }).toBuffer();
    return lookOf(await sharp(square).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer());
  }
}
