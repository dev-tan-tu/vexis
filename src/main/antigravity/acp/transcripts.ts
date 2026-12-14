// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import type { HistoryItem, HistoryPage, SubAgentMeta, UsageSnapshot } from '@shared/protocol'
import type { AnsweredQuestionEntry, ExternalSession, ExternalTranscripts, ForkFate, HistoryReadOpts, RewindFate } from '../../ports'
import type { HistoryCache } from '../history-cache'
import { mediaCopier } from '../images'
import type { PromptLedgers } from '../ledger'
import { historyFromSteps } from '../replay'
import type { TurnRecords } from '../turn-records'
import { importedEntries, type AgyImports } from './agy-imports'
import { deleteConversation, type AcpHandoffs } from './handoff'
import type { AcpRecordStore } from './record'
import type { StepFinal } from '../step-types'

const MAX_HISTORY = 2000

export interface AcpTranscriptDeps {
  cache: HistoryCache
  record: AcpRecordStore
  ledgers: PromptLedgers
  records: TurnRecords
  codec?: AcpCodec | undefined
  saveDir(): string
  answeredQuestions?: ((agentSessionId: string) => AnsweredQuestionEntry[]) | undefined
  running(cid: string): boolean
  handoffs?: (() => AcpHandoffs) | undefined
  imports?: AgyImports | undefined
}

export class AcpTranscripts implements ExternalTranscripts {
  public readonly forkBefore?: (agentSessionId: string, anchor: string | undefined) => Promise<ForkFate>
  public readonly rewindBefore?: (agentSessionId: string, anchor: string) => Promise<RewindFate>

  public constructor(private readonly deps: AcpTranscriptDeps) {
    const handoffs = deps.handoffs
    if (!handoffs) return
    this.forkBefore = (id, anchor) => handoffs().forkBefore(id, anchor)
    this.rewindBefore = (id, anchor) => handoffs().rewindBefore(id, anchor)
  }

  public steps(cid: string): StepFinal[] {
    const cached = this.deps.cache.get(cid)
    if (cached) return cached
    const { steps } = this.deps.record.load(cid)
    this.deps.cache.seed(cid, steps)
    return steps
  }

  public discoverLocal(projectPath: string): ExternalSession[] {
    return this.deps.imports?.discover(projectPath) ?? []
  }

  public discoverExternal(projectPath: string): Promise<ExternalSession[] | null> {
    return Promise.resolve(this.discoverLocal(projectPath))
  }

  public watchExternal(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    return this.deps.imports?.watch(onSession) ?? (() => {})
  }

  public async getHistory(agentSessionId: string, opts: HistoryReadOpts = {}): Promise<HistoryPage> {
    const items = this.items(agentSessionId)
    const droppedItems = opts.all ? 0 : Math.max(0, items.length - MAX_HISTORY)
    return droppedItems ? { items: items.slice(droppedItems), droppedItems } : { items }
  }

  private get codec(): AcpCodec {
    return this.deps.codec ?? ANTIGRAVITY_CODEC
  }

  public items(agentSessionId: string): HistoryItem[] {
    const cid = this.codec.conversationId(agentSessionId)
    const ledger = this.deps.ledgers.of(cid)
    const agyId = this.deps.imports?.pending(cid)
    const steps = agyId ? (this.deps.imports?.steps(cid, agyId) ?? []) : this.steps(cid)
    const entries = agyId ? importedEntries(steps) : ledger.entries().map((e) => (e.images?.length ? { ...e, images: ledger.imageUrls(e) } : e))
    return historyFromSteps(steps, {
      cwd: ledger.cwd() || (agyId ? (this.deps.imports?.folderOf(agyId) ?? '') : ''),
      entries,
      records: this.deps.records.read(cid),
      answered: this.deps.answeredQuestions?.(agentSessionId) ?? [],
      ...(this.deps.running(cid) ? { running: true as const } : {}),
      media: mediaCopier(this.deps.saveDir, () => cid)
    })
  }

  public async latestUsage(agentSessionId: string): Promise<UsageSnapshot | null> {
    return this.deps.records.latestUsage(this.codec.conversationId(agentSessionId))
  }

  public async getSubAgentRuns(agentSessionId: string): Promise<Record<string, HistoryItem[]>> {
    const cid = this.codec.conversationId(agentSessionId)
    const steps = this.steps(cid)
    const grouped = new Map<string, StepFinal[]>()
    for (const s of steps) {
      if (!s.parentTrajectoryId || s.parentTrajectoryId === cid) continue
      const bucket = grouped.get(s.parentTrajectoryId)
      if (bucket) bucket.push(s)
      else grouped.set(s.parentTrajectoryId, [s])
    }
    const cwd = this.deps.ledgers.of(cid).cwd()
    const out: Record<string, HistoryItem[]> = {}
    for (const [subId, subSteps] of grouped) {
      out[subId] = historyFromSteps(subSteps, {
        cwd,
        entries: [],
        records: [],
        answered: [],
        media: mediaCopier(this.deps.saveDir, () => cid)
      })
    }
    return out
  }

  public async getSubAgentMeta(agentSessionId: string): Promise<Record<string, SubAgentMeta>> {
    const cid = this.codec.conversationId(agentSessionId)
    const steps = this.steps(cid)
    const out: Record<string, SubAgentMeta> = {}
    for (const s of steps) {
      if (!s.parentTrajectoryId || s.parentTrajectoryId === cid || out[s.parentTrajectoryId]) continue
      out[s.parentTrajectoryId] = {}
    }
    return out
  }

  public async rename(): Promise<void> {}

  public async archive(): Promise<void> {}

  public async unarchive(): Promise<void> {}

  public async delete(agentSessionId: string): Promise<boolean> {
    const cid = this.codec.conversationId(agentSessionId)
    for (const id of [cid, ...this.deps.ledgers.of(cid).earlier()]) deleteConversation(this.deps, id)
    return true
  }
}
