// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CODEX_CREDENTIALS_REJECTED_MESSAGE, CODEX_LOGIN_EXPIRED_MESSAGE, CODEX_SIGNED_OUT_MESSAGE } from './codex'

export const CLAUDE_SIGNED_OUT_TITLE = 'Claude is signed out'
export const NO_CREDITS_TITLE = 'Your API account is out of credits'
export const PAST_DUE_TITLE = 'Claude can’t use your subscription'

export const subscriptionPastDue = (message: string): boolean => /can[’']t use your Claude subscription/i.test(message)

export type CodexSignInKind = 'signed-out' | 'expired' | 'key'

export const CODEX_SIGN_IN_TITLE: Record<CodexSignInKind, string> = {
  'signed-out': 'Codex is signed out',
  'expired': 'Codex’s sign-in expired',
  'key': 'Codex turned down the API key'
}

export function codexSignInKind(message: string, apiKeyLogin: boolean): CodexSignInKind | null {
  if (message === CODEX_SIGNED_OUT_MESSAGE) return 'signed-out'
  if (message === CODEX_LOGIN_EXPIRED_MESSAGE) return 'expired'
  return message === CODEX_CREDENTIALS_REJECTED_MESSAGE && apiKeyLogin ? 'key' : null
}

export const AGY_SIGN_IN_TITLE = 'Antigravity is signed out'
export const AGY_VERIFY_TITLE = 'Google needs to verify this account'
export const MUSE_SIGN_IN_TITLE = 'Muse Code is signed out'
