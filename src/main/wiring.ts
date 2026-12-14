// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'node:path'
import type { AppToolHost, BrowserPort, Ports, SavedSites, SystemLanguages, ToolWindowPorts, TranscriptStore } from './ports'
import { AppMcpHost } from './app-mcp/host'
import { BrowserService } from './browser/browser-service'
import { ProjectSavedSites } from './browser/saved-sites'
import { ElectronGuestHost, type BrowserEmbedder } from './browser/electron/guest-host'
import { browserToolHooks, browserWindowOptions } from './browser/electron/window-hooks'
import { ElectronBrowserJars } from './browser/electron/jar'
import { ProjectKeepCookies } from './browser/keep-cookies'
import { createStores, type Stores } from './store/store'
import { ChatStore } from './store/chat-store'
import { NestRecordsStore } from './store/nest-records'
import { AsideRecordsStore } from './store/aside-records'
import { ScheduleJsonStore } from './store/schedule-store'
import { importLegacyChats } from './store/chat-legacy-import'
import { createStagingService } from './attachments/staging'
import {
  testMcpServer,
  probeMcpServers,
  forkAgentSession,
  renameAgentSession,
  draftCommitMessage,
  draftPr,
  generateGloss,
  recapChanges,
  makeBridgeAdapter,
  readMcpjsonSettingsSources,
  readSandboxSources,
  openMcpRosterHandle,
  runClaudeMcpCli,
  claudeAuthWithoutConnectors,
  claudeAiSignedIn,
  claudeLogin,
  PlanUsageMemory
} from './agent-adapter'
import { readMcpApproval } from './mcp/approval-record'
import { writeMcpjsonDecision } from './mcp/approval-writer'
import { isLocalSettingsTracked } from './mcp/local-settings-tracked'
import { electronUrlOpener } from './platform/external-url-opener'
import { electronSystemLanguages } from './platform/system-languages'
import { ElectronToolWindowHost } from './windows/electron-tool-window-host'
import { wireTerminalWindowKeys } from './windows/terminal-window-keys'
import { JsonToolWindowFrames } from './store/tool-window-frames'
import { wireEngines } from './wiring-engines'
import type { EngineRegistry } from './engine/registry'
import {
  discoverSessions,
  moveTranscript,
  transcriptExists,
  deleteTranscript,
  persistTranscriptScans,
  flushTranscriptScans
} from './history/transcripts'
import { trimSubAgentSidecars } from './subagents'
import {
  forkTranscriptBefore,
  getHistory,
  latestUsage,
  replayFrames,
  replayPromptFrames,
  resumeAtForRewind,
  recordRewind,
  planRewind,
  recordRewindRoots,
  repairTranscript,
  warmTranscriptChain
} from './history/history'
import { getWorkflowAgentHistory, subAgentDroppedTokens, subAgentEffort } from './history/workflow-agent-transcript'
import { recordInterruptedPartial, getInterruptedPartials, deleteInterruptedPartials, copyInterruptedPartials } from './interrupted'
import {
  recordAnsweredQuestion,
  getAnsweredQuestions,
  deleteAnsweredQuestions,
  copyAnsweredQuestions
} from './answered-questions'
import { getChanges, getBranchChanges } from './changes/changes-service'
import { gitBranch, initRepo, listBranches } from './changes/git-exec'
import { branchTipChanges, commitChanges, fileLog, gitLog } from './changes/git-history'
import { diffFileWithBranch, fileAtRef, listBranchesAt } from './changes/branch-compare'
import { addWorktree, carryChanges, changedFileCount, listWorktrees, removeWorktree, seedWorktree, worktreeFacts } from './vcs/worktree'
import * as vcs from './vcs/vcs'
import * as pr from './vcs/pr'
import * as vcsPush from './vcs/push'
import { ignorePaths } from './vcs/gitignore'
import { TimelineStore } from './store/timeline-store'
import { runningAgentSessionIds, SESSIONS_DIR } from './presence'
import { listPalette, skillNames, userSkills } from './composer/composer-sources'
import { searchFiles, listDir, filterFiles, invalidateFileCaches } from './composer/composer-files'
import { createNodePtyAdapter } from './terminal/node-pty-adapter'
import { SettingsBashRules } from './terminal/tools/bash-rules-adapter'
import { createComputerDesktop } from './computer/platform'
import { electronComputerHost } from './computer/electron-host'
import { createProviderKeys, createProviderManager } from './provider/create-manager'
import type { ProviderManager } from './provider/manager'
import { createDiagramValidator } from './diagram/create-validator'
import type { WorkerDiagramValidator } from './diagram/worker-validator'
import { projectConfigPort } from './project/project-config-port'
import { persistInsightsFacts } from './stats/persist-facts'
import { PlatformMachineIdentity } from './platform/machine-identity'
import type { MachineIdentity } from './ports'
import { analyticsAdapters } from './analytics/adapters/analytics-adapters'
import type { AnalyticsPorts } from './analytics/analytics-service'

