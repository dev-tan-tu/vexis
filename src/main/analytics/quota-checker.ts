// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * Live Multi-Engine Quota & Account Pool Checker
 *
 * Probes real-time quota & pool readiness across:
 *  - Muse (self-hosted muse2api `/admin/accounts` pool: active, video-ready, cooldowns)
 *  - Claude (cached plan usage 5h / 7d utilization + sign-in state)
 *  - Codex (auth state & plan availability)
 *  - Antigravity (auth state & model quota feed)
 */

export interface MusePoolAccountView {
  id: string
  label: string
  enabled: boolean
  videoReady: boolean
  cooldownUntil?: number | undefined
  lastError?: string | undefined
}

export interface QuotaWindowBarView {
  label: string
  remainingPercent: number
  resetsAt?: string | undefined
}

export interface EngineQuotaCardView {
  engine: 'claude' | 'codex' | 'antigravity' | 'muse'
  label: string
  status: 'ready' | 'degraded' | 'exhausted' | 'offline'
  headline: string
  detail: string
  /** 0..100 remaining capacity (null when unknown). */
  remainingPercent: number | null
  resetLabel?: string | undefined
  windows?: QuotaWindowBarView[] | undefined
  musePool?: {
    baseUrl: string
    total: number
    enabled: number
    videoReady: number
    accounts: MusePoolAccountView[]
  } | undefined
}

export interface LiveQuotaSnapshotView {
  checkedAt: number
  engines: EngineQuotaCardView[]
}

export interface QuotaCheckDeps {
  muse2apiBaseUrl?: string | undefined
  muse2apiKey?: string | undefined
  claudeSignedIn: boolean
  claudeEmail?: string | undefined
  claudeFiveHourPct?: number | null | undefined
  claudeSevenDayPct?: number | null | undefined
  codexSignedIn: boolean
  codexEmail?: string | undefined
  codexRemainingPct?: number | null | undefined
  codexDetail?: string | undefined
  codexWindows?: QuotaWindowBarView[] | undefined
  antigravitySignedIn: boolean
  antigravityEmail?: string | undefined
  antigravityRemainingPct?: number | null | undefined
  antigravityDetail?: string | undefined
  antigravityWindows?: QuotaWindowBarView[] | undefined
}

interface RawMuseAccount {
  id?: string
  label?: string
  name?: string
  enabled?: boolean
  status?: string
  cooldown_until?: number
  last_error?: string
  meta?: {
    kind_blocked_until?: { video?: number }
  }
}

export async function probeMusePool(
  baseUrl: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<EngineQuotaCardView> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '').replace(/\/v1$/i, '')
  if (!cleanBase) {
    return {
      engine: 'muse',
      label: 'Muse (Meta)',
      status: 'offline',
      headline: 'Not configured',
      detail: 'Set Muse2API URL in Settings → Muse to monitor account pool.',
      remainingPercent: null
    }
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 5_000)
  try {
    const res = await fetchImpl(`${cleanBase}/admin/accounts`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      signal: ctrl.signal
    })
    if (!res.ok) {
      return {
        engine: 'muse',
        label: 'Muse (Meta)',
        status: 'degraded',
        headline: `HTTP ${res.status}`,
        detail: `Could not read ${cleanBase}/admin/accounts`,
        remainingPercent: null
      }
    }
    const raw = (await res.json()) as RawMuseAccount[] | { accounts?: RawMuseAccount[]; data?: RawMuseAccount[]; items?: RawMuseAccount[] }
    const list = Array.isArray(raw) ? raw : (raw.accounts ?? raw.data ?? raw.items ?? [])
    const nowSec = Date.now() / 1000
    const accounts: MusePoolAccountView[] = list.map((a, idx) => {
      const enabled = a.enabled !== false
      const cool = typeof a.cooldown_until === 'number' && a.cooldown_until > nowSec ? a.cooldown_until : undefined
      const vidBlock =
        typeof a.meta?.kind_blocked_until?.video === 'number' && a.meta.kind_blocked_until.video > nowSec
          ? a.meta.kind_blocked_until.video
          : undefined
      const videoReady = enabled && !cool && !vidBlock
      return {
        id: a.id ?? `acc_${idx}`,
        label: a.label ?? a.name ?? `muse${idx + 1}`,
        enabled,
        videoReady,
        cooldownUntil: cool ?? vidBlock,
        ...(a.last_error ? { lastError: a.last_error.slice(0, 120) } : {})
      }
    })
    const total = accounts.length
    const enabledCount = accounts.filter((a) => a.enabled).length
    const videoReadyCount = accounts.filter((a) => a.videoReady).length
    const pct = total > 0 ? Math.round((videoReadyCount / total) * 100) : 0
    const status: EngineQuotaCardView['status'] =
      videoReadyCount > 0 ? 'ready' : enabledCount > 0 ? 'degraded' : 'exhausted'
    return {
      engine: 'muse',
      label: 'Muse (Meta · Muse2API)',
      status,
      headline: `${videoReadyCount}/${total} video-ready`,
      detail: `${enabledCount} enabled · ${enabledCount - videoReadyCount} in cooldown · $0 self-hosted`,
      remainingPercent: pct,
      musePool: {
        baseUrl: cleanBase,
        total,
        enabled: enabledCount,
        videoReady: videoReadyCount,
        accounts
      }
    }
  } catch (err) {
    return {
      engine: 'muse',
      label: 'Muse (Meta)',
      status: 'offline',
      headline: 'Unreachable',
      detail: err instanceof Error ? err.message : String(err),
      remainingPercent: null
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function resetMusePoolCooldowns(
  baseUrl: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; resetCount: number; error?: string }> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '').replace(/\/v1$/i, '')
  if (!cleanBase) return { ok: false, resetCount: 0, error: 'Muse2API baseUrl not configured' }
  const card = await probeMusePool(cleanBase, apiKey, fetchImpl)
  const targets = (card.musePool?.accounts ?? []).filter((a) => a.enabled)
  let resetCount = 0
  for (const acc of targets) {
    try {
      const r = await fetchImpl(`${cleanBase}/admin/accounts/${encodeURIComponent(acc.id)}/reset`, {
        method: 'POST',
        headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}
      })
      if (r.ok) resetCount++
    } catch {
      /* continue */
    }
  }
  return { ok: true, resetCount }
}

