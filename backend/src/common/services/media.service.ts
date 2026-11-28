import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import * as http from 'http';
import { v4 as uuidv4 } from 'uuid';

/** Uploaded-file extensions we keep when the mime type is unknown. */
const SAFE_KEEP_EXT = new Set([
  'pdf', 'txt', 'csv', 'rtf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'odt', 'ods', 'odp', 'zip', 'rar', '7z', 'jpg', 'jpeg', 'png', 'gif', 'webp',
  'heic', 'mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'amr', 'mp4', 'mov', '3gp', 'webm',
]);

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly storageRoot = path.join(process.cwd(), '..', 'storage', 'media');

  getCompanyMediaDir(companyId: number, date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return path.join(this.storageRoot, String(companyId), String(year), month);
  }

  private ensureDir(dir: string): void {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private extFromMime(mime: string): string {
    // Normalize: lowercase + drop any parameters (e.g. the device recorder sends
    // "audio/webm;codecs=opus") so the lookup matches the base type.
    const base = (mime || '').toLowerCase().split(';')[0].trim();
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/opus': 'opus',
      // Native voice-note containers from the browser's MediaRecorder
      // (webm/opus on Android/Chrome, mp4/aac on iPhone). Team-chat saves these
      // raw (no transcode — staff playback is in-browser), so they must keep a
      // real extension or they're served as application/octet-stream and won't play.
      'audio/webm': 'weba',
      'video/webm': 'webm',
      'audio/mp4': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/aac': 'aac',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'video/mp4': 'mp4',
      'application/pdf': 'pdf',
      // Spreadsheets — courier settlement statements are archived alongside the
      // reconciliation that consumed them, so they must keep a real extension.
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
      'application/vnd.ms-excel': 'xls',
      'text/csv': 'csv',
    };
    return map[base] ?? 'bin';
  }

  saveBuffer(
    buffer: Buffer,
    mime: string,
    companyId: number,
    originalName?: string | null,
  ): { path: string; filename: string; webPath: string } {
    const now = new Date();
    const dir = this.getCompanyMediaDir(companyId, now);
    this.ensureDir(dir);

    // Unknown mime → keep the uploaded file's own extension (docx/zip/txt…)
    // instead of saving it as an unopenable ".bin".
    // Only harmless document/media extensions are kept — never html/svg/xml/js,
    // which /storage would serve on the app's own origin (stored XSS).
    let ext = this.extFromMime(mime);
    if (ext === 'bin' && originalName) {
      const m = /\.([a-z0-9]{1,8})$/i.exec(originalName.trim());
      if (m && SAFE_KEEP_EXT.has(m[1].toLowerCase())) ext = m[1].toLowerCase();
    }
    const filename = `${uuidv4()}.${ext}`;
    const fullPath = path.join(dir, filename);
    fs.writeFileSync(fullPath, buffer);

    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return { path: fullPath, filename, webPath: `/storage/media/${companyId}/${now.getFullYear()}/${mm}/${filename}` };
  }

  downloadFromUrl(
    url: string,
    companyId: number,
  ): Promise<{ path: string; filename: string }> {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https') ? https : http;

      protocol.get(url, (res) => {
        const chunks: Buffer[] = [];
        const mime = res.headers['content-type'] ?? 'application/octet-stream';

        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          try {
            const result = this.saveBuffer(buffer, mime, companyId);
            resolve(result);
          } catch (err) {
            reject(err);
          }
        });
        res.on('error', reject);
      });
    });
  }

  /**
   * Shell-Polish-A: company branding logo. Deterministic filename
   * (logo.{ext}) so a re-upload overwrites in place — no orphan
   * accumulation. Returns the web path persisted on companies.logo_url.
   * `/storage` is served by express.static at <cwd>/../storage (main.ts).
   */
  saveBrandingLogo(
    buffer: Buffer,
    ext: string,
    companyId: number,
  ): { webPath: string } {
    const brandingRoot = path.join(
      this.storageRoot,
      '..',
      'branding',
      String(companyId),
    );
    this.ensureDir(brandingRoot);
    // Remove any prior logo of a different extension so only one remains.
    for (const e of ['jpg', 'jpeg', 'png', 'webp', 'svg']) {
      const prior = path.join(brandingRoot, `logo.${e}`);
      if (e !== ext && fs.existsSync(prior)) {
        try {
          fs.unlinkSync(prior);
        } catch {
          /* best-effort */
        }
      }
    }
    fs.writeFileSync(path.join(brandingRoot, `logo.${ext}`), buffer);
    return { webPath: `/storage/branding/${companyId}/logo.${ext}` };
  }

  /** Best-effort delete of all branding logo files for a company. */
  deleteBrandingLogos(companyId: number): void {
    const brandingRoot = path.join(
      this.storageRoot,
      '..',
      'branding',
      String(companyId),
    );
    for (const e of ['jpg', 'jpeg', 'png', 'webp', 'svg']) {
      const f = path.join(brandingRoot, `logo.${e}`);
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (err) {
        this.logger.warn(`Could not delete branding logo ${f}: ${err}`);
      }
    }
  }

  async deleteFile(absolutePath: string): Promise<void> {
    try {
      await fs.promises.unlink(absolutePath);
    } catch (err) {
      this.logger.warn(`Could not delete file ${absolutePath}: ${err}`);
    }
  }
}
