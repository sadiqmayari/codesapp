import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { resolveBrand, resolveSettings, type GlBrand, type GlSettings } from '../gl-settings';
import { resolveWallet, type WalletConfig } from '../wallet';
import { resolveLaunch, resolveSprint, type LaunchState, type SprintConfig } from '../sprint';

export interface GlProfileView {
  companyId: number;
  companyName: string;
  timezone: string;
  brand: GlBrand;
  settings: GlSettings;
  launch: LaunchState;
  sprint: SprintConfig;
  wallet: WalletConfig;
  lastRunAt: Date | null;
  lastPlanWeek: string | null;
}

/**
 * The one place gl_profiles is read and written. Every JSON column goes
 * through its pure resolver, so a half-saved or old blob is always safe.
 */
@Injectable()
export class GlProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(companyId: number): Promise<GlProfileView> {
    const [row, co] = await Promise.all([
      this.prisma.glProfile.findUnique({ where: { company_id: companyId } }),
      this.prisma.company.findUnique({ where: { id: companyId }, select: { company_name: true, timezone: true, logo_url: true } }),
    ]);
    const brand = resolveBrand(row?.brand, co?.company_name ?? '');
    if (!brand.logoWebPath && co?.logo_url) brand.logoWebPath = co.logo_url;
    return {
      companyId,
      companyName: co?.company_name ?? '',
      timezone: co?.timezone || 'Asia/Karachi',
      brand,
      settings: resolveSettings(row?.settings),
      launch: resolveLaunch(row?.launch),
      sprint: resolveSprint(row?.sprint),
      wallet: resolveWallet(row?.wallet),
      lastRunAt: row?.last_run_at ?? null,
      lastPlanWeek: row?.last_plan_week ?? null,
    };
  }

  /** Merge a partial patch into one JSON column, re-resolve, store. */
  async patch(companyId: number, column: 'brand' | 'settings' | 'launch' | 'sprint' | 'wallet', patch: Record<string, unknown>) {
    const row = await this.prisma.glProfile.findUnique({ where: { company_id: companyId } });
    const current = (row?.[column] as Record<string, unknown> | null) ?? {};
    const merged = { ...current, ...patch };
    const resolved =
      column === 'brand' ? resolveBrand(merged)
        : column === 'settings' ? resolveSettings(mergeDeep(current, patch))
          : column === 'launch' ? resolveLaunch(mergeDeep(current, patch))
            : column === 'sprint' ? resolveSprint(merged)
              : resolveWallet(merged);
    const data = { [column]: resolved as unknown as Prisma.InputJsonValue };
    await this.prisma.glProfile.upsert({
      where: { company_id: companyId },
      create: { company_id: companyId, ...data },
      update: data,
    });
    return this.get(companyId);
  }

  async markRun(companyId: number, planWeek?: string) {
    await this.prisma.glProfile.upsert({
      where: { company_id: companyId },
      create: { company_id: companyId, last_run_at: new Date(), last_plan_week: planWeek ?? null },
      update: { last_run_at: new Date(), ...(planWeek ? { last_plan_week: planWeek } : {}) },
    });
  }

  /** Tick a launch step done (idempotent). */
  async launchDone(companyId: number, step: string) {
    const p = await this.get(companyId);
    if (p.launch.done[step]) return;
    await this.patch(companyId, 'launch', { done: { ...p.launch.done, [step]: new Date().toISOString().slice(0, 10) } });
  }
}

function mergeDeep(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const cur = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)
      ? mergeDeep(cur as Record<string, unknown>, v as Record<string, unknown>)
      : v;
  }
  return out;
}
