// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AGY_ACP_ID_PREFIX, AGY_DEFAULT_MODEL, agyAgentSessionId } from '@shared/antigravity'
import type { ExternalSession } from '../../ports'
import { AGY_IMPORTED_TURN, isUserStep, type LedgerEntry } from '../item-ids'
import type { PromptLedgers } from '../ledger'
import { changeStamp, copyConversationIntoCli, fresherConversationFile } from '../local/agy-data'
import { readAgySteps } from '../local/steps'
import type { AgySummaries } from '../local/summaries'
import { watchConversations } from '../local/watch'
import type { AcpStep } from './acp-step'
import type { AgyOwnSessions } from './own-sessions'
import type { AcpRecordStore } from './record'

export interface AgyImportsDeps {
  dataDir: () => string
  extraDataDirs?: () => readonly string[]
  summaries: AgySummaries
  own: AgyOwnSessions
  record: AcpRecordStore
  ledgers: PromptLedgers
}

const HEX_ID = /^[0-9a-f]{32}$/

const KEPT_READS = 4

export const importedCid = (agyId: string): string => `${AGY_ACP_ID_PREFIX}${agyId.replace(/-/g, '')}`

function agyIdOf(cid: string): string | undefined {
  const hex = cid.slice(AGY_ACP_ID_PREFIX.length)
  if (!cid.startsWith(AGY_ACP_ID_PREFIX) || !HEX_ID.test(hex)) return undefined
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export const importedEntries = (steps: readonly AcpStep[]): LedgerEntry[] =>
  steps.filter(isUserStep).map((s) => ({ anchor: s.id, kind: 'prompt', turnId: AGY_IMPORTED_TURN }))

export class AgyImports {
  private readonly read = new Map<string, { stamp: string; steps: AcpStep[] }>()

  public constructor(private readonly deps: AgyImportsDeps) {}

  private allDataDirs(): string[] {
    return [...new Set([this.deps.dataDir(), ...(this.deps.extraDataDirs?.() ?? [])])]
  }

  public discover(folder: string): ExternalSession[] {
    return this.deps.summaries
      .inFolder(folder)
      .filter((s) => !this.deps.own.has(s.agyId))
      .map((s) => ({
        agentSessionId: agyAgentSessionId(importedCid(s.agyId)),
        engine: 'antigravity',
        model: AGY_DEFAULT_MODEL,
        title: s.title,
        createdAt: s.lastActiveAt,
        lastActiveAt: s.lastActiveAt,
        renamed: false
      }))
  }

  public pending(cid: string): string | undefined {
    const agyId = agyIdOf(cid)
    if (!agyId || this.deps.record.has(cid)) return undefined
    return fresherConversationFile(this.allDataDirs(), agyId) ? agyId : undefined
  }

  public folderOf(agyId: string): string | undefined {
    return this.deps.summaries.byId(agyId)?.folder
  }

  public steps(cid: string, agyId: string): AcpStep[] | undefined {
    const file = fresherConversationFile(this.allDataDirs(), agyId)
    if (!file) return undefined
    const stamp = `${file}|${changeStamp(file)}`
    const last = this.read.get(cid)
    if (last?.stamp === stamp) return last.steps
    const steps = readAgySteps(file, cid)
    this.read.delete(cid)
    if (!steps) return undefined
    this.read.set(cid, { stamp, steps })
    if (this.read.size > KEPT_READS) this.read.delete(this.read.keys().next().value!)
    return steps
  }

  public adopt(cid: string): void {
    const agyId = this.pending(cid)
    if (!agyId) return
    const srcFile = fresherConversationFile(this.allDataDirs(), agyId)
    if (srcFile) copyConversationIntoCli(srcFile, this.deps.dataDir(), agyId)
    const steps = this.steps(cid, agyId)
    if (!steps) throw new Error('its history file can’t be read right now. Try again in a moment.')
    this.read.delete(cid)
    const cwd = this.folderOf(agyId) ?? ''
    this.deps.record.meta(cid, { acpSessionId: agyId, cwd, dirs: [], nextIndex: steps.length })
    for (const step of steps) this.deps.record.step(cid, step)
    this.deps.ledgers.of(cid).adopt(importedEntries(steps), cwd)
  }

  public watch(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    const stops = this.allDataDirs().map((dir) =>
      watchConversations(dir, (agyId) => {
        if (this.deps.own.has(agyId)) return
        const folder = this.folderOf(agyId)
        if (folder) onSession(agyAgentSessionId(importedCid(agyId)), folder)
      })
    )
    return () => {
      for (const stop of stops) stop()
    }
  }
}
