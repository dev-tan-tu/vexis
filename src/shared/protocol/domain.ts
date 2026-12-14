// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentSessionId, GroupId, ProjectId, SessionId, WorkspaceId } from './brand'

export const SCHEMA_VERSION = 1
import type { BranchInfo } from './changes'
import type { LastBurn, WarmDescriptor } from './cost'
import type { RemoteSyncLink } from './remote-sync'
import type { OptionOverrides } from './session-options'
import type { ScheduledRunLink } from './schedule'

export interface BaseEvent {
  sessionId: string
}

export const WORKSPACE_COLORS = ['slate', 'blue', 'teal', 'indigo', 'plum', 'rose', 'moss', 'cocoa', 'yellow', 'red'] as const
export type WorkspaceColor = (typeof WORKSPACE_COLORS)[number]

export interface Workspace {
  id: WorkspaceId
  name: string
  isDefault?: boolean
  createdAt: number
  color?: WorkspaceColor
  schemaVersion?: number
}

export const DEFAULT_WORKSPACE_ID = 'personal' as WorkspaceId

export interface WorkspaceTabs {
  openIds: WorkspaceId[]
  activeId: WorkspaceId
}

export interface Project {
  id: ProjectId
  name: string
  path: string
  addedAt: number
  workspaceId: WorkspaceId
  settings?: OptionOverrides | undefined
  dynamicWorkflows?: 'on' | 'off' | undefined
  sessionOrder?: string[] | undefined
  groupOrder?: string[] | undefined
  mcpOverridesMigratedAt?: number | undefined
  mcpMovedOff?: string[] | undefined
  browserKeepCookies?: false | undefined
  browserChrome?: false | undefined
  schemaVersion?: number
}

export interface Group {
  id: GroupId
  projectId: ProjectId
  name: string
  createdAt: number
  schemaVersion?: number
}

export type GroupRejectReason =
  | 'empty'
  | 'duplicate'
  | 'reserved'
  | 'missing'
  | 'cross-project'

export type GroupResult =
  | { ok: true; group: Group }
  | { ok: false; reason: GroupRejectReason }

export type AssignResult = { ok: true } | { ok: false; reason: GroupRejectReason }

export type AgentEngine = 'claude' | 'codex' | 'antigravity' | 'muse'

export type EngineScope = string | { engine: AgentEngine; projectId: string }

export type SessionStatus =
  | 'idle'
  | 'running'
  | 'awaiting-input'
  | 'awaiting-permission'
  | 'stopped'
  | 'error'

export interface Session {
  id: SessionId
  projectId: ProjectId
  projectPath: string
  agentSessionId?: AgentSessionId
  engine?: AgentEngine
  title: string
  customTitle?: boolean
  status: SessionStatus
  createdAt: number
  lastActiveAt: number
  archived: boolean
  archivedAt?: number
  options?: OptionOverrides | undefined
  groupId?: GroupId | undefined
  lastModelWindow?: number
  lastContextTokens?: number
  lastAutoCompactAt?: number
  lastBurn?: LastBurn | undefined
  lastWarm?: WarmDescriptor
  trustedSendTargets?: string[]
  extraDirs?: string[]
  parentId?: SessionId
  readOnly?: 'review'
  scheduledRun?: ScheduledRunLink
  worktree?: SessionWorktree
  enteredWorktree?: EnteredWorktree
  remoteSync?: RemoteSyncLink
  carried?: CarriedFrom
  schemaVersion?: number
}

export interface CarriedFrom {
  engine: AgentEngine
  sessionId: SessionId
  title: string
  turns: number
  summary: boolean
  omitted: number
}

export interface SessionWorktree {
  path: string
  name: string
  branch: string
  base: string
  createdBranch: boolean
  borrowedFrom?: SessionId
}

export const ownsWorktree = (s: Pick<Session, 'worktree'>): boolean => !!s.worktree && !s.worktree.borrowedFrom

export const isolatedIn = (s: Pick<Session, 'worktree' | 'enteredWorktree'>): { branch?: string } | undefined =>
  s.enteredWorktree ?? (ownsWorktree(s) ? s.worktree : undefined)

export interface IsolationSetup {
  branch: string
  createBranch: boolean
  base: string
  name: string
  adoptPath?: string
}

export interface WorktreeFacts {
  uncommittedFiles: number
  untrackedFiles: number
  branchOnlyCommits: number
  files: number
  additions: number
  deletions: number
}

export interface WorktreeEntry {
  path: string
  name: string
  branch: string
  base: string
  createdBranch: boolean
  sessionId?: string
  sessionTitle?: string
  keptAt?: number
}

export interface WorktreeSetupInfo {
  isGit: boolean
  currentBranch: string | null
  branches: BranchInfo[]
  worktrees: WorktreeEntry[]
}

export type WorktreeCloseAction = 'auto' | 'keep' | 'remove'

export interface EnteredWorktree {
  path: string
  branch?: string
}

export const sessionRoot = (s: Pick<Session, 'projectPath' | 'worktree' | 'enteredWorktree'>): string =>
  s.enteredWorktree?.path ?? ownRoot(s)

export const ownRoot = (s: Pick<Session, 'projectPath' | 'worktree'>): string => s.worktree?.path ?? s.projectPath
