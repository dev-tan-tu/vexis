// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AppSettings,
  ModelId,
  ProviderId,
  ProviderSettings,
  ProviderStatus,
  SupportedModel
} from '@shared/protocol'
import {
  PROVIDER_DEFS,
  PROVIDERS,
  effectiveBaseUrl,
  effectiveModels,
  formatProviderModel,
  isSecureUpstream,
  parseProviderModel,
  providerModelEntries,
  providerUsable
} from '@shared/providers'
import { ProviderProxy } from './proxy'
import type { ProviderKeyStore } from './keys'
import { logger } from '../platform/logger'

const mlog = logger('provider/manager')

export interface ProviderManagerDeps {
  getSettings(): AppSettings
  saveSettings(patch: Partial<AppSettings>): void
  keys: ProviderKeyStore
}

export class ProviderManager {
  private proxy: ProviderProxy

  public constructor(private deps: ProviderManagerDeps) {
    this.proxy = new ProviderProxy({
      getKey: (p) => this.deps.keys.get(p),
      providerSettings: () => this.deps.getSettings().providers,
      secrets: () => this.deps.keys.allSecrets()
    })
  }

  public status(): ProviderStatus[] {
    const settings = this.deps.getSettings().providers
    return PROVIDER_DEFS.map((def) => {
      const baseUrl = effectiveBaseUrl(def, settings[def.id])
      return {
        id: def.id,
        label: def.label,
        tier: def.tier,
        enabled: settings[def.id]?.enabled ?? false,
        hasKey: this.deps.keys.has(def.id),
        baseUrl,
        models: effectiveModels(def, settings[def.id]),
        keyRequired: def.keyRequired,
        note: def.note,
        allowInsecureHost: settings[def.id]?.allowInsecureHost ?? false,
        insecureHost: !isSecureUpstream(baseUrl),
        keyStoreAvailable: this.deps.keys.available()
      }
    })
  }

  public supportedModelEntries(): SupportedModel[] {
    const settings = this.deps.getSettings().providers
    return this.status()
      .filter((s) => providerUsable(PROVIDERS[s.id], s.enabled, s.hasKey))
      .flatMap((s) => providerModelEntries(PROVIDERS[s.id], settings[s.id]))
  }

  public async ensureProxy(): Promise<void> {
    const anyUsable = this.status().some((s) => providerUsable(PROVIDERS[s.id], s.enabled, s.hasKey))
    if (!anyUsable) return
    try {
      await this.proxy.start()
    } catch (e) {
      mlog.warn(`provider proxy failed to start: ${e instanceof Error ? e.message : e}`)
    }
  }

  public envForSession(sessionId: string, model: ModelId): Record<string, string> {
    const parsed = parseProviderModel(model)
    if (!parsed.provider) return {}
    const def = PROVIDERS[parsed.provider]
    const usable = this.status().find((s) => s.id === parsed.provider)
    if (!usable || !providerUsable(def, usable.enabled, usable.hasKey)) {
      throw new Error(
        `${def.label} is not ready — enable it${def.keyRequired ? ' and add your API key' : ''} in Settings → Claude.`
      )
    }
    const url = this.proxy.url
    if (!url) {
      throw new Error(`${def.label} routing proxy is still starting — try again in a moment.`)
    }
    const token = this.proxy.registerSession(sessionId, {
      provider: parsed.provider,
      model: parsed.model,
      small: def.smallModel
    })
    return {
      ANTHROPIC_BASE_URL: url,
      ANTHROPIC_AUTH_TOKEN: token,
      ENABLE_TOOL_SEARCH: 'false',
      ...(def.smallModel
        ? { ANTHROPIC_SMALL_FAST_MODEL: formatProviderModel(parsed.provider, def.smallModel) }
        : {})
    }
  }

  public releaseSession(sessionId: string): void {
    this.proxy.releaseSession(sessionId)
  }

  public getKey(provider: ProviderId): string | undefined {
    return this.deps.keys.get(provider)
  }

  public async setKey(provider: ProviderId, key: string): Promise<ProviderStatus[]> {
    this.deps.keys.set(provider, key.trim())
    await this.ensureProxy()
    return this.status()
  }

  public async clearKey(provider: ProviderId): Promise<ProviderStatus[]> {
    this.deps.keys.clear(provider)
    return this.status()
  }

  public async saveProviderSettings(provider: ProviderId, patch: ProviderSettings): Promise<ProviderStatus[]> {
    const current = this.deps.getSettings().providers
    this.deps.saveSettings({
      providers: { ...current, [provider]: { ...current[provider], ...patch } }
    })
    await this.ensureProxy()
    return this.status()
  }

  public shutdown(): void {
    this.proxy.stop()
  }
}
