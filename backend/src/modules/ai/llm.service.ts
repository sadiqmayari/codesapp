import { Injectable, Logger } from '@nestjs/common';
import { PlatformSettingService } from '../../common/services/platform-setting.service';
import {
  AI_FALLBACK_PROVIDER_KEY,
  AI_MODEL_KEY,
  AI_PROVIDER_DEFAULT,
  AI_PROVIDER_KEY,
  AiProviderName,
  DEFAULT_TIER_MODELS,
  MODEL_CATALOG,
  ModelSpec,
  ModelTier,
  modelSpec,
} from './ai.constants';
import { AI_TASK_KEY, AiTask, parseTaskSetting, TaskSetting } from './ai-tasks';
import { AnthropicProvider } from './providers/anthropic.provider';
import { OpenAiProvider } from './providers/openai.provider';
import {
  AgentCompleteOpts,
  AgentCompletionResult,
  CompleteOpts,
  CompletionResult,
  LlmProvider,
} from './providers/llm-provider.interface';

export interface CompletionWithProvider extends CompletionResult {
  provider: AiProviderName;
  /** Wall-clock ms for the call (incl. a failover attempt). */
  latencyMs: number;
}

export interface AgentCompletionWithProvider extends AgentCompletionResult {
  provider: AiProviderName;
  latencyMs: number;
}

