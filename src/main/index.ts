// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import './boot/bootstrap'
import { app } from 'electron'
import { randomBytes } from 'crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { homedir, tmpdir } from 'os'
import { listPalette } from './composer/composer-sources'
import { checkLiveQuotas } from './analytics/quota-checker'
import { effectiveBaseUrl, PROVIDERS } from '@shared/providers'
import { type FileContent, sessionRoot } from '@shared/protocol'
import { SessionManager } from './session/session-manager'
import { wireTerminals } from './boot/terminal-wiring'
import { SmartRunManager } from './smart-run/smart-run-manager'
import { wireUpdates } from './boot/update-wiring'
import { appChannel } from './boot/app-channel'
import { claudeSignInCounter, wireAnalytics } from './boot/analytics-wiring'
import { UsageEventTap } from './analytics/usage-event-tap'
import { signedInOnce } from './analytics/signed-in'
import { SmartRunStore } from './smart-run/smart-run-store'
import { resolveLoginShellEnv } from './boot/shell-env'
import { countEngineAuth, wireEngineAuthEvents, wireEngineEvents, wireMcpRosterEvents } from './boot/engine-events'
import { externalEngines, limitFeed } from './ports'
import { wireNearLimit } from './boot/near-limit-wiring'
import { claudeEngineAccount, wireAccounts } from './boot/account-wiring'
import { fanOutSessionEvents } from './boot/session-event-fanout'
import { modelCatalog } from './boot/model-catalog'
import {
  adoptLoginShellEnv,
  analyzeSmartRun,
  claudeAccount,
  claudeLogin,
  ClaudeSignInService,
  forgetClaudeAccount,
  diagnoseSmartRunFailure,
  getSupportedModels,
  isSupportedModel,
  keepClaudeProbeAt,
  probedSignIn,
  refreshClaudeCatalog,
  refreshStaleClaudeCatalog,
  proposeStdinAnswers,
  steerSmartRun
} from './agent-adapter'
import { defaultPorts, toolWindowPorts } from './wiring'
import { getContextStats } from './stats/context-stats'
import { getUsageStats } from './stats/usage-stats'
import { UsageStatsCache } from './stats/usage-stats-cache'
import { readFileForViewer, resolveWithin } from './file-viewer/file-viewer'
import { ChangesWatchers } from './changes/changes-watcher'
import { LocalHistoryCapture, defaultLocalHistoryGit } from './history/local-history'
import { emit, getMainWindow, hasLiveMainWindow, pushPtyData, reopenMainWindow, showSession, wireMainWindow } from './windows/main-window'
import { wireImages } from './boot/tool-images-wiring'
import { ToolWindowRegistry } from './windows/tool-windows'
import { TOOL_WINDOW_SPECS } from './windows/tool-window-specs'
import { wireSchedules } from './boot/schedule-wiring'
import { electronTurnNotices } from './platform/turn-notices'
import { followThemeOnTitleBars } from './windows/window-shared'
import { installAppMenu, refreshAppMenu } from './menu/install-menu'
import { closeReviewWindowIfBound, onReviewSignal, wireReviewWindow } from './windows/review-window'
import { ChangesWatchRegistry } from './changes/changes-watch-registry'
import { TimelineConsumers } from './platform/push-consumers'
import { QuitGate, registerAppLifecycle } from './boot/app-lifecycle'
import type { HandlerContext } from './ipc/handler-context'
import { registerIpcChannels } from './ipc/register-ipc'
import { allHandlers } from './ipc/handlers'
import { wireLocales } from './boot/locale-wiring'
import { EnginePackStore } from './acp/engine-packs'
import { ActionInbox } from './session/action-inbox'
import { VerificationGate } from './session/verification-gate'
import { PipelineRunner } from './session/pipeline-runner'
import { CheckpointStore } from './session/checkpoint-store'
import { ExecutionTargetStore } from './platform/remote-exec'
import { LivePreviewRegistry } from './browser/live-preview'
import { WebCompanionServer } from './platform/web-companion'
import { sessionEngine } from '@shared/engines'