export type AppPorts = Ports & {
  diagramValidator: WorkerDiagramValidator
  appTools: AppToolHost
  browser: BrowserPort
  browserHost: BrowserEmbedder
  planUsage: PlanUsageMemory
  providers: ProviderManager
  machine: MachineIdentity
  analytics: AnalyticsPorts
  systemLanguages: SystemLanguages
  engineRegistry: EngineRegistry
}

export function defaultPorts(resolveEnv: () => Promise<NodeJS.ProcessEnv>): AppPorts {
  const stores = createStores()
  const chatRoot = join(app.getPath('userData'), 'chat')
  void importLegacyChats(chatRoot, stores.projects.listProjects().map((p) => p.path))
  persistTranscriptScans(join(app.getPath('userData'), 'transcript-scan.json'))
  app.on('will-quit', flushTranscriptScans)
  setTimeout(() => void trimSubAgentSidecars(), 60_000).unref()
  persistInsightsFacts(join(app.getPath('userData'), 'insights-facts'), app.getVersion())
  const claudeTranscripts: TranscriptStore = {
    discoverSessions,
    getHistory: (projectPath, agentSessionId, opts) =>
      getHistory(
        projectPath,
        agentSessionId,
        { partials: getInterruptedPartials(agentSessionId), answered: getAnsweredQuestions(agentSessionId) },
        opts
      ),
    getWorkflowAgentHistory,
    subAgentEffort,
    subAgentDroppedTokens,
    latestUsage,
    repairTranscript,
    moveTranscript,
    transcriptExists,
    deleteTranscript,
    renameAgentSession,
    replayFrames,
    replayPromptFrames,
    forkBefore: (agentSessionId, anchor, projectPath) =>
      forkTranscriptBefore(forkAgentSession, projectPath, agentSessionId, anchor),
    recordRewind,
    planRewind,
    recordRewindRoots,
    resumeAtForRewind,
    warmChain: warmTranscriptChain
  }
  const appTools = new AppMcpHost()
  const planUsage = new PlanUsageMemory()
  const providerKeys = createProviderKeys()
  const projectConfig = projectConfigPort({ mcpCli: runClaudeMcpCli, sandbox: readSandboxSources })
  const engines = wireEngines({ stores, appTools, claudeTranscripts, planUsage, projectConfig, resolveEnv, providerKeys })
  const machine = new PlatformMachineIdentity(app.getPath('userData'))
  return {
    sessionStore: stores.sessions,
    projectStore: stores.projects,
    projectLinks: stores.projectLinks,
    policyStore: stores.policies,
    worktreeMetaStore: stores.worktreesMeta,
    workspaceStore: stores.workspaces,
    groupStore: stores.groups,
    planUsageCache: stores.planUsageCache,
    nearLimitLedger: stores.nearLimitLedger,
    settings: stores.settings,
    remoteBridge: makeBridgeAdapter(),
    agent: {
      ...engines.turns,
      draftCommitMessage,
      draftPr,
      generateGloss,
      recapChanges,
      testMcpServer,
      probeMcpServers,
      openMcpRosterHandle,
      authWithoutConnectors: claudeAuthWithoutConnectors,
      claudeAiSignedIn,
      claudeLogin
    },
    timeline: new TimelineStore(join(app.getPath('userData'), 'timeline')),
    ...engines.ports,
    diagramValidator: createDiagramValidator(),
    appTools,
    ...browserPorts(stores),
    mcpApproval: {
      read: (projectPath) =>
        readMcpApproval(projectPath, { sources: readMcpjsonSettingsSources, isTracked: isLocalSettingsTracked }),
      decide: writeMcpjsonDecision
    },
    urlOpener: electronUrlOpener,
    chatStore: new ChatStore(chatRoot),
    nestRecords: new NestRecordsStore(join(app.getPath('userData'), 'nest-records')),
    asideRecords: new AsideRecordsStore(join(app.getPath('userData'), 'asides')),
    schedules: new ScheduleJsonStore(join(app.getPath('userData'), 'scheduled-tasks.json')),
    interrupted: { record: recordInterruptedPartial, delete: deleteInterruptedPartials, copy: copyInterruptedPartials },
    answeredQuestions: { record: recordAnsweredQuestion, delete: deleteAnsweredQuestions, copy: copyAnsweredQuestions },
    changes: { getChanges, gitBranch, listBranches, getBranchChanges, gitLog, commitChanges, branchTipChanges, fileLog, listBranchesAt, diffFileWithBranch, fileAtRef },
    worktreeGit: { list: listWorktrees, add: addWorktree, remove: removeWorktree, facts: worktreeFacts, seed: seedWorktree, init: initRepo, changedFiles: changedFileCount, carry: carryChanges },
    vcs: {
      probe: vcs.probe,
      commit: vcs.commit,
      track: vcs.track,
      ignore: async (cwd, paths) => {
        await ignorePaths(cwd, paths)
        invalidateFileCaches(cwd)
      },
      commitPicks: vcs.commitPicks,
      push: vcsPush.push,
      runPushFix: vcsPush.runPushFix,
      createPr: pr.createPr,
      listPrParticipants: pr.listPrParticipants,
      draftContext: vcs.draftContext,
      prDraftContext: vcs.prDraftContext
    },
    staging: createStagingService(join(app.getPath('userData'), 'attachments')),
    presence: { runningAgentSessionIds, sessionsDir: SESSIONS_DIR },
    files: { listPalette, searchFiles, listDir, filterFiles, skillNames, userSkills },
    projectConfig,
    pty: createNodePtyAdapter({ integrationDir: join(app.getPath('userData'), 'shell-integration') }),
    bashRules: new SettingsBashRules(process.env.CLAUDE_CONFIG_DIR ?? join(app.getPath('home'), '.claude')),
    ...computerPorts(),
    planUsage,
    providers: createProviderManager(stores.settings, providerKeys),
    machine,
    analytics: analyticsAdapters(app.getPath('userData'), __API_URL__, machine),
    systemLanguages: electronSystemLanguages,
    engineRegistry: engines.registry
  }
}

