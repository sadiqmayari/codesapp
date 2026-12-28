import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { SharedStateService } from '../../../common/services/shared-state.service';
import { ShopifyService } from '../shopify/shopify.service';
import { WooCommerceService } from './woocommerce.service';
import { normalizeSite, returnUrl, sameSite, sha256, verifierMatches } from './woo-plugin.util';

const CODE_TTL_SEC = 600;

interface Pending {
  companyId: number;
  userId: number;
  site: string;
  name: string;
  challenge: string;
  used?: boolean;
}

/**
 * One-click connection for the CodesApp WordPress plugin.
 *
 * 1. The plugin opens /connect/woocommerce with its site + a challenge.
 * 2. An owner/admin approves -> a one-time code goes back to that site's wp-admin.
 * 3. The plugin's server swaps code + verifier + its new API key for the webhook
 *    address and signing secret. No key or secret ever passes through a browser.
 */
@Injectable()
export class WooPluginService {
  private readonly logger = new Logger(WooPluginService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly state: SharedStateService,
    private readonly shopify: ShopifyService,
    private readonly woo: WooCommerceService,
    private readonly config: ConfigService,
  ) {}

  private site(raw: string): string {
    const site = normalizeSite(raw);
    if (!site) throw new BadRequestException('This store address can’t be connected. It must be a public https address.');
    return site;
  }

  private async existing(companyId: number, site: string) {
    const rows = await this.prisma.shopifyStore.findMany({
      where: { company_id: companyId, provider: 'woocommerce' },
      select: { id: true, base_url: true, label: true },
    });
    return rows.find((r) => sameSite(r.base_url, site)) ?? null;
  }

  /** What the approval page shows. */
  async preview(companyId: number, dto: { site: string; return: string }) {
    const site = this.site(dto.site);
    if (!returnUrl(site, dto.return, {})) throw new BadRequestException('This connection request is not valid. Start again from WordPress.');
    const [company, found] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { company_name: true } }),
      this.existing(companyId, site),
    ]);
    return { site, workspace: company?.company_name ?? '', reconnect: !!found };
  }

  async approve(
    user: { companyId: number; userId: number },
    dto: { site: string; return: string; state: string; challenge: string; name?: string },
  ): Promise<{ redirect: string }> {
    const site = this.site(dto.site);
    const code = randomBytes(32).toString('hex');
    const redirect = returnUrl(site, dto.return, { ca_code: code, ca_state: dto.state });
    if (!redirect) throw new BadRequestException('This connection request is not valid. Start again from WordPress.');
    const pending: Pending = {
      companyId: user.companyId,
      userId: user.userId,
      site,
      name: (dto.name ?? '').trim().slice(0, 100),
      challenge: dto.challenge,
    };
    await this.state.set(`woo-plugin:${sha256(code)}`, pending, CODE_TTL_SEC);
    return { redirect };
  }

  async exchange(dto: {
    code: string;
    verifier: string;
    site: string;
    consumerKey: string;
    consumerSecret: string;
    pluginVersion?: string;
  }) {
    const key = `woo-plugin:${sha256(dto.code)}`;
    const p = await this.state.get<Pending>(key);
    const expired = 'This connection request has expired. Please click Connect again.';
    if (!p || p.used || !verifierMatches(dto.verifier, p.challenge) || !sameSite(p.site, dto.site)) {
      throw new BadRequestException(expired);
    }
    await this.state.set(key, { ...p, used: true }, CODE_TTL_SEC);

    const secret = randomBytes(32).toString('hex');
    const found = await this.existing(p.companyId, p.site);
    let storeId: number;
    if (found) {
      await this.shopify.updateStore(p.companyId, found.id, {
        baseUrl: p.site,
        consumerKey: dto.consumerKey,
        consumerSecret: dto.consumerSecret,
        webhookSecret: secret,
        status: 'active',
      });
      storeId = found.id;
    } else {
      const created = await this.shopify.addStore(p.companyId, {
        provider: 'woocommerce',
        label: p.name || undefined,
        baseUrl: p.site,
        consumerKey: dto.consumerKey,
        consumerSecret: dto.consumerSecret,
        webhookSecret: secret,
      });
      storeId = created.id;
    }
    const store = await this.prisma.shopifyStore.update({
      where: { id: storeId },
      data: { plugin_version: dto.pluginVersion?.slice(0, 20) ?? null, webhook_refused_at: null },
      select: { webhook_key: true, company: { select: { company_name: true } } },
    });
    await this.prisma.auditLog
      .create({
        data: {
          company_id: p.companyId,
          user_id: p.userId,
          action: 'store.plugin_connected',
          entity: 'store',
          entity_id: storeId,
        },
      })
      .catch((e) => this.logger.warn(`audit: ${(e as Error)?.message}`));

    const apiReachable = await this.woo.canRead(p.companyId, storeId);
    if (apiReachable) await this.woo.requestOrderImport(p.companyId, storeId).catch(() => undefined);
    this.logger.log(`Woo plugin connected: company ${p.companyId}, store ${storeId}, api ${apiReachable ? 'ok' : 'BLOCKED'}`);

    const origin = (this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk').replace(/\/+$/, '');
    return {
      webhookUrl: `${origin}/webhooks/woocommerce/${store.webhook_key}`,
      webhookSecret: secret,
      workspace: store.company.company_name,
      apiReachable,
    };
  }
}