void adoptLoginShellEnv(resolveLoginShellEnv)
keepClaudeProbeAt(join(app.getPath('userData'), 'claude-probe.json'))
const ports = defaultPorts(resolveLoginShellEnv)
const locales = wireLocales(ports, refreshAppMenu)
ports.turnNotices = electronTurnNotices(showSession)
ports.planUsage.recall(ports.planUsageCache?.get()?.usage.modelScoped ?? [])
const nearLimit = wireNearLimit(ports, emit, ports.planUsage)
const analytics = wireAnalytics(ports.analytics)
ports.usage = analytics
const updates = wireUpdates(ports.machine, emit, analytics, (manifest) => ports.codexEngine?.releaseManifest?.(manifest))
const signedIn = signedInOnce(analytics)
const claudeSignedIn = claudeSignInCounter(analytics, signedIn, { login: claudeLogin, account: claudeAccount })

const changesWatchers = new ChangesWatchers()
const watchRegistry = new ChangesWatchRegistry(changesWatchers, { listSessions: () => manager.listSessions(), emit })
const { terminalManager, terminalWindow } = wireTerminals(ports, { toMain: pushPtyData, runs: (projectId) => smartRuns.list(projectId) })
const toolWindows = new ToolWindowRegistry({ ...toolWindowPorts(ports, { terminal: terminalWindow }), specs: TOOL_WINDOW_SPECS, emit, raiseMainWindow: () => reopenMainWindow('tool window'), usage: analytics })

const timelineConsumers = new TimelineConsumers({
  sessionProjectId: (sessionId) => ports.sessionStore.getSession(sessionId)?.projectId,
  resyncCheckpoint: (projectId, files) => void localHistory.resyncCheckpoint(projectId, files)
})

