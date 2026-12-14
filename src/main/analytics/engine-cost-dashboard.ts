// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #7b: Real Multi-Engine Cost, Token & Verification Rate Dashboard
 *
 * Aggregates per-engine session counts, turns, reported + char-estimated
 * tokens (fixing `0 tokens` on ACP engines like Muse & Antigravity),
 * estimated USD cost, and Verification Gate pass rates.
 */

export interface EngineDashboardSample {
  engine: string
  sessionId: string
  turns: number
  reportedInputTokens: number
  reportedOutputTokens: number
  /** Total prompt + reply character count for char/4 fallback when ACP reports 0 tokens. */
  approxChars: number
  /** True when routed via free / self-hosted gateway (e.g. Muse2API or Ollama). */
  selfHosted?: boolean | undefined
  verifyPassed?: number | undefined
  verifyFailed?: number | undefined
}

export interface EngineCostRow {
  engine: string
  sessions: number
  turns: number
  reportedTokens: number
  estimatedTokens: number
  estimatedCostUsd: number
  selfHosted: boolean
  verifyPassed: number
  verifyFailed: number
  verifyPassRate: number | null
}

export interface EngineCostDashboard {
  generatedAt: number
  totalSessions: number
  totalTokens: number
  totalEstimatedCostUsd: number
  engines: EngineCostRow[]
}

/** Blended USD per 1M tokens (conservative reference rates when provider doesn't report exact cost). */
const BLENDED_RATE_PER_1M: Record<string, number> = {
  claude: 9.0,
  codex: 6.0,
  antigravity: 3.5,
  muse: 0.0
}

export function estimateTokensFromChars(chars: number): number {
  if (!Number.isFinite(chars) || chars <= 0) return 0
  return Math.max(1, Math.ceil(chars / 4))
}

export function buildEngineCostDashboard(samples: EngineDashboardSample[]): EngineCostDashboard {
  const byEngine = new Map<
    string,
    {
      sessions: Set<string>
      turns: number
      reportedTokens: number
      estimatedTokens: number
      estimatedCostUsd: number
      allSelfHosted: boolean
      verifyPassed: number
      verifyFailed: number
    }
  >()

  for (const s of samples) {
    const key = s.engine || 'unknown'
    let bucket = byEngine.get(key)
    if (!bucket) {
      bucket = {
        sessions: new Set<string>(),
        turns: 0,
        reportedTokens: 0,
        estimatedTokens: 0,
        estimatedCostUsd: 0,
        allSelfHosted: true,
        verifyPassed: 0,
        verifyFailed: 0
      }
      byEngine.set(key, bucket)
    }
    bucket.sessions.add(s.sessionId)
    bucket.turns += Math.max(0, s.turns)
    const reported = Math.max(0, s.reportedInputTokens) + Math.max(0, s.reportedOutputTokens)
    const effectiveTokens = reported > 0 ? reported : estimateTokensFromChars(s.approxChars)
    bucket.reportedTokens += reported
    bucket.estimatedTokens += effectiveTokens
    const isSelfHosted = Boolean(s.selfHosted) || key === 'muse'
    if (!isSelfHosted) bucket.allSelfHosted = false
    const rate = isSelfHosted ? 0 : (BLENDED_RATE_PER_1M[key] ?? 4.0)
    bucket.estimatedCostUsd += (effectiveTokens / 1_000_000) * rate
    bucket.verifyPassed += s.verifyPassed ?? 0
    bucket.verifyFailed += s.verifyFailed ?? 0
  }

  const engines: EngineCostRow[] = [...byEngine.entries()]
    .map(([engine, b]) => {
      const totalVerify = b.verifyPassed + b.verifyFailed
      return {
        engine,
        sessions: b.sessions.size,
        turns: b.turns,
        reportedTokens: b.reportedTokens,
        estimatedTokens: b.estimatedTokens,
        estimatedCostUsd: Math.round(b.estimatedCostUsd * 10_000) / 10_000,
        selfHosted: b.allSelfHosted,
        verifyPassed: b.verifyPassed,
        verifyFailed: b.verifyFailed,
        verifyPassRate: totalVerify > 0 ? Math.round((b.verifyPassed / totalVerify) * 100) : null
      }
    })
    .sort((a, b) => b.sessions - a.sessions || b.estimatedTokens - a.estimatedTokens)

  return {
    generatedAt: Date.now(),
    totalSessions: engines.reduce((acc, e) => acc + e.sessions, 0),
    totalTokens: engines.reduce((acc, e) => acc + e.estimatedTokens, 0),
    totalEstimatedCostUsd:
      Math.round(engines.reduce((acc, e) => acc + e.estimatedCostUsd, 0) * 10_000) / 10_000,
    engines
  }
}
