// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { newerThanTestedNote } from '@shared/codex'
import { getT } from '../../i18n'
import type { AgentEngine, EngineAuth, EngineBinaryInfo, EngineBinarySource, EngineDownload, EngineState, ExternalEngine } from '@shared/protocol'
import { textRecord } from '../../i18n/lazy'

export const BLOCKING_STATES: ReadonlySet<EngineState> = new Set(['signed-out', 'rejected', 'missing', 'unsupported', 'cant-start'])

export const STATUS_WORD: Readonly<Record<EngineState, string>> = textRecord({
  'ready': 'chrome.engine.status.ready',
  'unknown': 'chrome.engine.status.unknown',
  'signed-out': 'chrome.engine.status.signedOut',
  'rejected': 'chrome.engine.status.rejected',
  'missing': 'chrome.engine.status.missing',
  'unsupported': 'chrome.engine.status.unsupported',
  'cant-start': 'chrome.engine.status.cantStart'
})

export const ENGINE_NEEDS: Readonly<Record<AgentEngine, string>> = textRecord({
  codex: 'chrome.engine.needs.codex',
  claude: 'chrome.engine.needs.claude',
  antigravity: 'chrome.engine.needs.antigravity',
  muse: 'chrome.engine.needs.muse'
})

export const CODEX_NOTE = textRecord({
  restartPending: 'chrome.engine.restartPending',
  envNote: 'chrome.engine.envNote',
  notEndorsed: 'chrome.engine.notEndorsed',
  privacySent: 'chrome.engine.privacy.sent',
  privacyTeach: 'chrome.engine.privacy.teach',
  downloadTeach: 'chrome.engine.downloadTeach',
  useAnotherKey: 'chrome.engine.useAnotherKey'
})

export const DISCLOSURES: readonly string[] = [
  'Codex runs on your own Codex login in ~/.codex, shared with the Codex app and CLI. Codex refreshes that login itself and may rewrite it there.',
  'Codex sends your requests, including the files and command output it reads, to OpenAI under that login, identified as Vexis.',
  'Codex keeps MCP sign-ins and Vexis’s Codex threads, including forks and archived ones, in ~/.codex, where the Codex app and CLI can see them. Turning a Codex MCP server or app off, or always allowing one of its tools, is saved in your Codex config (~/.codex/config.toml), so the Codex app and CLI follow it too.'
]

export const REPLY_PLACEHOLDER: Readonly<Record<AgentEngine, string>> = textRecord({
  claude: 'chrome.engine.reply.claude',
  codex: 'chrome.engine.reply.codex',
  antigravity: 'chrome.engine.reply.antigravity',
  muse: 'chrome.engine.reply.muse'
})

export const ANSWER_LABEL: Readonly<Record<AgentEngine, string>> = textRecord({
  claude: 'chrome.engine.answer.claude',
  codex: 'chrome.engine.answer.codex',
  antigravity: 'chrome.engine.answer.antigravity',
  muse: 'chrome.engine.answer.muse'
})

export const OVERLOAD_TITLE: Readonly<Record<AgentEngine, string>> = textRecord({
  claude: 'chrome.engine.overload.claude',
  codex: 'chrome.engine.overload.codex',
  antigravity: 'chrome.engine.overload.antigravity',
  muse: 'chrome.engine.overload.muse'
})

export const OPENAI_TERMS_URL = 'https://openai.com/policies/'
export const OPENAI_PRIVACY_URL = 'https://openai.com/policies/privacy-policy/'

export const CODEX_LOGIN_CMD = 'codex login'
export const CODEX_INSTALL_URL = 'https://github.com/openai/codex#quickstart'

export const AGY_INSTALL_URL = 'https://antigravity.google/docs/ide/extensions/acp/'
export const AGY_LOGIN_CMD = 'agy acp --login'

export const BUTTON = textRecord({
  check: 'chrome.engine.button.check',
  checking: 'chrome.engine.button.checking',
  choose: 'chrome.engine.button.choose',
  automatic: 'chrome.engine.button.automatic',
  settings: 'chrome.engine.button.settings'
})

const SOURCE_LABEL: Readonly<Record<EngineBinarySource, string>> = textRecord({
  'env': 'chrome.engine.source.env',
  'setting': 'chrome.engine.source.setting',
  'codex-app': 'chrome.engine.source.codexApp',
  'path': 'chrome.engine.source.path',
  'managed': 'chrome.engine.source.managed',
  'bundled': 'chrome.engine.source.bundled',
  'updated': 'chrome.engine.source.updated'
})

