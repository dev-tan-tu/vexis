// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReleaseChannel } from './app-release'

export const USAGE_SCHEMA_VERSION = 1

export const USAGE_DIMENSIONS = {
  engine: ['claude', 'codex', 'antigravity', 'muse'],
  family: ['opus', 'sonnet', 'haiku', 'fable', 'gpt', 'gemini', 'muse', 'other'],
  effort: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'none'],
  mode: ['default', 'acceptEdits', 'plan', 'auto', 'bypass'],
  failure: ['engine', 'plan-limit', 'network', 'other', 'auth', 'billing', 'overload', 'context', 'refusal', 'model'],
  trigger: ['auto', 'manual'],
  panel: [
    'changes',
    'files',
    'terminal',
    'browser',
    'details',
    'side-chat',
    'background-tasks',
    'insights',
    'scheduled-tasks',
    'settings',
    'palette',
    'search',
    'inbox'
  ],
  placement: ['docked', 'float', 'full', 'window'],
  fork: ['same-engine', 'other-engine', 'compaction'],
  source: ['terminal', 'codex', 'antigravity', 'muse'],
  attachment: ['image', 'file'],
  extension: ['plugin', 'mcp'],
  plan: ['pro', 'max', 'team', 'enterprise', 'api-key', 'unknown'],
  need: ['set-up', 'sign-in'],
  entry: ['first-run', 'new-session', 'settings', 'thread', 'sidebar'],
  way: ['claude-code', 'console', 'codex-download', 'chatgpt', 'device-code', 'api-key', 'agy-sign-in', 'muse-sign-in'],
  result: ['ok', 'failed', 'cancelled', 'install-failed'],
  why: ['no-plan', 'network', 'timeout', 'exchange', 'on-hold', 'managed', 'other'],
  via: ['playground', 'picker', 'drop'],
  pick: ['command', 'session', 'file', 'workspace'],
  how: ['hover', 'summary'],
  from: ['form', 'agent', 'loop'],
  runs: ['new-session', 'kept-session', 'same-session'],
  show: ['hover', 'always'],
  labels: ['names', 'icons']
} as const

export type UsageDimension = keyof typeof USAGE_DIMENSIONS
export type UsageDimValue<D extends UsageDimension> = (typeof USAGE_DIMENSIONS)[D][number]

export const USAGE_COUNTERS = {
  'app.launched': [],
  'usage.turnedOff': [],
  'window.opened': [],
  'signIn.opened': ['engine', 'need', 'entry'],
  'signIn.started': ['way'],
  'signIn.ended': ['way', 'result'],
  'signIn.claudeCodeFailed': ['why'],
  'signIn.consoleFailed': ['why'],
  'engine.signedIn': ['engine'],
  'claude.plan': ['plan'],
  'session.started': ['engine'],
  'session.resumed': ['engine'],
  'session.imported': ['source'],
  'turn.sent': ['engine', 'family', 'effort', 'mode'],
  'turn.steered': ['engine'],
  'turn.queued': ['engine'],
  'turn.stopped': ['engine'],
  'turn.failed': ['engine', 'failure'],
  'turn.slow': ['engine'],
  'compaction.ended': ['trigger'],
  'panel.opened': ['panel', 'placement'],
  'fork.made': ['fork'],
  'rewind.made': [],
  'resend.made': [],
  'nested.started': [],
  'message.sent': [],
  'remote.started': [],
  'worktree.started': [],
  'attachment.added': ['attachment'],
  'keepAwake.enabled': [],
  'update.started': ['trigger'],
  'schedule.created': ['from', 'runs'],
  'schedule.ran': [],
  'extension.added': ['extension'],
  'question.answered': [],
  'question.dismissed': [],
  'permission.allowed': [],
  'permission.denied': [],
  'renderer.reloaded': [],
  'engine.startFailed': ['engine'],
  'project.added': ['via'],
  'computerUse.started': ['engine'],
  'group.created': [],
  'worktree.created': [],
  'workspace.created': [],
  'command.ran': ['pick'],
  'recent.opened': [],
  'compaction.viewed': ['how'],
  'trust.enabled': [],
  'project.focused': [],
  'rail.mode': ['show', 'labels'],
  'smartRun.created': [],
  'smartRun.ran': [],
  'smartRun.ended': ['result']
} as const satisfies Record<string, readonly UsageDimension[]>

