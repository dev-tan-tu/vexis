// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from '@shared/i18n'
import type { EngineAuth, EngineState } from '@shared/protocol'
import { getT } from '../../i18n'

const STATE_SHORT: Record<EngineState, MessageKey | undefined> = {
  ready: undefined,
  unknown: undefined,
  'signed-out': 'chrome.pay.notSignedIn',
  rejected: 'chrome.pay.notSignedIn',
  missing: 'chrome.pay.notInstalled',
  unsupported: 'chrome.pay.unsupported',
  'cant-start': 'chrome.pay.cantStart'
}

export const signedOutShort = (): string => getT()('chrome.pay.notSignedIn')

export function planShort(auth: EngineAuth | undefined): string | undefined {
  switch (auth?.account) {
    case 'chatgpt':
      return auth.plan ? `ChatGPT ${auth.plan}` : 'ChatGPT'
    case 'apiKey':
      return getT()('chrome.pay.apiKey')
    case 'bedrock':
      return 'Bedrock'
    case 'provider':
      return getT()('chrome.pay.codexConfig')
    case 'google':
      return auth.plan ?? 'Google'
    case 'meta':
      return auth.plan ?? 'Meta'
    case undefined:
      return undefined
  }
}

export function payShort(auth: EngineAuth | undefined): string | undefined {
  if (!auth) return undefined
  const key = STATE_SHORT[auth.state]
  if (key) return getT()(key)
  return auth.account === 'chatgpt' && auth.plan ? auth.plan : planShort(auth)
}

export function payLong(auth: EngineAuth | undefined): string | undefined {
  switch (auth?.account) {
    case 'chatgpt':
      return auth.plan ? getT()('chrome.pay.chatgptPlan', { plan: auth.plan }) : getT()('chrome.pay.chatgpt')
    case 'apiKey':
      return getT()('chrome.pay.openaiKey')
    case 'bedrock':
      return getT()('chrome.pay.bedrock')
    case 'provider':
      return getT()('chrome.pay.provider')
    case 'google':
      return auth.plan ? getT()('chrome.pay.googlePlan', { plan: auth.plan }) : getT()('chrome.pay.google')
    case 'meta':
      return auth.plan ? getT()('chrome.pay.metaPlan', { plan: auth.plan }) : getT()('chrome.pay.meta')
    case undefined:
      return undefined
  }
}