function computerPorts(): Pick<Ports, 'computer' | 'computerHost'> {
  const computer = createComputerDesktop()
  if (!computer) return {}
  app.on('will-quit', () => computer.close())
  return { computer, computerHost: electronComputerHost() }
}

function browserPorts(stores: Stores): { browser: BrowserPort; browserHost: BrowserEmbedder; savedSites: SavedSites } {
  const keep = new ProjectKeepCookies(stores.projects, stores.settings)
  const browserHost = new ElectronGuestHost(keep)
  const savedSites = new ProjectSavedSites(stores.browserSites, stores.sessions)
  const jars = new ElectronBrowserJars()
  const history = stores.browserHistory
  const browser = new BrowserService({ sessions: stores.sessions, guests: browserHost, saved: savedSites, jars, keep, history })
  browserHost.serve(browser)
  if (process.env.E2E_HEADLESS === '1') (globalThis as { __e2eBrowser?: BrowserPort }).__e2eBrowser = browser
  return { browser, browserHost, savedSites }
}

export function toolWindowPorts(
  { browser, browserHost }: Pick<AppPorts, 'browser' | 'browserHost'>,
  hooks: ToolWindowPorts['hooks'] = {}
): ToolWindowPorts {
  return {
    host: new ElectronToolWindowHost({ browser: browserWindowOptions(browser), terminal: { wire: wireTerminalWindowKeys } }),
    frames: new JsonToolWindowFrames(app.getPath('userData')),
    hooks: { browser: browserToolHooks(browser, browserHost), ...hooks }
  }
}
