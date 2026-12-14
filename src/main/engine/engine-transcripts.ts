// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExternalEngine, HistoryItem, HistoryPage, UsageSnapshot } from '@shared/protocol'
import { ENGINE_NAME, agentSessionEngine, isExternalEngine } from '@shared/engines'
import type {
  Awaitable,
  DiscoveredSession,
  ExternalSession,
  ExternalTranscripts,
  ForkFate,
  HistoryReadOpts,
  RewindFate,
  TranscriptStore
} from '../ports'
import { engineUnavailable } from '../ports'
import type { RewindPlan } from '../history/history'
import { logger } from '../platform/logger'

const log = logger('engine')

export type { ExternalTranscripts as CodexTranscriptsLike } from '../ports'

interface Owner {
  engine: ExternalEngine
  store: ExternalTranscripts
}

const forkRefused = (e: ExternalEngine): string => `Fork isn’t available for ${ENGINE_NAME[e]} sessions yet.`
const rewindRefused = (e: ExternalEngine): string => `Rewind isn’t available for ${ENGINE_NAME[e]} sessions yet.`

function unwired(e: ExternalEngine): ExternalTranscripts {
  const no = (): Promise<never> => Promise.reject(new Error(engineUnavailable(e)))
  return { getHistory: no, rename: no, archive: no, unarchive: no, delete: no, latestUsage: no }
}

export class EngineTranscripts implements TranscriptStore {
  private readonly stores: Partial<Record<ExternalEngine, ExternalTranscripts>>

  public constructor(
    private readonly claude: TranscriptStore,
    private readonly codex: ExternalTranscripts,
    more: Partial<Record<ExternalEngine, ExternalTranscripts>> = {}
  ) {
    this.stores = { codex, ...more }
  }

  private owner(agentSessionId: string): Owner | undefined {
    const engine = agentSessionEngine(agentSessionId)
    if (engine === undefined || !isExternalEngine(engine)) return undefined
    return { engine, store: this.stores[engine] ?? unwired(engine) }
  }

  public discoverSessions(projectPath: string): DiscoveredSession[] {
    return [...this.claude.discoverSessions(projectPath), ...(this.stores.antigravity?.discoverLocal?.(projectPath) ?? [])]
  }

