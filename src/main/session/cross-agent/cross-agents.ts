// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { ENGINE_NAME, engineModelId, modelEngine, sessionEngine } from '@shared/engines'
import { UNAVAILABLE_WHY } from '@shared/nesting'
import { engineDefaults } from '@shared/options'
import { ownsWorktree, sessionRoot } from '@shared/protocol'
import type { ActionCard, AgentEngine, AgentEvent, HistoryItem, ModelId, Session, ThinkingMode, WakeTask } from '@shared/protocol'
import type { CrossAgentOutcome, CrossAgentRunner, CrossAgentSpec, Ports } from '../../ports'
import { buildTaskNotification } from '../../transcript'
import { logger } from '../../platform/logger'
import type { EngineGate } from '../lineage/engine-gate'
import { CallCards } from './call-cards'

const log = logger('cross-agent')

export interface CrossAgentRequest {
  engine: AgentEngine
  description: string
  prompt: string
  model?: string | undefined
  effort?: ThinkingMode | undefined
  mode?: 'read-only' | 'worktree-write' | undefined
  allowedCommands?: readonly string[] | undefined
}

export interface CrossAgentHost {
  emit(event: AgentEvent): void
  wake(sessionId: string, prompt: string, wake: WakeTask): void
}

type CrossAgentPorts = Pick<Ports, 'sessionStore' | 'settings' | 'projectStore' | 'crossAgents'>

interface Live {
  sessionId: string
  abort: AbortController
}

const EFFORT_LEVEL: Record<ThinkingMode, string> = { low: 'low', medium: 'medium', high: 'high', extra: 'xhigh', max: 'high', ultra: 'xhigh' }

function modelFor(engine: AgentEngine, raw: string | undefined): ModelId | undefined {
  const id = raw?.trim()
  if (!id) return undefined
  const full = engineModelId(engine, id)
  return modelEngine(full) === engine ? full : undefined
}

export class CrossAgents {
  private readonly live = new Map<string, Live>()
  private readonly runs = new Map<string, Record<string, HistoryItem[]>>()
  private readonly efforts = new Map<string, string>()

  public constructor(
    private readonly ports: CrossAgentPorts,
    private readonly engines: Pick<EngineGate, 'unavailable'>,
    private readonly host: CrossAgentHost,
    private readonly calls = new CallCards()
  ) {}

  public noteCard(sessionId: string, card: ActionCard): void {
    this.calls.note(sessionId, card)
  }

  public async start(sessionId: string, req: CrossAgentRequest): Promise<string> {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return 'Error: this session is gone.'
    const cardId = await this.calls.take(sessionId, req)
    const own = sessionEngine(session)
    if (req.engine === own) return `Not started: this session runs on ${ENGINE_NAME[own]}, so use your own sub-agent tool for that.`
    const runner = this.ports.crossAgents?.[req.engine]
    const why = runner ? await this.engines.unavailable(req.engine) : 'missing'
    if (!runner || why) {
      return `Not started: ${ENGINE_NAME[req.engine]} isn't available here (${UNAVAILABLE_WHY[why ?? 'missing']}). Tell the user they can set it up in Settings.`
    }
    if (req.mode === 'worktree-write' && !ownsWorktree(session)) {
      return 'Not started: worktree-write mode requires a session running inside its own isolated git worktree.'
    }
    const spec = this.spec(session, req, cardId ?? `xa-${randomUUID()}`)
    this.efforts.set(spec.taskId, EFFORT_LEVEL[spec.effort])
    this.host.emit({
      type: 'task.started',
      sessionId,
      taskId: spec.taskId,
      toolUseId: spec.taskId,
      description: req.description,
      subagentType: ENGINE_NAME[req.engine],
      taskType: 'local_agent',
      prompt: req.prompt,
      startedAt: Date.now(),
      model: spec.model,
      engine: req.engine
    })
    this.host.emit({ type: 'task.updated', sessionId, taskId: spec.taskId, patch: { isBackgrounded: true } })
    void this.run(spec, req, runner)
    const modeNote = spec.mode === 'worktree-write'
      ? `It may edit files strictly inside worktree ${spec.cwd}.`
      : "It reads and searches but can't change files."
    return `Started "${req.description}" on ${ENGINE_NAME[req.engine]} in the background (task ${spec.taskId}). ${modeNote} Its result reaches you as a task notification when it ends, so don't wait for it or poll.`
  }

