import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CourierType, ShipmentStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  BookShipmentInput,
  BookShipmentResult,
  CourierAdapter,
  CourierLabelResult,
  GenerateLoadsheetResult,
  ShipperAdviceAction,
  TrackingCheckpoint,
  TrackingProbe,
  UnmappedCourierStatusError,
} from './courier-adapter.interface';

/**
 * DEX (Daraz Express) — 8th courier. Booking goes through the Daraz Open
 * Platform "EPIS" Logistics API (cid=18) with CodesApp's ONE platform app
 * (DARAZ_APP_KEY / DARAZ_APP_SECRET); every tenant is a seller under that app,
 * identified by `shipper.externalSellerId` (linked once with an OTP from the
 * Lazada/Daraz logistics website — `linkSeller`). Field spec:
 * `Courier api Docs/DEX-EPIS-API-spec.txt`.
 *
 * Flow: book = `packages` (EpisPackageCreation — creates the package and returns
 * the tracking number AND the packageCode; DEX IT, 2026-12-07: `consign` returns
 * no packageCode) → generateLoadsheet = `packages/rts` per parcel (ready to ship → DEX
 * picks up); CodesApp prints its own manifest. Labels = `packages/awb` (PDF URL,
 * 5-min TTL, fetched straight away). Advice = `packages/reattempt`. Status =
 * the GLOBAL push webhook (/webhooks/couriers/dex) + `packages/history` pull.
 * Cancel / label / advice need the packageCode: stored at booking in
 * `shipments.courier_ref` (history is not open to our app — UNAUTHORIZED_ACCESS).
 */

export interface DexCredentials {
  /** Our seller id at DEX (`shipper.externalSellerId`). Set on save: CA<companyId>. */
  externalSellerId?: string;
  /** ISO time the OTP link succeeded. */
  linkedAt?: string;
  /** One-time code from the DEX/Lazada logistics website (consumed on save). */
  otp?: string;
  /** Daraz-side seller id seen in pushes (`eposSellerId`) — routes the global webhook. */
  darazSellerId?: string;
  warehouseCode?: string;
  warehouseName?: string;
  pickupName?: string;
  pickupPhone?: string;
  pickupAddress?: string;
  pickupCity?: string;
  /** Daraz level-4 address id of the pickup address (optional). */
  pickupAddressId?: string;
  deliveryOption?: string; // standard | economy
  defaultWeightGrams?: string;
  defaultLengthCm?: string;
  defaultWidthCm?: string;
  defaultHeightCm?: string;
  openBox?: string; // 'true' | 'false'
  itemCategory?: string;
}

const DEFAULT_BASE = 'https://api.daraz.pk/rest';
const TIMEOUT_MS = 30_000;

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const truthy = (v: unknown) => v === true || /^(true|1|yes|on)$/i.test(str(v));

/** Daraz IOP signature: HMAC-SHA256(secret, apiPath + Σ sorted(key+value)), upper hex. */
export function iopSign(apiPath: string, params: Record<string, string>, secret: string): string {
  const base =
    apiPath +
    Object.keys(params)
      .filter((k) => k !== 'sign')
      .sort()
      .map((k) => `${k}${params[k]}`)
      .join('');
  return crypto.createHmac('sha256', secret).update(base, 'utf8').digest('hex').toUpperCase();
}

/** Pakistani mobile → 92XXXXXXXXXX (DEX samples use the 92 prefix). */
export function dexPhone(raw: string): string {
  let d = str(raw).replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = `92${d.slice(1)}`;
  if (d.length === 10 && d.startsWith('3')) d = `92${d}`;
  return d;
}

/** Order name → DEX externalOrderId ("#1042" stays "#1042"), plus a re-book suffix. */
export function dexExternalOrderId(orderName: string, attempt = 1): string {
  // The order number exactly as the store shows it, "#" included ("#61676") —
  // that's the reference Sois/DEX look up in the DEX portal (owner, 2026-12-07).
  const base = str(orderName) || 'order';
  return attempt > 1 ? `${base}-${attempt}` : base;
}

