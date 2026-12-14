// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export * from './session-store'
export * from './schedule-store'
export * from './schedule-launcher'
export * from './schedule-notifier'
export * from './turn-notices'
export * from './project-store'
export * from './project-links-store'
export * from './policy-store'
export * from './worktree-meta-store'
export * from './folder-lifecycle'
export * from './workspace-store'
export * from './group-store'
export * from './plan-usage-cache-store'
export * from './settings-store'
export * from './worktree-git-service'
export * from './agent-run'
export * from './steer-control'
export * from './turn-config'
export * from './agent-runner'
export * from './aside-fork'
export * from './engine-carry'
export * from './transcript-store'
export * from './chat-store'
export * from './subagent-store'
export * from './interrupted-store'
export * from './answered-question-store'
export * from './changes-service'
export * from './vcs-service'
export * from './staging-service'
export * from './presence-monitor'
export * from './file-list'
export * from './project-config-service'
export * from './pty'
export * from './timeline-service'
export * from './provider-port'
export * from './remote-bridge'
export * from './codex-engine'
export * from './session-remote'
export * from './external-engine'
export * from './external-engines'
export * from './external-transcripts'
export * from './engine-limit-feed'
export * from './engine-account'
export * from './usage-turn-source'
export * from './app-tool-host'
export * from './diagram-validator'
export * from './mcp-approval'
export * from './engine-mcp-roster'
export * from './engine-plugins'
export * from './engine-palette'
export * from './external-url-opener'
export * from './nest-record-store'
export * from './aside-record-store'
export * from './browser'
export * from './saved-sites'
export * from './browser-jars'
export * from './browser-menu'
export * from './browser-history'
export * from './browser-annotate'
export * from './terminals'
export * from './computer'
export * from './computer-host'
export * from './bash-rules'
export * from './machine-identity'
export * from './usage-store'
export * from './usage-transport'
export * from './usage-counter'
export * from './activity-probe'
export * from './cross-agent'
export * from './system-languages'

import type { SessionStore } from './session-store'
import type { ProjectStore } from './project-store'
import type { ProjectLinkStore } from './project-links-store'
import type { PolicyStore } from './policy-store'
import type { WorktreeMetaStore } from './worktree-meta-store'
import type { WorkspaceStore } from './workspace-store'
import type { GroupStore } from './group-store'
import type { PlanUsageCacheStore } from './plan-usage-cache-store'
import type { NearLimitLedger } from './near-limit-ledger'
import type { SettingsStore } from './settings-store'
import type { WorktreeGitService } from './worktree-git-service'
import type { AgentRunner } from './agent-runner'
import type { TranscriptStore } from './transcript-store'
import type { ChatStore } from './chat-store'
import type { SubAgentStore } from './subagent-store'
import type { InterruptedStore } from './interrupted-store'
import type { AnsweredQuestionStore } from './answered-question-store'
import type { ChangesService } from './changes-service'
import type { VcsService } from './vcs-service'
import type { StagingService } from './staging-service'
import type { PresenceMonitor } from './presence-monitor'
import type { FileListPort } from './file-list'
import type { ProjectConfigService } from './project-config-service'
import type { Pty } from './pty'
import type { TimelineService } from './timeline-service'
import type { ProviderPort } from './provider-port'
import type { RemoteBridgePort } from './remote-bridge'
import type { CodexEnginePort } from './codex-engine'
import type { ExternalEnginePort } from './external-engine'
import type { DiagramValidator } from './diagram-validator'
import type { AppToolHost } from './app-tool-host'
import type { UsageTurnSource } from './usage-turn-source'
import type { AgentEngine } from '@shared/protocol'
import type { McpApprovalRecord } from './mcp-approval'
import type { EngineMcpRoster } from './engine-mcp-roster'
import type { EnginePlugins } from './engine-plugins'
import type { EnginePalette } from './engine-palette'
import type { ExternalUrlOpener } from './external-url-opener'
import type { NestRecordStore } from './nest-record-store'
import type { AsideRecordStore } from './aside-record-store'
import type { BrowserPort } from './browser'
import type { SavedSites } from './saved-sites'
import type { ScheduleStore } from './schedule-store'
import type { TerminalsPort } from './terminals'
import type { FolderLifecycle } from './folder-lifecycle'
import type { ComputerDesktop } from './computer'
import type { ComputerHost } from './computer-host'
import type { BashRules } from './bash-rules'
import type { TurnNotices } from './turn-notices'
import type { EngineCarry } from './engine-carry'
import type { UsageCounter } from './usage-counter'
import type { CrossAgentRunner } from './cross-agent'

export interface Ports {
  sessionStore: SessionStore
  projectStore: ProjectStore
  projectLinks?: ProjectLinkStore
  policyStore: PolicyStore
  worktreeMetaStore: WorktreeMetaStore
  workspaceStore: WorkspaceStore
  groupStore: GroupStore
  settings: SettingsStore
  agent: AgentRunner
  timeline: TimelineService
  transcripts: TranscriptStore
  chatStore: ChatStore
  subagents: SubAgentStore
  interrupted: InterruptedStore
  answeredQuestions?: AnsweredQuestionStore
  changes: ChangesService
  vcs: VcsService
  worktreeGit: WorktreeGitService
  staging: StagingService
  presence: PresenceMonitor
  files: FileListPort
  projectConfig: ProjectConfigService
  pty: Pty
  providers?: ProviderPort
  planUsageCache?: PlanUsageCacheStore
  nearLimitLedger?: NearLimitLedger
  remoteBridge?: RemoteBridgePort
  codexEngine?: CodexEnginePort
  antigravityEngine?: ExternalEnginePort
  museEngine?: ExternalEnginePort
  externalEngines?: Partial<Record<import('@shared/protocol').ExternalEngine, ExternalEnginePort>>
  diagramValidator?: DiagramValidator
  appTools?: AppToolHost
  usageTurns?: Partial<Record<AgentEngine, UsageTurnSource>>
  mcpApproval?: McpApprovalRecord
  mcpRosters?: Partial<Record<AgentEngine, EngineMcpRoster>>
  enginePalette?: Partial<Record<AgentEngine, EnginePalette>>
  enginePlugins?: Partial<Record<AgentEngine, EnginePlugins>>
  urlOpener?: ExternalUrlOpener
  nestRecords?: NestRecordStore
  asideRecords?: AsideRecordStore
  browser?: BrowserPort
  savedSites?: SavedSites
  schedules?: ScheduleStore
  terminals?: TerminalsPort
  folders?: FolderLifecycle
  bashRules?: BashRules
  computer?: ComputerDesktop
  computerHost?: ComputerHost
  turnNotices?: TurnNotices
  carry?: EngineCarry
  usage?: UsageCounter
  crossAgents?: Partial<Record<AgentEngine, CrossAgentRunner>>
}
export * from './tool-window-host'
