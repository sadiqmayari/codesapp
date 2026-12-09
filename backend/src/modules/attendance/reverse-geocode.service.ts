import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../common/services/cache.service';

const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';
// Nominatim's usage policy: an identifying User-Agent, max 1 request/second.
const USER_AGENT = 'CodesApp/1.0 (+https://apps.codentra.pk)';
const MIN_GAP_MS = 1100;
const TIMEOUT_MS = 5000;
const TTL_OK_S = 30 * 86_400;
const TTL_FAIL_S = 600;

/**
 * Coordinates → a short street address via OpenStreetMap (free, no key).
 * Best-effort: never throws, returns null on any failure. Results are cached
 * ~30 days per ~50 m cell, so a whole office checking in costs one lookup.
 */
@Injectable()
export class ReverseGeocodeService {
  private readonly log = new Logger(ReverseGeocodeService.name);
  private chain: Promise<unknown> = Promise.resolve();
  private last = 0;

  constructor(private readonly cache: CacheService) {}

  async address(lat: number, lng: number): Promise<string | null> {
    // ~0.0005° ≈ 50 m cell.
    const key = `revgeo:${(Math.round(lat * 2000) / 2000).toFixed(4)}:${(Math.round(lng * 2000) / 2000).toFixed(4)}`;
    const hit = this.cache.get<string>(key);
    if (hit !== undefined) return hit || null;
    const run = this.chain.then(() => this.fetchOne(lat, lng));
    this.chain = run.catch(() => undefined);
    const addr = await run.catch(() => null);
    this.cache.set(key, addr ?? '', addr ? TTL_OK_S : TTL_FAIL_S);
    return addr;
  }

  private async fetchOne(lat: number, lng: number): Promise<string | null> {
    const wait = this.last + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    const url = `${NOMINATIM}?format=jsonv2&zoom=17&addressdetails=1&accept-language=en&lat=${lat}&lon=${lng}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: ctrl.signal });
      if (!res.ok) {
        this.log.warn(`reverse geocode ${res.status}`);
        return null;
      }
      const j = (await res.json()) as { display_name?: string; address?: Record<string, string> };
      return formatAddress(j.address) ?? (j.display_name ? j.display_name.slice(0, 255) : null);
    } catch (e) {
      this.log.warn(`reverse geocode failed: ${(e as Error).message}`);
      return null;
    } finally {
      clearTimeout(t);
    }
  }
}

/** "Block 17, Gulberg Town, Karachi, Sindh, Pakistan" from Nominatim parts. */
export function formatAddress(a?: Record<string, string>): string | null {
  if (!a) return null;
  const parts = [
    a.road && a.house_number ? `${a.house_number} ${a.road}` : a.road,
    a.neighbourhood || a.quarter || a.suburb,
    a.city_district || a.town_district,
    a.city || a.town || a.village || a.county,
    a.state,
    a.country,
  ].filter((p): p is string => !!p && p.trim().length > 0);
  const seen = new Set<string>();
  const uniq = parts.filter((p) => (seen.has(p) ? false : (seen.add(p), true)));
  return uniq.length ? uniq.join(', ').slice(0, 255) : null;
}