/**
 * Provider-agnostic LLM gateway — the ONLY entry point to a model.
 *
 *  - Active provider = platform setting `ai_provider` (super-admin).
 *  - Model per tier  = platform setting `ai_model_<provider>_<tier>`
 *    (defaults in DEFAULT_TIER_MODELS), so models can be upgraded without a
 *    deploy.
 *  - Failover: when `ai_fallback_provider` names a configured provider, a
 *    failed call is retried ONCE on it (same tier). A tool loop may therefore
 *    switch provider mid-loop; providers ignore each other's `raw` content.
 *
 * Results carry provider + model id so metering prices the call exactly.
 * Settings are cached 5 min per process (PlatformSettingService).
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly providers: Record<AiProviderName, LlmProvider>;

  constructor(
    private readonly platformSetting: PlatformSettingService,
    anthropic: AnthropicProvider,
    openai: OpenAiProvider,
  ) {
    this.providers = { anthropic, openai };
  }

  async getActiveProviderName(): Promise<AiProviderName> {
    const v = await this.platformSetting.get(AI_PROVIDER_KEY, AI_PROVIDER_DEFAULT);
    return v === 'openai' ? 'openai' : 'anthropic';
  }

  async getFallbackProviderName(): Promise<AiProviderName | null> {
    const v = await this.platformSetting.get(AI_FALLBACK_PROVIDER_KEY, 'none');
    if (v !== 'anthropic' && v !== 'openai') return null;
    return this.providers[v].isConfigured() ? v : null;
  }

  /** The live model spec for a provider tier (super-admin editable). */
  async modelFor(provider: AiProviderName, tier: ModelTier): Promise<ModelSpec> {
    const id = await this.platformSetting.get(
      AI_MODEL_KEY(provider, tier),
      DEFAULT_TIER_MODELS[provider][tier],
    );
    return modelSpec(id.trim() || DEFAULT_TIER_MODELS[provider][tier], provider, tier);
  }

  /** Is the currently-active provider's API key configured? */
  async isConfigured(): Promise<boolean> {
    const name = await this.getActiveProviderName();
    return this.providers[name].isConfigured();
  }

  /** Configured flag per provider (super-admin status display). */
  configuredProviders(): Record<AiProviderName, boolean> {
    return {
      anthropic: this.providers.anthropic.isConfigured(),
      openai: this.providers.openai.isConfigured(),
    };
  }

  /** The super-admin override for a task (null = use the tier model). */
  async taskSetting(task: AiTask | undefined): Promise<TaskSetting | null> {
    if (!task) return null;
    const s = parseTaskSetting(await this.platformSetting.get(AI_TASK_KEY(task), ''));
    return s.model ? s : null;
  }

  async complete(opts: CompleteOpts): Promise<CompletionWithProvider> {
    const route = await this.taskSetting(opts.task);
    if (route) {
      const r = await this.withRoute(route, opts.tier, (spec, effort) =>
        this.providers[spec.provider].complete({ ...opts, model: spec, effort }),
        opts.effort,
      );
      if (r) return r;
    }
    return this.withFailover(async (name) => {
      const model = await this.modelFor(name, opts.tier);
      return this.providers[name].complete({ ...opts, model });
    });
  }

  async completeWithTools(
    opts: AgentCompleteOpts,
  ): Promise<AgentCompletionWithProvider> {
    const route = await this.taskSetting(opts.task);
    if (route) {
      const r = await this.withRoute(route, opts.tier, (spec, effort) =>
        this.providers[spec.provider].completeWithTools({ ...opts, model: spec, effort }),
        opts.effort,
      );
      if (r) return r;
    }
    return this.withFailover(async (name) => {
      const model = await this.modelFor(name, opts.tier);
      return this.providers[name].completeWithTools({ ...opts, model });
    });
  }

  /**
   * Run ONE call on an explicit model (super-admin "Try it"). Not metered to
   * any tenant; the caller prices it from the returned usage.
   */
  async tryModel(
    modelId: string,
    effort: 'low' | 'medium' | 'high' | undefined,
    opts: Omit<CompleteOpts, 'tier' | 'model' | 'task'>,
  ): Promise<CompletionWithProvider> {
    const spec = modelSpec(modelId, this.providerOfModel(modelId), 'fast');
    if (!this.providers[spec.provider].isConfigured()) {
      throw new Error(`No ${spec.provider} API key on the server`);
    }
    const started = Date.now();
    const r = await this.providers[spec.provider].complete({ ...opts, tier: 'fast', model: spec, effort: effort ?? opts.effort });
    return { ...r, provider: spec.provider, latencyMs: Date.now() - started };
  }

  private providerOfModel(id: string): AiProviderName {
    return MODEL_CATALOG.find((m) => m.id === id)?.provider ?? (id.startsWith('claude') ? 'anthropic' : 'openai');
  }

  private warnedRoutes = new Map<string, number>();
  private warnRoute(key: string, msg: string) {
    const last = this.warnedRoutes.get(key) ?? 0;
    if (Date.now() - last < 10 * 60_000) return;
    this.warnedRoutes.set(key, Date.now());
    this.logger.warn(msg);
  }

  /**
   * Call the task's own model, then its backup model on failure. Returns null
   * when neither model's provider has a key, so the caller falls back to the
   * platform tier model (a missing key must never take a task down).
   */
  private async withRoute<T>(
    route: TaskSetting,
    tier: ModelTier,
    call: (spec: ModelSpec, effort: 'low' | 'medium' | 'high' | undefined) => Promise<T>,
    callerEffort: 'low' | 'medium' | 'high' | undefined,
  ): Promise<(T & { provider: AiProviderName; latencyMs: number }) | null> {
    const started = Date.now();
    const specOf = (id: string) => modelSpec(id, this.providerOfModel(id), tier);
    const candidates = [route.model, route.backup]
      .filter((x): x is string => !!x)
      .map(specOf)
      .filter((sp) => {
        if (this.providers[sp.provider].isConfigured()) return true;
        this.warnRoute(`nokey:${sp.id}`, `task model ${sp.id}: no ${sp.provider} key — skipped`);
        return false;
      });
    if (!candidates.length) return null;
    const effort = route.effort ?? callerEffort;
    let lastErr: unknown;
    for (let i = 0; i < candidates.length; i++) {
      const sp = candidates[i];
      try {
        const r = await call(sp, effort);
        return { ...r, provider: sp.provider, latencyMs: Date.now() - started };
      } catch (e) {
        lastErr = e;
        if (i < candidates.length - 1) {
          this.logger.warn(`LLM ${sp.id} failed (${e instanceof Error ? e.message : String(e)}) → backup ${candidates[i + 1].id}`);
        }
      }
    }
    throw lastErr;
  }

  private async withFailover<T>(
    call: (name: AiProviderName) => Promise<T>,
  ): Promise<T & { provider: AiProviderName; latencyMs: number }> {
    const started = Date.now();
    const primary = await this.getActiveProviderName();
    try {
      const r = await call(primary);
      return { ...r, provider: primary, latencyMs: Date.now() - started };
    } catch (e) {
      const fallback = await this.getFallbackProviderName();
      if (!fallback || fallback === primary) throw e;
      this.logger.warn(
        `LLM ${primary} failed (${e instanceof Error ? e.message : String(e)}) → failover to ${fallback}`,
      );
      const r = await call(fallback);
      return { ...r, provider: fallback, latencyMs: Date.now() - started };
    }
  }
}
