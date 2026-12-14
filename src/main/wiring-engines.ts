// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, net } from 'electron'
import { join } from 'node:path'
import { PROVIDERS, effectiveBaseUrl } from '@shared/providers'
import type { ProviderKeyStore } from './provider/keys'
import type { AgentTurns, AppToolHost, Ports, ProjectConfigService, TranscriptStore } from './ports'
import type { Stores } from './store/store'
import {
  startTurn,
  reviveRun,
  openAsideFork,
  seedCarriedSession,
  ClaudePlugins,
  claudeCrossAgents,
  type PlanUsageMemory
} from './agent-adapter'
import {
  cachedModelWindows,
  codexClientName,
  CodexDownloads,
  CodexEngine,
  CodexEngineMcpRoster,
  CodexMcpSignIn,
  CodexPalette,
  CodexPlugins,
  CodexSessionImport,
  codexLoginStamp
} from './codex-adapter'
import { AntigravityEngine } from './antigravity-adapter'
import { MuseEngine } from './muse-adapter'
import { codexTurnWorkStore } from './codex-turn-work'
import { routeStartTurn, claudeOnlyRevive, claudeOnlyAsideFork } from './engine/turn-hinge'
import { EngineTranscripts } from './engine/engine-transcripts'
import { EngineSubAgents } from './engine/engine-subagents'
import { CarryRouter } from './engine/carry-router'
import { EngineRegistry } from './engine/registry'
import { AcpEngineMcpRoster } from './mcp/acp-mcp-roster'
import { recordSubAgentMessage, getSubAgentRuns, getSubAgentMeta, deleteSubAgentRuns } from './subagents'
import { getInterruptedPartials } from './interrupted'
import { getAnsweredQuestions } from './answered-questions'
import { electronUrlOpener } from './platform/external-url-opener'

export interface EngineWiringDeps {
  stores: Stores
  appTools: AppToolHost
  claudeTranscripts: TranscriptStore
  planUsage: PlanUsageMemory
  projectConfig: Pick<ProjectConfigService, 'listMcpServerConfigs'>
  resolveEnv: () => Promise<NodeJS.ProcessEnv>
  providerKeys?: ProviderKeyStore | undefined
}

export type EnginePorts = Pick<
  Ports,
  | 'transcripts'
  | 'subagents'
  | 'carry'
  | 'codexEngine'
  | 'antigravityEngine'
  | 'museEngine'
  | 'externalEngines'
  | 'crossAgents'
  | 'usageTurns'
  | 'mcpRosters'
  | 'enginePalette'
  | 'enginePlugins'
>

