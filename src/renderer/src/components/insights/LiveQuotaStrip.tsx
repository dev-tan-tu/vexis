// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useState } from 'react'
import type { EngineQuotaCardView, LiveQuotaSnapshotView } from '@shared/protocol'
import { Button } from '../controls'

const STATUS_COLOR: Record<EngineQuotaCardView['status'], string> = {
  ready: '#22c55e',
  degraded: '#f59e0b',
  exhausted: '#ef4444',
  offline: '#64748b'
}

export function LiveQuotaStrip({ compact }: { compact?: boolean | undefined }) {
  const [snap, setSnap] = useState<LiveQuotaSnapshotView | null>(null)
  const [loading, setLoading] = useState(false)
  const [resetMsg, setResetMsg] = useState<string | null>(null)

  const check = useCallback(async () => {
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
    void check()
  }, [check])

  const resetMuse = async () => {
    setResetMsg('Resetting…')
    try {
      const res = await window.api.resetMusePoolCooldowns()
      setResetMsg(res.ok ? `Reset ${res.resetCount} account(s)` : (res.error ?? 'Failed'))
      await check()
    } catch {
      setResetMsg('Failed')
    }
  }

  return (
    <div
      style={{
        margin: compact ? '8px 0 16px' : '12px 0 18px',
        padding: '14px 16px',
        borderRadius: 14,
        border: '1px solid var(--border, rgba(255,255,255,0.1))',
        background: 'var(--bg-elev, rgba(255,255,255,0.03))'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Live Multi-Engine Quota &amp; Pool Health</div>
          <div style={{ fontSize: 11, opacity: 0.65 }}>
            {snap ? `Checked ${new Date(snap.checkedAt).toLocaleTimeString()}` : 'Checking live provider quotas…'}
            {resetMsg ? ` · ${resetMsg}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {snap?.engines.some((e) => e.engine === 'muse' && e.musePool) && (
            <Button small onClick={() => void resetMuse()}>
              Reset Muse Cooldowns
            </Button>
          )}
          <Button small variant="primary" disabled={loading} onClick={() => void check()}>
            {loading ? 'Checking…' : 'Check Quota'}
          </Button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 10
        }}
      >
        {(snap?.engines ?? []).map((card) => {
          const color = STATUS_COLOR[card.status]
          const pct = card.remainingPercent
          return (
            <div
              key={card.engine}
              style={{
                padding: '11px 12px',
                borderRadius: 10,
                border: '1px solid var(--border, rgba(255,255,255,0.08))',
                background: 'rgba(0,0,0,0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>{card.label}</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 10,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    padding: '2px 7px',
                    borderRadius: 999,
                    border: `1px solid ${color}55`,
                    color
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />
                  {card.status}
                </span>
              </div>

              <div style={{ fontSize: 15, fontWeight: 700 }}>{card.headline}</div>

              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.08)',
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct ?? 0}%`,
                    background: color,
                    borderRadius: 999,
                    transition: 'width 240ms ease'
                  }}
                />
              </div>

              <div style={{ fontSize: 11, opacity: 0.72, lineHeight: 1.35 }}>{card.detail}</div>

              {card.windows && card.windows.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}>
                  {card.windows.map((w) => {
                    const barColor = w.remainingPercent <= 5 ? '#ef4444' : w.remainingPercent <= 25 ? '#f59e0b' : '#22c55e'
                    return (
                      <div key={w.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, opacity: 0.85 }}>
                          <span>{w.label}</span>
                          <span style={{ color: barColor, fontWeight: 600 }}>{w.remainingPercent}%</span>
                        </div>
                        <div style={{ height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${w.remainingPercent}%`, background: barColor, borderRadius: 999 }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {card.musePool && card.musePool.accounts.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                  {card.musePool.accounts.map((acc) => {
                    const pillColor = !acc.enabled ? '#64748b' : acc.videoReady ? '#22c55e' : '#f59e0b'
                    return (
                      <span
                        key={acc.id}
                        title={`${acc.label}: ${!acc.enabled ? 'disabled' : acc.videoReady ? 'video-ready' : 'cooldown'}${acc.lastError ? ` — ${acc.lastError}` : ''}`}
                        style={{
                          fontSize: 10,
                          padding: '1px 6px',
                          borderRadius: 999,
                          border: `1px solid ${pillColor}66`,
                          background: `${pillColor}18`,
                          color: pillColor
                        }}
                      >
                        {acc.label}
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
