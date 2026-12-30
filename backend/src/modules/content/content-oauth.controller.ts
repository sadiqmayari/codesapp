import { Controller, Get, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { GDriveService } from './gdrive.service';
import { pickedIds } from '../growth/posts/drive-posts';

/**
 * PUBLIC (no guards) — Google's OAuth redirect lands here. The tenant is
 * resolved from the HMAC-signed `state` (not from a session), so no auth
 * guard is needed/possible. Lives under the global /api prefix:
 *   GET /api/content/oauth/callback?code=...&state=...
 * Always finishes by redirecting the human back into the app.
 */
@Controller('content/oauth')
export class ContentOAuthController {
  constructor(
    private readonly gdrive: GDriveService,
    private readonly config: ConfigService,
  ) {}

  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string | undefined,
    @Query('picked_file_ids') picked: string | undefined,
    @Res() res: Response,
  ) {
    const base = (this.config.get<string>('APP_URL') || '').replace(/\/$/, '');
    const from = state ? this.gdrive.verifyState(state) : null;
    const page = from && from.purpose !== 'content' ? '/growth/creatives' : '/content';
    const back = (status: string) => `${base}${page}?drive=${status}`;

    if (error) return res.redirect(back('denied'));
    if (!from || !code) return res.redirect(back('error'));
    const { companyId } = from;
    if (from.purpose === 'pick') {
      const ids = pickedIds(picked);
      if (!ids.length) return res.redirect(back('denied'));
      try {
        const added = await this.gdrive.addPicked(companyId, code, ids);
        // None readable = the files were picked in another Google account than the connected one.
        return res.redirect(added ? `${back('added')}&n=${added}` : back('other_account'));
      } catch {
        return res.redirect(back('error'));
      }
    }

    try {
      await this.gdrive.handleCallback(companyId, code);
      return res.redirect(back('connected'));
    } catch {
      return res.redirect(back('error'));
    }
  }
}
