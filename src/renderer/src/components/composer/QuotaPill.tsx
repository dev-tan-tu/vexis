// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sessionEngine } from '@shared/engines'
import type { EngineQuotaCardView, LiveQuotaSnapshotView } from '@shared/protocol'
import { useStore } from '../../store'

const DOT_COLOR: Record<EngineQuotaCardView['status'], string> = {
  ready: '#22c55e',
  degraded: '#f59e0b',
  exhausted: '#ef4444',
  offline: '#64748b'
}

const SHORT_LABEL: Record<EngineQuotaCardView['engine'], string> = {
  muse: 'Muse',
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'AGY'
}

export function QuotaPill() {
  const activeSession = useStore((s) => s.sessions.find((x) => x.id === s.activeId))
  const draftEngine = useStore((s) => s.newSessionEngine)
  const currentEngine = (activeSession ? sessionEngine(activeSession) : draftEngine) || 'muse'

  const [snap, setSnap] = useState<LiveQuotaSnapshotView | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [selectedTab, setSelectedTab] = useState<EngineQuotaCardView['engine']>('muse')
  const [pos, setPos] = useState<{ bottom: number; right: number }>({ bottom: 72, right: 24 })
  const [resetting, setResetting] = useState(false)

  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const next = await window.api.checkLiveQuotas()
      setSnap(next)
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), 60_000)
    return () => clearInterval(id)
  }, [refresh])

  useEffect(() => {
    if (currentEngine === 'muse' || currentEngine === 'claude' || currentEngine === 'codex' || currentEngine === 'antigravity') {
      setSelectedTab(currentEngine)
    }
  }, [currentEngine])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const activeCard =
    snap?.engines.find((e) => e.engine === currentEngine) ??
    snap?.engines.find((e) => e.engine === 'muse') ??
    snap?.engines[0]
  const tabCard = snap?.engines.find((e) => e.engine === selectedTab) ?? activeCard

  const dotColor = activeCard ? DOT_COLOR[activeCard.status] : '#64748b'
  const pillPct = activeCard?.remainingPercent ?? 0
  const pillText = !activeCard
    ? 'Quota'
    : activeCard.musePool
      ? `${activeCard.musePool.videoReady}/${activeCard.musePool.total}`
      : activeCard.remainingPercent !== null
        ? `${activeCard.remainingPercent}%`
        : activeCard.status === 'ready'
          ? 'Ready'
          : 'Off'

  const toggleOpen = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({
        bottom: Math.max(16, window.innerHeight - r.top + 8),
        right: Math.max(16, window.innerWidth - r.right)
      })
      void refresh()
    }
    setOpen((v) => !v)
  }

  const handleResetMuse = async () => {
    setResetting(true)
    try {
      await window.api.resetMusePoolCooldowns()
      await refresh()
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="pill"
        aria-label={`Live quota: ${activeCard?.label ?? 'Engine'} ${pillText}`}
        aria-expanded={open}
        onClick={toggleOpen}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '3px 9px',
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 500,
          cursor: 'pointer'
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
        <span>{pillText}</span>
        <span
          style={{
            width: 26,
            height: 4,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.14)',
            overflow: 'hidden',
            display: 'inline-block'
          }}
        >
          <span
            style={{
              display: 'block',
              height: '100%',
              width: `${pillPct}%`,
              background: dotColor,
              borderRadius: 999
            }}
          />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Live Quota"
            style={{
              position: 'fixed',
              bottom: pos.bottom,
              right: pos.right,
              width: 320,
              zIndex: 9999,
              borderRadius: 12,
              border: '1px solid var(--border, rgba(255,255,255,0.14))',
              background: 'var(--bg-elev, #161b22)',
              boxShadow: '0 14px 36px rgba(0,0,0,0.48)',
              padding: 12,
              color: 'var(--fg, #e6edf3)',
              fontSize: 12
            }}
          >
            {/* Antigravity-style engine switcher header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 6 }}>
              <div style={{ display: 'flex', gap: 4 }}>
                {(snap?.engines ?? []).map((e) => {
                  const selected = e.engine === tabCard?.engine
                  const c = DOT_COLOR[e.status]
                  return (
                    <button
                      key={e.engine}
                      type="button"
                      onClick={() => setSelectedTab(e.engine)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '3px 7px',
                        borderRadius: 7,
                        fontSize: 11,
                        fontWeight: selected ? 600 : 400,
                        border: selected ? '1px solid rgba(255,255,255,0.22)' : '1px solid transparent',
                        background: selected ? 'rgba(255,255,255,0.09)' : 'transparent',
                        color: 'inherit',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: c }} />
                      {SHORT_LABEL[e.engine]}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                title="Refresh quota"
                onClick={() => void refresh()}
                disabled={loading}
                style={{
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'transparent',
                  color: 'inherit',
                  borderRadius: 6,
                  padding: '2px 6px',
                  fontSize: 11,
                  cursor: 'pointer',
                  opacity: loading ? 0.5 : 0.85
                }}
              >
                {loading ? '…' : '↻'}
              </button>
            </div>

            {tabCard && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{tabCard.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.68 }}>{tabCard.detail}</div>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: DOT_COLOR[tabCard.status]
                    }}
                  >
                    {tabCard.headline}
                  </span>
                </div>

                {/* Main bar (when no sub-windows) */}
                {(!tabCard.windows || tabCard.windows.length === 0) && (
                  <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.09)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${tabCard.remainingPercent ?? 0}%`,
                        background: DOT_COLOR[tabCard.status],
                        borderRadius: 999,
                        transition: 'width 200ms ease'
                      }}
                    />
                  </div>
                )}

                {/* Per-model / per-window bars (Antigravity / Codex) */}
                {tabCard.windows && tabCard.windows.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 2 }}>
                    {tabCard.windows.map((w) => {
                      const barColor = w.remainingPercent <= 5 ? '#ef4444' : w.remainingPercent <= 25 ? '#f59e0b' : '#22c55e'
                      return (
                        <div key={w.label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ opacity: 0.9 }}>{w.label}</span>
                            <span style={{ color: barColor, fontWeight: 600 }}>{w.remainingPercent}%</span>
                          </div>
                          <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.09)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${w.remainingPercent}%`, background: barColor, borderRadius: 999 }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Muse2API account pool pills + 1-click Reset */}
                {tabCard.musePool && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 2 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {tabCard.musePool.accounts.map((acc) => {
                        const c = !acc.enabled ? '#64748b' : acc.videoReady ? '#22c55e' : '#f59e0b'
                        return (
                          <span
                            key={acc.id}
                            title={`${acc.label}: ${!acc.enabled ? 'disabled' : acc.videoReady ? 'video-ready' : 'cooldown'}`}
                            style={{
                              fontSize: 10,
                              padding: '1px 6px',
                              borderRadius: 999,
                              border: `1px solid ${c}66`,
                              background: `${c}18`,
                              color: c
                            }}
                          >
                            {acc.label}
                          </span>
                        )
                      })}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => void handleResetMuse()}
                        style={{
                          fontSize: 11,
                          padding: '3px 8px',
                          borderRadius: 6,
                          border: '1px solid rgba(255,255,255,0.16)',
                          background: 'rgba(255,255,255,0.06)',
                          color: 'inherit',
                          cursor: 'pointer'
                        }}
                      >
                        {resetting ? 'Resetting…' : 'Reset cooldowns'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  )
}