  public stop(sessionId: string, taskId: string): boolean {
    const live = this.live.get(taskId)
    if (live?.sessionId !== sessionId) return false
    live.abort.abort()
    return true
  }

  public stopAll(sessionId: string): void {
    for (const [taskId, live] of this.live) if (live.sessionId === sessionId) this.stop(sessionId, taskId)
  }

  public runsOf(sessionId: string): Record<string, HistoryItem[]> {
    return this.runs.get(sessionId) ?? {}
  }

  public effortOf(taskId: string): string | undefined {
    return this.efforts.get(taskId)
  }

  public dropSession(sessionId: string): void {
    this.stopAll(sessionId)
    this.calls.drop(sessionId)
    for (const taskId of Object.keys(this.runsOf(sessionId))) this.efforts.delete(taskId)
    this.runs.delete(sessionId)
  }

  private spec(session: Session, req: CrossAgentRequest, taskId: string): CrossAgentSpec {
    const app = this.ports.settings.getSettings()
    const project = this.ports.projectStore.getProject(session.projectId)?.settings
    const defaults = engineDefaults(req.engine, project, app)
    const abort = new AbortController()
    this.live.set(taskId, { sessionId: session.id, abort })
    return {
      parentSessionId: session.id,
      taskId,
      cwd: sessionRoot(session),
      prompt: req.prompt,
      model: modelFor(req.engine, req.model) ?? defaults.model,
      effort: req.effort ?? defaults.thinking,
      signal: abort.signal,
      ...(req.mode ? { mode: req.mode } : {}),
      ...(req.allowedCommands?.length ? { allowedCommands: req.allowedCommands } : {})
    }
  }

  private async run(spec: CrossAgentSpec, req: CrossAgentRequest, runner: CrossAgentRunner): Promise<void> {
    const { parentSessionId: sessionId, taskId, model } = spec
    const base = { sessionId, taskId, toolUseId: taskId, description: req.description, subagentType: ENGINE_NAME[req.engine] }
    const outcome = await runner.runCrossAgent(spec, {
      emit: (e) => this.host.emit(e),
      progress: (usage, lastToolName) => this.host.emit({ type: 'task.progress', ...base, usage, model, ...(lastToolName ? { lastToolName } : {}) })
    }).catch((err: unknown): CrossAgentOutcome => {
      log.warn(`[${sessionId.slice(0, 8)}] ${taskId} threw: ${err instanceof Error ? err.message : String(err)}`)
      return { status: 'failed', text: err instanceof Error ? err.message : String(err), history: [], usage: { totalTokens: 0, toolUses: 0, durationMs: 0 } }
    })
    this.live.delete(taskId)
    if (!this.ports.sessionStore.getSession(sessionId)) return
    this.runs.set(sessionId, { ...this.runsOf(sessionId), [taskId]: outcome.history })
    const { status, text: result, usage } = outcome
    this.host.emit({ type: 'task.notification', sessionId, taskId, toolUseId: taskId, status, outputFile: '', summary: result, usage })
    log.info(`[${sessionId.slice(0, 8)}] ${taskId} on ${req.engine} ${status} (${usage.toolUses} tools, ${usage.totalTokens} tokens)`)
    if (status === 'stopped') return
    const prompt = buildTaskNotification({ taskId, title: req.description, engine: req.engine, status, result, durationMs: usage.durationMs })
    this.host.wake(sessionId, prompt, { taskId, toolUseId: taskId, kind: 'agent', title: req.description, status, durationMs: usage.durationMs, engine: req.engine })
  }
}