/** Human text for a failed EPIS / gateway reply. */
export function dexErrorText(j: any): string {
  if (!j || typeof j !== 'object') return str(j).slice(0, 300) || 'no reply';
  const parts: string[] = [];
  const msg = str(j.errorMessage ?? j.message ?? j.msg);
  if (msg) parts.push(msg);
  const errs = Array.isArray(j.errors) ? j.errors : [];
  for (const e of errs.slice(0, 5)) {
    const t = [str(e?.field).replace(/^\$\./, ''), str(e?.errorMessage)].filter(Boolean).join(': ');
    if (t && !parts.includes(t)) parts.push(t);
  }
  const code = str(j.errorCode ?? (j.code && j.code !== '0' ? j.code : ''));
  if (code && !parts.length) parts.push(code);
  return parts.join('; ') || JSON.stringify(j).slice(0, 300);
}

/** EPIS success: `success:true`, or a gateway `code:"0"` with no explicit failure. */
export function dexOk(j: any): boolean {
  if (!j || typeof j !== 'object') return false;
  if (j.success === true || j.success === 'true') return true;
  if (j.success === false || j.success === 'false') return false;
  return str(j.code) === '0' && !j.errorCode && !j.errorMessage;
}

/**
 * DEX status vocabulary → ours. DEX hasn't published the full list yet; the
 * known Lazada/DEX codes are snake_case ("domestic_out_for_delivery"), so we
 * match by meaning. Order matters (returns before delivered, failures before
 * generic transit). Unknown → UnmappedCourierStatusError (surfaced, never lost).
 */
export function mapDexStatus(raw: string): ShipmentStatus {
  const s = str(raw).toLowerCase().replace(/[\s-]+/g, '_');
  if (!s) throw new UnmappedCourierStatusError('dex' as CourierType, raw);
  const has = (re: RegExp) => re.test(s);

  if (has(/cancel/)) return 'cancelled';
  // Return leg finished vs in motion.
  if (has(/return|rts_|_rts|rto|back_to_(seller|shipper|merchant)/) && !has(/ready_to_ship/)) {
    if (has(/(returned|return)_?(to_)?(seller|shipper|merchant|origin)?_?(delivered|received|completed|success)|delivered_to_(seller|shipper|merchant)|returned_to_(seller|shipper|merchant)|return_complete/)) {
      return 'returned';
    }
    return 'failed';
  }
  if (has(/lost|damage|scrap|disposed|destroy/)) return 'failed';
  if (has(/fail|attempt|undeliver|unsuccessful|refused|reject|not_home|unreachable|reschedul|hold|on_hold|awaiting_(seller|shipper)/)) {
    return 'attempted';
  }
  if (has(/delivered|delivery_success|completed$/)) return 'delivered';
  if (has(/out_for_delivery|ofd|on_delivery|with_rider|last_mile_dispatch/)) return 'out_for_delivery';
  if (has(/picked_up|pickup_success|pickedup|first_mile_(received|handover|handed_over)|handed_over|collected/)) {
    return 'picked_up';
  }
  if (has(/ready_to_ship|^rts$|pickup_(requested|scheduled|pending)|awaiting_pickup|packed/)) return 'ready_for_pickup';
  if (has(/transit|sort|hub|arriv|depart|dispatch|linehaul|line_haul|received|inbound|outbound|in_warehouse|at_(station|facility)|moving|shipped/)) {
    return 'in_transit';
  }
  if (has(/created|consign|pending|new|booked|confirmed|info_received|label/)) return 'booked';
  throw new UnmappedCourierStatusError('dex' as CourierType, raw);
}

export class DexHttpError extends Error {}

@Injectable()
export class DexAdapter implements CourierAdapter {
  readonly type: CourierType = 'dex' as CourierType;
  private readonly logger = new Logger(DexAdapter.name);
  /** trackingNumber → packageCode (also recoverable from `history`). */
  private readonly pkgCache = new Map<string, string>();

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  // ── Transport ───────────────────────────────────────────────────────────