const sessionEvents = fanOutSessionEvents({ emit, watchRegistry, nearLimit, toolWindows, usage: new UsageEventTap(analytics, ports.sessionStore, signedIn) })
const agyQuota = limitFeed(ports, 'antigravity')
const pipelineWaiters = new Map<string, (outcome: { ok: boolean; error?: string | undefined }) => void>()
const manager: SessionManager = new SessionManager(
  (e) => {
    sessionEvents(e)
    if (e.type === 'permission.request' || e.type === 'gate.cancelled' || e.type === 'status' || e.type === 'turn.completed' || e.type === 'turn.error') {
      actionInbox.schedulePublish()
    }
    if (e.type === 'turn.completed') {
      const waiter = pipelineWaiters.get(e.sessionId)
      if (waiter) {
        pipelineWaiters.delete(e.sessionId)
        waiter({ ok: true })
      } else {
        void verificationGate.onTurnCompleted(e.sessionId)
      }
    }
    if (e.type === 'turn.error') {
      const waiter = pipelineWaiters.get(e.sessionId)
      if (waiter) {
        pipelineWaiters.delete(e.sessionId)
        waiter({ ok: false, error: e.message })
      }
    }
    if (e.type !== 'turn.work') return
    const engine = ports.sessionStore.getSession(e.sessionId)?.engine ?? 'claude'
    if (engine === 'antigravity') void agyQuota?.limits()
    if (engine === 'claude') refreshStaleClaudeCatalog(homedir(), ports.planUsage)
  },
  ports,
  onReviewSignal,
  (projectId, body) => timelineConsumers.push(projectId, body),
  (sessionId) => {
    closeReviewWindowIfBound(sessionId)
    toolWindows.closeForSession(sessionId)
    watchRegistry.drop(sessionId)
    verificationGate.dropSession(sessionId)
    actionInbox.schedulePublish()
  }
)
const verificationGate = new VerificationGate({
  getSession: (id) => ports.sessionStore.getSession(id),
  isEnabled: () => ports.settings.getSettings().verificationGateEnabled === true,
  configuredCommand: () => ports.settings.getSettings().verificationGateCommand,
  maxRetries: () => ports.settings.getSettings().verificationGateMaxRetries ?? 2,
  resolveEnv: resolveLoginShellEnv,
  changedFileCount: (cwd) => ports.worktreeGit.changedFiles?.(cwd) ?? Promise.resolve(0),
  sendFixPrompt: (sessionId, prompt) => manager.engine.sendPrompt(sessionId, prompt),
  emit,
  onSummaryChanged: () => actionInbox.schedulePublish()
})
const actionInbox = new ActionInbox({
  listSessions: () => manager.listSessions(),
  openPermissions: () => manager.gates.allOpenPermissions(),
  hasOpenGate: (id) => manager.gates.hasOpenGate(id),
  verificationOf: (id) => verificationGate.statusOf(id),
  changedFileCount: (cwd) => ports.worktreeGit.changedFiles?.(cwd) ?? Promise.resolve(0),
  emit
})
const enginePacks = new EnginePackStore(join(app.getPath('userData'), 'engines'), join(homedir(), '.shanflow', 'engines'))
const checkpoints = new CheckpointStore(app.getPath('userData'))
const executionTargets = new ExecutionTargetStore(app.getPath('userData'))
const livePreviews = new LivePreviewRegistry()
const webCompanion = new WebCompanionServer(app.getPath('userData'), {
  listSessions: () =>
    manager
      .listSessions()
      .filter((s) => !s.archived)
      .slice(0, 40)
      .map((s) => ({
        id: s.id,
        title: s.title || s.id,
        engine: sessionEngine(s),
        cwd: sessionRoot(s),
        running: manager.gates.hasOpenGate(s.id),
        updatedAt: s.createdAt
      })),
  listProjects: () =>
    ports.projectStore.listProjects().map((p) => ({
      id: p.id,
      name: p.name,
      path: p.path
    })),
  createProject: (nameOrPath) => {
    const trimmed = nameOrPath.trim()
    if (!trimmed) return null
    let targetPath: string
    if (trimmed.startsWith('/')) {
      targetPath = trimmed
    } else if (trimmed.startsWith('~/')) {
      targetPath = join(homedir(), trimmed.slice(2))
    } else {
      const safe = trimmed.replace(/[^a-zA-Z0-9._ -]/g, '-').trim()
      if (!safe) return null
      targetPath = join(homedir(), 'ShanFlow', safe)
    }
    mkdirSync(targetPath, { recursive: true })
    const p = manager.projectAdmin.addProject(targetPath)
    return { id: p.id, name: p.name, path: p.path }
  },
  getMessages: async (sessionId) => {
    const page = await manager.reads.getHistory(sessionId, { tail: true })
    const out: Array<{ id: string; role: 'user' | 'assistant' | 'system'; text: string; ts?: number | undefined }> = []
    for (let i = 0; i < page.items.length; i++) {
      const item = page.items[i] as { kind?: string; id?: string; text?: string; at?: number }
      if ((item.kind === 'user' || item.kind === 'assistant') && typeof item.text === 'string' && item.text.trim()) {
        out.push({
          id: item.id ?? `m_${i}`,
          role: item.kind,
          text: item.text,
          ts: item.at
        })
      }
    }
    return out.slice(-60)
  },
  createSession: async (projectId, engine) => {
    const pid = projectId || ports.projectStore.listProjects()[0]?.id
    if (!pid) return null
    const eng = (engine === 'claude' || engine === 'codex' || engine === 'antigravity' || engine === 'muse'
      ? engine
      : 'muse') as 'claude' | 'codex' | 'antigravity' | 'muse'
    const s = await manager.createSession(pid, undefined, undefined, { engine: eng })
    return {
      id: s.id,
      title: s.title || s.id,
      engine: sessionEngine(s),
      cwd: sessionRoot(s),
      running: false,
      updatedAt: s.createdAt
    }
  },
  listInbox: async () =>
    (await actionInbox.snapshot()).items.map((item) => ({
      id: item.id,
      kind: item.kind,
      sessionId: item.sessionId,
      title: item.summary,
      detail: item.detail ?? '',
      requestId: item.requestId
    })),
  resolvePermission: (requestId, allow) => {
    manager.gates.answerPermission(requestId, allow ? 'allow-once' : 'deny')
    actionInbox.schedulePublish()
    return true
  },
  listSkills: (sessionId) => {
    const s = manager.listSessions().find((x) => x.id === sessionId)
    const cwd = s ? sessionRoot(s) : process.cwd()
    const seen = new Set<string>()
    const out: Array<{ name: string; description: string; kind: 'skill' | 'command' }> = []
    for (const item of listPalette(cwd)) {
      if (seen.has(item.name)) continue
      seen.add(item.name)
      out.push({
        name: item.name,
        description: item.description ?? '',
        kind: item.kind === 'skill' ? 'skill' : 'command'
      })
    }
    // Also include installed Antigravity skills (~/.gemini/config/skills)
    const agySkillsDir = join(homedir(), '.gemini', 'config', 'skills')
    if (existsSync(agySkillsDir)) {
      try {
        for (const entry of readdirSync(agySkillsDir, { withFileTypes: true })) {
          if (!entry.isDirectory() || entry.name.startsWith('.') || seen.has(entry.name)) continue
          if (existsSync(join(agySkillsDir, entry.name, 'SKILL.md'))) {
            seen.add(entry.name)
            out.push({ name: entry.name, description: 'Installed skill', kind: 'skill' })
          }
        }
      } catch {
        /* ignore */
      }
    }
    return out
  },
  listModels: async (sessionId) => {
    const s = manager.listSessions().find((x) => x.id === sessionId)
    const eng = s ? sessionEngine(s) : 'muse'
    let raw: Array<{ value: string; displayName: string; description?: string }> = []
    if (eng === 'muse') {
      raw = (await ports.museEngine?.modelEntries().catch(() => [])) ?? []
    } else if (eng === 'antigravity') {
      raw = (await ports.antigravityEngine?.modelEntries().catch(() => [])) ?? []
    } else if (eng === 'codex') {
      raw = (await ports.codexEngine?.modelEntries().catch(() => [])) ?? []
    } else {
      raw = await getSupportedModels(homedir(), ports.planUsage).catch(() => [])
    }
    return {
      currentModel: s?.options?.model ?? raw[0]?.value,
      currentEffort: s?.options?.thinking ?? 'high',
      currentPermissionMode: s?.options?.permissionMode ?? 'bypass',
      models: raw.map((m) => ({ id: m.value, label: m.displayName || m.value, description: m.description }))
    }
  },
  setSessionOptions: (sessionId, opts) => {
    const patch: Record<string, string> = {}
    if (opts.model) patch.model = opts.model
    if (opts.effort) patch.thinking = opts.effort
    if (opts.permissionMode) patch.permissionMode = opts.permissionMode
    if (Object.keys(patch).length) {
      ports.settings.saveSessionOptions(sessionId, patch as { model?: never; thinking?: never; permissionMode?: never })
    }
    return true
  },
  getQuota: async () => {
    const meta = ports.settings.getSettings().providers?.meta
    const museBase = meta?.enabled ? effectiveBaseUrl(PROVIDERS.meta, meta) : undefined
    const museKey = ports.providers.getKey('meta')
    const [codexAuth, agyAuth, agyLimits] = await Promise.all([
      ports.codexEngine?.auth().catch(() => null) ?? Promise.resolve(null),
      ports.antigravityEngine?.auth().catch(() => null) ?? Promise.resolve(null),
      limitFeed(ports, 'antigravity')?.limits().catch(() => null) ?? Promise.resolve(null)
    ])
    const agyWindows = (agyLimits?.windows ?? []).slice(0, 4).map((w) => ({
      label: w.label,
      remainingPercent: Math.max(0, Math.min(100, Math.round(100 - w.usedPercent))),
      ...(w.resetsAt ? { resetsAt: w.resetsAt } : {})
    }))
    const snap = await checkLiveQuotas({
      muse2apiBaseUrl: museBase,
      muse2apiKey: museKey,
      claudeSignedIn: Boolean(probedSignIn()),
      codexSignedIn: Boolean(codexAuth && (codexAuth.state === 'ready' || codexAuth.email)),
      codexEmail: codexAuth?.email,
      antigravitySignedIn: Boolean(agyAuth && (agyAuth.state === 'ready' || agyAuth.email)),
      antigravityEmail: agyAuth?.email,
      antigravityWindows: agyWindows
    })
    return snap.engines.map((e) => ({
      engine: e.engine,
      label: e.label,
      status: e.status,
      headline: e.headline,
      detail: e.detail,
      percent: e.remainingPercent ?? undefined,
      windows: e.windows,
      accounts: e.musePool?.accounts.map((a) => ({
        label: a.label,
        status: a.cooldownUntil && a.cooldownUntil > Date.now() ? 'cooldown' : a.enabled ? 'active' : 'disabled',
        videoReady: a.videoReady
      }))
    }))
  },
  uploadFile: (sessionId, name, mediaType, dataBase64) => {
    const id = randomBytes(6).toString('hex')
    const buf = Buffer.from(dataBase64, 'base64')
    if (mediaType.startsWith('image/')) {
      return { id, kind: 'image' as const, name, mediaType, size: buf.length, dataBase64 }
    }
    const s = manager.listSessions().find((x) => x.id === sessionId)
    const baseDir = s ? join(sessionRoot(s), '.vexis-uploads') : join(tmpdir(), 'vexis-uploads')
    mkdirSync(baseDir, { recursive: true })
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file.bin'
    const filePath = join(baseDir, `${Date.now().toString(36)}-${safeName}`)
    writeFileSync(filePath, buf)
    return { id, kind: 'file' as const, name, mediaType, size: buf.length, path: filePath }
  },
  stopSession: async (sessionId) => {
    await manager.engine.interrupt(sessionId)
    return true
  },
  sendMessage: async (sessionId, text, attachments) => {
    await manager.engine.sendPrompt(
      sessionId,
      text,
      undefined,
      attachments ? { attachments } : {}
    )
    return true
  }
})
const pipelines = new PipelineRunner({
  createSession: async (projectId, engine, useWorktree) => {
    const project = ports.projectStore.getProject(projectId)
    const branch = project ? await ports.changes.gitBranch(project.path).catch(() => null) : null
    const slug = `pipeline-${Date.now().toString(36)}`
    const isolation = useWorktree && branch ? { branch: slug, createBranch: true, base: branch, name: slug } : undefined
    return manager.createSession(projectId, undefined, isolation, { engine })
  },
  forkToEngine: (sessionId, targetEngine) => manager.forkSession(sessionId, undefined, targetEngine),
  sendPromptAndWait: (sessionId, prompt, signal) =>
    new Promise((resolve) => {
      if (signal.aborted) return resolve({ ok: false, error: 'Cancelled' })
      const onAbort = (): void => {
        pipelineWaiters.delete(sessionId)
        void manager.engine.interrupt(sessionId)
        resolve({ ok: false, error: 'Cancelled' })
      }
      signal.addEventListener('abort', onAbort, { once: true })
      pipelineWaiters.set(sessionId, (outcome) => {
        signal.removeEventListener('abort', onAbort)
        resolve(outcome)
      })
      void manager.engine.sendPrompt(sessionId, prompt).catch((err: unknown) => {
        signal.removeEventListener('abort', onAbort)
        pipelineWaiters.delete(sessionId)
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) })
      })
    }),
  runVerification: (sessionId) => verificationGate.verify(sessionId, false),
  emit
})
manager.start()
const schedules = wireSchedules({ ports, manager, emit, open: showSession, modelSupported: isSupportedModel })

