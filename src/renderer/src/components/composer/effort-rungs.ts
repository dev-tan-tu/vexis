// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ThinkingMode } from '@shared/protocol'
import { ENGINE_IDS, capsOf } from '@shared/engines'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'
import { withText } from '../../i18n/lazy'

export type EffortRung = ThinkingMode

interface Rung {
  value: EffortRung
  label: string
  level: string
  education: string
}

const makeRung = (value: EffortRung, level: string, education: MessageKey = `composer.effort.${value}.teach`): Rung =>
  withText({ value, level }, { label: `composer.effort.${value}.label`, education })

export const RUNGS: Rung[] = [
  makeRung('low', 'low'),
  makeRung('medium', 'medium'),
  makeRung('high', 'high'),
  makeRung('extra', 'xhigh'),
  makeRung('max', 'high'),
  makeRung('ultra', 'xhigh')
]

const OWN_RUNGS: Record<AgentEngine, Partial<Record<EffortRung, Rung>>> = {
  claude: {},
  codex: { ultra: makeRung('ultra', 'ultra', 'composer.effort.ultra.codexTeach') },
  antigravity: {},
  muse: {}
}

function ladderOf(e: AgentEngine): typeof RUNGS {
  const ladder = capsOf(e).efforts.map((v) => OWN_RUNGS[e][v] ?? RUNGS.find((r) => r.value === v)!)
  return ladder.length === RUNGS.length && ladder.every((r, i) => r === RUNGS[i]) ? RUNGS : ladder
}

const LADDERS = Object.fromEntries(ENGINE_IDS.map((e) => [e, ladderOf(e)])) as Record<AgentEngine, typeof RUNGS>

export const CODEX_RUNGS: typeof RUNGS = LADDERS.codex

export interface TierCopy {
  readonly mark?: string
}

const TIER_COPY: Record<AgentEngine, TierCopy> = {
  claude: withText({}, { mark: 'composer.effort.workflowsOn' }),
  codex: {},
  antigravity: {},
  muse: {}
}

export function rungsFor(engine: AgentEngine): typeof RUNGS {
  return LADDERS[engine]
}

export function tierCopy(engine: AgentEngine): TierCopy {
  return TIER_COPY[engine]
}

export function isWorkflowTier(t: ThinkingMode): boolean {
  return t === 'max' || t === 'ultra'
}

function onLadder(rung: EffortRung, engine: AgentEngine): EffortRung {
  const ladder = rungsFor(engine)
  if (ladder.some((r) => r.value === rung)) return rung
  const level = RUNGS.find((r) => r.value === rung)?.level
  return ladder.find((r) => r.level === level)?.value ?? rung
}

export function effortPillLabel(t: ThinkingMode, engine: AgentEngine = 'claude'): string {
  const shown = onLadder(t, engine)
  return rungsFor(engine).find((r) => r.value === shown)?.label ?? t
}

export function rungGated(rung: EffortRung, levels?: string[], engine: AgentEngine = 'claude'): boolean {
  if (!levels) return false
  const level = rungsFor(engine).find((r) => r.value === rung)?.level ?? rung
  return !levels.includes(level)
}

export function rungGateReason(rung: EffortRung, engine: AgentEngine = 'claude'): string {
  const r = rungsFor(engine).find((x) => x.value === rung)
  return getT()('composer.effort.gated', { rung: r?.label ?? rung })
}

export function availableRungs(levels?: string[], engine: AgentEngine = 'claude'): typeof RUNGS {
  const ladder = rungsFor(engine)
  const usable = ladder.filter((r) => !rungGated(r.value, levels, engine))
  return usable.length ? usable : ladder
}

export function shownRungIdx(rung: EffortRung, rungs: typeof RUNGS, engine: AgentEngine = 'claude'): number {
  const ladder = rungsFor(engine)
  const wanted = onLadder(rung, engine)
  const exact = rungs.findIndex((r) => r.value === wanted)
  if (exact >= 0) return exact
  const want = ladder.findIndex((r) => r.value === wanted)
  let idx = 0
  rungs.forEach((r, i) => {
    if (ladder.findIndex((x) => x.value === r.value) <= want) idx = i
  })
  return idx
}
