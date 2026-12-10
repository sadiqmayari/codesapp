/** Growth Lab queues (worker container only). */
export const GL_QUEUE = 'growth-lab';
export const GL_GEN_QUEUE = 'growth-lab-gen';
export const GL_RADAR_QUEUE = 'growth-lab-radar';

/** LLM metering feature (ai_usage_log.feature). */
export const GL_AI_FEATURE = 'growth_lab' as const;

/** Default monthly generation ceiling per tenant when super-admin set none (USD cents). */
export const GL_DEFAULT_GEN_CAP_CENTS = 15_000;

/** Prompt version stamped on every Growth Lab usage row. */
export const GL_PROMPT_VERSION = 'gl-1';

export type GlJob =
  | { kind: 'run'; companyId: number; force?: boolean }
  | { kind: 'plan'; companyId: number }
  | { kind: 'task'; companyId: number; taskId: number }
  | { kind: 'execute'; companyId: number; actionId: number }
  | { kind: 'lab'; companyId: number }
  | { kind: 'measure'; companyId: number }
  | { kind: 'review'; companyId: number }
  | { kind: 'wallet'; companyId: number };

export type GlGenJob = { kind: 'asset'; companyId: number; assetId: number };
export type GlRadarJob = { kind: 'competitor'; companyId: number; competitorId: number } | { kind: 'brief'; companyId: number };
