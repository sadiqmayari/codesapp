import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { GrowthPost } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GDriveService } from '../../content/gdrive.service';
import { boardCaption, boardChanges, PICKED, READY_STATUSES } from '../posts/drive-posts';

const MAX_FILE = 200 * 1024 * 1024;

/** Growth > Creatives library: files from the Content board and from the tenant's own Google Drive. */
@Injectable()
export class GrowthDrivePostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly drive: GDriveService,
  ) {}

  /** Makes the library match the Content board; returns which board items are approved. */
  async mirror(companyId: number): Promise<Set<string>> {
    const [items, rows] = await Promise.all([
      this.prisma.contentItem.findMany({
        where: { company_id: companyId, drive_file_id: { not: null }, status: { in: READY_STATUSES } },
        orderBy: { id: 'desc' },
        take: 200,
        select: { id: true, title: true, caption: true, media_type: true, drive_file_id: true, created_at: true, status: true },
      }),
      this.prisma.growthPost.findMany({ where: { company_id: companyId, account_id: 0, source: 'drive' }, select: { id: true, external_id: true, page_id: true, caption: true } }),
    ]);
    const c = boardChanges(items, rows);
    if (c.add.length) {
      await this.prisma.growthPost.createMany({
        skipDuplicates: true,
        data: c.add.map((i) => ({
          company_id: companyId, account_id: 0, source: 'drive', page_id: String(i.id), ig_user_id: '', external_id: i.drive_file_id!,
          kind: i.media_type === 'video' ? 'video' : 'photo', caption: boardCaption(i), permalink: `https://drive.google.com/file/d/${i.drive_file_id}/view`,
          thumb_url: `https://drive.google.com/thumbnail?id=${i.drive_file_id}&sz=w640`, posted_at: i.created_at,
        })),
      });
    }
    for (const r of c.rename) await this.prisma.growthPost.update({ where: { id: r.id }, data: { caption: r.caption } });
    if (c.remove.length) await this.prisma.growthPost.deleteMany({ where: { company_id: companyId, id: { in: c.remove } } });
    return new Set(items.filter((i) => i.status === 'approved').map((i) => String(i.id)));
  }

  async status(companyId: number) {
    return { ready: this.drive.configured(), connected: (await this.drive.status(companyId)).connected };
  }

  /** Google's own page: its file chooser, or the first sign-in when Drive is not connected. */
  async pickUrl(companyId: number) {
    const s = await this.drive.status(companyId);
    return s.connected ? { step: 'pick' as const, url: this.drive.getPickUrl(companyId, s.email) } : { step: 'connect' as const, url: this.drive.getAuthUrl(companyId, 'growth') };
  }

  /** Out of the library only; the file in Drive is not touched. */
  async remove(companyId: number, id: number) {
    const r = await this.prisma.growthPost.deleteMany({ where: { id, company_id: companyId, source: 'drive', page_id: PICKED } });
    if (!r.count) throw new NotFoundException('File not found');
    return { ok: true };
  }

  async file(post: GrowthPost): Promise<{ buffer: Buffer; mime: string; name: string }> {
    try {
      return await this.drive.downloadBytes(post.company_id, post.external_id, MAX_FILE);
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException('Google Drive did not give the file. Check that it is still there and that Drive is connected.');
    }
  }
}
