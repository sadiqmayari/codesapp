'use client';

import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { money } from '@/lib/format-number';
import type { CampaignNode } from '@/lib/growth';
import { useToast } from '@/components/toast';
import { useGrowth } from '@/components/growth/growth-filters';
import {
  BID_HINT,
  BID_LABEL,
  growthManageApi,
  type AttributionWindow,
  type BidStrategy,
  type ChangeLogRow,
  type EntityPatch,
  type EntitySettings,
  type OptimizationGoal,
} from '@/lib/growth-manage';
import { useStaged } from './staged';

/**
 * State and rules of the single campaign / ad set / ad sheet. The legacy
 * drawer and the new-design sheet both draw from this, so the logic exists once.
 */

const STRATEGIES: BidStrategy[] = ['LOWEST_COST_WITHOUT_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS', 'LOWEST_COST_WITH_BID_CAP'];

/** What each platform calls the normalised strategies (Google has no bid cap). */
export function strategyCopy(platform: string, valueFamily: boolean): { list: BidStrategy[]; label: Record<BidStrategy, string>; hint: Record<BidStrategy, string> } {
  if (platform === 'google') {
    return {
      list: ['LOWEST_COST_WITHOUT_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS'],
      label: { ...BID_LABEL, LOWEST_COST_WITHOUT_CAP: valueFamily ? 'Maximize conversion value' : 'Maximize conversions', COST_CAP: 'Target CPA', LOWEST_COST_WITH_MIN_ROAS: 'Target ROAS' },
      hint: {
        ...BID_HINT,
        LOWEST_COST_WITHOUT_CAP: 'Google spends the budget to get the most conversions (or value). Best while learning.',
        COST_CAP: 'Maximize conversions while keeping the average cost per conversion near a target.',
        LOWEST_COST_WITH_MIN_ROAS: 'Maximize conversion value while aiming for a return on ad spend.',
      },
    };
  }
  if (platform === 'tiktok') {
    return {
      list: STRATEGIES,
      label: { ...BID_LABEL, LOWEST_COST_WITHOUT_CAP: 'Maximum delivery', COST_CAP: 'Cost cap', LOWEST_COST_WITH_MIN_ROAS: 'Minimum ROAS', LOWEST_COST_WITH_BID_CAP: 'Bid cap' },
      hint: { ...BID_HINT, LOWEST_COST_WITH_MIN_ROAS: 'Keep return on ad spend above a floor (value optimisation).' },
    };
  }
  return { list: STRATEGIES, label: BID_LABEL, hint: BID_HINT };
}

export const PLATFORM_NAME: Record<string, string> = { meta: 'Meta', google: 'Google Ads', tiktok: 'TikTok' };
export const GOALS: OptimizationGoal[] = ['OFFSITE_CONVERSIONS', 'VALUE', 'CONVERSATIONS', 'LANDING_PAGE_VIEWS', 'LINK_CLICKS'];
export const WINDOWS: AttributionWindow[] = ['7d_click_1d_view', '7d_click', '1d_click'];

