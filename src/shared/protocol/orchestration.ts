// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, SessionId } from './brand'
import type { AgentEngine } from './domain'

export type VerificationState = 'idle' | 'running' | 'passed' | 'failed'

export interface VerificationSummary {
  sessionId: SessionId
  state: VerificationState
  attempt: number
  maxRetries: number
  command?: string | undefined
  exitCode?: number | null | undefined
  tail?: string | undefined
  updatedAt: number
}

export type InboxItemKind =
  | 'permission'
  | 'question'
  | 'elicitation'
  | 'message-gate'
  | 'start-gate'
  | 'schedule-gate'
  | 'review-ready'
  | 'verification-failed'

export interface ActionInboxItem {
  id: string
  kind: InboxItemKind
  sessionId: SessionId
  projectId: ProjectId
  sessionTitle: string
  engine: AgentEngine
  summary: string
  detail?: string | undefined
  createdAt: number
  requestId?: string | undefined
  changedFiles?: number | undefined
  worktreeBranch?: string | undefined
  verification?: VerificationSummary | undefined
}

export interface ActionInboxSnapshot {
  items: ActionInboxItem[]
  pendingGateCount: number
  reviewReadyCount: number
  verificationFailedCount: number
  updatedAt: number
}

export interface EnginePackView {
  id: string
  name: string
  binary: string
  acpArgs: string[]
  envVar?: string | undefined
  installCmd?: { posix?: string | undefined; windows?: string | undefined } | undefined
  authCommand?: string[] | undefined
  description?: string | undefined
  enabled: boolean
  defaultModels: Array<{ value: string; name: string; description?: string | undefined; current?: true | undefined }>
  sourcePath: string
  origin: 'userData' | 'home' | 'builtin-template'
  valid: boolean
  error?: string | undefined
}

export interface EnginePackInput {
  id: string
  name: string
  binary: string
  acpArgs?: string[] | undefined
  envVar?: string | undefined
  installCmd?: { posix?: string | undefined; windows?: string | undefined } | undefined
  authCommand?: string[] | undefined
  description?: string | undefined
  enabled?: boolean | undefined
  defaultModels?: Array<{ value: string; name: string; description?: string | undefined; current?: true | undefined }> | undefined
}

export type PipelinePresetId = 'implement-review-fix' | 'plan-implement-verify'

export interface PipelinePreset {
  id: PipelinePresetId
  name: string
  description: string
  stages: Array<{ id: string; label: string; role: 'plan' | 'implement' | 'review' | 'verify' | 'fix' }>
}

export interface PipelineRunRequest {
  presetId: PipelinePresetId
  projectId: ProjectId
  prompt: string
  primaryEngine: AgentEngine
  reviewerEngine: AgentEngine
  useWorktree?: boolean | undefined
}

export interface PipelineStageView {
  id: string
  label: string
  engine?: AgentEngine | undefined
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  sessionId?: SessionId | undefined
  detail?: string | undefined
}

export interface PipelineRunView {
  id: string
  presetId: PipelinePresetId
  projectId: ProjectId
  prompt: string
  status: 'running' | 'completed' | 'failed' | 'cancelled'
  stages: PipelineStageView[]
  startedAt: number
  endedAt?: number | undefined
  error?: string | undefined
}

export interface SessionResourceSample {
  sessionId: SessionId
  engine: AgentEngine
  pid: number
  processCount: number
  rssMb: number
  cpuPercent: number
}

export interface ProcessTelemetrySnapshot {
  appRssMb: number
  totalChildren: number
  sessions: SessionResourceSample[]
  sampledAt: number
}

export interface SandboxAvailability {
  supported: boolean
  backend: 'seatbelt' | 'bwrap' | 'none'
  binaryPath?: string | undefined
  reason?: string | undefined
}

export interface FsCheckpointView {
  id: string
  sessionId: string
  cwd: string
  commitHash: string
  treeHash: string
  label: string
  createdAt: number
  fileCount: number
}

