// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ModelId, ProviderId, ProviderSettings, ProviderTier, SupportedModel } from './protocol'

export interface ProviderDef {
  id: ProviderId
  label: string
  tier: ProviderTier
  wire: 'anthropic' | 'openai'
  baseUrl: string
  defaultModels: string[]
  smallModel?: string
  keyRequired: boolean
  authHeader?: 'both' | 'x-api-key' | 'bearer'
  note: string
}

export const PROVIDER_DEFS: ProviderDef[] = [
  {
    id: 'claude',
    label: 'Claude API',
    tier: 'passthrough',
    wire: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultModels: ['claude-opus-4-8', 'claude-sonnet-4-6', 'claude-haiku-4-5'],
    smallModel: 'claude-haiku-4-5',
    keyRequired: true,
    authHeader: 'x-api-key',
    note: 'Anthropic’s own API with your own API key (pay-as-you-go, api.anthropic.com) — separate from the default Claude Code sign-in. Billed on your Anthropic Console account.'
  },
  {
    id: 'glm',
    label: 'Z.AI GLM',
    tier: 'passthrough',
    wire: 'anthropic',
    baseUrl: 'https://api.z.ai/api/anthropic',
    defaultModels: ['glm-4.6', 'glm-4.5-air'],
    smallModel: 'glm-4.5-air',
    keyRequired: true,
    note: 'Anthropic-compatible endpoint published by Z.AI. Billed on your Z.AI account.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    tier: 'passthrough',
    wire: 'anthropic',
    baseUrl: 'https://api.deepseek.com/anthropic',
    defaultModels: ['deepseek-chat', 'deepseek-reasoner'],
    smallModel: 'deepseek-chat',
    keyRequired: true,
    note: 'Anthropic-compatible endpoint published by DeepSeek. Billed on your DeepSeek account.'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    tier: 'passthrough',
    wire: 'anthropic',
    baseUrl: 'https://openrouter.ai/api',
    defaultModels: [
      'openai/gpt-5.1',
      'google/gemini-3-pro-preview',
      'deepseek/deepseek-chat',
      'moonshotai/kimi-k2'
    ],
    smallModel: 'google/gemini-2.5-flash',
    keyRequired: true,
    note: 'One key, many models — OpenRouter model slugs (vendor/model). Billed on your OpenRouter account.'
  },
  {
    id: 'openai',
    label: 'OpenAI',
    tier: 'translate',
    wire: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModels: ['gpt-5.1', 'gpt-5.1-codex', 'gpt-5-mini'],
    smallModel: 'gpt-5-mini',
    keyRequired: true,
    note: 'Translated in-app (Anthropic↔OpenAI wire). Billed on your OpenAI account.'
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    tier: 'translate',
    wire: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModels: ['gemini-3-pro-preview', 'gemini-2.5-pro', 'gemini-2.5-flash'],
    smallModel: 'gemini-2.5-flash',
    keyRequired: true,
    note: 'Via Google’s OpenAI-compatible endpoint, translated in-app. Billed on your Google AI account.'
  },
  {
    id: 'meta',
    label: 'Meta Model API',
    tier: 'translate',
    wire: 'openai',
    baseUrl: 'https://api.meta.ai/v1',
    defaultModels: ['muse-spark-1.3', 'muse-spark-1.2', 'muse-ember'],
    smallModel: 'muse-ember',
    keyRequired: true,
    note: 'Meta Model API (Muse Spark / Muse Ember) over OpenAI-compatible wire, translated in-app into Claude Code’s harness.'
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    tier: 'translate',
    wire: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModels: ['qwen3-coder:32b', 'deepseek-r1:32b', 'llama4:scout'],
    smallModel: 'qwen3-coder:14b',
    keyRequired: false,
    note: 'Local Ollama OpenAI-compatible endpoint translated in-app. No API key required.'
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    tier: 'translate',
    wire: 'openai',
    baseUrl: 'http://127.0.0.1:8000/v1',
    defaultModels: [],
    keyRequired: false,
    note: 'Any OpenAI-compatible gateway (vLLM, LiteLLM, corporate proxy) translated in-app. Configure base URL and models.'
  },
  {
    id: 'ninerouter',
    label: '9router',
    tier: 'router',
    wire: 'anthropic',
    baseUrl: 'http://127.0.0.1:20128',
    defaultModels: [],
    keyRequired: false,
    note: 'Your own locally-run router (9router, claude-code-router, …) — it translates to whatever it is configured for. Set its base URL; key optional.'
  }
]

export const PROVIDERS: Record<ProviderId, ProviderDef> = Object.fromEntries(
  PROVIDER_DEFS.map((d) => [d.id, d])
) as Record<ProviderId, ProviderDef>

const IDS = new Set<string>(PROVIDER_DEFS.map((d) => d.id))

export function parseProviderModel(model: ModelId): { provider: ProviderId | null; model: string } {
  const idx = model.indexOf(':')
  if (idx > 0) {
    const prefix = model.slice(0, idx)
    if (IDS.has(prefix)) {
      return { provider: prefix as ProviderId, model: model.slice(idx + 1).replace('[1m]', '') }
    }
  }
  return { provider: null, model }
}

export function formatProviderModel(provider: ProviderId, model: string): ModelId {
  return `${provider}:${model}`
}

export function effectiveBaseUrl(def: ProviderDef, settings?: ProviderSettings): string {
  return (settings?.baseUrl?.trim() || def.baseUrl).replace(/\/+$/, '')
}

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.startsWith('127.')
}

export function isSecureUpstream(url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol === 'https:') return true
  return u.protocol === 'http:' && isLoopbackHost(u.hostname)
}

export function effectiveModels(def: ProviderDef, settings?: ProviderSettings): string[] {
  const custom = settings?.models?.map((m) => m.trim()).filter(Boolean)
  return custom?.length ? custom : def.defaultModels
}

export function providerUsable(def: ProviderDef, enabled: boolean, hasKey: boolean): boolean {
  return enabled && (hasKey || !def.keyRequired)
}

export function providerModelEntries(def: ProviderDef, settings?: ProviderSettings): SupportedModel[] {
  return effectiveModels(def, settings).map((m) => ({
    value: formatProviderModel(def.id, m),
    displayName: `${m} (${def.label})`,
    description: `${def.label} model via the local provider proxy (FR-79) — billed on your ${def.label} account; Anthropic cost/cache meters don’t apply.`,
    supportsEffort: false
  }))
}
