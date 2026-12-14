// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import { AcpRpcError, ACP_LOCAL } from './wire/rpc-error'
import { ACP_ERROR, type StopReason, type Usage as AcpUsage } from './wire/types'
import { knownFailure, stoppedCopy, type AgyTurnEnd, type FailureCopy } from '../errors'
import type { Usage } from '../step-types'

const other = (message: string): FailureCopy => ({ failure: 'other', message })

export function endOf(reason: StopReason, codec: AcpCodec = ANTIGRAVITY_CODEC): AgyTurnEnd {
  if (reason === 'end_turn') return { end: 'completed' }
  if (reason === 'cancelled') return { end: 'interrupted' }
  const label = codec.displayName
  const limitCopy: Partial<Record<StopReason, string>> = {
    max_tokens: `${label} stopped: this turn reached its output limit.`,
    max_turn_requests: `${label} stopped: this turn reached its limit of requests.`,
    refusal: `${label} declined to continue with this request.`
  }
  return { end: 'failed', copy: other(limitCopy[reason] ?? `${label} stopped without finishing.`) }
}

const ERROR_REPLY = /^\W*([A-Z_]+) \(code (\d{3})\): (.+)$/

export function answerEnd(end: AgyTurnEnd, answer: string | undefined, last = answer, codec: AcpCodec = ANTIGRAVITY_CODEC): AgyTurnEnd {
  if (end.end !== 'completed' || answer === undefined) return end
  if (codec.isVerifyReply?.(answer.trim())) return failedEnd({ failure: 'auth', message: answer.trim() })
  const text = (last ?? '').trim()
  const m = ERROR_REPLY.exec(text)
  if (!m) return end
  const line = text.replace(/^\W*/, '')
  return failedEnd(knownFailure(`Error ${m[2]}\nStatus: ${m[1]}\n${m[3]}`) ?? other(`${codec.displayName}: ${line}`))
}

export const spokenEnd = (
  end: AgyTurnEnd,
  said: { answerText: string; lastAnswer: string | undefined } | undefined,
  codec: AcpCodec = ANTIGRAVITY_CODEC
): AgyTurnEnd => answerEnd(end, said?.answerText, said?.lastAnswer, codec)

export const isPassing = (end: AgyTurnEnd): boolean => end.end === 'failed' && end.copy.passing === true

export const failedEnd = (copy: FailureCopy): AgyTurnEnd => ({ end: copy.planLimit ? 'planLimit' : 'failed', copy })

export function failureOf(err: unknown, started: boolean, codec: AcpCodec = ANTIGRAVITY_CODEC): FailureCopy {
  if (err instanceof AcpRpcError && err.code === ACP_ERROR.authRequired) return { failure: 'auth', message: codec.signedOutMessage }
  if (err instanceof AcpRpcError && err.code === ACP_LOCAL.gone) return stoppedCopy()
  const message = err instanceof Error ? err.message : String(err)
  if (!started) return other(`${codec.displayName} couldn’t start this turn: ${message}`)
  const data = err instanceof AcpRpcError && err.data !== undefined ? `\n${JSON.stringify(err.data)}` : ''
  const line = message.split('\n', 1)[0]?.trim()
  return knownFailure(`${message}${data}`) ?? other(line ? `${codec.displayName}: ${line}` : stoppedCopy().message)
}

export function usageOf(u: AcpUsage | null | undefined): Usage | null {
  if (!u) return null
  const [prompt, candidates] = [u.inputTokens ?? 0, u.outputTokens ?? 0]
  return { prompt, cached: u.cachedReadTokens ?? 0, candidates, thoughts: u.thoughtTokens ?? 0, total: u.totalTokens ?? prompt + candidates }
}