const smartRuns = new SmartRunManager(
  new SmartRunStore(join(app.getPath('userData'), 'smart-runs.json')),
  {
    emit: (e) => {
      emit(e)
      terminalWindow.smartRunEvent(e)
    },
    getProjectPath: (projectId) => ports.projectStore.getProject(projectId)?.path,
    helperModel: () => ports.settings.getSettings().helperModel,
    analyze: analyzeSmartRun,
    steer: steerSmartRun,
    proposeAnswers: proposeStdinAnswers,
    diagnose: diagnoseSmartRunFailure,
    resolveEnv: resolveLoginShellEnv,
    usage: analytics
  }
)
ports.folders = {
  worktreeAdded: (projectId, path, name) => smartRuns.worktreeAdded(projectId, { path, name }),
  worktreeRemoved: (projectId, path) => {
    terminalManager.closeIn(projectId, path)
    return smartRuns.worktreeRemoved(projectId, path)
  },
  projectRemoved: (projectId) => terminalManager.closeIn(projectId)
}

const usageCache = new UsageStatsCache(join(app.getPath('userData'), 'usage-stats-cache.json'), app.getVersion())
const quitGate = new QuitGate()

const rendererGone = (): void => {
  terminalManager.detachWhere((projectId) => !terminalWindow.drawsProject(projectId))
  watchRegistry.releaseAll()
  manager.asides.releaseAll()
}
wireMainWindow({
  onClosed: rendererGone,
  onRendererReload: () => {
    rendererGone()
    analytics.count('renderer.reloaded')
  },
  notifyOnNeedsYouEnabled: () => ports.settings.getSettings().notifyOnNeedsYou,
  sessionTitle: (sessionId) => ports.sessionStore.getSession(sessionId)?.title,
  onWebContents: (wc) => ports.browserHost.embedIn(wc),
  onRendererReady: () => schedules.clock.start(),
  holdClose: () => lifecycle.holdClose(),
  machineEnding: () => lifecycle.machineEnding()
})
wireReviewWindow({
  manager: () => manager,
  sessionCwd: (sessionId) => watchRegistry.sessionCwd(sessionId),
  acquireWatch: (cwd, onDirty) => changesWatchers.acquire(cwd, onDirty),
  noteTurnSettled: (projectId) => localHistory.noteTurnSettled(projectId),
  sessionProjectId: (sessionId) => ports.sessionStore.getSession(sessionId)?.projectId
})

