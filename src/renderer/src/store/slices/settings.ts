// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AccountFacts,
  AgentEngine,
  Density,
  ExternalEngine,
  FontSizeKey,
  ModelId,
  OptionOverrides,
  OptionPatch,
  PermissionMode,
  ProviderId,
  ProviderSettings,
  ProviderStatus,
  SessionOptions,
  SessionSort,
  SupportedModel,
  ThemePref,
  ThinkingMode
} from '@shared/protocol'
import { DEFAULT_SETTINGS } from '@shared/protocol'
import { NEW_OPTS, mergeOverrides } from '@shared/options'
import { CODEX_DEFAULT_MODEL, CODEX_DEFAULT_THINKING } from '@shared/codex'
import { ENGINES, EXTERNAL_ENGINES, modelEngine } from '@shared/engines'
import type { State } from '../types'
import type { Slice, StoreGet, StoreSet } from './kit'
import { advertisedWindow, sessionEngineOf } from '../context-window'
import { effectiveOptions } from '../effective-options'
import { applyDensity, applyTheme, resolveTheme } from '../helpers'
import { applyDocZoom, applyFontSizes } from '../../fontScale'
import { applyMutedContrast } from '../../mutedContrast'
import { trace } from '../../components/lib/trace'
import { bestEffort } from '../best-effort'
import { catalogStale, fetchSupportedModels } from '../model-catalog'

const log = trace('store')
const api = window.api

const ENGINE_BACKOFF_MS = [1000, 2000, 4000, 8000]

type ModelGap = 'list' | 'engine' | null

const lists = (s: State, engine: AgentEngine): boolean => s.supportedModels.some((m) => modelEngine(m.value) === engine)