  private appKey(): string {
    return str(this.config.get<string>('DARAZ_APP_KEY'));
  }
  private appSecret(): string {
    return str(this.config.get<string>('DARAZ_APP_SECRET'));
  }
  private base(): string {
    return (str(this.config.get<string>('DARAZ_API_URL')) || DEFAULT_BASE).replace(/\/+$/, '');
  }
  platformName(): string {
    return str(this.config.get<string>('DARAZ_PLATFORM_NAME')) || 'CodesApp';
  }

  /** True when the platform app keys are configured (else every call 503s). */
  isConfigured(): boolean {
    return !!this.appKey() && !!this.appSecret();
  }

  /** One signed EPIS call. Objects are sent as JSON strings (IOP convention). */
  async call(
    method: 'GET' | 'POST',
    apiPath: string,
    params: Record<string, unknown>,
  ): Promise<any> {
    if (!this.isConfigured()) {
      throw new Error('DEX is not configured on CodesApp yet (Daraz app key/secret missing) — contact CodesApp support.');
    }
    const api: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null) continue;
      api[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    const sys: Record<string, string> = {
      app_key: this.appKey(),
      timestamp: String(Date.now()),
      sign_method: 'sha256',
    };
    const sign = iopSign(apiPath, { ...sys, ...api }, this.appSecret());
    const url = new URL(this.base() + apiPath);
    const query = method === 'GET' ? { ...sys, ...api, sign } : { ...sys, sign };
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method,
        signal: ctrl.signal,
        headers:
          method === 'POST'
            ? { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }
            : undefined,
        body: method === 'POST' ? new URLSearchParams(api).toString() : undefined,
      });
      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        throw new DexHttpError(`DEX ${apiPath} HTTP ${res.status}: ${text.slice(0, 200)}`);
      }
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── Seller onboarding (not part of CourierAdapter) ─────────────────────

  /** Link the tenant's DEX account to CodesApp with the OTP from DEX's website. */
  async linkSeller(externalSellerId: string, otp: string): Promise<void> {
    const j = await this.call('POST', '/logistics/epis/customers/external_relationships_bundle', {
      externalSellerId,
      platformName: this.platformName(),
      otp: str(otp),
    });
    if (!dexOk(j)) throw new Error(`DEX rejected the link code: ${dexErrorText(j)}`);
  }

  // ── Booking ─────────────────────────────────────────────────────────────

  buildPackage(creds: DexCredentials, input: BookShipmentInput, attempt = 1): Record<string, unknown> {
    const sellerId = str(creds.externalSellerId) || `CA${input.companyId}`;
    const qtyTotal = Math.max(
      1,
      input.items?.reduce((n, i) => n + Math.max(1, Number(i.qty) || 1), 0) ||
        input.totalQuantity ||
        input.pieces ||
        1,
    );
    const goods = Math.max(0, Number(input.totalPrice ?? input.codAmount ?? 0));
    const unit = Math.round((goods / qtyTotal) * 100) / 100;
    const items = (input.items?.length
      ? input.items
      : [{ name: input.itemsDescription || 'Order items', qty: qtyTotal }]
    ).map((i, idx) => ({
      id: str(i.sku) || String(idx + 1),
      ...(str(i.sku) ? { sku: str(i.sku) } : {}),
      name: (str(i.name) || 'Item').slice(0, 250),
      quantity: Math.max(1, Number(i.qty) || 1),
      unitPrice: String(unit),
      paidPrice: String(unit),
      ...(str(creds.itemCategory) ? { category: str(creds.itemCategory) } : {}),
    }));
    const weight = Math.max(1, Number(creds.defaultWeightGrams) || 500);
    const dim = {
      length: String(Number(creds.defaultLengthCm) || 20),
      width: String(Number(creds.defaultWidthCm) || 15),
      height: String(Number(creds.defaultHeightCm) || 5),
      weight: String(weight),
    };
    const cod = Math.max(0, Math.round(Number(input.codAmount) || 0));
    const details = [input.destination.address1, input.destination.address2].map(str).filter(Boolean).join(', ');
    const notes = str(input.notes);
    return {
      packageType: 'Sales_order',
      externalOrderId: dexExternalOrderId(input.shopifyOrderName, attempt),
      platformOrderCreationTime: Date.now(),
      dangerousGood: false,
      items,
      shipper: {
        externalSellerId: sellerId,
        platformName: this.platformName(),
        ...(str(creds.warehouseCode) ? { externalWarehouseCode: str(creds.warehouseCode) } : {}),
        ...(str(creds.warehouseName) ? { warehouseName: str(creds.warehouseName) } : {}),
      },
      origin: {
        name: str(creds.pickupName),
        phone: dexPhone(str(creds.pickupPhone)),
        address: {
          details: str(creds.pickupAddress),
          ...(str(creds.pickupCity) ? { city: str(creds.pickupCity) } : {}),
          ...(str(creds.pickupAddressId) ? { id: str(creds.pickupAddressId) } : {}),
          type: 'work',
        },
      },
      destination: {
        name: str(input.destination.name).slice(0, 120),
        phone: dexPhone(input.destination.phone),
        ...(str(input.email) ? { email: str(input.email) } : {}),
        address: {
          details: details.slice(0, 500),
          city: str(input.destination.cityCode) || str(input.destination.city),
          type: 'home',
        },
      },
      payment: {
        totalAmount: String(cod > 0 ? cod : goods),
        currency: 'PKR',
        paymentType: cod > 0 ? 'COD' : 'NON-COD',
      },
      dimWeight: dim,
      options: {
        partnerOrderId: str(input.shopifyOrderName),
        ...(truthy(creds.openBox) ? { openBox: true } : {}),
        ...(notes ? { deliveryNote: notes.slice(0, 250) } : {}),
      },
      deliveryOption: str(creds.deliveryOption) === 'economy' ? 'economy' : 'standard',
    };
  }

  async bookShipment(creds: DexCredentials, input: BookShipmentInput): Promise<BookShipmentResult> {
    if (!str(creds.pickupName) || !str(creds.pickupPhone) || !str(creds.pickupAddress)) {
      throw new Error('DEX pickup details not configured — fill pickup name, phone and address in Settings › Couriers › DEX.');
    }
    // DEX keeps the FIRST package per externalOrderId (a re-push returns it), so a
    // retry after a lost reply is safe. A package that was cancelled at DEX can't
    // be re-used → book again with a -2/-3 suffix.
    for (let attempt = 1; attempt <= 5; attempt++) {
      const body = this.buildPackage(creds, input, attempt);
      const j = await this.call('POST', '/logistics/epis/packages', body);
      if (!dexOk(j)) {
        const text = dexErrorText(j);
        const retryable = j?.retryable === true || j?.retryable === 'true';
        throw new Error(`DEX booking failed: ${text}${retryable ? '' : ' (do not retry)'}`);
      }
      const d = j.data ?? {};
      const tn = str(d.trackingNumber);
      const pkg = str(d.packageCode);
      if (!tn) throw new Error(`DEX booking returned no tracking number: ${JSON.stringify(j).slice(0, 300)}`);
      if (pkg) this.pkgCache.set(tn, pkg);
      // Re-push of a cancelled package → try the next suffix.
      const status = await this.history(tn)
        .then((h) => str(h?.status))
        .catch(() => '');
      if (/cancel/i.test(status) && attempt < 5) continue;
      return { trackingNumber: tn, ...(pkg ? { courierRef: pkg } : {}), raw: j };
    }
    throw new Error('DEX booking failed: every order reference is already used by a cancelled package (do not retry)');
  }

  /** Ready-to-ship per parcel (DEX then picks up). CodesApp prints the manifest. */
  async generateLoadsheet(_creds: DexCredentials, trackingNumbers: string[]): Promise<GenerateLoadsheetResult> {
    const failed: Array<{ tn: string; error: string }> = [];
    for (const tn of trackingNumbers) {
      try {
        const j = await this.call('POST', '/logistics/epis/packages/rts', { trackingNumber: tn });
        // Already RTS / picked up is fine — only log a real rejection.
        if (!dexOk(j) && !/already|status/i.test(dexErrorText(j))) {
          failed.push({ tn, error: dexErrorText(j) });
        }
      } catch (err) {
        failed.push({ tn, error: (err as Error)?.message ?? 'error' });
      }
    }
    if (failed.length === trackingNumbers.length && trackingNumbers.length) {
      throw new Error(`DEX ready-to-ship failed: ${failed[0].error}`);
    }
    if (failed.length) this.logger.warn(`DEX rts partial failure: ${JSON.stringify(failed).slice(0, 500)}`);
    return { loadsheetId: `dex-manifest-${trackingNumbers.length}`, raw: { failed } };
  }

  // ── Package code / history ───────────────────────────────────────────────

  async history(trackingNumber: string, includeTimeline = false): Promise<any | null> {
    const j = await this.call('GET', '/logistics/epis/packages/history', {
      trackingNumber,
      includeTimeline,
    });
    if (!dexOk(j) || !j.data) return null;
    const pkg = str(j.data.packageCode);
    if (pkg) this.pkgCache.set(trackingNumber, pkg);
    return j.data;
  }

  async packageCode(trackingNumber: string): Promise<string> {
    const hit = this.pkgCache.get(trackingNumber);
    if (hit) return hit;
    const row = await this.prisma?.shipment
      .findFirst({
        where: { courier_type: 'dex' as CourierType, courier_tracking_number: trackingNumber, courier_ref: { not: null } },
        select: { courier_ref: true },
        orderBy: { id: 'desc' },
      })
      .catch(() => null);
    if (row?.courier_ref) {
      this.pkgCache.set(trackingNumber, row.courier_ref);
      return row.courier_ref;
    }
    const h = await this.history(trackingNumber).catch(() => null);
    const pkg = str(h?.packageCode);
    if (!pkg) throw new Error(`DEX has no package for tracking number ${trackingNumber}.`);
    return pkg;
  }

  // ── Cancel / labels / advice ─────────────────────────────────────────────

  async cancelShipment(_creds: DexCredentials, trackingNumber: string): Promise<{ ok: boolean; raw: unknown }> {
    const packageCode = await this.packageCode(trackingNumber);
    const j = await this.call('POST', '/logistics/epis/packages/cancel', {
      packageCode,
      reason: 'Cancelled by merchant',
    });
    return { ok: dexOk(j), raw: j };
  }

  async getLabels(_creds: DexCredentials, trackingNumbers: string[]): Promise<CourierLabelResult> {
    const parts: NonNullable<CourierLabelResult['parts']> = [];
    const raw: unknown[] = [];
    for (const tn of trackingNumbers) {
      try {
        const packageCode = await this.packageCode(tn);
        const j = await this.call('GET', '/logistics/epis/packages/awb', { packageCode, type: 'pdf' });
        const url = str(j?.data?.url);
        if (!dexOk(j) || !/^https?:\/\//i.test(url)) {
          raw.push({ tn, error: dexErrorText(j) });
          continue;
        }
        // The link expires after 5 minutes — keep the bytes.
        try {
          const r = await fetch(url);
          const buf = Buffer.from(await r.arrayBuffer());
          if (r.ok && buf.subarray(0, 4).toString() === '%PDF') parts.push({ trackingNumber: tn, pdfBuffer: buf });
          else parts.push({ trackingNumber: tn, url });
        } catch {
          parts.push({ trackingNumber: tn, url });
        }
      } catch (err) {
        raw.push({ tn, error: (err as Error)?.message ?? 'error' });
      }
    }
    if (!parts.length && raw.length) this.logger.warn(`DEX labels failed: ${JSON.stringify(raw).slice(0, 400)}`);
    return { parts, raw };
  }

  async sendShipperAdvice(
    _creds: DexCredentials,
    trackingNumber: string,
    action: ShipperAdviceAction,
    remarks: string,
  ): Promise<{ ok: boolean; raw: unknown; reference?: string }> {
    const packageCode = await this.packageCode(trackingNumber);
    const j = await this.call('POST', '/logistics/epis/packages/reattempt', {
      packageCode,
      feedbackType: action === 'return' ? 'RETURN' : 'REATTEMPT',
      ...(action === 'reattempt' ? { reAttemptDateTime: Date.now() + 24 * 3600_000 } : {}),
      sellerNote: str(remarks || (action === 'return' ? 'Please return to shipper' : 'Please re-attempt delivery')).slice(0, 250),
    });
    const ref = str(j?.traceId);
    return { ok: dexOk(j), raw: j, ...(ref ? { reference: ref } : {}) };
  }

  // ── Tracking ────────────────────────────────────────────────────────────

  static timeline(h: any): Array<{ status: string; at?: Date; detail?: string }> {
    const rows = Array.isArray(h?.timeline) ? h.timeline : [];
    return rows
      .map((t: any) => {
        const ms = Number(t?.processTime);
        return {
          status: str(t?.status),
          at: Number.isFinite(ms) && ms > 0 ? new Date(ms) : undefined,
          detail: [str(t?.location), str(t?.reasonCode), str(t?.driverName)].filter(Boolean).join(' · ') || undefined,
        };
      })
      .filter((e: { status: string }) => e.status)
      .sort((a: { at?: Date }, b: { at?: Date }) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  }

  async queryTrackingResult(_creds: DexCredentials, trackingNumber: string): Promise<TrackingProbe> {
    try {
      const h = await this.history(trackingNumber, true);
      if (!h) return { kind: 'none' };
      const ev = DexAdapter.timeline(h);
      const last = ev[ev.length - 1];
      const rawStatus = str(h.status) || last?.status;
      if (!rawStatus) return { kind: 'none' };
      let mapped: ShipmentStatus | undefined;
      try {
        mapped = mapDexStatus(rawStatus);
      } catch {
        mapped = undefined;
      }
      const waiting = h.notifyVasFdStorage === true || h.notifyVasFdStorage === 'true';
      return {
        kind: 'status',
        rawStatus,
        mapped,
        happenedAt: last?.at,
        reason: waiting ? 'Awaiting seller decision' : last?.detail,
      };
    } catch {
      return { kind: 'none' };
    }
  }

  async queryTracking(creds: DexCredentials, trackingNumber: string) {
    const p = await this.queryTrackingResult(creds, trackingNumber);
    return p.kind === 'status' ? { rawStatus: p.rawStatus, happenedAt: p.happenedAt, reason: p.reason } : null;
  }

  async queryTrackingHistory(_creds: DexCredentials, trackingNumber: string): Promise<TrackingCheckpoint[]> {
    try {
      const h = await this.history(trackingNumber, true);
      return DexAdapter.timeline(h).map((e) => ({
        status: e.status.replace(/_/g, ' '),
        detail: e.detail,
        at: e.at?.toISOString(),
      }));
    } catch {
      return [];
    }
  }

  mapStatus(rawStatus: string): ShipmentStatus {
    return mapDexStatus(rawStatus);
  }

  isAddressIssueReason(rawReason: string): boolean {
    return /address|wrong_location|incorrect_location|location_not_found|unreachable_area/i.test(rawReason);
  }

  isAwaitingShipperAdvice(rawStatus: string, reason?: string): boolean {
    return /awaiting seller|seller (decision|instruction|advice)|awaiting_(seller|shipper)|fd_storage|on_hold|hold_for/i.test(
      `${rawStatus} ${reason ?? ''}`,
    );
  }
}
