// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StartTurnParams } from '../../ports'
import type { AgyTurnEnd } from '../errors'
import { terminalEvents, turnRecord, type TerminalCtx } from '../turn-outcomes'
import { ANTIGRAVITY_CODEC } from '../../acp/codec'
import type { AgentEvent, ModelId } from '@shared/protocol'
import { agyFireAt, type AcpCompaction } from './compact'
import type { AcpNormalizer } from './normalize'
import { usageOf } from './run-end'
import type { AcpRunDeps } from './run-deps'
import type { PromptResult } from './wire/types'

export interface CloseFacts {
  params: StartTurnParams
  deps: Pick<AcpRunDeps, 'spent' | 'profile' | 'records' | 'signedOut' | 'sessions' | 'codec'>
  turnId: string
  anchor: string
  cid: string
  normalizer: AcpNormalizer
  startedAt: number | undefined
  window: number
  compaction: AcpCompaction
}

export function closeTurn(f: CloseFacts, end: AgyTurnEnd, result: PromptResult | undefined, emit: (e: AgentEvent) => void): void {
  const ctx = terminalCtx(f, usageOf(result?.usage))
  for (const e of terminalEvents(end, ctx)) emit(e)
  if (end.end === 'completed' || end.end === 'interrupted') f.params.status.turnSettled('idle')
  else applyEffect(f, end)
  recordTurn(f, end, ctx)
}

export function recordTurn(f: CloseFacts, end: AgyTurnEnd, ctx = terminalCtx(f, null), quit = false): void {
  if (f.startedAt === undefined) return
  const rec = turnRecord(end, { ...ctx, at: f.startedAt, fast: f.params.fastMode === true, normalizer: f.normalizer, compactionSummary: f.compaction.summaryText })
  f.deps.records.append(f.cid, f.compaction.record(quit ? { ...rec, end: 'quit' } : rec))
}

function applyEffect(f: CloseFacts, end: Extract<AgyTurnEnd, { copy: unknown }>): void {
  const codec = f.deps.codec ?? ANTIGRAVITY_CODEC
  if (end.copy.failure === 'auth' && !codec.isVerifyReply?.(end.copy.message)) f.deps.signedOut()
  if (end.copy.effect?.reopen) void f.deps.sessions.drop(f.params.sessionId, 'lost')
  if (f.startedAt === undefined) f.params.onStartFailed?.()
}

function terminalCtx(f: CloseFacts, usage: TerminalCtx['usage']): TerminalCtx {
  const { params, deps, normalizer } = f
  return {
    sessionId: params.sessionId,
    turnId: f.turnId,
    anchor: f.anchor,
    workPrompt: normalizer.foldedPrompt,
    model: ranModel(f),
    durationMs: f.startedAt === undefined ? 0 : Date.now() - f.startedAt,
    usage,
    contextTokens: normalizer.lastContextTokens ?? usage?.prompt,
    contextWindow: f.window,
    autoCompactAt: agyFireAt(f.window, params.compactAt, deps.profile.autoCompactRatio),
    sessionTokens: deps.spent(params.sessionId, f.cid, usage?.total ?? 0)
  }
}

function ranModel({ params, deps }: CloseFacts): ModelId {
  const codec = deps.codec ?? ANTIGRAVITY_CODEC
  if (params.model !== codec.defaultModel) return params.model
  const ran = deps.sessions.current(params.sessionId)?.modes.configOptions.find((o) => o.category === 'model')?.currentValue
  return ran ? codec.modelId(ran) : params.model
}