  public async discoverExternal(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null> {
    const listing = this.codex.discoverExternal?.(projectPath, opts) ?? Promise.resolve(null)
    const codex = await orFallback('codex', `thread list of ${projectPath}`, listing, null)
    const agy = this.stores.antigravity?.discoverLocal?.(projectPath)
    return codex === null && agy === undefined ? null : [...(codex ?? []), ...(agy ?? [])]
  }

  public watchExternal(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    const unwatch = [this.codex, this.stores.antigravity].map((store) => store?.watchExternal?.(onSession) ?? (() => {}))
    return () => unwatch.forEach((stop) => stop())
  }

  public getHistory(projectPath: string, agentSessionId: string, opts?: HistoryReadOpts): Awaitable<HistoryPage> {
    const o = this.owner(agentSessionId)
    if (o) return o.store.getHistory(agentSessionId, opts)
    return this.claude.getHistory(projectPath, agentSessionId, opts)
  }

  public getWorkflowAgentHistory(projectPath: string, ownerAgentSessionId: string, agentId: string): HistoryItem[] {
    if (this.owner(ownerAgentSessionId)) return []
    return this.claude.getWorkflowAgentHistory(projectPath, ownerAgentSessionId, agentId)
  }

  public subAgentEffort(projectPath: string, ownerAgentSessionId: string, agentId: string): string | undefined {
    if (this.owner(ownerAgentSessionId)) return undefined
    return this.claude.subAgentEffort(projectPath, ownerAgentSessionId, agentId)
  }

  public subAgentDroppedTokens(projectPath: string, ownerAgentSessionId: string, agentId: string): number {
    if (this.owner(ownerAgentSessionId)) return 0
    return this.claude.subAgentDroppedTokens(projectPath, ownerAgentSessionId, agentId)
  }

  public deleteTranscript(projectPath: string, agentSessionId: string): Awaitable<boolean> {
    const o = this.owner(agentSessionId)
    if (!o) return this.claude.deleteTranscript(projectPath, agentSessionId)
    return orFallback(o.engine, `delete ${agentSessionId}`, o.store.delete(agentSessionId), false)
  }

  public renameAgentSession(agentSessionId: string, title: string, projectPath: string): Promise<void> {
    const o = this.owner(agentSessionId)
    if (!o) return this.claude.renameAgentSession(agentSessionId, title, projectPath)
    return orFallback(o.engine, `rename ${agentSessionId}`, o.store.rename(agentSessionId, title), undefined)
  }

  public archiveAgentSession(_projectPath: string, agentSessionId: string): Promise<void> {
    const o = this.owner(agentSessionId)
    if (!o) return Promise.resolve()
    return orFallback(o.engine, `archive ${agentSessionId}`, o.store.archive(agentSessionId), undefined)
  }

  public unarchiveAgentSession(_projectPath: string, agentSessionId: string): Promise<void> {
    const o = this.owner(agentSessionId)
    if (!o) return Promise.resolve()
    return orFallback(o.engine, `unarchive ${agentSessionId}`, o.store.unarchive(agentSessionId), undefined)
  }

  public transcriptExists(projectPath: string, agentSessionId: string): boolean {
    return !!this.owner(agentSessionId) || this.claude.transcriptExists(projectPath, agentSessionId)
  }

  public moveTranscript(fromPath: string, toPath: string, agentSessionId: string): boolean {
    return !!this.owner(agentSessionId) || this.claude.moveTranscript(fromPath, toPath, agentSessionId)
  }

  public latestUsage(projectPath: string, agentSessionId: string): Awaitable<UsageSnapshot | null> {
    const o = this.owner(agentSessionId)
    if (!o) return this.claude.latestUsage(projectPath, agentSessionId)
    return orFallback(o.engine, `reopen fill of ${agentSessionId}`, o.store.latestUsage(agentSessionId), null)
  }

  public repairTranscript(projectPath: string, agentSessionId: string): number {
    return this.owner(agentSessionId) ? 0 : this.claude.repairTranscript(projectPath, agentSessionId)
  }

  public replayFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown> {
    return this.owner(agentSessionId) ? [] : this.claude.replayFrames(projectPath, agentSessionId)
  }

  public replayPromptFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown> {
    return this.owner(agentSessionId) ? [] : this.claude.replayPromptFrames(projectPath, agentSessionId)
  }

  public forkBefore(agentSessionId: string, anchor: string | undefined, projectPath: string): Promise<ForkFate> {
    const o = this.owner(agentSessionId)
    if (!o) return this.claude.forkBefore(agentSessionId, anchor, projectPath)
    return o.store.forkBefore?.(agentSessionId, anchor) ?? Promise.reject(new Error(forkRefused(o.engine)))
  }

  public rewindBefore(agentSessionId: string, anchor: string): Promise<RewindFate> {
    const o = this.owner(agentSessionId)
    if (!o) return Promise.reject(new Error(`rewindBefore is not available for Claude sessions: ${agentSessionId}`))
    return o.store.rewindBefore?.(agentSessionId, anchor) ?? Promise.reject(new Error(rewindRefused(o.engine)))
  }

  public recordRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): boolean {
    if (this.owner(agentSessionId)) return false
    return this.claude.recordRewind(projectPath, agentSessionId, promptCheckpointUuid)
  }

  public planRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): RewindPlan | undefined {
    if (this.owner(agentSessionId)) return undefined
    return this.claude.planRewind(projectPath, agentSessionId, promptCheckpointUuid)
  }

  public recordRewindRoots(agentSessionId: string, roots: readonly string[]): void {
    if (!this.owner(agentSessionId)) this.claude.recordRewindRoots(agentSessionId, roots)
  }

  public resumeAtForRewind(projectPath: string, agentSessionId: string): string | undefined {
    if (this.owner(agentSessionId)) return undefined
    return this.claude.resumeAtForRewind(projectPath, agentSessionId)
  }

  public async warmChain(projectPath: string, agentSessionId: string): Promise<void> {
    if (!this.owner(agentSessionId)) await this.claude.warmChain?.(projectPath, agentSessionId)
  }
}

function orFallback<T>(engine: ExternalEngine, label: string, op: Promise<T>, fallback: T): Promise<T> {
  return op.catch((e: unknown) => {
    log.warn(`${engine} ${label} failed: ${e instanceof Error ? e.message : String(e)}`)
    return fallback
  })
}
