// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ANTIGRAVITY_CODEC } from '../../acp/codec'
import type { AgentEvent, PermissionMode } from '@shared/protocol'
import type { StartTurnParams } from '../../ports'
import { newConversationId } from '../conversation'
import type { AgyTurnEnd } from '../errors'
import type { PromptLedger } from '../ledger'
import type { AcpCompactHost } from './compact'
import type { AcpNormalizer } from './normalize'
import type { PhaseClock } from './phase-clock'
import type { AcpRunDeps, Live } from './run-deps'
import type { ListenerHost } from './run-listener'
import type { LiveHost } from './run-open'
import type { AcpPrompts } from './run-prompts'
import type { SteerHost } from './steering'
import type { SideUpdate } from './updates'
import type { AcpCloseReason } from './wire/connection'

export interface RunParts {
  readonly deps: AcpRunDeps
  readonly params: StartTurnParams
  readonly turnId: string
  readonly ledger: PromptLedger
  readonly normalizer: AcpNormalizer
  readonly clock: PhaseClock
  readonly prompts: AcpPrompts
  readonly ended: Promise<void>
  readonly started: Promise<boolean>
  readonly signal: AbortSignal
  cid(): string
  live(): Live | undefined
  mode(): PermissionMode
  running(): boolean
  emit(e: AgentEvent): void
  side(update: SideUpdate): void
  end(e: AgyTurnEnd): void
  nextQuestionId(): string
  lost(why: AcpCloseReason): void
}

export function compactHost(r: RunParts): AcpCompactHost {
  const { prompt, consumeAutoInitiator, sessionId } = r.params
  const { records, cache } = r.deps
  const { turnId, ledger, normalizer } = r
  return { sessionId, turnId, prompt, consumeAutoInitiator, records, cache, ledger, normalizer, cid: () => r.cid(), emit: (e) => r.emit(e), system: (t) => r.live()?.pipeline.system(t), divider: () => r.live()?.pipeline.compaction() }
}

export function liveHost(r: RunParts): LiveHost {
  const { deps, ended, normalizer, clock } = r
  return { deps, ended, normalizer, clock, cid: () => r.cid(), emit: (e) => r.emit(e), heard: () => r.prompts.heard(), side: (u) => r.side(u), running: () => r.running(), forceEnd: () => r.end({ end: 'interrupted' }) }
}

export function listenerHost(r: RunParts): ListenerHost {
  const { params, turnId, normalizer, signal } = r
  return {
    params,
    turnId,
    normalizer,
    signal,
    mode: () => r.mode(),
    runEarly: (tool, s) => r.deps.appTools.runEarly(params.sessionId, params.appTools, tool, s),
    accepted: (live) => r.prompts.accepted(live),
    nextQuestionId: () => r.nextQuestionId(),
    lost: (why) => r.lost(why)
  }
}

export function steerHost(r: RunParts): SteerHost {
  const { turnId, ledger, started } = r
  return {
    turnId,
    ledger,
    started,
    userStep: (text) => r.live()?.pipeline.user(text),
    send: (p) => {
      const live = r.live()
      if (live) r.prompts.steer(live, p)
    }
  }
}

export async function clearConversation(r: RunParts): Promise<string> {
  const { deps, params } = r
  const codec = deps.codec ?? ANTIGRAVITY_CODEC
  const old = params.resume === undefined ? undefined : r.cid()
  if (old !== undefined) await deps.sessions.drop(params.sessionId, 'clear')
  const cid = `${codec.acpIdPrefix}${newConversationId()}`
  if (old !== undefined) deps.ledgers.of(cid).addEarlier(old)
  params.onAgentSessionId(codec.agentSessionId(cid))
  r.emit({ type: 'conversation.reset', sessionId: params.sessionId })
  return cid
}
