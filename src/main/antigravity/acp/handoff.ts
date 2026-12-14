// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import type { HistoryItem } from '@shared/protocol'
import type { CarriedConversation, ForkFate, RewindFate } from '../../ports'
import { cutBeforePrompt, type CarryText } from '../../transcript'
import type { HistoryCache } from '../history-cache'
import { ordinalOf } from '../item-ids'
import { newConversationId } from '../conversation'
import type { AcpStep } from './acp-step'
import { copyConversation, cutOf, type CopyDeps } from './handoff-copy'
import { renderHandoff } from './handoff-frame'

export interface HandoffDeps extends CopyDeps {
  cache: HistoryCache
  codec?: AcpCodec | undefined
  history(agentSessionId: string): Promise<HistoryItem[]>
}

interface Retired {
  old: string
  next: string
}

const newCid = (codec: AcpCodec): string => `${codec.acpIdPrefix}${newConversationId()}`

export function deleteConversation(deps: Pick<HandoffDeps, 'cache' | 'ledgers' | 'records' | 'record'>, cid: string): void {
  deps.cache.forget(cid)
  deps.ledgers.delete(cid)
  deps.records.delete(cid)
  deps.record.delete(cid)
}

export class AcpHandoffs {
  private readonly retired = new Map<string, Retired>()

  public constructor(private readonly deps: HandoffDeps) {}

  private get codec(): AcpCodec {
    return this.deps.codec ?? ANTIGRAVITY_CODEC
  }

  public async forkBefore(agentSessionId: string, anchor: string | undefined): Promise<ForkFate> {
    const cid = this.codec.conversationId(agentSessionId)
    const k = anchor === undefined ? undefined : ordinalOf(this.deps.ledgers.of(cid).entries(), anchor)
    const next = await this.seed(cid, k === undefined ? undefined : anchor, k)
    return next ? { kind: 'forked', agentSessionId: this.codec.agentSessionId(next) } : { kind: 'fresh' }
  }

  public async rewindBefore(agentSessionId: string, anchor: string): Promise<RewindFate> {
    const cid = this.codec.conversationId(agentSessionId)
    const k = ordinalOf(this.deps.ledgers.of(cid).entries(), anchor)
    if (k === undefined) throw new Error('That message isn’t in this thread any more.')
    const next = k === 0 ? undefined : await this.seed(cid, anchor, k)
    if (!next) return { kind: 'fresh' }
    this.deps.ledgers.of(next).addEarlier(cid)
    this.retired.set(next, { old: cid, next })
    return { kind: 'forked', agentSessionId: this.codec.agentSessionId(next) }
  }

  public turnStarting(cid: string): void {
    const won = this.retired.get(cid) ?? [...this.retired.values()].find((r) => r.old === cid)
    if (!won) return
    this.retired.delete(won.next)
    const loser = won.next === cid ? won.old : won.next
    if (loser === won.old) this.deps.ledgers.of(won.next).dropEarlier(won.old)
    deleteConversation(this.deps, loser)
  }

  public seedCarry(frame: CarryText, cwd: string): CarriedConversation {
    const cid = newCid(this.codec)
    const step: AcpStep = { id: `${cid}:0`, trajectoryId: cid, parentTrajectoryId: '', index: 0, type: 'TEXT_RESPONSE', source: 'USER', target: 'UNKNOWN', status: 'DONE', text: frame.text }
    this.deps.ledgers.create(cid, { entries: [{ anchor: randomUUID(), kind: 'carry', turnId: 'carry' }], cwd })
    this.deps.record.step(cid, step)
    this.deps.record.meta(cid, { acpSessionId: '', cwd, dirs: [], pendingCarry: frame.text, nextIndex: 1 })
    return { agentSessionId: this.codec.agentSessionId(cid), turns: frame.turns, summary: false, omitted: frame.omitted }
  }

  private async seed(cid: string, anchor: string | undefined, k: number | undefined): Promise<string | undefined> {
    const { deps } = this
    const cut = cutOf(deps.record.load(cid), deps.ledgers.of(cid).entries(), k)
    if (!cut.steps.length) return undefined
    const next = newCid(this.codec)
    copyConversation(deps, { from: cid, next }, cut, await this.frameOf(cid, anchor))
    return next
  }

  public async frameOf(cid: string, anchor: string | undefined): Promise<string | undefined> {
    const items = await this.deps.history(this.codec.agentSessionId(cid))
    const window = this.deps.records.latestUsage(cid)?.contextWindow
    return renderHandoff(anchor === undefined ? items : cutBeforePrompt(items, anchor), window)?.text
  }
}