export type UsageCountMetric = keyof typeof USAGE_COUNTERS
type DimsOf<M extends UsageCountMetric> = (typeof USAGE_COUNTERS)[M][number]
export type UsageDims<M extends UsageCountMetric> = { [D in DimsOf<M>]?: UsageDimValue<D> }
type SplitKey<M extends UsageCountMetric> = { [D in DimsOf<M>]: `${M}:${D}:${UsageDimValue<D>}` }[DimsOf<M>]
export type UsageCountKey = UsageCountMetric | { [M in UsageCountMetric]: SplitKey<M> }[UsageCountMetric]

export const USAGE_PEAKS = ['sessions.running'] as const
export type UsagePeakMetric = (typeof USAGE_PEAKS)[number]

export const USAGE_SAMPLES = ['app.open', 'turn.start'] as const
export type UsageSampleMetric = (typeof USAGE_SAMPLES)[number]

export const DURATION_BUCKETS = ['<1s', '1-2s', '2-5s', '5-10s', '10-30s', '30s+'] as const
export type DurationBucket = (typeof DURATION_BUCKETS)[number]

export type UsageCountEntry = { [M in UsageCountMetric]: { kind: 'count'; metric: M; dims?: UsageDims<M> } }[UsageCountMetric]
export type UsageEntry =
  | UsageCountEntry
  | { kind: 'peak'; metric: UsagePeakMetric; value: number }
  | { kind: 'sample'; metric: UsageSampleMetric; ms: number }

declare const brand: unique symbol
type Formatted<B extends string> = string & { readonly [brand]: B }
export type MachineId = Formatted<'MachineId'>
export type AppVersion = Formatted<'AppVersion'>

export type UsageCrashProcess = 'main' | 'renderer' | 'gpu' | 'utility'

export const UPTIME_BUCKETS = ['<5m', '5-30m', '30m-2h', '2-8h', '8h+'] as const
export type UptimeBucket = (typeof UPTIME_BUCKETS)[number]

export type UsageEvent =
  | { name: 'first_launch' }
  | { name: 'crash'; process: UsageCrashProcess }
  | { name: 'quit'; via: 'user' | 'shutdown'; uptime: UptimeBucket; busy: boolean }
  | { name: 'unclean_exit' }

export interface UsageContext {
  schemaVersion: typeof USAGE_SCHEMA_VERSION
  machine: MachineId
  appVersion: AppVersion
  channel: 'eap' | 'stable'
  os: 'darwin' | 'win32' | 'linux'
  osMajor: number
  arch: 'arm64' | 'x64' | 'other'
}

export interface UsageErrorLine {
  level: 'warn' | 'error'
  scope: string
  text: string
  count: number
  context?: string[]
}

export interface UsageBatch extends UsageContext {
  from: number
  to: number
  counts: Partial<Record<UsageCountKey, number>>
  peaks: Partial<Record<UsagePeakMetric, number>>
  medians: Partial<Record<UsageSampleMetric, DurationBucket>>
  activeMinutes: number
  events: UsageEvent[]
  errors?: UsageErrorLine[]
}

export type AnalyticsConsent = 'on' | 'off'

export interface AnalyticsStatus {
  channel: ReleaseChannel
  consent: AnalyticsConsent
}

export interface UsageAnalyticsApi {
  getAnalytics(): Promise<AnalyticsStatus>
  setAnalyticsConsent(on: boolean): Promise<AnalyticsStatus>
  countUsage(entry: UsageEntry): Promise<void>
}
