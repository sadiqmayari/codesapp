import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs/promises';
import { PrismaService } from '../../prisma/prisma.service';
import { mediaWebPathToDisk, toThumbPath } from '../../common/utils/media-path';

const BATCH = 100;

@Injectable()
export class CronMaintenanceService {
  private readonly logger = new Logger(CronMaintenanceService.name);

  constructor(private readonly prisma: PrismaService) {}

  async cleanupMedia() {
    const start = Date.now();
    let processed = 0;
    let deleted = 0;
    let ioErrors = 0;

    // Sequential batches — 1-connection budget on Hostinger.
    for (;;) {
      const rows = await this.prisma.message.findMany({
        where: {
          media_expires_at: { lt: new Date() },
          media_expired: false,
        },
        select: { id: true, media_url: true },
        take: BATCH,
      });
      if (rows.length === 0) break;

      for (const row of rows) {
        processed++;
        // media_url is the WEB path (/storage/...); the file lives under
        // <cwd>/../storage/…. Resolve to the real disk path before unlink —
        // unlinking the raw web path always ENOENT'd, so nothing was ever
        // actually deleted and media grew unbounded.
        const diskPath = row.media_url
          ? mediaWebPathToDisk(row.media_url)
          : null;
        // A bot fan-out shares ONE file across many chats sent hours apart:
        // only delete it once no other, still-live message points at it (the
        // first chat to expire used to break the image in all the others).
        const shared =
          !!row.media_url &&
          (await this.prisma.message.count({
            where: {
              media_url: row.media_url,
              id: { not: row.id },
              media_expired: false,
              media_expires_at: { gte: new Date() },
            },
          })) > 0;
        if (diskPath && !shared) {
          // The display thumbnail next to it goes too (it stayed public forever).
          await fs.unlink(toThumbPath(diskPath)).catch(() => undefined);
          try {
            await fs.unlink(diskPath);
            deleted++;
          } catch (err) {
            const code = (err as NodeJS.ErrnoException)?.code;
            if (code === 'ENOENT') {
              // already gone — not an error
            } else {
              ioErrors++;
              this.logger.warn(
                `media unlink failed for message ${row.id}: ${
                  err instanceof Error ? err.message : String(err)
                }`,
              );
            }
          }
        }
        await this.prisma.message.update({
          where: { id: row.id },
          data: { media_expired: true },
        });
      }

      if (rows.length < BATCH) break;
    }

    return { processed, deleted, ioErrors, durationMs: Date.now() - start };
  }

  async cleanupOrphans() {
    // An orphan counts as a failed attempt: a job past its max (e.g. a
    // send-media job, max 1) is FAILED, never re-run — re-running it could
    // send the customer the same file twice. 5 min grace past the lease so a
    // still-running long job is not taken from its worker.
    const result = await this.prisma.$executeRawUnsafe(
      `UPDATE jobs
         SET status = IF(attempts + 1 >= max_attempts, 'failed', 'pending'),
             completed_at = IF(attempts + 1 >= max_attempts, NOW(), completed_at),
             dedup_key = IF(attempts + 1 >= max_attempts, NULL, dedup_key),
             attempts = attempts + 1,
             last_error = 'orphaned: lease expired',
             locked_until = NULL, locked_by = NULL
       WHERE status = 'processing' AND locked_until < (NOW() - INTERVAL 5 MINUTE)`,
    );
    return { released: Number(result) };
  }

  async purgeOldJobs() {
    const result = await this.prisma.$executeRawUnsafe(
      `DELETE FROM jobs
       WHERE status IN ('completed','failed')
         AND completed_at < (NOW() - INTERVAL 30 DAY)`,
    );
    return { purged: Number(result) };
  }
}