function modelGap(s: State): ModelGap {
  if (!lists(s, 'claude')) return 'list'
  return EXTERNAL_ENGINES.some((e) => (s.engineAuth[e]?.modelCount ?? 0) > 0 && !lists(s, e)) ? 'engine' : null
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function reseedContextWindow(set: StoreSet, get: StoreGet, sessionId: string): void {
  const s = get()
  const prev = s.usage[sessionId]
  if (!prev || sessionEngineOf(s, sessionId) !== 'claude') return
  const contextWindow = advertisedWindow(s, sessionId)
  if (contextWindow === prev.contextWindow) return
  set({ usage: { ...s.usage, [sessionId]: { ...prev, contextWindow, percentage: undefined } } })
}

function dropReadBackFirePoint(set: StoreSet, get: StoreGet, sessionId: string): void {
  const prev = get().usage[sessionId]
  if (prev?.autoCompactAt == null) return
  set({ usage: { ...get().usage, [sessionId]: { ...prev, autoCompactAt: undefined } } })
}

function nextEphemeralEffort(
  prev: Record<string, 'max' | 'ultra'>,
  sid: string,
  thinking: ThinkingMode | null | undefined
): Record<string, 'max' | 'ultra'> {
  if (thinking === 'max' || thinking === 'ultra') return { ...prev, [sid]: thinking }
  if (!(sid in prev)) return prev
  const next = { ...prev }
  delete next[sid]
  return next
}

const isWorkflowTier = (t: ThinkingMode): boolean => t === 'max' || t === 'ultra'

export interface SettingsSlice {
  account: AccountFacts
  theme: 'light' | 'dark'
  themePref: ThemePref
  density: Density
  appFontScale: number
  uiFontSize: number
  contentFontSize: number
  codeFontSize: number
  mutedTextContrast: number
  model: ModelId
  permissionMode: PermissionMode
  thinking: ThinkingMode
  autoCompactIdle: boolean
  autoCompactCeiling: number
  suggestNextSteps: boolean
  newSessionEngine: AgentEngine
  codexModel: ModelId
  codexThinking: ThinkingMode
  antigravityModel?: ModelId | undefined
  antigravityThinking?: ThinkingMode | undefined
  museModel?: ModelId | undefined
  museThinking?: ThinkingMode | undefined
  museProxyUrl: string
  museProxyToken: string
  museProfile: string
  museProfiles: string[]
  codexCompactAt: number
  antigravityCompactAt: number
  museCompactAt: number
  verificationGateEnabled: boolean
  verificationGateMaxRetries: number
  verificationGateCommand: string
  worktreeSandboxEnabled: boolean
  sessionHibernateAfterMin: number
  outputStyle: string
  notifyOnNeedsYou: boolean
  notifyOnTurnEnd: boolean
  helperModel: ModelId
  sessionSort: SessionSort
  supportedModels: SupportedModel[]
  providers: ProviderStatus[]
  mcpDisabled: Record<string, string[]>
  ephemeralEffort: Record<string, 'max' | 'ultra'>

  setNewSessionEngine(engine: AgentEngine): void
  setCodexModel(model: ModelId): void
  setCodexThinking(thinking: ThinkingMode): void
  setAntigravityModel(model: ModelId): void
  setAntigravityThinking(thinking: ThinkingMode): void
  setMuseModel(model: ModelId): void
  setMuseThinking(thinking: ThinkingMode): void
  setMuseProxyUrl(url: string): void
  setMuseProxyToken(token: string): void
  setMuseProfile(profile: string): void
  addMuseProfile(name: string): void
  removeMuseProfile(name: string): void
  setVerificationGateEnabled(on: boolean): void
  setVerificationGateMaxRetries(n: number): void
  setVerificationGateCommand(cmd: string): void
  setWorktreeSandboxEnabled(on: boolean): void
  setSessionHibernateAfterMin(mins: number): void
  setEngineCompactAt(engine: ExternalEngine, compactAt: number): void
  setOutputStyle(style: string): void
  listOutputStyles(sessionId: string): Promise<string[]>
  refreshAccount(): Promise<void>
  ensureSupportedModels(): Promise<void>
  setSupportedModels(models: SupportedModel[]): void
  setProviderKey(provider: ProviderId, key: string): Promise<void>
  clearProviderKey(provider: ProviderId): Promise<void>
  saveProviderSettings(provider: ProviderId, patch: ProviderSettings): Promise<void>
  toggleTheme(): void
  setThemePref(p: ThemePref): void
  setDensity(d: Density): void
  setAppFontScale(pct: number): void
  setFontSize(key: FontSizeKey, px: number): void
  setMutedTextContrast(pct: number): void
  setModel(m: ModelId): void
  setPermissionMode(m: PermissionMode): void
  setAutoCompactIdle(on: boolean): void
  setAutoCompactCeiling(tokens: number): void
  setSuggestNextSteps(on: boolean): void
  setNotifyOnNeedsYou(on: boolean): void
  setNotifyOnTurnEnd(on: boolean): void
  setHelperModel(m: ModelId): void
  setSessionSort(m: SessionSort): void
  setThinking(m: ThinkingMode): void
  setSessionOption(sessionId: string, patch: OptionPatch): void
  setProjectSetting(projectId: string, patch: OptionPatch): void
  setDynamicWorkflows(projectId: string, value: 'on' | 'off' | null): void
  setBrowserKeepCookies(projectId: string, on: boolean): void
  setBrowserChrome(projectId: string, on: boolean): void
  toggleSessionMcp(sessionId: string, name: string): void
  setSessionMcp(sessionId: string, names: string[], on: boolean): void
  effectiveOptions(sessionId: string | null, engine?: AgentEngine): SessionOptions
  newOpts: OptionOverrides
  setNewOpts(patch: OptionOverrides): void
}

export const createSettingsSlice: Slice<SettingsSlice> = (set, get) => ({
  account: {},
  theme: 'light',
  themePref: 'system',
  density: 'comfortable',
  appFontScale: DEFAULT_SETTINGS.appFontScale,
  uiFontSize: DEFAULT_SETTINGS.uiFontSize,
  contentFontSize: DEFAULT_SETTINGS.contentFontSize,
  codeFontSize: DEFAULT_SETTINGS.codeFontSize,
  mutedTextContrast: 0,
  model: DEFAULT_SETTINGS.model,
  permissionMode: DEFAULT_SETTINGS.permissionMode,
  thinking: 'high',
  autoCompactIdle: false,
  autoCompactCeiling: 0,
  suggestNextSteps: true,
  newSessionEngine: 'claude',
  newOpts: NEW_OPTS,
  setNewOpts: (patch) => set((s) => ({ newOpts: { ...s.newOpts, ...patch } })),
  codexModel: CODEX_DEFAULT_MODEL,
  codexThinking: CODEX_DEFAULT_THINKING,
  codexCompactAt: 0,
  antigravityCompactAt: 0,
  museCompactAt: 0,
  museProxyUrl: '',
  museProxyToken: '',
  museProfile: 'default',
  museProfiles: [],
  verificationGateEnabled: false,
  verificationGateMaxRetries: 2,
  verificationGateCommand: '',
  worktreeSandboxEnabled: false,
  sessionHibernateAfterMin: 15,
  outputStyle: '',
  notifyOnNeedsYou: true,
  notifyOnTurnEnd: false,
  helperModel: 'haiku',
  sessionSort: 'time',
  supportedModels: [],
  providers: [],
  mcpDisabled: {},
  ephemeralEffort: {},

  setNewSessionEngine: (newSessionEngine) => {
    log('setNewSessionEngine', { engine: newSessionEngine })
    set({ newSessionEngine })
    bestEffort(api.saveSettings({ newSessionEngine }), 'saveSettings')
  },
  setCodexModel: (codexModel) => {
    log('setCodexModel', { model: codexModel })
    set({ codexModel })
    bestEffort(api.saveSettings({ codexModel }), 'saveSettings')
  },
  setCodexThinking: (codexThinking) => {
    if (isWorkflowTier(codexThinking)) return
    set({ codexThinking })
    bestEffort(api.saveSettings({ codexThinking }), 'saveSettings')
  },
  setAntigravityModel: (antigravityModel) => {
    set({ antigravityModel })
    bestEffort(api.saveSettings({ antigravityModel }), 'saveSettings')
  },
  setAntigravityThinking: (antigravityThinking) => {
    if (isWorkflowTier(antigravityThinking)) return
    set({ antigravityThinking })
    bestEffort(api.saveSettings({ antigravityThinking }), 'saveSettings')
  },
  setMuseModel: (museModel) => {
    set({ museModel })
    bestEffort(api.saveSettings({ museModel }), 'saveSettings')
  },
  setMuseThinking: (museThinking) => {
    if (isWorkflowTier(museThinking)) return
    set({ museThinking })
    bestEffort(api.saveSettings({ museThinking }), 'saveSettings')
  },
  setMuseProxyUrl: (raw) => {
    const museProxyUrl = raw.trim()
    set({ museProxyUrl })
    bestEffort(api.saveSettings({ museProxyUrl: museProxyUrl || undefined }), 'saveSettings')
  },
  setMuseProxyToken: (raw) => {
    const museProxyToken = raw.trim()
    set({ museProxyToken })
    bestEffort(api.saveSettings({ museProxyToken: museProxyToken || undefined }), 'saveSettings')
  },
  setMuseProfile: (raw) => {
    const museProfile = raw.trim() || 'default'
    set({ museProfile })
    bestEffort(api.saveSettings({ museProfile: museProfile === 'default' ? undefined : museProfile }), 'saveSettings')
  },
  addMuseProfile: (raw) => {
    const clean = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '-')
    if (!clean || clean === 'default') return
    const cur = get().museProfiles
    const next = cur.includes(clean) ? cur : [...cur, clean]
    set({ museProfiles: next, museProfile: clean })
    bestEffort(api.saveSettings({ museProfiles: next, museProfile: clean }), 'saveSettings')
  },
  removeMuseProfile: (name) => {
    const next = get().museProfiles.filter((p) => p !== name)
    const museProfile = get().museProfile === name ? 'default' : get().museProfile
    set({ museProfiles: next, museProfile })
    bestEffort(
      api.saveSettings({ museProfiles: next, museProfile: museProfile === 'default' ? undefined : museProfile }),
      'saveSettings'
    )
  },
  setVerificationGateEnabled: (verificationGateEnabled) => {
    set({ verificationGateEnabled })
    bestEffort(api.saveSettings({ verificationGateEnabled }), 'saveSettings')
  },
  setVerificationGateMaxRetries: (verificationGateMaxRetries) => {
    set({ verificationGateMaxRetries })
    bestEffort(api.saveSettings({ verificationGateMaxRetries }), 'saveSettings')
  },
  setVerificationGateCommand: (verificationGateCommand) => {
    set({ verificationGateCommand })
    bestEffort(api.saveSettings({ verificationGateCommand: verificationGateCommand.trim() || undefined }), 'saveSettings')
  },
  setWorktreeSandboxEnabled: (worktreeSandboxEnabled) => {
    set({ worktreeSandboxEnabled })
    bestEffort(api.saveSettings({ worktreeSandboxEnabled }), 'saveSettings')
  },
  setSessionHibernateAfterMin: (sessionHibernateAfterMin) => {
    set({ sessionHibernateAfterMin })
    bestEffort(api.saveSettings({ sessionHibernateAfterMin }), 'saveSettings')
  },
  setEngineCompactAt: (engine, compactAt) => {
    const key = ENGINES[engine].settingsKeys!.compact
    log('setEngineCompactAt', { engine, compactAt })
    set({ [key]: compactAt })
    bestEffort(api.saveSettings({ [key]: compactAt }), 'saveSettings')
  },
  setOutputStyle: (outputStyle) => {
    set({ outputStyle })
    bestEffort(api.saveSettings({ outputStyle }), 'saveSettings')
  },
  listOutputStyles: async (sessionId) => {
    const live = await api.listOutputStyles(sessionId).catch(() => [])
    if (live.length) return live
    if (!get().account.claude?.outputStyles) await get().refreshAccount()
    return get().account.claude?.outputStyles ?? ['default']
  },
  refreshAccount: async () => {
    try {
      set({ account: await api.getAccount() })
    } catch (err) {
      log.warn('getAccount-failed', { err: String(err) })
    }
  },

  async ensureSupportedModels() {
    const listed = modelGap(get()) === 'list' || catalogStale()
    if (listed) await fetchSupportedModels(get)
    for (const ms of listed ? ENGINE_BACKOFF_MS.slice(0, -1) : ENGINE_BACKOFF_MS) {
      if (modelGap(get()) !== 'engine') return
      await sleep(ms)
      await fetchSupportedModels(get)
    }
  },
  setSupportedModels: (models) => {
    set({ supportedModels: models })
    const s = get()
    let usage = s.usage
    for (const [sid, u] of Object.entries(s.usage)) {
      if (u.contextWindow > 0) continue
      const contextWindow = advertisedWindow(s, sid)
      if (contextWindow > 0) usage = { ...usage, [sid]: { ...u, contextWindow, percentage: undefined } }
    }
    if (usage !== s.usage) set({ usage })
  },
  async setProviderKey(provider, key) {
    log('api.setProviderKey', { provider })
    set({ providers: await api.setProviderKey(provider, key) })
    get().setSupportedModels(await api.getSupportedModels())
  },
  async clearProviderKey(provider) {
    log('api.clearProviderKey', { provider })
    set({ providers: await api.clearProviderKey(provider) })
    get().setSupportedModels(await api.getSupportedModels())
  },
  async saveProviderSettings(provider, patch) {
    log('api.saveProviderSettings', { provider, patch })
    set({ providers: await api.saveProviderSettings(provider, patch) })
    get().setSupportedModels(await api.getSupportedModels())
  },

  toggleTheme: () => {
    const pref: ThemePref = get().theme === 'dark' ? 'light' : 'dark'
    get().setThemePref(pref)
  },

  setThemePref: (pref) => {
    const theme = resolveTheme(pref)
    applyTheme(theme)
    set({ themePref: pref, theme })
    bestEffort(api.saveSettings({ themePref: pref }), 'saveSettings')
  },

  setDensity: (density) => {
    applyDensity(density)
    set({ density })
    bestEffort(api.saveSettings({ density }), 'saveSettings')
  },

  setAppFontScale: (pct) => {
    applyDocZoom(pct)
    set({ appFontScale: pct })
    bestEffort(api.saveSettings({ appFontScale: pct }), 'saveSettings')
  },

  setFontSize: (key, px) => {
    set({ [key]: px } as Pick<SettingsSlice, FontSizeKey>)
    applyFontSizes(get())
    bestEffort(api.saveSettings({ [key]: px }), 'saveSettings')
  },

  setMutedTextContrast: (pct) => {
    applyMutedContrast(pct)
    set({ mutedTextContrast: pct })
    bestEffort(api.saveSettings({ mutedTextContrast: pct }), 'saveSettings')
  },

  setModel: (model) => {
    log('setModel', { model })
    set({ model })
    const activeId = get().activeId
    if (activeId) reseedContextWindow(set, get, activeId)
    bestEffort(api.saveSettings({ model }), 'saveSettings')
  },
  setPermissionMode: (permissionMode) => {
    log('setPermissionMode', { permissionMode })
    set({ permissionMode })
    bestEffort(api.saveSettings({ permissionMode }), 'saveSettings')
  },
  setAutoCompactIdle: (autoCompactIdle) => {
    set({ autoCompactIdle })
    bestEffort(api.saveSettings({ autoCompactIdle }), 'saveSettings')
  },
  setAutoCompactCeiling: (autoCompactCeiling) => {
    set({ autoCompactCeiling })
    bestEffort(api.saveSettings({ autoCompactCeiling }), 'saveSettings')
  },

  setSuggestNextSteps: (suggestNextSteps) => {
    set({ suggestNextSteps })
    bestEffort(api.saveSettings({ suggestNextSteps }), 'saveSettings')
  },
  setNotifyOnNeedsYou: (notifyOnNeedsYou) => {
    set({ notifyOnNeedsYou })
    bestEffort(api.saveSettings({ notifyOnNeedsYou }), 'saveSettings')
  },
  setNotifyOnTurnEnd: (notifyOnTurnEnd) => {
    set({ notifyOnTurnEnd })
    bestEffort(api.saveSettings({ notifyOnTurnEnd }), 'saveSettings')
  },
  setHelperModel: (helperModel) => {
    set({ helperModel })
    bestEffort(api.saveSettings({ helperModel }), 'saveSettings')
  },

  setSessionSort: (sessionSort) => {
    if (sessionSort === 'none' && get().sessionSort !== 'none') get().seedManualOrder()
    set({ sessionSort })
    bestEffort(api.saveSettings({ sessionSort }), 'saveSettings')
  },

  setThinking: (thinking) => {
    if (isWorkflowTier(thinking)) return
    log('setThinking', { thinking })
    set({ thinking })
    bestEffort(api.saveSettings({ thinking }), 'saveSettings')
  },

  setSessionOption: (sessionId, patch) => {
    const ceilingBefore = get().effectiveOptions(sessionId).autoCompactCeiling
    set((s) => ({
      sessions: s.sessions.map((x) =>
        x.id === sessionId ? { ...x, options: mergeOverrides(x.options, patch) } : x
      ),
      ephemeralEffort:
        'thinking' in patch
          ? nextEphemeralEffort(s.ephemeralEffort, sessionId, patch.thinking)
          : s.ephemeralEffort
    }))
    if ('model' in patch) reseedContextWindow(set, get, sessionId)
    if (get().effectiveOptions(sessionId).autoCompactCeiling !== ceilingBefore)
      dropReadBackFirePoint(set, get, sessionId)
    bestEffort(api.saveSessionOptions(sessionId, patch), 'saveSessionOptions')
  },

  setProjectSetting: (projectId, patch) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, settings: mergeOverrides(p.settings, patch) } : p
      )
    }))
    const activeId = get().activeId
    if ('model' in patch && activeId) reseedContextWindow(set, get, activeId)
    bestEffort(api.saveProjectSettings(projectId, patch), 'saveProjectSettings')
  },

  setDynamicWorkflows: (projectId, value) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, dynamicWorkflows: value ?? undefined } : p
      )
    }))
    bestEffort(api.saveDynamicWorkflows(projectId, value), 'saveDynamicWorkflows')
  },

  setBrowserKeepCookies: (projectId, on) => {
    const flag = (keep: boolean) => (s: State) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, browserKeepCookies: keep ? undefined : (false as const) } : p))
    })
    set(flag(on))
    api.browserSetKeepCookies(projectId, on).catch(() => set(flag(!on)))
  },

  setBrowserChrome: (projectId, on) => {
    set((s) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, browserChrome: on ? undefined : false } : p))
    }))
    bestEffort(api.browserSetChrome(projectId, on), 'browserSetChrome')
  },

  toggleSessionMcp: (sessionId, name) => {
    const cur = get().mcpDisabled[sessionId] ?? []
    const next = cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]
    set((s) => ({ mcpDisabled: { ...s.mcpDisabled, [sessionId]: next } }))
    bestEffort(api.setSessionMcpDisabled(sessionId, next), 'setSessionMcpDisabled')
  },

  setSessionMcp: (sessionId, names, on) => {
    const cur = get().mcpDisabled[sessionId] ?? []
    const next = on ? cur.filter((n) => !names.includes(n)) : [...new Set([...cur, ...names])]
    set((s) => ({ mcpDisabled: { ...s.mcpDisabled, [sessionId]: next } }))
    bestEffort(api.setSessionMcpDisabled(sessionId, next), 'setSessionMcpDisabled')
  },

  effectiveOptions: (sessionId, engine) => effectiveOptions(get(), sessionId, engine)
})
