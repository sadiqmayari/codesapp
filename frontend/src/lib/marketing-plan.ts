import { apiFetch } from '@/lib/api';

export type Kpi = 'sales' | 'reach' | 'content' | 'ratio' | 'budget' | 'learning';
export type PlanBasis = 'gross' | 'net' | 'ship';
export type Line = 'sales' | 'reach' | 'content' | 'ads' | 'pr' | 'creative';

export interface KpiScore { kpi: Kpi; target: number | null; actual: number | null; achieved: number | null; result: 'hit' | 'close' | 'miss' | null }
export interface Made { total: number; video: number; image: number; noBrand: number }
export interface ScoreMonth {
  month: string;
  state: 'running' | 'done' | 'ahead';
  score: number | null;
  hits: number;
  scored: number;
  kpis: KpiScore[];
  lines: Array<{ line: 'ads' | 'pr' | 'creative'; brandId: number | null; budget: number | null; spent: number | null }>;
  ads: number | null;
  sales: number | null;
  typed: Line[];
  made: Made | null;
  locked: { at: string; salesNow: number | null } | null;
  reopened: boolean;
  brands: Array<{ id: number; kpis: KpiScore[]; made: Made | null }>;
}
export interface Scorecard {
  year: number;
  today: string;
  currency: string | null;
  basis: PlanBasis;
  seesMoney: boolean;
  weights: Record<Kpi, number>;
  tolerance: Record<Kpi, number>;
  close: number;
  owners: Record<Kpi, string | null>;
  brands: Array<{ id: number; name: string }>;
  brandId: number;
  can: { settings: boolean; typeReach: boolean; typeAll: boolean; targets: boolean };
  year_: { done: number; plan: number; kpis: Array<{ kpi: Kpi; target: number | null; actual: number | null; done: number; plan: number; state: 'ahead' | 'on_plan' | 'behind' | null }> };
  months: ScoreMonth[];
}
export interface PlanSettings {
  basis: PlanBasis;
  weights: Record<Kpi, number>;
  tolerance: Record<Kpi, number>;
  close: number;
  prRatio: number;
  creativeRatio: number;
  prCategoryId: number | null;
  creativeCategoryId: number | null;
  learners: number[];
  perLearner: number;
  owners: Partial<Record<Kpi, number>>;
  weekly: boolean;
}
export interface PlanSettingsView { settings: PlanSettings; people: Array<{ id: number; name: string; role: string }>; categories: Array<{ id: number; name: string }> }
export interface Learnings {
  month: string;
  closed: boolean;
  perLearner: number;
  owes: boolean;
  mayWrite: boolean;
  people: Array<{ id: number; name: string; done: number }>;
  rows: Array<{ id: number; by: string; learned: string; applied: string; at: string; mine: boolean; mayEdit: boolean }>;
}

export const KPI_ORDER: Kpi[] = ['sales', 'reach', 'content', 'ratio', 'budget', 'learning'];
export const KPI_LABEL: Record<Kpi, string> = {
  sales: 'Sales', reach: 'Organic reach', content: 'Content produced', ratio: 'Ad spend ÷ sales', budget: 'Budget compliance', learning: 'Learning',
};
export const PLAN_BASIS_LABEL: Record<PlanBasis, string> = { gross: 'Gross', net: 'Net, order month', ship: 'Net, ship month' };

export const marketingPlanApi = {
  scorecard: (year: number, brandId?: number) => apiFetch<Scorecard>('/marketing-plan/scorecard', { params: { year, ...(brandId ? { brandId } : {}) } }),
  brands: () => apiFetch<Array<{ id: number; name: string }>>('/marketing-plan/brands'),
  unbranded: (month: string) => apiFetch<Array<{ id: number; title: string }>>('/marketing-plan/unbranded', { params: { month } }),
  settings: () => apiFetch<PlanSettingsView>('/marketing-plan/settings'),
  saveSettings: (body: Partial<PlanSettings>) => apiFetch<PlanSettingsView>('/marketing-plan/settings', { method: 'PUT', body }),
  setResult: (body: { month: string; brandId: number; line: Line; value: number | null; note?: string }) => apiFetch<{ ok: true }>('/marketing-plan/results', { method: 'PUT', body }),
  setMonth: (month: string, open: boolean) => apiFetch<{ ok: true }>(`/marketing-plan/months/${month}/${open ? 'open' : 'close'}`, { method: 'POST' }),
  learnings: (month: string) => apiFetch<Learnings>('/marketing-plan/learnings', { params: { month } }),
  writeLearning: (body: { month: string; learned: string; applied: string }) => apiFetch<{ ok: true }>('/marketing-plan/learnings', { method: 'POST', body }),
  editLearning: (id: number, body: { learned: string; applied: string }) => apiFetch<{ ok: true }>(`/marketing-plan/learnings/${id}`, { method: 'PATCH', body }),
  removeLearning: (id: number) => apiFetch<{ ok: true }>(`/marketing-plan/learnings/${id}`, { method: 'DELETE' }),
};
