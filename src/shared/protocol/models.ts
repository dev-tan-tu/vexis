// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'auto' | 'bypass'

export const DEFAULT_CONTEXT_WINDOW = 200_000

export const AUTO_COMPACT_CEILING_FLOOR = 200_000

export const AUTO_COMPACT_BUFFER = 33_000

export const AUTO_COMPACT_DEFAULT_AT = 400_000

export const AUTO_COMPACT_DEFAULT_WINDOW = AUTO_COMPACT_DEFAULT_AT + AUTO_COMPACT_BUFFER

export const LARGE_CONTEXT_WINDOW = 1_000_000

export const ENGINE_COMPACT_STOPS: Readonly<Record<'codex' | 'antigravity' | 'muse', readonly number[]>> = {
  codex: [100_000, 150_000, 200_000, 250_000, 300_000, 350_000, 400_000, 450_000],
  antigravity: [200_000, 300_000, 400_000, 500_000, 600_000, 700_000, 800_000, 900_000, 1_000_000],
  muse: [100_000, 150_000, 200_000, 300_000, 400_000, 500_000, 800_000]
}

export const ENGINE_COMPACT_DEFAULT: Readonly<Record<'codex' | 'antigravity' | 'muse', number>> = {
  codex: 0,
  antigravity: AUTO_COMPACT_DEFAULT_AT,
  muse: AUTO_COMPACT_DEFAULT_AT
}

export const compactAtFor = (engine: 'codex' | 'antigravity' | 'muse', compactAt: number | undefined, window: number): number =>
  compactAt ?? (window >= LARGE_CONTEXT_WINDOW ? ENGINE_COMPACT_DEFAULT[engine] : 0)

export const isCompactStop = (n: unknown, engine?: 'codex' | 'antigravity' | 'muse'): n is number =>
  n === 0 || (engine ? [ENGINE_COMPACT_STOPS[engine]] : Object.values(ENGINE_COMPACT_STOPS)).some((s) => s.includes(n as number))

export function engineFirePoint(compactAt: number | undefined, window: number | undefined): number | undefined {
  return compactAt && window && compactAt <= window - AUTO_COMPACT_BUFFER ? compactAt : undefined
}

export function compactFirePoint(modelWindow: number, ceiling: number, readBack?: number): number {
  const window = modelWindow > 0 ? modelWindow : Number.POSITIVE_INFINITY
  if (readBack && readBack > 0) return Math.min(readBack, window)
  const aimed = ceiling > 0 ? ceiling : AUTO_COMPACT_DEFAULT_AT
  return Math.min(aimed, window - AUTO_COMPACT_BUFFER)
}

export type ModelId = string

export const DEFAULT_MODEL: ModelId = 'default'

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra'

export interface SupportedModel {
  value: ModelId
  resolvedModel?: string
  displayName: string
  description: string
  displayVersion?: string
  supportsEffort?: boolean
  supportedEffortLevels?: EffortLevel[]
  supportsAdaptiveThinking?: boolean
  supportsFastMode?: boolean
  supportsAutoMode?: boolean
  older?: boolean
  contextWindow?: number
}

export function modelVersion(description: string): string | undefined {
  return description.match(/\b\d+\.\d+\b/)?.[0]
}

const LARGE_BY_DEFAULT_FROM: Record<string, number> = { fable: 0, sonnet: 5, haiku: 5.5, opus: 4.7 }

function runsLargeByDefault(id: string): boolean {
  const [, family = '', major = '', minor = '0'] =
    id.match(/^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/) ?? []
  const from = LARGE_BY_DEFAULT_FROM[family]
  return from !== undefined && Number(`${major}.${minor}`) >= from
}

export function nominalContextWindow(
  m: Pick<SupportedModel, 'value' | 'description' | 'resolvedModel'> | undefined
): number {
  if (!m) return DEFAULT_CONTEXT_WINDOW
  const large =
    `${m.value}${m.resolvedModel ?? ''}`.includes('[1m]') ||
    /\b1M context\b/i.test(m.description) ||
    runsLargeByDefault(m.resolvedModel ?? m.value)
  return large ? LARGE_CONTEXT_WINDOW : DEFAULT_CONTEXT_WINDOW
}

export function modelLabelFromRaw(raw: string): string {
  const base = raw.replace('[1m]', '').replace(/-\d{8}$/, '')
  const suffix = raw.includes('[1m]') ? ' (1M context)' : ''
  const FAMILY: Record<string, string> = {
    'claude-opus-5-5': 'Opus 5.5',
    'claude-opus-5': 'Opus 5',
    'claude-opus-4-8': 'Opus 4.8',
    'claude-opus-4-7': 'Opus 4.7',
    'claude-opus-4-6': 'Opus 4.6',
    'claude-sonnet-5-5': 'Sonnet 5.5',
    'claude-sonnet-5': 'Sonnet 5',
    'claude-sonnet-4-6': 'Sonnet 4.6',
    'claude-sonnet-4-5': 'Sonnet 4.5',
    'claude-haiku-5-5': 'Haiku 5.5',
    'claude-haiku-4-5': 'Haiku 4.5',
    'claude-fable-5-2': 'Fable 5.2',
    'claude-fable-5-1': 'Fable 5.1',
    'claude-fable-5': 'Fable 5'
  }
  const ALIAS: Record<string, string> = {
    default: 'Default',
    opus: 'Opus',
    sonnet: 'Sonnet',
    haiku: 'Haiku',
    fable: 'Fable'
  }
  const label = FAMILY[base] ?? ALIAS[base]
  return label ? label + suffix : raw
}

export type ThinkingMode = 'low' | 'medium' | 'high' | 'extra' | 'max' | 'ultra'