const localHistory = new LocalHistoryCapture({
  watchers: changesWatchers,
  git: defaultLocalHistoryGit(),
  shadowRoot: join(app.getPath('userData'), 'local-history'),
  turnActive: (projectId) => manager.hasActiveTurnInProject(projectId),
  onExternalPoint: (projectId, files) => manager.timeline.onExternalChangePoint(projectId, files)
})

function reconcileLocalHistory(): void {
  for (const p of ports.projectStore.listProjects()) localHistory.start(p.id, p.path)
}

function readReviewFile(sessionId: string, relPath: string): FileContent {
  const session = manager.listSessions().find((s) => s.id === sessionId)
  if (!session) return { kind: 'missing', path: relPath }
  const abs = resolveWithin(sessionRoot(session), relPath)
  if (!abs) return { kind: 'missing', path: relPath }
  return readFileForViewer(abs)
}

const claudeSignIn = new ClaudeSignInService(() => manager.engine.dropIdle('claude'), probedSignIn)
const forgetClaude = (): void => {
  forgetClaudeAccount()
  ports.planUsage.forget()
  manager.planUsageReader.forget()
}

const ctx: HandlerContext = {
  manager,
  sessionStore: ports.sessionStore,
  projectStore: ports.projectStore,
  projectLinkStore: ports.projectLinks!,
  workspaceStore: ports.workspaceStore,
  workspacesChanged: refreshAppMenu,
  groupStore: ports.groupStore,
  settingsStore: ports.settings,
  staging: ports.staging,
  terminalManager,
  smartRuns,
  schedules: schedules.ipc,
  remoteSync: manager.remote,
  updates,
  analytics,
  quit: quitGate,
  watches: watchRegistry,
  timelineConsumers,
  localHistory,
  nearLimit: nearLimit.monitor,
  codexEngine: ports.codexEngine!,
  antigravityEngine: ports.antigravityEngine,
  museEngine: ports.museEngine,
  externalEngines: ports.externalEngines,
  engineRegistry: ports.engineRegistry,
  enginePacks,
  actionInbox,
  verificationGate,
  pipelines,
  checkpoints,
  executionTargets,
  livePreviews,
  webCompanion,
  browser: ports.browser,
  computer: ports.computer,
  toolWindows,
  emit,
  getMainWindow,
  ...wireImages(),
  readReviewFile,
  detectAccount: async () => ({ claude: claudeAccount() }),
  claudeSignIn,
  reconcileLocalHistory,
  providers: ports.providers,
  locales,
  preWarmEnabled: process.env.E2E_HEADLESS !== '1',
  ...modelCatalog(ports, {
    claude: () => getSupportedModels(homedir(), ports.planUsage).finally(claudeSignedIn),
    recheckClaude: () => refreshClaudeCatalog(homedir(), ports.planUsage).finally(claudeSignedIn),
    providers: () => ports.providers.supportedModelEntries()
  }),
  contextStats: (filters) => getContextStats(ports.sessionStore, ports.projectStore, filters),
  usageStats: (filters) =>
    usageCache.remember(filters, getUsageStats(ports.sessionStore, ports.projectStore, filters, ports.usageTurns)),
  cachedUsageStats: (filters) => usageCache.get(filters)
}

