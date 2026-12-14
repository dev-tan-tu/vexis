// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, PermissionMode } from '@shared/protocol'
import { capsOf, planAllowed } from '@shared/engines'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'
import { withText } from '../../i18n/lazy'

export interface ModeMarker {
  label: string
  tip: string
}

export interface ModeOption {
  value: PermissionMode
  label: string
  short: string
  desc: string
  danger?: boolean
  marker?: ModeMarker
}

const mode = (value: PermissionMode, desc: MessageKey = `composer.mode.${value}.desc`, extra: Partial<ModeOption> = {}): ModeOption =>
  withText({ value, ...extra }, { label: `composer.mode.${value}.label`, short: `composer.mode.${value}.short`, desc })

const ALL_MODES: PermissionMode[] = ['plan', 'default', 'acceptEdits', 'auto', 'bypass']

export const MODES: ModeOption[] = ALL_MODES.map((m) => mode(m, undefined, m === 'bypass' ? { danger: true } : {}))

const CODEX_DESC: Partial<Record<PermissionMode, MessageKey>> = {
  default: 'composer.mode.default.codexDesc',
  acceptEdits: 'composer.mode.acceptEdits.codexDesc',
  auto: 'composer.mode.auto.codexDesc',
  bypass: 'composer.mode.bypass.codexDesc'
}

const UNSANDBOXED: ModeMarker = withText({}, { label: 'composer.mode.unsandboxed.label', tip: 'composer.mode.unsandboxed.tip' })

const CODEX_MODES: ModeOption[] = ALL_MODES.filter((m) => m !== 'plan').map((m) =>
  mode(m, CODEX_DESC[m], m === 'bypass' ? { danger: true, marker: UNSANDBOXED } : {})
)

const AGY_MODES: ModeOption[] = ALL_MODES.map((m) =>
  mode(m, m === 'auto' ? 'composer.mode.auto.agyDesc' : undefined, m === 'bypass' ? { danger: true } : {})
)

const ENGINE_MODES: Record<AgentEngine, ModeOption[]> = { claude: MODES, codex: CODEX_MODES, antigravity: AGY_MODES, muse: AGY_MODES }

export function modesFor(engine: AgentEngine): ModeOption[] {
  const own = capsOf(engine).modes
  return ENGINE_MODES[engine].filter((m) => own.includes(m.value))
}

export function appliesNextTurn(engine: AgentEngine, from: PermissionMode, to: PermissionMode): boolean {
  return from !== to && !capsOf(engine).liveMode
}

export const NEXT_TURN: ModeMarker = withText({}, { label: 'composer.mode.nextTurn.label', tip: 'composer.mode.nextTurn.tip' })

export const reviewLockTeach = (): string => getT()('composer.mode.reviewLock')

export function shownMode(engine: AgentEngine, mode: PermissionMode): PermissionMode {
  return mode === 'plan' && !planAllowed(engine) ? 'default' : mode
}
