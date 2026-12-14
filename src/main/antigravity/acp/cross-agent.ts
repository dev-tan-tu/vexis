// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { resolve, relative, isAbsolute } from 'node:path'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import type { ActionCard, TaskEndStatus } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { CrossAgentOutcome, CrossAgentRunner, CrossAgentSink, CrossAgentSpec } from '../../ports'
import { AGY_CROSS_AGENT_FRAME } from '../../prompts/antigravity-cross-agent'
import { completionEvents } from '../normalize-events'
import { historyFromSteps } from '../replay'
import type { ToolOutcome } from '../step-cards'
import { viewOf } from '../steps'
import type { AcpPayload, AcpStep, AcpStepUpdate } from './acp-step'
import { withCapabilities, type AgyProfile } from './agy-profile'
import { AcpOneShots, type OneShot, type OneShotDeps } from './one-shots'
import { outcomeFor, payloadOf } from './permissions'
import { promptBlocks } from './prompt'
import { ReadFence } from './read-fence'
import { answerEnd, endOf, failureOf } from './run-end'
import { openAcpSession, type OpenRequest } from './session-open'
import { AcpAccumulator, type AccumulatorOut } from './updates'
import type { AcpReverseRequest } from './wire/connection'
import type { PermissionOutcome, PermissionRequest, PromptResult, SessionUpdate } from './wire/types'

export interface AcpCrossAgentDeps extends OneShotDeps {
  profile: AgyProfile
  where: OpenRequest['where']
  codec?: AcpCodec | undefined
}

const log = logger('antigravity/acp-cross-agent')
const ALIVE_MS = 10_000

export class AcpCrossAgents implements CrossAgentRunner {
  private readonly shots: AcpOneShots

  public constructor(private readonly deps: AcpCrossAgentDeps) {
    this.shots = new AcpOneShots(deps)
  }

  public get active(): boolean {
    return this.shots.active
  }

  public async runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
    const run = new CrossRun(spec, sink, this.deps.profile.toolNames, this.deps.where.home)
    let shot: OneShot | undefined
    try {
      shot = this.shots.start(spec.cwd, spec.signal)
      const proc = await shot.ready
      if (spec.signal.aborted) return run.end('stopped')
      const { conn } = proc
      const profile = withCapabilities(this.deps.profile, conn.caps)
      conn.onUpdate((_, update) => run.update(update))
      conn.onRequest((req) => run.request(req))
      const codec = this.deps.codec ?? ANTIGRAVITY_CODEC
      const settings = { model: codec.wireModel(spec.model), thoughtLevel: codec.thoughtLevel(spec.effort) }
      const mode = spec.mode === 'worktree-write' ? 'acceptEdits' : 'plan'
      const { acpSessionId } = await openAcpSession(conn, profile, undefined, { cwd: spec.cwd, dirs: [], specs: [], where: this.deps.where, settings, mode })
      this.deps.own?.(acpSessionId)
      shot.opened(() => conn.notify('session/cancel', { sessionId: acpSessionId }))
      const carryFrame = spec.mode === 'worktree-write'
        ? `You are running as a background worker inside an isolated git worktree (${spec.cwd}). You may edit files strictly inside this worktree and run non-destructive verification commands. Do not access or modify files outside ${spec.cwd}.`
        : AGY_CROSS_AGENT_FRAME
      const { blocks } = promptBlocks({ text: spec.prompt, images: [], carry: carryFrame, takesImages: false })
      return run.answered(await conn.request<PromptResult>('session/prompt', { sessionId: acpSessionId, prompt: blocks }, spec.signal))
    } catch (err) {
      if (spec.signal.aborted) return run.end('stopped')
      const codec = this.deps.codec ?? ANTIGRAVITY_CODEC
      log.warn(`[${spec.parentSessionId.slice(0, 8)}] cross agent ${spec.taskId} failed: ${err instanceof Error ? err.message : String(err)}`)
      return run.end('failed', failureOf(err, true, codec).message)
    } finally {
      shot?.close()
    }
  }

  public dispose(): Promise<void> {
    return this.shots.dispose()
  }
}

class CrossRun {
  private readonly acc: AcpAccumulator
  private readonly steps = new Map<string, AcpStep>()
  private readonly calls = new Map<string, AcpPayload>()
  private readonly started = new Set<string>()
  private readonly settled = new Set<string>()
  private readonly messages: string[] = []
  private reportedAt = 0
  private readonly fence: ReadFence
  private readonly startedAt = Date.now()
  private tokens = 0
  private lastTool: string | undefined
  private refused: string | undefined
  private refusedAt: number | undefined

  public constructor(
    private readonly spec: CrossAgentSpec,
    private readonly sink: CrossAgentSink,
    toolNames: AgyProfile['toolNames'],
    home: string
  ) {
    this.fence = new ReadFence([spec.cwd], toolNames, home)
    this.acc = new AcpAccumulator({ cid: spec.taskId, nextIndex: 0, toolNames, persist: (step) => this.steps.set(step.id, step) })
  }

