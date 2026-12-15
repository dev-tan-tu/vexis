// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngine } from '@shared/engines'
import type { EnginePackView, ExternalEngine, OrchestrationApi } from '@shared/protocol'
import { BUILTIN_PACK_TEMPLATES, type LoadedEnginePack } from '../../acp/engine-packs'
import { killSubtree, sampleProcessTelemetry, type SessionPidEntry } from '../../platform/process-telemetry'
import { detectSandboxAvailability } from '../../platform/worktree-sandbox'
import { formatPickedElementPrompt, VISUAL_PICKER_SCRIPT } from '../../browser/visual-picker'
import { inspectProjectRules, syncProjectRules } from '../../platform/rules-sync'
import { buildEngineCostDashboard, type EngineDashboardSample } from '../../analytics/engine-cost-dashboard'
import { checkLiveQuotas, resetMusePoolCooldowns } from '../../analytics/quota-checker'
import { PluginAppHost } from '../../mcp/plugin-app-host'
import { limitFeed } from '../../ports'

const pluginAppHost = new PluginAppHost()
import { effectiveBaseUrl, PROVIDERS } from '@shared/providers'
import type { HandlerContext, HandlersFor } from '../handler-context'

type OrchestrationCommand = keyof OrchestrationApi

function toPackView(loaded: LoadedEnginePack): EnginePackView {
  return {
    id: loaded.pack.id,
    name: loaded.pack.name,
    binary: loaded.pack.binary,
    acpArgs: loaded.pack.acpArgs,
    ...(loaded.pack.envVar ? { envVar: loaded.pack.envVar } : {}),
    ...(loaded.pack.installCmd ? { installCmd: loaded.pack.installCmd } : {}),
    ...(loaded.pack.authCommand ? { authCommand: loaded.pack.authCommand } : {}),
    ...(loaded.pack.description ? { description: loaded.pack.description } : {}),
    enabled: loaded.pack.enabled,
    defaultModels: loaded.pack.defaultModels,
    sourcePath: loaded.sourcePath,
    origin: loaded.origin,
    valid: loaded.valid,
    ...(loaded.error ? { error: loaded.error } : {})
  }
}

