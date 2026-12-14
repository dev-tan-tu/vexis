// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AcpCodec } from '../../acp/codec'
import type { AgentEvent } from '@shared/protocol'
import type { RemoteOpenFacts } from '../../ports'
import type { AgyAppTools } from '../app-tools'
import type { HistoryCache } from '../history-cache'
import type { PromptLedgers } from '../ledger'
import type { TurnRecords } from '../turn-records'
import type { AgyProfile } from './agy-profile'
import type { AgyWindows } from './compact'
import type { AcpRecordStore } from './record'
import type { AcpPipeline } from './run-pipeline'
import type { AcpSession, AcpSessions, OpenRequest, SessionSettings } from './sessions'
import type { AcpStop, KillPid, StopTimings } from './stop'
import type { SideUpdate } from './updates'
import type { AcpRun } from './run'

export interface AcpSideHost {
  readonly sessionId: string
  cid(): string
  emit(e: AgentEvent): void
}
export type AcpSideHandler = (update: SideUpdate, host: AcpSideHost) => void

export interface AcpRunDeps {
  sessions: AcpSessions
  ledgers: PromptLedgers
  records: TurnRecords
  record: AcpRecordStore
  cache: HistoryCache
  appTools: AgyAppTools
  profile: AgyProfile
  codec?: AcpCodec | undefined
  extraMcpServers?: ((cwd: string) => import('../step-types').McpServerSpec[]) | undefined
  where: OpenRequest['where']
  saveDir(): string
  spent(sessionId: string, cid: string, turnTokens: number): number
  settings(p: Pick<RemoteOpenFacts, 'model' | 'thinking'>): SessionSettings
  windows: AgyWindows
  signedOut(): void
  live(run: AcpRun, on: boolean): void
  side?: AcpSideHandler | undefined
  remoteReady?: ((sessionId: string) => Promise<void>) | undefined
  attachedQuietMs?: number | undefined
  timings?: StopTimings | undefined
  stallMs?: number | undefined
  retryMs?: number | undefined
  kill?: KillPid | undefined
}

export interface Live {
  session: AcpSession
  pipeline: AcpPipeline
  stopper: AcpStop
}