export interface FsCheckpointDiffView {
  checkpointId: string
  stat: string
  changedFiles: string[]
}

export interface FsCheckpointRestoreView {
  ok: boolean
  checkpointId: string
  dryRun: boolean
  safetyCheckpointId?: string | undefined
  restoredFiles: string[]
  removedFiles: string[]
  error?: string | undefined
}

export type ExecutionTargetKindView = 'local' | 'docker' | 'ssh'

export interface ExecutionTargetView {
  id: string
  name: string
  kind: ExecutionTargetKindView
  dockerTarget?: string | undefined
  dockerMode?: 'exec' | 'run' | undefined
  mountLocal?: boolean | undefined
  sshHost?: string | undefined
  sshUser?: string | undefined
  sshPort?: number | undefined
  sshIdentityFile?: string | undefined
  workdir?: string | undefined
  createdAt: number
}

export type ExecutionTargetInput = Omit<ExecutionTargetView, 'id' | 'createdAt'> & { id?: string | undefined }

export interface TargetProbeView {
  ok: boolean
  targetId: string
  kind: ExecutionTargetKindView
  latencyMs: number
  summary: string
  error?: string | undefined
}

export interface TargetExecView {
  exitCode: number
  stdout: string
  stderr: string
  durationMs: number
  invocation: string
}

export interface LivePreviewView {
  url: string
  port: number
  source: string
  sessionId?: string | undefined
  detectedAt: number
}

export interface PickedElementView {
  tag: string
  id?: string | undefined
  classes: string[]
  selector: string
  text: string
  rect: { x: number; y: number; width: number; height: number }
  computedStyles: Record<string, string>
  htmlSnippet: string
  pageUrl: string
  consoleErrors?: string[] | undefined
}

export interface WebCompanionStatusView {
  running: boolean
  host: string
  port: number
  token: string
  localUrl: string
  lanUrls: string[]
  publicUrl?: string | undefined
  tunnelState: 'off' | 'starting' | 'connected' | 'error'
  tunnelError?: string | undefined
}

export interface EngineRuleFileView {
  engine: string
  relPath: string
  absPath: string
  exists: boolean
  bytes: number
  hash?: string | undefined
  updatedAt?: number | undefined
}

export interface ProjectRulesView {
  cwd: string
  files: EngineRuleFileView[]
  inSync: boolean
  recommendedSource?: string | undefined
}

export interface ProjectRulesSyncView {
  cwd: string
  sourceRelPath: string
  hash: string
  synced: string[]
  skipped: string[]
}

export interface EngineCostRowView {
  engine: string
  sessions: number
  turns: number
  reportedTokens: number
  estimatedTokens: number
  estimatedCostUsd: number
  selfHosted: boolean
  verifyPassed: number
  verifyFailed: number
  verifyPassRate: number | null
}

export interface EngineCostDashboardView {
  generatedAt: number
  totalSessions: number
  totalTokens: number
  totalEstimatedCostUsd: number
  engines: EngineCostRowView[]
}

export interface MusePoolAccountView {
  id: string
  label: string
  enabled: boolean
  videoReady: boolean
  cooldownUntil?: number | undefined
  lastError?: string | undefined
}

export interface QuotaWindowBarView {
  label: string
  remainingPercent: number
  resetsAt?: string | undefined
}

export interface EngineQuotaCardView {
  engine: 'claude' | 'codex' | 'antigravity' | 'muse'
  label: string
  status: 'ready' | 'degraded' | 'exhausted' | 'offline'
  headline: string
  detail: string
  remainingPercent: number | null
  resetLabel?: string | undefined
  windows?: QuotaWindowBarView[] | undefined
  musePool?: {
    baseUrl: string
    total: number
    enabled: number
    videoReady: number
    accounts: MusePoolAccountView[]
  } | undefined
}

export interface LiveQuotaSnapshotView {
  checkedAt: number
  engines: EngineQuotaCardView[]
}