wireEngineEvents(ctx.codexEngine, emit, nearLimit.monitor, manager.projectAdmin)
wireAccounts(ports, claudeEngineAccount(claudeSignIn, probedSignIn, forgetClaude), nearLimit.monitor, emit)
ctx.codexEngine.remote.onStatus((status) => emit({ type: 'codex.remote', status }))
ports.antigravityEngine?.sessionRemote?.onStatus((sessionId, status) => emit({ type: 'sync.status', sessionId, status }))
agyQuota?.onLimits((limits) => emit({ type: 'engine.limits', limits }))
for (const engine of externalEngines(ports)) {
  if (engine !== ctx.codexEngine) wireEngineAuthEvents(engine, emit, manager.projectAdmin)
  countEngineAuth(engine, analytics, signedIn, engine.engine)
}
wireMcpRosterEvents(ports.mcpRosters, emit)

const handlers = allHandlers(ctx)

registerIpcChannels(handlers, (msg, senderId) => terminalWindow.input(msg, senderId), toolWindows)

if (!app.isPackaged && process.env['CCUI_DEBUG_PORT']) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env['CCUI_DEBUG_PORT'])
}

const checkUpdates =
  appChannel() === 'dev'
    ? undefined
    : (): void => {
        reopenMainWindow('check for updates')
        void updates.checkNow()
      }
