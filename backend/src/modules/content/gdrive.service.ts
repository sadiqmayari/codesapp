import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'stream';
import * as crypto from 'crypto';
import { google } from 'googleapis';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { MediaService } from '../../common/services/media.service';
import { fileTitle, PICK_MIMES, PICKED } from '../growth/posts/drive-posts';

/** What a Google round-trip was for: connecting from Content or Growth, or picking files for the Creatives library. */
export type DrivePurpose = 'content' | 'growth' | 'pick';
const PICK_STATE_MS = 60 * 60_000;

/**
 * Per-tenant Google Drive integration (OAuth2, scope `drive.file`).
 *
 * The app only ever touches files it creates or that the person picks in
 * Google's own file chooser (drive.file is Google's
 * non-sensitive scope → light verification). Each tenant connects their OWN
 * Google account; the refresh token is AES-GCM encrypted at rest and content
 * media lives in THEIR Drive under a per-tenant folder. Playback + thumbnails
 * stream straight from Google to the viewer's browser (the file is shared
 * "anyone with the link → reader"), so bytes never transit our VPS.
 */
@Injectable()
export class GDriveService {
  private readonly logger = new Logger(GDriveService.name);
  private readonly ROOT_FOLDER_NAME = 'CodesApp Content';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
    private readonly media: MediaService,
  ) {}

  configured(): boolean {
    return ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GOOGLE_OAUTH_REDIRECT_URI'].every((k) => !!this.config.get<string>(k));
  }

  private creds() {
    const clientId = this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI');
    if (!clientId || !clientSecret || !redirectUri) {
      throw new ServiceUnavailableException(
        'Google Drive is not configured on this server',
      );
    }
    return { clientId, clientSecret, redirectUri };
  }

  private oauthClient() {
    const { clientId, clientSecret, redirectUri } = this.creds();
    return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  }

  /** HMAC-sign the companyId so the OAuth `state` round-trip can't be forged. */
  private signState(companyId: number, purpose: DrivePurpose = 'content'): string {
    const secret = this.config.get<string>('JWT_SECRET') || 'dev';
    const payload = `${companyId}.${Date.now()}.${purpose}`;
    const mac = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('base64url');
    return `${Buffer.from(payload).toString('base64url')}.${mac}`;
  }

  verifyState(state: string): { companyId: number; purpose: DrivePurpose } | null {
    try {
      const secret = this.config.get<string>('JWT_SECRET') || 'dev';
      const [b64, mac] = state.split('.');
      if (!b64 || !mac) return null;
      const payload = Buffer.from(b64, 'base64url').toString('utf8');
      const expected = crypto
        .createHmac('sha256', secret)
        .update(payload)
        .digest('base64url');
      if (
        mac.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
      ) {
        return null;
      }
      const [idStr, at, what] = payload.split('.');
      const id = Number(idStr);
      if (!Number.isInteger(id)) return null;
      const purpose: DrivePurpose = what === 'growth' || what === 'pick' ? what : 'content';
      if (purpose === 'pick' && Date.now() - Number(at) > PICK_STATE_MS) return null;
      return { companyId: id, purpose };
    } catch {
      return null;
    }
  }

  /** Consent URL for a tenant to connect their Google Drive. */
  getAuthUrl(companyId: number, purpose: DrivePurpose = 'content'): string {
    const client = this.oauthClient();
    return client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent', // force a refresh_token every time
      include_granted_scopes: true,
      scope: [
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
      state: this.signState(companyId, purpose),
    });
  }

  /**
   * Google's own file chooser ("one pick"): the person picks files in Google and
   * comes back to the same callback. It only takes the drive.file scope alone. The
   * grant is for this app + account, so the stored sign-in can read the picked files.
   */
  getPickUrl(companyId: number, email: string | null): string {
    const { clientId, redirectUri } = this.creds();
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file',
      access_type: 'online',
      prompt: 'consent',
      trigger_onepick: 'true',
      allow_multiple: 'true',
      mimetypes: PICK_MIMES.join(','),
      state: this.signState(companyId, 'pick'),
      ...(email ? { login_hint: email } : {}),
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
  }

  /**
   * Picked files → Creatives library. They stay as private as they were: we never
   * change sharing, and keep only a small preview picture. Returns how many were added.
   */
  async addPicked(companyId: number, code: string, ids: string[]): Promise<number> {
    await this.oauthClient().getToken(code); // completes the grant; the token itself is not kept
    const ctx = await this.driveFor(companyId);
    if (!ctx) throw new BadRequestException('Google Drive is not connected');
    let added = 0;
    for (const fileId of ids) {
      try {
        const { data: f } = await ctx.drive.files.get({ fileId, fields: 'id,name,mimeType,createdTime,thumbnailLink' });
        if (!f.mimeType || !PICK_MIMES.includes(f.mimeType)) continue;
        const data = {
          source: 'drive',
          page_id: PICKED,
          ig_user_id: '',
          kind: f.mimeType.startsWith('video/') ? 'video' : 'photo',
          caption: fileTitle(f.name),
          permalink: `https://drive.google.com/file/d/${fileId}/view`,
          thumb_url: await this.preview(companyId, f.thumbnailLink),
          posted_at: f.createdTime ? new Date(f.createdTime) : new Date(),
        };
        const where = { company_id: companyId, account_id: 0, external_id: fileId };
        // Already there (picked before, or a Content board file): leave it as it is.
        if (!(await this.prisma.growthPost.count({ where }))) await this.prisma.growthPost.create({ data: { ...where, ...data } });
        added++;
      } catch (e) {
        this.logger.warn(`[gdrive] picked file not readable (company ${companyId}): ${(e as Error).message}`);
      }
    }
    return added;
  }

  /** Google's preview links live a few hours, so the small picture is kept. */
  private async preview(companyId: number, link: string | null | undefined): Promise<string | null> {
    if (!link || !/^https:\/\/[\w-]+\.googleusercontent\.com\//.test(link)) return null;
    try {
      const res = await fetch(link.replace(/=s\d+$/, '=s640'), { signal: AbortSignal.timeout(15_000) });
      const type = res.headers.get('content-type') ?? '';
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!res.ok || !/^image\/(jpeg|png|webp)/.test(type) || bytes.length > 3_000_000) return null;
      return this.media.saveBuffer(bytes, type.split(';')[0], companyId).webPath;
    } catch {
      return null;
    }
  }

  /** Exchange the OAuth code, persist the encrypted refresh token + root folder. */
  async handleCallback(companyId: number, code: string): Promise<void> {
    if (this.encryption.isUsingPlaceholderKey()) {
      throw new ServiceUnavailableException(
        'Server encryption key not configured — refusing to store Drive credentials',
      );
    }
    const client = this.oauthClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.refresh_token) {
      // Happens when the user already granted before and Google omits it.
      throw new BadRequestException(
        'Google did not return a refresh token. Disconnect the app in your Google account and reconnect.',
      );
    }
    client.setCredentials(tokens);

    // Best-effort email (display only).
    let email: string | null = null;
    try {
      const oauth2 = google.oauth2({ version: 'v2', auth: client });
      const info = await oauth2.userinfo.get();
      email = info.data.email ?? null;
    } catch {
      /* non-fatal */
    }

    // Create the per-tenant root folder.
    const drive = google.drive({ version: 'v3', auth: client });
    const folder = await drive.files.create({
      requestBody: {
        name: this.ROOT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      },
      fields: 'id',
    });
    const folderId = folder.data.id ?? null;

    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        gdrive_refresh_token_encrypted: this.encryption.encrypt(
          tokens.refresh_token,
        ),
        gdrive_email: email,
        gdrive_folder_id: folderId,
        gdrive_connected_at: new Date(),
      },
    });
  }

  async disconnect(companyId: number): Promise<void> {
    await this.prisma.company.update({
      where: { id: companyId },
      data: {
        gdrive_refresh_token_encrypted: null,
        gdrive_email: null,
        gdrive_folder_id: null,
        gdrive_connected_at: null,
      },
    });
  }

  async status(
    companyId: number,
  ): Promise<{ connected: boolean; email: string | null; connectedAt: Date | null }> {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        gdrive_refresh_token_encrypted: true,
        gdrive_email: true,
        gdrive_connected_at: true,
      },
    });
    return {
      connected: !!c?.gdrive_refresh_token_encrypted,
      email: c?.gdrive_email ?? null,
      connectedAt: c?.gdrive_connected_at ?? null,
    };
  }

  /** Authed Drive client from the stored refresh token (null if not connected). */
  private async driveFor(companyId: number) {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { gdrive_refresh_token_encrypted: true, gdrive_folder_id: true },
    });
    if (!c?.gdrive_refresh_token_encrypted) return null;
    let refreshToken: string;
    try {
      refreshToken = this.encryption.decrypt(c.gdrive_refresh_token_encrypted);
    } catch (e) {
      this.logger.error(`[gdrive] decrypt failed for company ${companyId}`, e);
      return null;
    }
    const client = this.oauthClient();
    client.setCredentials({ refresh_token: refreshToken });
    return {
      drive: google.drive({ version: 'v3', auth: client }),
      folderId: c.gdrive_folder_id,
    };
  }

  /**
   * Create a named subfolder inside the tenant's content root. Returns the new
   * folder id, or null when Drive isn't connected (caller then files to root).
   */
  async createFolder(companyId: number, name: string): Promise<string | null> {
    const ctx = await this.driveFor(companyId);
    if (!ctx) return null;
    const { drive, folderId } = ctx;
    const folder = await drive.files.create({
      requestBody: {
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(folderId ? { parents: [folderId] } : {}),
      },
      fields: 'id',
    });
    return folder.data.id ?? null;
  }

  /** Rename an existing Drive folder (best-effort; a hiccup never blocks). */
  async renameFolder(
    companyId: number,
    driveFolderId: string,
    name: string,
  ): Promise<void> {
    try {
      const ctx = await this.driveFor(companyId);
      if (!ctx) return;
      await ctx.drive.files.update({
        fileId: driveFolderId,
        requestBody: { name },
      });
    } catch (e) {
      this.logger.warn(`[gdrive] folder rename failed for ${driveFolderId}`, e);
    }
  }

  /**
   * Upload a buffer into the tenant's content folder and make it
   * link-viewable. Returns the Drive fileId. The caller keeps nothing on disk.
   * `parentFolderId` overrides the tenant root (used to file into a campaign /
   * folder's own subfolder); null/omitted falls back to the root folder.
   */
  async upload(
    companyId: number,
    buffer: Buffer,
    mime: string,
    name: string,
    parentFolderId?: string | null,
  ): Promise<{ fileId: string }> {
    const ctx = await this.driveFor(companyId);
    if (!ctx) {
      throw new BadRequestException('Google Drive is not connected');
    }
    const { drive, folderId } = ctx;
    const parent = parentFolderId ?? folderId;
    const created = await drive.files.create({
      requestBody: {
        name,
        ...(parent ? { parents: [parent] } : {}),
      },
      media: { mimeType: mime, body: Readable.from(buffer) },
      fields: 'id',
    });
    const fileId = created.data.id;
    if (!fileId) throw new ServiceUnavailableException('Drive upload failed');

    // Share "anyone with the link → reader" so the viewer's browser streams
    // the bytes/thumbnail straight from Google (never through our VPS).
    try {
      await drive.permissions.create({
        fileId,
        requestBody: { type: 'anyone', role: 'reader' },
      });
    } catch (e) {
      this.logger.warn(`[gdrive] permission set failed for ${fileId}`, e);
    }
    return { fileId };
  }

  /** Best-effort delete when a content item is removed. */
  /** Download a Drive file's bytes (publishing content to Facebook / Instagram). */
  async downloadBytes(
    companyId: number,
    fileId: string,
    maxBytes = 300 * 1024 * 1024,
  ): Promise<{ buffer: Buffer; mime: string; name: string }> {
    const ctx = await this.driveFor(companyId);
    if (!ctx) throw new BadRequestException('Google Drive is not connected');
    const meta = await ctx.drive.files.get({ fileId, fields: 'name,mimeType,size' });
    const size = Number(meta.data.size ?? 0);
    if (size > maxBytes) throw new BadRequestException('This file is too large to publish');
    const res = await ctx.drive.files.get({ fileId, alt: 'media' }, { responseType: 'arraybuffer' });
    return {
      buffer: Buffer.from(res.data as ArrayBuffer),
      mime: meta.data.mimeType ?? 'application/octet-stream',
      name: meta.data.name ?? fileId,
    };
  }

  async deleteFile(companyId: number, fileId: string): Promise<void> {
    try {
      const ctx = await this.driveFor(companyId);
      if (!ctx) return;
      await ctx.drive.files.delete({ fileId });
    } catch (e) {
      this.logger.warn(`[gdrive] delete failed for ${fileId}`, e);
    }
  }
}