export type OrchestrationEvent =
  | { type: 'inbox.updated'; snapshot: ActionInboxSnapshot }
  | { type: 'verification.updated'; summary: VerificationSummary }
  | { type: 'pipeline.updated'; run: PipelineRunView }
  | { type: 'enginePacks.changed'; packs: EnginePackView[] }

export interface OrchestrationApi {
  getActionInbox(): Promise<ActionInboxSnapshot>
  getVerificationStatus(sessionId: string): Promise<VerificationSummary | null>
  runVerificationGate(sessionId: string): Promise<VerificationSummary>
  listEnginePacks(): Promise<{ packs: EnginePackView[]; templates: EnginePackView[]; dir: string }>
  saveEnginePack(pack: EnginePackInput): Promise<EnginePackView>
  deleteEnginePack(packId: string): Promise<boolean>
  listPipelinePresets(): Promise<PipelinePreset[]>
  listPipelineRuns(): Promise<PipelineRunView[]>
  startPipeline(req: PipelineRunRequest): Promise<PipelineRunView>
  cancelPipeline(runId: string): Promise<boolean>
  getProcessTelemetry(): Promise<ProcessTelemetrySnapshot>
  killSessionProcessTree(sessionId: string): Promise<boolean>
  getSandboxAvailability(): Promise<SandboxAvailability>
  // #2 Filesystem Checkpoints
  listCheckpoints(sessionId?: string, cwd?: string): Promise<FsCheckpointView[]>
  captureCheckpoint(sessionId: string, cwd: string, label?: string): Promise<FsCheckpointView>
  diffCheckpoint(checkpointId: string): Promise<FsCheckpointDiffView>
  restoreCheckpoint(checkpointId: string, dryRun?: boolean): Promise<FsCheckpointRestoreView>
  // #3 Remote SSH & Docker Execution Targets
  listExecutionTargets(): Promise<ExecutionTargetView[]>
  saveExecutionTarget(input: ExecutionTargetInput): Promise<ExecutionTargetView>
  deleteExecutionTarget(targetId: string): Promise<boolean>
  probeExecutionTarget(targetId: string, localCwd?: string): Promise<TargetProbeView>
  runOnExecutionTarget(targetId: string, shellCommand: string, localCwd?: string): Promise<TargetExecView>
  // #5 Smart Live Preview & Visual Element Picker
  listLivePreviews(sessionId?: string): Promise<LivePreviewView[]>
  ingestPreviewOutput(chunk: string, sessionId?: string, source?: string): Promise<LivePreviewView[]>
  getVisualPickerScript(): Promise<string>
  formatPickedElement(picked: PickedElementView, instruction?: string): Promise<string>
  // #6 Mobile / Web Companion
  getWebCompanionStatus(): Promise<WebCompanionStatusView>
  startWebCompanion(opts?: { host?: string; port?: number; tunnel?: boolean }): Promise<WebCompanionStatusView>
  stopWebCompanion(): Promise<WebCompanionStatusView>
  // #7 Cross-Engine Rules Sync & Cost Dashboard
  inspectProjectRules(cwd: string): Promise<ProjectRulesView>
  syncProjectRules(cwd: string, sourceRelPath: string, targetRelPaths?: string[]): Promise<ProjectRulesSyncView>
  getEngineCostDashboard(): Promise<EngineCostDashboardView>
  // Live Multi-Engine Quota Checker
  checkLiveQuotas(): Promise<LiveQuotaSnapshotView>
  resetMusePoolCooldowns(): Promise<{ ok: boolean; resetCount: number; error?: string }>
  // Plugin MCP App UI Panels (e.g., Gemini App Bridge)
  listPluginUiApps(): Promise<Array<{ pluginId: string; title: string; description?: string | undefined; iconDataUrl?: string | undefined; serverName: string }>>
  openPluginUiApp(pluginId: string): Promise<{ pluginId: string; title: string; resourceUri: string; url: string; html: string; initialTool?: string | undefined }>
  callPluginUiTool(pluginId: string, name: string, args: Record<string, unknown>): Promise<unknown>
}
