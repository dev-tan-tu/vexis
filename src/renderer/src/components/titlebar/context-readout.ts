// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ExternalEngine } from '@shared/protocol'
import { compactAtFor, compactFirePoint, DEFAULT_CONTEXT_WINDOW, engineFirePoint } from '@shared/protocol'
import type { SessionUsage } from '../../store/usage-types'

export function fmtCount(n: number): string {
  const k = Math.round(n / 1000)
  if (n >= 1_000_000 || k >= 1000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1000) return k + 'k'
  return String(n)
}

export interface ContextReadout {
  window: number
  pct: number
  compactAt: number
  remaining: number
  known: boolean
}

type ReadoutUsage = Pick<SessionUsage, 'contextTokens' | 'contextWindow' | 'percentage' | 'autoCompactAt'>

const clampPct = (raw: number): number => Math.min(100, Math.max(0, Math.round(raw)))

export function contextReadout(usage: ReadoutUsage, ceiling: number, engine: AgentEngine = 'claude', engineCeiling?: number): ContextReadout {
  if (engine !== 'claude') return engineReadout(usage, engine, engineCeiling)
  const window = usage.contextWindow > 0 ? usage.contextWindow : DEFAULT_CONTEXT_WINDOW
  const raw = usage.percentage ?? (100 * usage.contextTokens) / window
  const compactAt = compactFirePoint(window, ceiling, usage.autoCompactAt)
  return {
    window,
    pct: clampPct(raw),
    compactAt,
    remaining: Math.max(0, compactAt - usage.contextTokens),
    known: true
  }
}

function engineReadout(usage: ReadoutUsage, engine: ExternalEngine, ceiling: number | undefined): ContextReadout {
  const window = Math.max(0, usage.contextWindow)
  if (window === 0) return { window, pct: 0, compactAt: 0, remaining: 0, known: false }
  const compactAt = engineFirePoint(compactAtFor(engine, ceiling, window), window) ?? window
  return {
    window,
    pct: clampPct(usage.percentage ?? (100 * usage.contextTokens) / window),
    compactAt,
    remaining: Math.max(0, compactAt - usage.contextTokens),
    known: true
  }
}
