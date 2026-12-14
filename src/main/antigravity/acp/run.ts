// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import type { AgentEvent, PermissionMode } from '@shared/protocol'
import { coalesceDeltas, DELTA_COALESCE_MS, OUTPUT_COALESCE_MS, type CoalescedEmit } from '../../platform/delta-coalescer'
import { logger } from '../../platform/logger'
import type { AgentRun, StartTurnParams } from '../../ports'
import { steerTraits } from '../../steer-traits'
import type { AgyTurnEnd } from '../errors'
import type { LedgerEntry } from '../item-ids'
import type { PromptLedger } from '../ledger'
import { newConversationId, type RunKind } from '../conversation'
import { turnEndOf, TurnChanges } from '../turn-outcomes'
import { StreamedTokens } from './streamed-tokens'
import { AcpCompaction, isCompactionUpdate, runKindOf } from './compact'
import type { AcpNormalizer } from './normalize'
import { promptBlocks } from './prompt'
import { closeTurn, recordTurn, type CloseFacts } from './run-close'
import type { AcpRunDeps, Live } from './run-deps'
import { failedEnd, failureOf, isPassing, spokenEnd } from './run-end'
import { attachedTurn, type AttachedTurn } from './run-attached'
import { clearConversation, compactHost, listenerHost, liveHost, steerHost, type RunParts } from './run-hosts'
import { runListener } from './run-listener'
import { newLive, newNormalizer, openSession, turnClock } from './run-open'
import { AcpPrompts, IMAGES_LEFT_OUT } from './run-prompts'
import { RunTitle } from './run-title'
import type { AcpSession } from './sessions'
import { AcpSteering } from './steering'
import type { SideUpdate } from './updates'
import type { AcpCloseReason } from './wire/connection'
import { AcpRpcError, ACP_LOCAL } from './wire/rpc-error'
import type { PromptResult } from './wire/types'

export type { AcpRunDeps, AcpSideHandler, AcpSideHost } from './run-deps'

const log = logger('antigravity/acp-run')

export class AcpRun implements AgentRun {
  public readonly done: Promise<{ needsContinue: boolean; compacted: boolean }>
  public readonly steering: AcpSteering | undefined
  public readonly turnId: string
  public cid: string
  private readonly kind: RunKind
  private readonly emitter: CoalescedEmit
  private readonly ledger: PromptLedger
  private readonly entry: LedgerEntry
  private readonly abort = new AbortController()
  private readonly normalizer: AcpNormalizer
  private readonly changes: TurnChanges
  private readonly streamed = new StreamedTokens()
  private readonly clock = turnClock(log)
  private readonly title = new RunTitle()
  private readonly releases: Array<() => void> = []
  private readonly startedPromise: Promise<boolean>
  private startedSignal!: (ok: boolean) => void
  private readonly endedPromise: Promise<void>
  private endedSignal!: () => void
  private resolveDone!: (r: { needsContinue: boolean; compacted: boolean }) => void
  private live: Live | undefined
  private attached: AttachedTurn | undefined
  private mode: PermissionMode
  private window: number
  private startedAt: number | undefined
  private readonly prompts: AcpPrompts
  private readonly compaction: AcpCompaction
  private questions = 0
  private opened = false
  private silent = false
  private ending = false
  private ended = false
  public readonly generateSessionTitle = (): Promise<string | null> => this.title.named

  private get codec(): AcpCodec {
    return this.deps.codec ?? ANTIGRAVITY_CODEC
  }

  public constructor(
    private readonly deps: AcpRunDeps,
    public readonly params: StartTurnParams
  ) {
    const codec = deps.codec ?? ANTIGRAVITY_CODEC
    this.turnId = params.attach?.turnId ?? randomUUID()
    this.done = new Promise((resolve) => (this.resolveDone = resolve))
    this.endedPromise = new Promise((resolve) => (this.endedSignal = resolve))
    this.startedPromise = new Promise((resolve) => (this.startedSignal = resolve))
    this.kind = runKindOf(params.prompt, deps.profile)
    this.mode = params.permissionMode
    this.emitter = coalesceDeltas((e) => this.emitNow(e), DELTA_COALESCE_MS, OUTPUT_COALESCE_MS)
    this.cid = params.resume === undefined ? `${codec.acpIdPrefix}${newConversationId()}` : codec.conversationId(params.resume)
    this.ledger = deps.ledgers.of(this.cid)
    this.window = deps.records.latestUsage(this.cid)?.contextWindow ?? 0
    this.normalizer = newNormalizer({ deps, params, turnId: this.turnId, ledger: this.ledger, cid: () => this.cid })
    this.prompts = new AcpPrompts({ isEnded: () => this.ended, running: () => !this.ending && !this.abort.signal.aborted, mark: (p) => this.clock.mark(p), end: (e, r) => this.end(e, r), endFailed: (err) => this.endFailed(err), notice: (t) => this.notice(t), passing: (e) => isPassing(spokenEnd(e, this.live?.pipeline, codec)), retrying: (delayMs) => this.emit({ type: 'api.retry', sessionId: params.sessionId, attempt: 1, maxRetries: 1, delayMs }), stallMs: deps.stallMs, retryMs: deps.retryMs, cancelWaitMs: deps.timings?.cancelGraceMs })
    this.compaction = new AcpCompaction(compactHost(this.parts()), this.kind === 'compact')
    this.changes = new TurnChanges(params.cwd)
    const steerable = this.kind === 'turn' && !params.attach && deps.profile.steer.reply !== 'rejected'
    this.steering = steerable ? new AcpSteering(deps.profile.steer.lands, steerHost(this.parts())) : undefined
    const { sessionId, wake } = params
    this.emit({ type: 'turn.started', sessionId, turnId: this.turnId, ...(this.steering ? { steerTraits: steerTraits(this.steering) } : {}), ...(wake ? { wake } : {}) })
    params.status.turnAnnounced(params.attach ? 'self-started' : 'app')
    if (params.resume === undefined && this.kind !== 'clear' && this.kind !== 'remote') params.onAgentSessionId(codec.agentSessionId(this.cid))
    this.entry = this.ledger.mint('prompt', this.turnId, { images: this.kind === 'turn' ? params.images : undefined })
    if (this.kind === 'turn') this.ledger.ranIn(params.cwd)
    deps.live(this, true)
    void Promise.resolve().then(() => this.start())
  }