export function canDownload(auth: EngineAuth): boolean {
  return auth.download?.usable === true
}

const downloadMb = (bytes: number): number => Math.round(bytes / 1_048_576)

export function downloadLine(d: EngineDownload): string {
  const t = getT()
  const mb = t('chrome.engine.download.mb', { mb: downloadMb(d.bytes) })
  if (d.installing) return t('chrome.engine.download.installing')
  if (d.received !== undefined) return t('chrome.engine.download.progress', { pct: Math.floor((d.received * 100) / d.bytes), mb })
  return d.error ?? mb
}

const APP_HELD: ReadonlySet<EngineBinarySource> = new Set(['managed', 'bundled', 'updated'])

export function loginCmd(auth: EngineAuth): { cmd: string; shown: string } {
  if (!auth.binary || !APP_HELD.has(auth.binary.source)) return { cmd: 'codex login', shown: 'codex login' }
  return { cmd: `"${auth.binary.path}" login`, shown: '…/codex login' }
}

export interface EngineBanner {
  word: string
  message: string
  action: 'check' | 'settings' | 'signIn' | 'newKey'
}

export const SIGNED_OUT_BANNER = textRecord({ word: 'chrome.engine.banner.signedOut', message: 'chrome.engine.banner.signInToContinue' })

export const KEY_REJECTED_BANNER: EngineBanner = Object.assign(
  textRecord({ word: 'chrome.engine.banner.keyRejected', message: 'chrome.engine.banner.keyRejectedMessage' }),
  { action: 'newKey' as const }
)

function missingReason(auth: EngineAuth): string {
  const t = getT()
  if (!auth.detail) return t('chrome.engine.reason.install', { versions: auth.supportedVersions })
  return auth.binary?.source === 'env'
    ? t('chrome.engine.reason.envMissing', { path: auth.detail })
    : t('chrome.engine.reason.pathMissing', { path: auth.detail })
}

function unsupportedReason(auth: EngineAuth): string {
  const found = { version: auth.detail || 'none', path: auth.binary?.path || 'none', versions: auth.supportedVersions }
  return getT()('chrome.engine.reason.unsupported', found)
}

export function reasonFor(auth: EngineAuth): string | undefined {
  switch (auth.state) {
    case 'missing':
      return missingReason(auth)
    case 'unsupported':
      return unsupportedReason(auth)
    case 'cant-start':
      return getT()('chrome.engine.reason.cantStart')
    default:
      return undefined
  }
}

export function bannerFor(auth: EngineAuth): EngineBanner | undefined {
  const t = getT()
  switch (auth.state) {
    case 'signed-out':
    case 'rejected':
      return { ...SIGNED_OUT_BANNER, action: 'signIn' }
    case 'missing':
      return {
        word: t('chrome.engine.banner.notFound'),
        message: t(canDownload(auth) ? 'chrome.engine.banner.downloadIt' : 'chrome.engine.banner.installIt'),
        action: 'settings'
      }
    case 'unsupported':
      return {
        word: auth.detail ? t('chrome.engine.banner.versionUnsupported', { version: auth.detail }) : t('chrome.engine.banner.unsupported'),
        message: canDownload(auth)
          ? t('chrome.engine.banner.needsDownload', { versions: auth.supportedVersions, version: auth.download?.version ?? '' })
          : t('chrome.engine.banner.needs', { versions: auth.supportedVersions }),
        action: 'settings'
      }
    case 'cant-start':
      return { word: t('chrome.engine.banner.cantStart'), message: t('chrome.engine.banner.checkAgain'), action: 'check' }
    default:
      return undefined
  }
}

export function binaryLine(binary: EngineBinaryInfo): string {
  return [binary.version, SOURCE_LABEL[binary.source]].filter(Boolean).join(' · ')
}

export function newerThanTestedLine(auth: EngineAuth): string | undefined {
  const { binary } = auth
  if (!binary?.testedMax || !binary.skew || binary.skew < 1 || auth.state === 'unsupported') return undefined
  return getT()('chrome.engine.newerThanTested', { note: newerThanTestedNote(binary.version, binary.testedMax) })
}

export function checkKindFor(state: EngineState | undefined, engine: ExternalEngine): 'read' | 'restart' {
  return state === 'ready' && engine === 'codex' ? 'read' : 'restart'
}