export function useInspector(node: CampaignNode, breakEven: number | null, onClose: () => void) {
  const { mode } = useGrowth();
  const toast = useToast();
  const { stage, pendingFor, currency: base, currencyOf } = useStaged();
  const [tab, setTab] = useState<'settings' | 'history'>('settings');
  const [s, setS] = useState<EntitySettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<EntityPatch>({});
  const [log, setLog] = useState<ChangeLogRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    growthManageApi
      .settings(node.level, node.id)
      .then((r) => {
        if (!alive) return;
        setS(r);
        setForm({ ...r.snapshot, ...(pendingFor(node.level, node.id) ?? {}) });
      })
      .catch((e) => alive && setErr(e instanceof ApiError ? e.userMessage : 'Could not load the settings.'));
    return () => {
      alive = false;
    };
    // pendingFor is read once when the drawer opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.level, node.id]);

  useEffect(() => {
    if (tab !== 'history') return;
    growthManageApi.log(node.id, 50).then(setLog).catch(() => setLog([]));
  }, [tab, node.id]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  // Budgets, bids and cost per purchase: the ad account's currency. Spend and sales: the workspace's.
  const currency = s?.currency ?? currencyOf(node.accountId);
  const fmt = (v: number | null | undefined) => money(v ?? null, currency, mode);
  const fmtBase = (v: number | null | undefined) => money(v ?? null, base, mode);
  const platform = s?.platform ?? node.platform ?? 'meta';
  const pname = PLATFORM_NAME[platform] ?? platform;
  const isMeta = platform === 'meta';
  const owns = s?.budgetOwner === node.level && node.level !== 'ad';
  const isSet = node.level === 'adset';
  // Where the bid lives: Meta = with the budget, Google = campaign, TikTok = ad group.
  const bidHere = isMeta ? owns : platform === 'google' ? node.level === 'campaign' : node.level === 'adset';
  const endHere = isMeta ? node.level !== 'ad' : platform === 'google' ? node.level === 'campaign' : node.level === 'adset';
  const copy = strategyCopy(platform, s?.snapshot.optimizationGoal === 'VALUE');
  const canCopy = !(node.level === 'ad' && !isMeta) && !(platform === 'google' && node.level === 'campaign' && s?.objective != null && !/^(SEARCH|DISPLAY)$/.test(s.objective));
  const wa = s?.destinationType === 'WHATSAPP';
  // Meta reports PLACED-order value; translate the delivered break-even into Meta's terms.
  const placedFactor = node.platformRoas && node.expRoas ? node.platformRoas / node.expRoas : null;
  const metaBreakEven = breakEven && placedFactor ? breakEven * placedFactor : null;

  const diff = useMemo(() => {
    if (!s) return {} as EntityPatch;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      const was = (s.snapshot as Record<string, unknown>)[k];
      if (v !== undefined && v !== '' && v !== was && !(v == null && was == null)) out[k] = v;
    }
    return out as EntityPatch;
  }, [form, s]);
  const dirty = Object.keys(diff).length > 0;

  const issues: string[] = [];
  if (form.bidStrategy === 'LOWEST_COST_WITH_MIN_ROAS') {
    const goals = !isMeta ? [] : isSet ? [form.optimizationGoal] : s?.childGoals.map((c) => c.optimizationGoal) ?? [];
    if (goals.some((g) => g !== 'VALUE')) issues.push(isSet ? 'A ROAS goal needs “Maximise value of conversions”.' : 'Every ad set must optimise for value of conversions to use a ROAS goal.');
    if (!(Number(form.roasFloor) > 0)) issues.push('Enter the ROAS goal.');
  }
  if ((form.bidStrategy === 'COST_CAP' || form.bidStrategy === 'LOWEST_COST_WITH_BID_CAP') && !(Number(form.bidAmount) > 0)) issues.push('Enter the amount.');

  const save = () => {
    if (!dirty || issues.length) return;
    const patch = { ...diff };
    // Switching away from a capped strategy clears the old amount on Meta's side.
    stage({ kind: 'patch', level: node.level, entityId: node.id, patch }, `${node.name}`);
    toast.info('Staged. Review and publish when ready.');
    onClose();
  };

  const duplicate = async () => {
    setBusy(true);
    try {
      const r = await growthManageApi.duplicate(node.level, node.id);
      toast.success(`Duplicated (paused) · new id ${r.newId}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Duplicate failed.');
    } finally {
      setBusy(false);
    }
  };

  const undoOne = async (id: number) => {
    try {
      const r = await growthManageApi.undo({ logId: id });
      toast[r.ok ? 'success' : 'error'](r.ok ? 'Reverted' : r.results[0]?.error ?? 'Undo failed');
      setLog(await growthManageApi.log(node.id, 50));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Undo failed.');
    }
  };

  return {
    mode, currency, tab, setTab, s, err, form, setForm, log, busy, fmt, fmtBase, platform, pname, isMeta, owns, isSet, bidHere, endHere,
    copy, canCopy, wa, placedFactor, metaBreakEven, diff, dirty, issues, save, duplicate, undoOne,
  };
}

export type InspectorVm = ReturnType<typeof useInspector>;
