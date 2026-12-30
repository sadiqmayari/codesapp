import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { CacheService } from '../../common/services/cache.service';
import { MetaClientService } from '../inbox/meta-client.service';

const MAX_SKEW_SEC = 300;
const PER_NUMBER = 5;
const PER_NUMBER_WINDOW_SEC = 900;

/**
 * One-time codes for the Yummy Gummy 2027 quiz. The quiz server makes and
 * checks the code; this only delivers it from the tenant's own WhatsApp number,
 * so the Meta token never leaves CodesApp. Signed like /api/public/leads:
 *   X-Codentra-Timestamp: <unix seconds>
 *   X-Codentra-Signature: hex HMAC-SHA256(PUBLIC_OTP_SECRET, `${timestamp}.${rawBody}`)
 * The caller chooses only the number and the 6 digits. Company and template come
 * from env, so the key cannot send anything else. Any env var unset = 503 (off).
 * Codes are never logged or stored, and no contact or conversation is created.
 */
@Injectable()
export class PublicOtpService {
  private readonly logger = new Logger(PublicOtpService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly cache: CacheService,
    private readonly meta: MetaClientService,
  ) {}

  async send(
    rawBody: Buffer | undefined,
    timestamp: string | undefined,
    signature: string | undefined,
    body: { to?: unknown; code?: unknown },
  ): Promise<{ sent: true }> {
    const secret = this.config.get<string>('PUBLIC_OTP_SECRET');
    const companyId = Number(this.config.get<string>('PUBLIC_OTP_COMPANY_ID'));
    const template = this.config.get<string>('PUBLIC_OTP_TEMPLATE');
    if (!secret || secret.length < 32 || !Number.isInteger(companyId) || companyId <= 0 || !template) {
      throw new ServiceUnavailableException('Code sending is not configured');
    }
    this.verify(secret, rawBody, timestamp, signature);

    const to = typeof body?.to === 'string' ? body.to : '';
    const code = typeof body?.code === 'string' ? body.code : '';
    if (!/^923\d{9}$/.test(to) || !/^\d{6}$/.test(code)) {
      throw new BadRequestException('A Pakistani mobile number and a 6-digit code are required');
    }

    const windowId = Math.floor(Date.now() / (PER_NUMBER_WINDOW_SEC * 1000));
    const key = `otp:to:${to}:${windowId}`;
    const n = (this.cache.get<number>(key) ?? 0) + 1;
    this.cache.set(key, n, PER_NUMBER_WINDOW_SEC + 5);
    if (n > PER_NUMBER) {
      throw new HttpException('Too many codes for this number', HttpStatus.TOO_MANY_REQUESTS);
    }

    const from = await this.meta.resolveSendNumber(companyId);
    if (!from) throw new ServiceUnavailableException('No WhatsApp number is connected');
    try {
      await this.meta.sendMessage(
        companyId,
        from.phoneNumberId,
        {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: template,
            language: { code: this.config.get<string>('PUBLIC_OTP_TEMPLATE_LANG') || 'en' },
            // Meta requires the code twice for authentication templates: in the text and in the copy button.
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
            ],
          },
        },
        from.whatsappNumberId,
      );
    } catch (err) {
      this.logger.error(`Quiz code not sent (company ${companyId}): ${(err as Error)?.message ?? err}`.split(code).join('******'));
      throw new BadGatewayException('WhatsApp did not accept the message');
    }
    return { sent: true };
  }

  private verify(secret: string, rawBody: Buffer | undefined, timestamp: string | undefined, signature: string | undefined): void {
    const ts = Number(timestamp);
    if (!timestamp || !Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SEC) {
      throw new UnauthorizedException('Stale or missing timestamp');
    }
    if (!rawBody || !signature) throw new UnauthorizedException('Missing signature');
    const want = createHmac('sha256', secret).update(`${timestamp}.${rawBody.toString('utf8')}`).digest();
    const got = Buffer.from(String(signature), 'hex');
    if (want.length !== got.length || !timingSafeEqual(want, got)) {
      throw new UnauthorizedException('Bad signature');
    }
    // A captured request cannot be sent again while its timestamp is still fresh.
    const seen = `otp:sig:${want.toString('hex')}`;
    if (this.cache.get(seen)) throw new UnauthorizedException('Already used');
    this.cache.set(seen, 1, MAX_SKEW_SEC * 2);
  }
}
