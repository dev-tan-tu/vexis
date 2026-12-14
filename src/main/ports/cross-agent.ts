// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, HistoryItem, ModelId, TaskEndStatus, TaskUsage, ThinkingMode } from '@shared/protocol'

export type CrossAgentMode = 'read-only' | 'worktree-write'

export interface CrossAgentSpec {
  parentSessionId: string
  taskId: string
  cwd: string
  prompt: string
  model: ModelId
  effort: ThinkingMode
  signal: AbortSignal
  mode?: CrossAgentMode | undefined
  allowedCommands?: readonly string[] | undefined
}

export interface CrossAgentSink {
  emit(event: AgentEvent): void
  progress(usage: TaskUsage, lastToolName?: string): void
}

export interface CrossAgentOutcome {
  status: TaskEndStatus
  text: string
  history: HistoryItem[]
  usage: TaskUsage
}

export interface CrossAgentRunner {
  runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome>
}

