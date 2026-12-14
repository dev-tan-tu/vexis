// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExternalEngine, HistoryItem, SubAgentMeta } from '@shared/protocol'
import { agentSessionEngine, isExternalEngine } from '@shared/engines'
import type { Awaitable, SubAgentStore } from '../ports'
import { logger } from '../platform/logger'

const log = logger('engine')

export interface ExternalSubAgentReads {
  getSubAgentRuns(agentSessionId: string): Promise<Record<string, HistoryItem[]>>
  getSubAgentMeta(agentSessionId: string): Promise<Record<string, SubAgentMeta>>
}

export type CodexSubAgentReads = ExternalSubAgentReads

export class EngineSubAgents implements SubAgentStore {
  private readonly reads: Partial<Record<ExternalEngine, ExternalSubAgentReads>>

  public constructor(
    private readonly claude: SubAgentStore,
    codex: ExternalSubAgentReads,
    more: Partial<Record<ExternalEngine, ExternalSubAgentReads>> = {}
  ) {
    this.reads = { codex, ...more }
  }

  private engineOf(agentSessionId: string): ExternalEngine | undefined {
    const e = agentSessionEngine(agentSessionId)
    return e !== undefined && isExternalEngine(e) ? e : undefined
  }

  public record(agentSessionId: string, raw: unknown): void {
    if (!this.engineOf(agentSessionId)) this.claude.record(agentSessionId, raw)
  }

  public getRuns(agentSessionId: string): Awaitable<Record<string, HistoryItem[]>> {
    const e = this.engineOf(agentSessionId)
    if (!e) return this.claude.getRuns(agentSessionId)
    return orEmpty(e, `sub-agent runs of ${agentSessionId}`, this.reads[e]?.getSubAgentRuns(agentSessionId))
  }

  public getMeta(agentSessionId: string): Awaitable<Record<string, SubAgentMeta>> {
    const e = this.engineOf(agentSessionId)
    if (!e) return this.claude.getMeta(agentSessionId)
    return orEmpty(e, `sub-agent meta of ${agentSessionId}`, this.reads[e]?.getSubAgentMeta(agentSessionId))
  }

  public delete(agentSessionId: string): void {
    if (!this.engineOf(agentSessionId)) this.claude.delete(agentSessionId)
  }
}

function orEmpty<T>(engine: ExternalEngine, label: string, op: Promise<Record<string, T>> | undefined): Promise<Record<string, T>> {
  return (op ?? Promise.resolve({})).catch((e: unknown) => {
    log.warn(`${engine} ${label} failed: ${e instanceof Error ? e.message : String(e)}`)
    return {}
  })
}