  public async interrupt(): Promise<void> {
    if (this.ended) return
    this.abort.abort()
    this.steering?.close()
    if (this.startedAt === undefined || !this.live) return this.endedPromise
    const stopping = this.live.stopper.stop()
    if (this.params.attach) this.end({ end: 'interrupted' })
    await Promise.all([this.endedPromise, stopping])
  }

  public kill(): void {
    this.silent = true
    this.abort.abort()
    if (this.ended) return
    this.live?.pipeline.finish('canceled')
    this.persistMeta()
    void this.deps.sessions.drop(this.params.sessionId, 'kill')
    recordTurn(this.closeFacts(), { end: 'interrupted' }, undefined, true)
    this.finish({ end: 'interrupted' })
  }

  public async applyLiveMode(mode: PermissionMode): Promise<void> {
    this.mode = mode
    if (this.startedAt === undefined || !this.live) return
    const { session } = this.live
    await session.modes.apply(session.conn, session.acpSessionId, mode).catch((err: unknown) => log.warn(`mode not set: ${String(err)}`))
  }

  private async start(): Promise<void> {
    if (this.abort.signal.aborted) return this.end({ end: 'interrupted' })
    if (this.kind === 'clear') return this.clear()
    if (this.kind === 'remote') this.notice('Turn on phone control from Details.')
    if (this.kind === 'remote' || (this.kind === 'compact' && !this.compaction.begin())) return this.end({ end: 'completed' })
    try {
      await this.openAndSend()
    } catch (err) {
      if (this.ended) return
      if (this.abort.signal.aborted) this.end({ end: 'interrupted' })
      else this.end(failedEnd(failureOf(err, this.startedAt !== undefined)))
    }
  }

  private async openAndSend(): Promise<void> {
    if (this.params.attach) return this.attachOpen()
    const session = await openSession(this.deps, this.params, { cid: this.cid, mode: this.mode, signal: this.abort.signal, clock: this.clock, window: this.window })
    this.opened = true
    if (this.abort.signal.aborted) return this.abandon()
    const live = this.attach(session)
    void session.process.tree.baseline().catch((err: unknown) => log.warn(`no process baseline: ${String(err)}`))
    this.startedAt = Date.now()
    this.sendFirst(live)
    this.startedSignal(true)
    this.emit({ type: 'api.requesting', sessionId: this.params.sessionId })
  }

  private async attachOpen(): Promise<void> {
    const session = this.deps.sessions.current(this.params.sessionId)
    if (!session) return this.end({ end: 'interrupted' })
    this.deps.sessions.running(this.params.sessionId)
    this.opened = true
    this.startedAt = Date.now()
    this.startedSignal(true)
    this.emit({ type: 'api.requesting', sessionId: this.params.sessionId })
    this.attach(session)
    await this.applyLiveMode(this.mode)
  }

  private abandon(): void {
    if (this.silent) void this.deps.sessions.drop(this.params.sessionId, 'kill')
    this.end({ end: 'interrupted' })
  }

  private attach(session: AcpSession): Live {
    const live = newLive(liveHost(this.parts()), session)
    this.live = live
    const listener = runListener(listenerHost(this.parts()), live)
    this.attached = this.params.attach && attachedTurn(this.parts(), live, this.entry.anchor, this.startedAt ?? Date.now())
    this.releases.push(session.attach(this.attached?.listener(listener) ?? listener), this.deps.appTools.attach(this.params.sessionId, this.turnId))
    if (session.skippedHttp.length) this.notice(`${this.codec.displayName} can’t reach the app’s tools or the MCP servers ${session.skippedHttp.join(', ')} over HTTP.`)
    return live
  }

