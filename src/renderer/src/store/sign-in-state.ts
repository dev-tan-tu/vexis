// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isAgyVerifyReply } from '@shared/antigravity'
import type { AgentEngine, FailureKind } from '@shared/protocol'
import { codexSignInKind, type CodexSignInKind } from '@shared/sign-in-title'
import type { State, ThreadItem } from './types'

export const claudeSignedOut = (s: Pick<State, 'claudeSignedIn' | 'authError'>): boolean =>
  s.claudeSignedIn === false || !!s.authError

export const claudeNeedsSetUp = (s: Pick<State, 'claudeSignedIn' | 'authError' | 'claudeCodeInstalled'>): boolean =>
  claudeSignedOut(s) && !s.claudeCodeInstalled

export function signInNeed(
  s: Pick<State, 'claudeSignedIn' | 'authError' | 'claudeCodeInstalled' | 'engineAuth'>,
  engine: AgentEngine
): 'set-up' | 'sign-in' {
  const state = engine === 'claude' ? undefined : s.engineAuth[engine]?.state
  const missing = engine === 'claude' ? claudeNeedsSetUp(s) : state === 'missing' || state === 'unsupported'
  return missing ? 'set-up' : 'sign-in'
}

export const codexKeyTurnedDown = (s: Pick<State, 'codexKeyRejected' | 'engineAuth'>): boolean =>
  s.engineAuth.codex?.account === 'apiKey' && (s.codexKeyRejected || s.engineAuth.codex.state === 'rejected')

export type SignInCardKind = 'claude' | CodexSignInKind | 'agy-google' | 'agy-verify' | 'muse-meta'

type CardKindOf = (message: string, s: Pick<State, 'engineAuth'>) => SignInCardKind | null

const CARD_KIND: Record<AgentEngine, CardKindOf> = {
  claude: () => 'claude',
  codex: (message, s) => codexSignInKind(message, s.engineAuth.codex?.account === 'apiKey'),
  antigravity: (message) => (isAgyVerifyReply(message) ? 'agy-verify' : 'agy-google'),
  muse: () => 'muse-meta'
}

export function signInCardKind(engine: AgentEngine, message: string, s: Pick<State, 'engineAuth'>): SignInCardKind | null {
  return CARD_KIND[engine](message, s)
}

export function liveSignInCard(
  thread: readonly ThreadItem[] | undefined,
  isCard: (message: string) => boolean = () => true,
  failure: FailureKind = 'auth'
): string | null {
  for (const it of [...(thread ?? [])].reverse()) {
    if (it.role === 'user') return null
    if (it.role === 'notice' && it.live && it.notice.kind === 'failed' && it.notice.failure === failure) {
      return isCard(it.notice.message) ? it.id : null
    }
  }
  return null
}
