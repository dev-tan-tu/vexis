// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlanUsageSample } from './analytics'
import type { AgentEngine } from './domain'
import type { ModelId, PermissionMode, ThinkingMode } from './models'
import type { ClaudeAuthWithoutConnectors } from './mcp-wire'
import type { OpenTerminalResult } from './terminal'
import type { SteerTraits } from './session-options'

export type ExternalEngine = Exclude<AgentEngine, 'claude'>

export type EngineState = 'ready' | 'unknown' | 'signed-out' | 'rejected' | 'missing' | 'unsupported' | 'cant-start'

export type EngineRecheck = 'read' | 'restart'

export type EngineAccountKind = 'chatgpt' | 'apiKey' | 'bedrock' | 'provider' | 'google' | 'meta'

export type EngineBinarySource = 'env' | 'setting' | 'codex-app' | 'path' | 'managed' | 'bundled' | 'updated'

export interface EngineBinaryInfo {
  path: string
  version: string
  source: EngineBinarySource
  testedMax?: string | undefined
  skew?: number | undefined
}

export interface EngineAuth {
  engine: ExternalEngine
  state: EngineState
  checkedAt: number
  account?: EngineAccountKind | undefined
  plan?: string | undefined
  email?: string | undefined
  binary?: EngineBinaryInfo | undefined
  detail?: string | undefined
  supportedVersions: string
  restartPending?: true | undefined
  modelCount: number
  download?: EngineDownload | undefined
}

export interface EngineCapabilities {
  modes: readonly PermissionMode[]
  liveMode: boolean
  efforts: readonly ThinkingMode[]
  steer: SteerTraits
  skills: 'claude-disk' | 'engine'
  mcp: 'claude-disk' | 'engine' | 'none'
  asides: boolean
  rewind: boolean
  fork: boolean
  carryTo: readonly AgentEngine[]
  limits: boolean
  schedules: boolean
  nests: boolean
  subAgents: boolean
  unsend: boolean
  idleCompact: boolean
  remote: 'claude-bridge' | 'codex-env' | 'session-command' | false
}

export interface EngineDownload {
  version: string
  bytes: number
  usable?: true | undefined
  received?: number | undefined
  installing?: true | undefined
  error?: string | undefined
  errorDetail?: string | undefined
}

export interface EngineLimitWindow {
  id: string
  label: string
  usedPercent: number
  resetsAt?: string | undefined
  windowMins?: number | undefined
}

export interface EngineLimits {
  engine: ExternalEngine
  windows: EngineLimitWindow[]
  reached?: true | undefined
  at: number
}

export interface ModelReroute {
  from: ModelId
  reason: 'safety' | 'other'
}

export type AutoDenialApproval = 'recorded' | 'unavailable'

export interface ClaudeSignIn {
  signedIn: boolean
  claudeCode: boolean
  email?: string
}

export type ClaudeSignInFailure = 'network' | 'exchange' | 'on-hold' | 'managed' | 'other'

export type ClaudeSignInOutcome =
  | { ok: true }
  | { ok: false; cancelled: true }
  | { ok: false; reason: ClaudeSignInFailure; message: string; url?: string }

export type CodexSignInStart = { way: 'chatgpt' } | { way: 'device' } | { way: 'apiKey'; key: string }

export type CodexSignInStep =
  | { at: 'browser'; url: string }
  | { at: 'code'; url: string; code: string }
  | { at: 'waiting' }
  | { at: 'unavailable' }
  | { at: 'failed'; message: string }

export type CodexSignInOutcome = { ok: true } | { ok: false; cancelled: true } | { ok: false; message: string }

export type ClaudeLogin = ClaudeAuthWithoutConnectors | 'unread' | null

export const CLAUDE_SIGN_IN_TERMINAL = 'claude-sign-in'
export const CLAUDE_INSTALL_FAILED = 3
export const AGY_SIGN_IN_TERMINAL = 'agy-sign-in'
export const AGY_INSTALL_FAILED = 3
export const MUSE_SIGN_IN_TERMINAL = 'muse-sign-in'
export const MUSE_INSTALL_FAILED = 3
export const isSignInTerminal = (terminalId: string): boolean =>
  terminalId.startsWith(CLAUDE_SIGN_IN_TERMINAL) ||
  terminalId.startsWith(AGY_SIGN_IN_TERMINAL) ||
  terminalId.startsWith(MUSE_SIGN_IN_TERMINAL)
export const SIGN_IN_GRID = { cols: 80, rows: 10 } as const
export type EngineTerminalRun = 'login' | 'verify' | 'logout'
export type AgyTerminalRun = EngineTerminalRun

export interface EngineApi {
  getEngineAuth(engine: ExternalEngine, recheck?: EngineRecheck): Promise<EngineAuth>
  getClaudeAuth(): Promise<ClaudeLogin>
  getClaudeSignIn(recheck?: 'read'): Promise<ClaudeSignIn | null>
  signOutClaude(): Promise<boolean>
  startClaudeConsoleSignIn(): Promise<ClaudeSignInOutcome>
  claudeSignInLink(): Promise<string | null>
  submitClaudeSignInCode(code: string): Promise<void>
  cancelClaudeSignIn(): Promise<void>
  startClaudeSignInTerminal(grid: { cols: number; rows: number }, projectId?: string): Promise<OpenTerminalResult>
  signInTerminalLink(terminalId: string): Promise<string | null>
  claudeCodeFound(): Promise<boolean>
  startCodexSignIn(start: CodexSignInStart): Promise<CodexSignInStep>
  codexSignInEnd(): Promise<CodexSignInOutcome>
  cancelCodexSignIn(): Promise<void>
  signOutCodex(): Promise<boolean>
  chooseEngineBinary(engine: ExternalEngine): Promise<EngineAuth>
  clearEngineBinary(engine: ExternalEngine): Promise<EngineAuth>
  downloadEngine(engine: ExternalEngine): Promise<EngineAuth>
  cancelEngineDownload(engine: ExternalEngine): Promise<void>
  startAgySignInTerminal(grid: { cols: number; rows: number }, run?: EngineTerminalRun, projectId?: string): Promise<OpenTerminalResult>
  startEngineSignInTerminal(engine: ExternalEngine, grid: { cols: number; rows: number }, run?: EngineTerminalRun, projectId?: string): Promise<OpenTerminalResult>
  getEngineLimits(engine: ExternalEngine): Promise<EngineLimits | null>
  getEngineLimitHistory(engine: ExternalEngine): Promise<PlanUsageSample[]>
  approveAutoDenial(sessionId: string, denialId: string): Promise<AutoDenialApproval>
  getClaudeReleaseNotes(): Promise<string | null>
}
