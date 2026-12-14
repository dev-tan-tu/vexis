// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth, EngineState, ExternalEngine } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'
import { SIGNED_OUT_BANNER, reasonFor, type EngineBanner } from './engine-copy'

const CODEX_WORD: Record<Exclude<EngineState, 'ready'>, MessageKey> = {
  'signed-out': 'chrome.engine.word.signedOut',
  rejected: 'chrome.engine.word.signedOut',
  missing: 'chrome.engine.status.missing',
  unknown: 'chrome.engine.button.checking',
  unsupported: 'chrome.engine.status.unsupported',
  'cant-start': 'chrome.engine.status.cantStart'
}

const AGY_WORD: Record<Exclude<EngineState, 'ready'>, MessageKey> = {
  'signed-out': 'chrome.engine.status.signedOut',
  rejected: 'chrome.engine.status.signedOut',
  missing: 'chrome.engine.status.missing',
  unknown: 'chrome.engine.button.checking',
  unsupported: 'chrome.engine.status.unsupported',
  'cant-start': 'chrome.engine.word.couldntStart'
}

export const engineStateWord = (engine: ExternalEngine, state: EngineState): string =>
  getT()(state === 'ready' ? 'chrome.engine.status.ready' : (engine === 'codex' ? CODEX_WORD : AGY_WORD)[state])

function agyReason(auth: EngineAuth): string | undefined {
  switch (auth.state) {
    case 'missing':
      return getT()('chrome.engine.agy.install')
    case 'unsupported':
      return getT()('chrome.engine.agy.unsupported')
    case 'cant-start':
      return getT()('chrome.engine.agy.cantStart')
    case 'signed-out':
    case 'rejected':
      return getT()('chrome.engine.agy.signIn')
    default:
      return undefined
  }
}

function museReason(auth: EngineAuth): string | undefined {
  switch (auth.state) {
    case 'missing':
      return getT()('chrome.engine.muse.install')
    case 'unsupported':
      return getT()('chrome.engine.muse.unsupported')
    case 'cant-start':
      return getT()('chrome.engine.muse.cantStart')
    case 'signed-out':
    case 'rejected':
      return getT()('chrome.engine.muse.signIn')
    default:
      return undefined
  }
}

export function engineReason(auth: EngineAuth): string | undefined {
  if (auth.engine === 'codex') return reasonFor(auth)
  if (auth.engine === 'muse') return museReason(auth)
  return agyReason(auth)
}

export function agyBannerFor(auth: EngineAuth): EngineBanner | undefined {
  const t = getT()
  const isMuse = auth.engine === 'muse'
  switch (auth.state) {
    case 'signed-out':
    case 'rejected':
      return { ...SIGNED_OUT_BANNER, action: 'signIn' }
    case 'missing':
      return {
        word: t(isMuse ? 'chrome.engine.muse.notInstalled' : 'chrome.engine.agy.notInstalled'),
        message: t(isMuse ? 'chrome.engine.muse.setUpHere' : 'chrome.engine.agy.setUpHere'),
        action: isMuse ? 'settings' : 'signIn'
      }
    case 'unsupported':
      return {
        word: t(isMuse ? 'chrome.engine.muse.cliUnsupported' : 'chrome.engine.agy.cliUnsupported'),
        message: t(isMuse ? 'chrome.engine.muse.updateIt' : 'chrome.engine.agy.updateIt'),
        action: 'settings'
      }
    case 'cant-start':
      return {
        word: t(isMuse ? 'chrome.engine.muse.cantStartWord' : 'chrome.engine.agy.cantStartWord'),
        message: t('chrome.engine.banner.checkAgain'),
        action: 'check'
      }
    default:
      return undefined
  }
}
