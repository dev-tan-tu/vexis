// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { LanguagePref, UiLocale } from '../i18n/locales'
import type { RecapMode } from './changes'
import type { AgentEngine } from './domain'
import { SCHEMA_VERSION } from './domain'
import { DEFAULT_MODEL, type ModelId, type PermissionMode, type ThinkingMode } from './models'
import type { OptionPatch, SessionSort, ThinkingDisplay } from './session-options'

export type ThemePref = 'light' | 'dark' | 'system'

export type WorkedSections = 'collapsed' | 'expanded'

export type StatusMark = 'animated' | 'still'
export type SessionEngineIcons = 'hover' | 'always'

export type ProviderId =
  | 'claude'
  | 'glm'
  | 'deepseek'
  | 'openrouter'
  | 'openai'
  | 'gemini'
  | 'meta'
  | 'ollama'
  | 'custom'
  | 'ninerouter'

export type ProviderTier = 'passthrough' | 'translate' | 'router'

export interface ProviderSettings {
  enabled?: boolean
  baseUrl?: string
  models?: string[]
  allowInsecureHost?: boolean
}

export type ProviderSettingsMap = Partial<Record<ProviderId, ProviderSettings>>

export interface ProviderStatus {
  id: ProviderId
  label: string
  tier: ProviderTier
  enabled: boolean
  hasKey: boolean
  baseUrl: string
  models: string[]
  keyRequired: boolean
  note: string
  allowInsecureHost: boolean
  insecureHost: boolean
  keyStoreAvailable: boolean
}

export type Density = 'comfortable' | 'compact'

export interface EngineSettings {
  codexBinaryPath?: string | undefined
  museBinaryPath?: string | undefined
  museProxyUrl?: string | undefined
  museProxyToken?: string | undefined
  museProfile?: string | undefined
  museProfiles?: string[] | undefined
  codexRemoteControl?: boolean | undefined
  claudeAiConnectors?: boolean | undefined
  codexModel?: ModelId | undefined
  codexThinking?: ThinkingMode | undefined
  antigravityModel?: ModelId | undefined
  antigravityThinking?: ThinkingMode | undefined
  museModel?: ModelId | undefined
  museThinking?: ThinkingMode | undefined
  codexCompactAt?: number | undefined
  antigravityCompactAt?: number | undefined
  museCompactAt?: number | undefined
  newSessionEngine?: AgentEngine | undefined
  outputStyle?: string | undefined
  verificationGateEnabled?: boolean | undefined
  verificationGateMaxRetries?: number | undefined
  verificationGateCommand?: string | undefined
  worktreeSandboxEnabled?: boolean | undefined
  sessionHibernateAfterMin?: number | undefined
}

export interface DisplaySettings {
  themePref: ThemePref
  density: Density
  appFontScale: number
  uiFontSize: number
  contentFontSize: number
  codeFontSize: number
  mutedTextContrast: number
  thinkingDisplay: ThinkingDisplay
  workedSections: WorkedSections
  statusMark?: StatusMark
  sessionEngineIcons?: SessionEngineIcons
  revealOpenedSession?: boolean
  showOutsideWorktrees?: boolean
  language?: LanguagePref
}

export interface AppSettings extends EngineSettings, DisplaySettings {
  model: ModelId
  permissionMode: PermissionMode
  thinking: ThinkingMode
  suggestNextSteps?: boolean
  notifyOnNeedsYou: boolean
  notifyOnTurnEnd: boolean
  computerUse?: 'on' | 'off'
  sessionSort: SessionSort
  helperModel: ModelId
  autoCompactIdle: boolean
  autoCompactCeiling: number
  reviewDiffLayout: DiffLayout
  reviewDiffScope: DiffScope
  reviewDiffIgnore: DiffIgnore
  reviewMdView: MdView
  reviewRecapMode: RecapMode
  providers: ProviderSettingsMap
  schemaVersion?: number
}

export type DiffLayout = 'unified' | 'split'

export type DiffScope = 'changes' | 'full' | 'raw'

export type MdView = 'code' | 'preview'

export type DiffIgnore = 'none' | 'space' | 'blank' | 'all'

export interface SettingsApi {
  getSettings(): Promise<AppSettings>
  getLocale(): Promise<UiLocale>
  saveSettings(settings: Partial<AppSettings>): Promise<AppSettings>
  saveProjectSettings(projectId: string, patch: OptionPatch): Promise<void>
  saveSessionOptions(sessionId: string, patch: OptionPatch): Promise<void>
  saveSessionOrder(projectId: string, orderedIds: string[]): Promise<void>
  saveDynamicWorkflows(projectId: string, value: 'on' | 'off' | null): Promise<void>
}

export interface ProviderApi {
  listProviders(): Promise<ProviderStatus[]>
  setProviderKey(provider: ProviderId, key: string): Promise<ProviderStatus[]>
  clearProviderKey(provider: ProviderId): Promise<ProviderStatus[]>
  saveProviderSettings(provider: ProviderId, patch: ProviderSettings): Promise<ProviderStatus[]>
}

export type FontSizeKey = 'uiFontSize' | 'contentFontSize' | 'codeFontSize'

export const FONT_SIZE_KEYS: readonly FontSizeKey[] = ['uiFontSize', 'contentFontSize', 'codeFontSize']

export const FONT_SIZE_RANGE: Record<FontSizeKey, { min: number; max: number }> = {
  uiFontSize: { min: 12, max: 20 },
  contentFontSize: { min: 12, max: 24 },
  codeFontSize: { min: 10, max: 20 }
}

export const DEFAULT_SETTINGS: AppSettings = {
  themePref: 'system',
  density: 'comfortable',
  model: DEFAULT_MODEL,
  permissionMode: 'auto',
  thinking: 'high',
  suggestNextSteps: true,
  thinkingDisplay: 'hidden',
  notifyOnNeedsYou: true,
  notifyOnTurnEnd: false,
  workedSections: 'collapsed',
  statusMark: 'animated',
  sessionEngineIcons: 'hover',
  revealOpenedSession: true,
  showOutsideWorktrees: false,
  sessionSort: 'time',
  helperModel: 'haiku',
  autoCompactIdle: false,
  autoCompactCeiling: 0,
  reviewDiffLayout: 'unified',
  reviewDiffScope: 'changes',
  reviewDiffIgnore: 'none',
  reviewMdView: 'preview',
  reviewRecapMode: 'brief',
  appFontScale: 100,
  uiFontSize: 14,
  contentFontSize: 15,
  codeFontSize: 12,
  mutedTextContrast: 0,
  providers: {},
  schemaVersion: SCHEMA_VERSION
}