export async function checkLiveQuotas(deps: QuotaCheckDeps, fetchImpl: typeof fetch = fetch): Promise<LiveQuotaSnapshotView> {
  const museCard = await probeMusePool(deps.muse2apiBaseUrl ?? '', deps.muse2apiKey ?? '', fetchImpl)

  const claudeUsed = typeof deps.claudeFiveHourPct === 'number' ? Math.max(0, Math.min(100, deps.claudeFiveHourPct)) : null
  const claudeRem = claudeUsed !== null ? Math.round(100 - claudeUsed) : deps.claudeSignedIn ? 100 : null
  const claudeCard: EngineQuotaCardView = {
    engine: 'claude',
    label: 'Claude',
    status: !deps.claudeSignedIn ? 'offline' : claudeRem !== null && claudeRem <= 5 ? 'exhausted' : 'ready',
    headline: !deps.claudeSignedIn
      ? 'Not signed in'
      : claudeUsed !== null
        ? `${claudeRem}% remaining (5h)`
        : 'Signed in',
    detail:
      typeof deps.claudeSevenDayPct === 'number'
        ? `${deps.claudeEmail ? `${deps.claudeEmail} · ` : ''}Weekly used: ${Math.round(deps.claudeSevenDayPct)}%`
        : deps.claudeSignedIn
          ? (deps.claudeEmail ?? 'Anthropic session active')
          : 'Sign in via Settings → Claude',
    remainingPercent: claudeRem
  }

  const summarizeWindows = (
    signedIn: boolean,
    windows: QuotaWindowBarView[] | undefined,
    fallbackPct: number | null | undefined
  ): { status: EngineQuotaCardView['status']; rem: number | null; headline: string } => {
    if (!signedIn) return { status: 'offline', rem: null, headline: 'Not signed in' }
    if (windows && windows.length > 0) {
      const maxRem = Math.max(...windows.map((w) => w.remainingPercent))
      const minRem = Math.min(...windows.map((w) => w.remainingPercent))
      if (maxRem <= 5) return { status: 'exhausted', rem: maxRem, headline: `${maxRem}% remaining` }
      if (minRem <= 5) return { status: 'degraded', rem: maxRem, headline: `${maxRem}% available (partial limit)` }
      return { status: 'ready', rem: maxRem, headline: `${maxRem}% remaining` }
    }
    if (typeof fallbackPct === 'number') {
      const rem = Math.max(0, Math.min(100, Math.round(fallbackPct)))
      return { status: rem <= 5 ? 'exhausted' : 'ready', rem, headline: `${rem}% remaining` }
    }
    return { status: 'ready', rem: 100, headline: 'Ready' }
  }

  const codexSum = summarizeWindows(deps.codexSignedIn, deps.codexWindows, deps.codexRemainingPct)
  const codexCard: EngineQuotaCardView = {
    engine: 'codex',
    label: 'Codex',
    status: codexSum.status,
    headline: codexSum.headline,
    detail: deps.codexSignedIn
      ? (deps.codexEmail ?? deps.codexDetail ?? 'OpenAI Codex CLI authenticated')
      : 'Sign in via Settings → Codex',
    remainingPercent: codexSum.rem,
    ...(deps.codexWindows?.length ? { windows: deps.codexWindows } : {})
  }

  const agySum = summarizeWindows(deps.antigravitySignedIn, deps.antigravityWindows, deps.antigravityRemainingPct)
  const agyCard: EngineQuotaCardView = {
    engine: 'antigravity',
    label: 'Antigravity',
    status: agySum.status,
    headline: agySum.headline,
    detail: deps.antigravitySignedIn
      ? (deps.antigravityEmail ?? deps.antigravityDetail ?? 'Google Antigravity ACP active')
      : 'Sign in via Settings → Antigravity',
    remainingPercent: agySum.rem,
    ...(deps.antigravityWindows?.length ? { windows: deps.antigravityWindows } : {})
  }

  return {
    checkedAt: Date.now(),
    engines: [museCard, claudeCard, codexCard, agyCard]
  }
}
