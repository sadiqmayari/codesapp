import { MODULE_REGISTRY, ModuleKey, isModuleKey } from './feature.constants';

/**
 * Pure module resolution (unit-tested in module-precedence.spec.ts).
 * Precedence per module key:
 *   1. per-tenant super-admin override  companies.feature_overrides[key] = 'on' | 'off'
 *   2. the tenant's PLAN includes it    subscriptions.modules (array of keys)
 *   3. legacy column                    companies.content_enabled / pr_enabled / inventory_enabled
 *   4. off
 * A sub-switch (growth_publish, payroll) is only on while its parent is on.
 */
export interface ModuleRow {
  feature_overrides: unknown;
  content_enabled?: boolean | null;
  pr_enabled?: boolean | null;
  inventory_enabled?: boolean | null;
  /** subscriptions.modules of the tenant's plan. */
  planModules?: unknown;
}

export type ModuleSource = 'override' | 'plan' | 'legacy' | 'off';

export interface ResolvedModules {
  modules: Record<ModuleKey, boolean>;
  /** Where each value came from — for the super-admin modules card. */
  source: Record<ModuleKey, ModuleSource>;
  /** Super-admin seat cap for WhatsApp calling (null = no cap). */
  callsMaxAgents: number | null;
}

/** Normalise a stored plan modules value → known keys only, no duplicates. */
export function planModuleKeys(raw: unknown): ModuleKey[] {
  if (!Array.isArray(raw)) return [];
  const out: ModuleKey[] = [];
  for (const k of raw) {
    if (typeof k === 'string' && isModuleKey(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

export function resolveModules(row: ModuleRow): ResolvedModules {
  const ov = (row.feature_overrides && typeof row.feature_overrides === 'object'
    ? row.feature_overrides
    : {}) as Record<string, unknown>;
  const plan = new Set(planModuleKeys(row.planModules));
  const modules = {} as Record<ModuleKey, boolean>;
  const source = {} as Record<ModuleKey, ModuleSource>;
  for (const def of MODULE_REGISTRY) {
    const v = ov[def.key];
    if (v === 'on' || v === 'off') {
      modules[def.key] = v === 'on';
      source[def.key] = 'override';
    } else if (plan.has(def.key)) {
      modules[def.key] = true;
      source[def.key] = 'plan';
    } else if (def.legacyColumn && row[def.legacyColumn]) {
      modules[def.key] = true;
      source[def.key] = 'legacy';
    } else {
      modules[def.key] = false;
      source[def.key] = 'off';
    }
  }
  for (const def of MODULE_REGISTRY) {
    if (def.parent && !modules[def.parent]) modules[def.key] = false;
  }
  const cap = Number(ov['calls_max_agents']);
  return {
    modules,
    source,
    callsMaxAgents: Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : null,
  };
}