  public update(u: SessionUpdate): void {
    this.route(this.acc.accept(u))
  }

  public request(req: AcpReverseRequest): Promise<unknown> {
    return Promise.resolve(req.method === 'session/request_permission' ? { outcome: this.permission(req.params) } : { action: 'cancel' })
  }

  public answered(result: PromptResult): CrossAgentOutcome {
    this.tokens = result.usage?.totalTokens ?? 0
    const stopped = endOf(result.stopReason)
    if (stopped.end === 'interrupted') return this.end('stopped')
    this.route(this.acc.finish('done'))
    const ended = answerEnd(stopped, this.messages.length ? this.messages.join('\n\n') : undefined, this.messages.at(-1))
    return ended.end === 'completed' ? this.end('completed') : this.end('failed', 'copy' in ended ? ended.copy.message : undefined)
  }

  public end(status: TaskEndStatus, failure?: string): CrossAgentOutcome {
    this.route(this.acc.finish(status === 'completed' ? 'done' : status === 'stopped' ? 'stopped' : 'canceled'))
    const answer = this.messages.at(-1) ?? ''
    const cut = this.refusedAt === this.messages.length
    const ended = status === 'completed' && (!answer || cut) ? 'failed' : status
    const text = ended === 'failed' ? failure || (cut ? '' : answer) || this.noReply() : answer
    const steps = [...this.steps.values()].sort((a, b) => a.index - b.index)
    const history = historyFromSteps(steps, { cwd: this.spec.cwd, entries: [], records: [] })
    return { status: ended, text, history, usage: this.usage() }
  }

  private route(out: AccumulatorOut[]): void {
    for (const o of out) if (o.k === 'step') this.step(o.update)
  }

  private step(step: AcpStepUpdate): void {
    const view = viewOf(step, step.id, { cwd: this.spec.cwd })
    if (view.kind === 'tool') return this.tool(step, view.card, view.outcome)
    if (view.kind !== 'answer') return
    this.alive()
    if (step.status !== 'ACTIVE') this.message(step)
  }

  private message(step: AcpStepUpdate): void {
    const { parentSessionId: sessionId, taskId: parentId } = this.spec
    if (step.thinking) this.sink.emit({ type: 'thinking', sessionId, turnId: parentId, text: step.thinking, parentId, itemId: `${step.id}#thinking` })
    const text = step.text?.trim()
    if (!text) return
    this.messages.push(text)
    this.sink.emit({ type: 'subagent.text', sessionId, parentId, text })
  }

  private tool(step: AcpStepUpdate, card: ActionCard, outcome: ToolOutcome | undefined): void {
    if (step.acp) this.calls.set(step.acp.toolCallId, step.acp)
    const { parentSessionId: sessionId, taskId: parentId } = this.spec
    if (!this.started.has(card.id)) {
      this.started.add(card.id)
      this.sink.emit({ type: 'action.started', sessionId, action: { ...card, parentId } })
    }
    if (!outcome || this.settled.has(card.id)) return
    this.settled.add(card.id)
    for (const e of completionEvents(sessionId, card.id, outcome)) this.sink.emit(e)
    this.lastTool = card.tool
    this.report()
  }

  private alive(): void {
    if (Date.now() - this.reportedAt >= ALIVE_MS) this.report()
  }

  private report(): void {
    this.reportedAt = Date.now()
    this.sink.progress(this.usage(), this.lastTool)
  }

  private permission(req: PermissionRequest): PermissionOutcome {
    const call = payloadOf(this.calls.get(req.toolCall.toolCallId), req.toolCall)
    const allowed = this.spec.mode === 'worktree-write' ? this.allowsWorktreeWrite(call) : this.fence.allows(call)
    if (!allowed) {
      this.refused = call.title || 'a tool'
      this.route(this.acc.denied(req.toolCall, 'Denied'))
      this.refusedAt = this.messages.length
    }
    return outcomeFor(req.options, allowed ? 'allow' : 'deny')
  }

  private allowsWorktreeWrite(call: AcpPayload): boolean {
    if (this.fence.allows(call)) return true
    const kind = call.kind ?? ''
    if (kind === 'edit' || kind === 'delete' || kind === 'move') {
      const locs = call.locations ?? []
      if (!locs.length) return false
      const root = resolve(this.spec.cwd)
      return locs.every((loc) => {
        const target = resolve(root, loc.path)
        const rel = relative(root, target)
        return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
      })
    }
    if (kind === 'execute' && this.spec.allowedCommands?.length) {
      const cmd = (call.title ?? '').trim()
      return this.spec.allowedCommands.some((prefix) => cmd === prefix || cmd.startsWith(`${prefix} `))
    }
    return false
  }

  private noReply(): string {
    if (!this.refused) return 'It ended without a reply.'
    return `It ended without a reply: it asked for "${this.refused}", which a read-only sub-agent can't do, and Antigravity stops its run when a tool is turned down.`
  }

  private usage(): CrossAgentOutcome['usage'] {
    return { totalTokens: this.tokens, toolUses: this.settled.size, durationMs: Date.now() - this.startedAt }
  }
}