void app.whenReady().then(() => installAppMenu(() => ports.workspaceStore.listWorkspaces(), checkUpdates)).then(followThemeOnTitleBars)

const lifecycle = registerAppLifecycle({
  quit: quitGate,
  emit,
  quitFacts: () => ({
    ...schedules.quitFacts(),
    processes: terminalManager.busyCount() + smartRuns.liveCount()
  }),
  hasLiveWindow: hasLiveMainWindow,
  preWarmBoot: () => manager.engine.preWarmBoot(),
  ensureProxy: () => ports.providers.ensureProxy(),
  reconcileLocalHistory,
  importSessions: () => manager.projectAdmin.importAllSessions(),
  quitting: (via, busy) => analytics.quit(via, busy),
  installUpdate: () => updates.installOnQuit(),
  shutdown: {
    disposeManager: () => {
      const gone = externalEngines(ports).flatMap((e) => e.dispose() ?? [])
      actionInbox.dispose()
      manager.dispose()
      return gone.length ? Promise.all(gone).then(() => undefined) : undefined
    },
    closeAppTools: () => void ports.appTools.close(),
    disposeDiagramValidator: () => ports.diagramValidator.dispose(),
    stopLocalHistory: () => localHistory.stopAll(),
    disposeTerminals: () => terminalManager.disposeAll(),
    disposeSmartRuns: () => smartRuns.disposeAll(),
    flushTimelineGloss: () => ports.timeline.flushGlossWrites?.(),
    shutdownProviders: () => ports.providers.shutdown()
  }
})