  private sendFirst(live: Live): void {
    const { session, pipeline } = live
    const carry = session.meta.pendingCarry
    const { blocks, imagesLeftOut } = promptBlocks({ text: this.params.prompt, images: this.params.images ?? [], carry, takesImages: !!session.conn.caps.promptCapabilities?.image })
    if (imagesLeftOut) this.notice(IMAGES_LEFT_OUT)
    if (this.kind === 'compact') this.compaction.trigger()
    else pipeline.user(this.params.prompt)
    if (carry !== undefined) this.prompts.expectCarry()
    this.prompts.send(live, blocks)
  }

  private endFailed(err: unknown): void {
    if (this.abort.signal.aborted || this.live?.stopper.requested) return this.end({ end: 'interrupted' })
    this.end(failedEnd(failureOf(err, true, this.codec)))
  }

  private lost(why: AcpCloseReason): void {
    if (!this.ended) this.endFailed(new AcpRpcError(ACP_LOCAL.gone, `${this.codec.binaryName} closed (${why})`))
  }

  private side(update: SideUpdate): void {
    if (update.sessionUpdate === 'usage_update') {
      this.window = update.size
      this.deps.windows.learn(this.deps.settings(this.params).model, update.size)
      this.compaction.usage(update.used)
      for (const e of this.normalizer.usageUpdate(update.used, update.size)) this.emit(e)
    } else if (isCompactionUpdate(update)) this.compaction.accept(update)
    else if (update.sessionUpdate === 'session_info_update') this.title.heard(update.title)
    else this.deps.side?.(update, { sessionId: this.params.sessionId, cid: () => this.cid, emit: (e) => this.emit(e) })
  }

  private async clear(): Promise<void> {
    this.cid = await clearConversation(this.parts())
    this.end({ end: 'completed' })
  }

  private end(reported: AgyTurnEnd, result?: PromptResult): void {
    if (this.ended) return
    this.ending = true
    this.attached?.close()
    if (this.params.attach && !this.live) this.deps.sessions.current(this.params.sessionId)?.stray?.reject()
    const end = spokenEnd(reported, this.live?.pipeline, this.codec)
    this.steering?.close()
    this.compaction.finish(end.end === 'completed')
    this.live?.pipeline.finish(end.end === 'completed' ? 'done' : end.end === 'interrupted' ? 'stopped' : 'canceled')
    for (const e of this.normalizer.settle()) this.emit(e)
    closeTurn(this.closeFacts(), end, result, (e) => this.emit(e))
    this.persistMeta()
    this.finish(end)
  }

  private finish(end: AgyTurnEnd): void {
    this.ended = true
    this.startedSignal(false)
    this.emitter.flush()
    this.ledger.settle(this.turnId)
    for (const release of this.releases.splice(0)) release()
    this.deps.live(this, false)
    if (this.opened) this.deps.sessions.idle(this.params.sessionId)
    this.clock.report(this.params.sessionId)
    const point = this.silent || this.params.attach ? undefined : this.changes.take(this.entry.anchor, this.params.prompt)
    if (point) this.guarded('onChangePoint', () => this.params.onChangePoint?.(point))
    this.guarded('onTurnComplete', () => this.params.onTurnComplete?.({ turnId: this.turnId, ...turnEndOf(end), needsContinue: false, compacted: this.compaction.compacted }))
    this.title.ended()
    this.endedSignal()
    this.resolveDone({ needsContinue: false, compacted: this.compaction.compacted })
  }

  private persistMeta(): void {
    this.live?.session.saveMeta({ nextIndex: this.live.pipeline.nextIndex })
  }

  private closeFacts(): CloseFacts {
    const { deps, params, turnId, normalizer, startedAt, window } = this
    return { deps, params, turnId, anchor: this.entry.anchor, cid: this.cid, normalizer, startedAt, window, compaction: this.compaction }
  }

  private parts(): RunParts {
    const { deps, params, turnId, ledger, normalizer, clock, prompts } = this
    const signal = this.abort.signal
    return { deps, params, turnId, ledger, normalizer, clock, prompts, signal, ended: this.endedPromise, started: this.startedPromise, cid: () => this.cid, live: () => this.live, mode: () => this.mode, running: () => !this.ending && !signal.aborted, emit: (e) => this.emit(e), side: (u) => this.side(u), end: (e) => this.end(e), nextQuestionId: () => `${turnId}:${++this.questions}`, lost: (why) => this.lost(why) }
  }

  private notice(text: string): void {
    this.emit({ type: 'turn.notice', sessionId: this.params.sessionId, failed: false, text })
  }

  private emit(e: AgentEvent): void {
    this.changes.observe(e)
    this.emitter(e)
  }

  private emitNow(e: AgentEvent): void {
    if (!this.silent) for (const out of this.streamed.around(e, this.params.sessionId, this.turnId)) this.params.emit(out)
  }

  private guarded(name: string, call: () => void): void {
    try {
      call()
    } catch (err) {
      log.error(`[${this.params.sessionId.slice(0, 8)}] ${name} threw`, err)
    }
  }
}
