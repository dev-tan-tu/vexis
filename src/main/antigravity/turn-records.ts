// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../acp/codec'
import type { AgentEngine, UsageCaps, UsageSnapshot } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { TokenTurnRecord, UsageTurnSource } from '../ports'
import type { AgyTurnRecord } from './turn-record'
import type { Usage } from './step-types'

const SUFFIX = '.turns.jsonl'
const UNKNOWN_MODEL = 'unknown'
const log = logger('antigravity/turn-records')

export const turnsFile = (saveDir: string, cid: string): string => join(saveDir, `${cid}${SUFFIX}`)

export function spendOf(u: Usage | null | undefined): { tokens: number; spend: AgyTurnRecord['spend'] } {
  if (!u) return { tokens: 0, spend: { input: 0, cachedInput: 0, output: 0 } }
  return { tokens: u.total, spend: { input: u.prompt, cachedInput: u.cached, output: u.candidates + u.thoughts } }
}

function parse(text: string): AgyTurnRecord[] {
  return text.split('\n').flatMap((line) => {
    if (!line.trim()) return []
    try {
      return [JSON.parse(line) as AgyTurnRecord]
    } catch {
      return []
    }
  })
}

export class TurnRecords implements UsageTurnSource {
  public readonly engine: AgentEngine
  public readonly caps: UsageCaps = { cacheReads: true, coldWrites: false, compactions: true, planCard: false }
  private readonly codec: AcpCodec

  public constructor(private readonly saveDir: () => string, codec: AcpCodec = ANTIGRAVITY_CODEC) {
    this.codec = codec
    this.engine = codec.engine
  }

  public append(cid: string, rec: AgyTurnRecord): void {
    try {
      mkdirSync(this.saveDir(), { recursive: true })
      appendFileSync(turnsFile(this.saveDir(), cid), `${JSON.stringify(rec)}\n`, 'utf8')
    } catch (err) {
      log.warn(`turn record of ${cid} not written: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  public read(cid: string): AgyTurnRecord[] {
    const file = turnsFile(this.saveDir(), cid)
    return existsSync(file) ? parse(readFileSync(file, 'utf8')) : []
  }

  public spent(cid: string): number {
    return this.read(cid).reduce((sum, r) => sum + r.tokens, 0)
  }

  public latestUsage(cid: string): UsageSnapshot | null {
    const last = this.read(cid).findLast((r) => r.contextTokens !== undefined)
    if (!last?.contextTokens) return null
    return { contextTokens: last.contextTokens, ...(last.contextWindow ? { contextWindow: last.contextWindow } : {}), tokens: this.spent(cid) }
  }

  public delete(cid: string): void {
    rmSync(turnsFile(this.saveDir(), cid), { force: true })
  }

  public async turns(): Promise<TokenTurnRecord[]> {
    const names = (await readdir(this.saveDir()).catch(() => [])).filter((n) => n.endsWith(SUFFIX))
    const seen = new Set<string>()
    const out: TokenTurnRecord[] = []
    for (const name of names) {
      const cid = name.slice(0, -SUFFIX.length)
      for (const r of parse(await readFile(join(this.saveDir(), name), 'utf8').catch(() => ''))) {
        if (seen.has(r.turnId)) continue
        seen.add(r.turnId)
        out.push({
          at: r.at,
          sessionId: r.sessionId,
          agentSessionId: this.codec.agentSessionId(cid),
          ...r.spend,
          model: this.codec.wireModel(r.model) ?? UNKNOWN_MODEL,
          serviceTier: r.serviceTier,
          ...(r.contextTokens !== undefined ? { contextTokens: r.contextTokens } : {})
        })
      }
    }
    return out
  }
}