export function wireEngines(deps: EngineWiringDeps): { turns: AgentTurns; ports: EnginePorts; registry: EngineRegistry } {
  const { stores, appTools, claudeTranscripts, projectConfig } = deps
  const claudeRuns = { planUsage: deps.planUsage }
  const codex = new CodexEngine({
    clientInfo: { name: codexClientName(!app.isPackaged), title: app.getName(), version: app.getVersion() },
    remoteIntent: {
      get: () => stores.settings.getSettings().codexRemoteControl === true,
      set: (on) => void stores.settings.saveSettings({ codexRemoteControl: on })
    },
    interruptedPartials: getInterruptedPartials,
    answeredQuestions: getAnsweredQuestions,
    binarySetting: () => stores.settings.getSettings().codexBinaryPath,
    loginStamp: codexLoginStamp,
    downloads: new CodexDownloads({ root: join(app.getPath('userData'), 'codex-engine'), fetch: (url, init) => net.fetch(url, init) }),
    bundledCodex: join(process.resourcesPath, 'codex'),
    releaseKey: __UPDATE_PUBLIC_KEY__,
    modelsFile: join(app.getPath('userData'), 'codex-engine', 'models.json'),
    modelWindows: cachedModelWindows,
    turnWork: codexTurnWorkStore,
    limitHistory: stores.engineLimitHistory,
    appTools,
    guidedThreads: stores.guidedCodexThreads
  })

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    SHANFLOW_WORKTREE_SANDBOX: stores.settings.getSettings().worktreeSandboxEnabled ? '1' : '0'
  }
  void deps.resolveEnv().then((env) => {
    Object.assign(sharedEnv, env)
    sharedEnv.SHANFLOW_WORKTREE_SANDBOX = stores.settings.getSettings().worktreeSandboxEnabled ? '1' : '0'
  })

  const agyMcp = new AcpEngineMcpRoster({ engine: 'antigravity', projectConfig })
  const agy = new AntigravityEngine({
    userData: app.getPath('userData'),
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    env: sharedEnv,
    appTools,
    extraMcpServers: (cwd) => agyMcp.specsFor(cwd),
    answeredQuestions: getAnsweredQuestions
  })

  const museMcp = new AcpEngineMcpRoster({ engine: 'muse', projectConfig })
  const muse = new MuseEngine({
    userData: app.getPath('userData'),
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    env: sharedEnv,
    appTools,
    binarySetting: () => stores.settings.getSettings().museBinaryPath,
    proxySetting: () => stores.settings.getSettings().museProxyUrl,
    proxyTokenSetting: () => stores.settings.getSettings().museProxyToken,
    profileSetting: () => stores.settings.getSettings().museProfile,
    muse2apiSetting: () => {
      const meta = stores.settings.getSettings().providers?.meta
      const apiKey = deps.providerKeys?.get('meta')
      if (!meta?.enabled || !apiKey) return undefined
      return { baseUrl: effectiveBaseUrl(PROVIDERS.meta, meta), apiKey }
    },
    extraMcpServers: (cwd) => museMcp.specsFor(cwd),
    answeredQuestions: getAnsweredQuestions
  })

  const registry = new EngineRegistry()
    .register({
      engine: 'codex',
      port: codex,
      startTurn: codex.startTurn.bind(codex),
      transcripts: codex.transcripts,
      subagents: codex.transcripts,
      crossAgent: codex,
      usageTurns: codexTurnWorkStore,
      mcpRoster: new CodexEngineMcpRoster(
        codex.mcp,
        new CodexMcpSignIn({ rpc: () => codex.rpc(), opener: electronUrlOpener, refreshApps: () => codex.mcp.refreshApps() })
      ),
      palette: new CodexPalette(() => codex.rpc()),
      plugins: new CodexPlugins(() => codex.rpc(), () => codex.mcp.heldApps())
    })
    .register({
      engine: 'antigravity',
      port: agy,
      startTurn: agy.startTurn.bind(agy),
      transcripts: agy.transcripts,
      subagents: agy.transcripts,
      crossAgent: agy,
      usageTurns: agy.records,
      mcpRoster: agyMcp,
      palette: agy.palette,
      plugins: agy.plugins,
      sessionPid: (sessionId) => agy.sessionPid(sessionId)
    })
    .register({
      engine: 'muse',
      port: muse,
      startTurn: muse.startTurn.bind(muse),
      transcripts: muse.transcripts,
      subagents: muse.transcripts,
      crossAgent: muse,
      usageTurns: muse.records,
      mcpRoster: museMcp,
      palette: muse.palette,
      plugins: muse.plugins,
      sessionPid: (sessionId) => muse.sessionPid(sessionId)
    })

  const turns: AgentTurns = {
    startTurn: routeStartTurn((p) => startTurn(p, claudeRuns), codex.startTurn.bind(codex), {
      antigravity: agy.startTurn.bind(agy),
      muse: muse.startTurn.bind(muse)
    }),
    reviveRun: claudeOnlyRevive((p) => reviveRun(p, claudeRuns)),
    openAsideFork: claudeOnlyAsideFork(openAsideFork)
  }

  const transcripts = new EngineTranscripts(claudeTranscripts, codex.transcripts, {
    antigravity: agy.transcripts,
    muse: muse.transcripts
  })

  const ports: EnginePorts = {
    transcripts,
    subagents: new EngineSubAgents(
      { record: recordSubAgentMessage, getRuns: getSubAgentRuns, getMeta: getSubAgentMeta, delete: deleteSubAgentRuns },
      codex.transcripts,
      { antigravity: agy.transcripts, muse: muse.transcripts }
    ),
    carry: new CarryRouter({
      history: transcripts,
      claude: claudeTranscripts,
      codex: new CodexSessionImport(() => codex.rpc()),
      seedClaude: seedCarriedSession,
      external: (e) => registry.get(e)?.port
    }),
    codexEngine: codex,
    antigravityEngine: agy,
    museEngine: muse,
    externalEngines: registry.portsMap(),
    crossAgents: registry.crossAgentRunners(claudeCrossAgents),
    usageTurns: registry.usageTurnSources(),
    mcpRosters: registry.mcpRosters(),
    enginePalette: registry.palettes(),
    enginePlugins: registry.plugins(new ClaudePlugins())
  }
  return { turns, ports, registry }
}