export function orchestrationHandlers(ctx: HandlerContext): HandlersFor<OrchestrationCommand> {
  const templates = (): EnginePackView[] =>
    BUILTIN_PACK_TEMPLATES.map((p) => ({
      id: p.id,
      name: p.name,
      binary: p.binary,
      acpArgs: p.acpArgs,
      ...(p.envVar ? { envVar: p.envVar } : {}),
      ...(p.installCmd ? { installCmd: p.installCmd } : {}),
      ...(p.authCommand ? { authCommand: p.authCommand } : {}),
      ...(p.description ? { description: p.description } : {}),
      enabled: p.enabled,
      defaultModels: p.defaultModels,
      sourcePath: '',
      origin: 'builtin-template',
      valid: true
    }))

  return {
    getActionInbox: () => ctx.actionInbox.snapshot(),
    getVerificationStatus: async (sessionId) => ctx.verificationGate.statusOf(sessionId),
    runVerificationGate: (sessionId) => ctx.verificationGate.verify(sessionId, false),
    listEnginePacks: async () => ({
      packs: ctx.enginePacks.list().map(toPackView),
      templates: templates(),
      dir: ctx.enginePacks.primaryDir()
    }),
    saveEnginePack: async (pack) => {
      const saved = toPackView(ctx.enginePacks.save(pack))
      ctx.emit({ type: 'enginePacks.changed', packs: ctx.enginePacks.list().map(toPackView) })
      return saved
    },
    deleteEnginePack: async (packId) => {
      const removed = ctx.enginePacks.remove(packId)
      if (removed) ctx.emit({ type: 'enginePacks.changed', packs: ctx.enginePacks.list().map(toPackView) })
      return removed
    },
    listPipelinePresets: async () => ctx.pipelines.presets(),
    listPipelineRuns: async () => ctx.pipelines.listRuns(),
    startPipeline: async (req) => ctx.pipelines.start(req),
    cancelPipeline: async (runId) => ctx.pipelines.cancel(runId),
    getProcessTelemetry: async () => {
      const tracked: SessionPidEntry[] = []
      for (const s of ctx.sessionStore.listSessions()) {
        if (s.archived) continue
        const engine = sessionEngine(s)
        if (engine === 'claude') continue
        const pid = ctx.engineRegistry.sessionPid(engine as ExternalEngine, s.id)
        if (pid !== undefined) tracked.push({ sessionId: s.id, engine, pid })
      }
      return sampleProcessTelemetry(tracked)
    },
    killSessionProcessTree: async (sessionId) => {
      const session = ctx.sessionStore.getSession(sessionId)
      if (!session) return false
      const engine = sessionEngine(session)
      if (engine !== 'claude') {
        const pid = ctx.engineRegistry.sessionPid(engine as ExternalEngine, sessionId)
        if (pid !== undefined) {
          killSubtree(pid)
          ctx.externalEngines?.[engine]?.dropSession(sessionId)
          return true
        }
      }
      await ctx.manager.engine.interrupt(sessionId)
      return true
    },
    getSandboxAvailability: async () => detectSandboxAvailability(),
    // #2 Filesystem Checkpoints
    listCheckpoints: async (sessionId, cwd) => ctx.checkpoints.list(sessionId, cwd),
    captureCheckpoint: async (sessionId, cwd, label) => ctx.checkpoints.capture(sessionId, cwd, label),
    diffCheckpoint: async (checkpointId) => ctx.checkpoints.diff(checkpointId),
    restoreCheckpoint: async (checkpointId, dryRun) => ctx.checkpoints.restore(checkpointId, { dryRun: !!dryRun }),
    // #3 Remote SSH & Docker Execution Targets
    listExecutionTargets: async () => ctx.executionTargets.list(),
    saveExecutionTarget: async (input) => ctx.executionTargets.upsert(input),
    deleteExecutionTarget: async (targetId) => ctx.executionTargets.remove(targetId),
    probeExecutionTarget: async (targetId, localCwd) => ctx.executionTargets.probe(targetId, localCwd),
    runOnExecutionTarget: async (targetId, shellCommand, localCwd) =>
      ctx.executionTargets.runCommand(targetId, shellCommand, localCwd),
    // #5 Smart Live Preview & Visual Element Picker
    listLivePreviews: async (sessionId) => ctx.livePreviews.list(sessionId),
    ingestPreviewOutput: async (chunk, sessionId, source) => {
      ctx.livePreviews.ingestTerminalChunk(chunk, { sessionId, source })
      return ctx.livePreviews.list(sessionId)
    },
    getVisualPickerScript: async () => VISUAL_PICKER_SCRIPT,
    formatPickedElement: async (picked, instruction) => formatPickedElementPrompt(picked, instruction),
    // #6 Mobile / Web Companion
    getWebCompanionStatus: async () => ctx.webCompanion.status(),
    startWebCompanion: async (opts) => ctx.webCompanion.start(opts),
    stopWebCompanion: async () => ctx.webCompanion.stop(),
    // #7 Cross-Engine Rules Sync & Cost Dashboard
    inspectProjectRules: async (cwd) => inspectProjectRules(cwd),
    syncProjectRules: async (cwd, sourceRelPath, targetRelPaths) => syncProjectRules(cwd, sourceRelPath, targetRelPaths),
    getEngineCostDashboard: async () => {
      const sessions = ctx.sessionStore.listSessions().filter((s) => !s.archived)
      const samples: EngineDashboardSample[] = sessions.map((s) => {
        const eng = sessionEngine(s)
        const verify = ctx.verificationGate.statusOf(s.id)
        const approxChars = (s.title?.length ?? 0) * 12 + (s.lastBurn ? 1_600 : 400)
        return {
          engine: eng,
          sessionId: s.id,
          turns: s.lastBurn ? 1 : 0,
          reportedInputTokens: 0,
          reportedOutputTokens: 0,
          approxChars,
          selfHosted: eng === 'muse',
          verifyPassed: verify?.state === 'passed' ? 1 : 0,
          verifyFailed: verify?.state === 'failed' ? 1 : 0
        }
      })
      return buildEngineCostDashboard(samples)
    },
    checkLiveQuotas: async () => {
      const meta = ctx.settingsStore.getSettings().providers?.meta
      const museBase = meta?.enabled ? effectiveBaseUrl(PROVIDERS.meta, meta) : undefined
      const museKey = ctx.providers.getKey('meta')
      const [claudeSignIn, claudeAuth, codexAuth, agyAuth, codexLimits, agyLimits] = await Promise.all([
        ctx.claudeSignIn.status().catch(() => null),
        ctx.claudeAuth().catch(() => null),
        ctx.codexEngine.auth().catch(() => null),
        ctx.antigravityEngine?.auth().catch(() => null) ?? Promise.resolve(null),
        limitFeed(ctx, 'codex')?.limits().catch(() => null) ?? Promise.resolve(null),
        limitFeed(ctx, 'antigravity')?.limits().catch(() => null) ?? Promise.resolve(null)
      ])
      const claudeSignedIn = Boolean(claudeSignIn?.signedIn || (claudeAuth && claudeAuth !== 'unread'))
      const codexSignedIn = Boolean(codexAuth && (codexAuth.state === 'ready' || codexAuth.email))
      const agySignedIn = Boolean(agyAuth && (agyAuth.state === 'ready' || agyAuth.email))

      const toWindowBars = (windows?: Array<{ label: string; usedPercent: number; resetsAt?: string | undefined }>) =>
        (windows ?? []).slice(0, 4).map((w) => ({
          label: w.label,
          remainingPercent: Math.max(0, Math.min(100, Math.round(100 - w.usedPercent))),
          ...(w.resetsAt ? { resetsAt: w.resetsAt } : {})
        }))
      const codexWindows = toWindowBars(codexLimits?.windows)
      const agyWindows = toWindowBars(agyLimits?.windows)

      return checkLiveQuotas({
        muse2apiBaseUrl: museBase,
        muse2apiKey: museKey,
        claudeSignedIn,
        claudeEmail: claudeSignIn?.email,
        codexSignedIn,
        codexEmail: codexAuth?.email,
        codexWindows,
        antigravitySignedIn: agySignedIn,
        antigravityEmail: agyAuth?.email,
        antigravityWindows: agyWindows
      })
    },
    resetMusePoolCooldowns: async () => {
      const meta = ctx.settingsStore.getSettings().providers?.meta
      const museBase = meta?.enabled ? effectiveBaseUrl(PROVIDERS.meta, meta) : undefined
      const museKey = ctx.providers.getKey('meta') ?? ''
      return resetMusePoolCooldowns(museBase ?? '', museKey)
    },
    listPluginUiApps: async () => pluginAppHost.listApps(),
    openPluginUiApp: async (pluginId: string) => pluginAppHost.openApp(pluginId),
    callPluginUiTool: async (pluginId: string, name: string, args: Record<string, unknown>) =>
      pluginAppHost.callTool(pluginId, name, args)
  }
}
