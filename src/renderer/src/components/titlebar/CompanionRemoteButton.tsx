// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { WebCompanionStatusView } from '@shared/protocol'
import { useStore } from '../../store'
import { QrMark } from '../lib/QrMark'

export function CompanionRemoteButton(): React.JSX.Element {
  const activeId = useStore((s) => s.activeId)
  const [status, setStatus] = useState<WebCompanionStatusView | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 44, right: 16 })

  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    try {
      setStatus(await window.api.getWebCompanionStatus())
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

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

  const toggleOpen = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({ top: r.bottom + 8, right: Math.max(12, window.innerWidth - r.right) })
      void refresh()
    }
    setOpen((v) => !v)
  }

  const enableRemote = async () => {
    setBusy(true)
    try {
      const next = await window.api.startWebCompanion({ host: '127.0.0.1', port: 4399, tunnel: true })
      setStatus(next)
    } finally {
      setBusy(false)
    }
  }

  const disableRemote = async () => {
    setBusy(true)
    try {
      const next = await window.api.stopWebCompanion()
      setStatus(next)
    } finally {
      setBusy(false)
    }
  }

  const baseUrl = status?.publicUrl || status?.lanUrls[0] || status?.localUrl || ''
  const shareUrl = baseUrl && activeId ? `${baseUrl}&session=${encodeURIComponent(activeId)}` : baseUrl
  const isLive = Boolean(status?.running)
  const dotColor =
    status?.tunnelState === 'connected'
      ? '#22c55e'
      : status?.running
        ? '#f59e0b'
        : '#64748b'

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="tb-btn cmd-btn"
        aria-label="Remote Control (QR)"
        aria-expanded={open}
        data-tip="Remote Control — Quét QR điều khiển từ điện thoại (4G/Wi-Fi)"
        onClick={toggleOpen}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="1.6" width="8" height="12.8" rx="1.8" />
          <path d="M6.6 12.4h2.8" />
        </svg>
        <span>Remote</span>
        {isLive && <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor }} />}
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Remote Control QR"
            style={{
              position: 'fixed',
              top: pos.top,
              right: pos.right,
              width: 310,
              zIndex: 9999,
              borderRadius: 14,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'var(--surface, #111620)',
              boxShadow: '0 18px 48px rgba(0,0,0,0.58)',
              padding: 16,
              color: 'var(--text, #e4e9f4)',
              fontSize: 12
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Remote Control</div>
                <div style={{ fontSize: 11, opacity: 0.68 }}>
                  {status?.tunnelState === 'connected'
                    ? status.publicUrl?.includes('/r/')
                      ? 'Public HTTPS via Vexis Relay (0-config)'
                      : 'Public HTTPS via Cloudflare Tunnel'
                    : busy
                      ? 'Connecting Vexis Remote Relay…'
                      : status?.running
                        ? `Local on port ${status.port}`
                        : 'Quét QR để điều khiển từ điện thoại'}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void (isLive ? disableRemote() : enableRemote())}
                style={{
                  padding: '5px 11px',
                  borderRadius: 8,
                  border: '1px solid transparent',
                  background: isLive ? 'rgba(248,113,113,0.16)' : '#5b8def',
                  color: isLive ? '#f87171' : '#060a12',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                {busy ? '…' : isLive ? 'Stop' : 'Enable'}
              </button>
            </div>

            {status?.tunnelError && (
              <div style={{ fontSize: 11, color: '#fbbf24', marginBottom: 10 }}>
                Tunnel note: {status.tunnelError}
              </div>
            )}

            {isLive && shareUrl ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    background: '#fff',
                    padding: 10,
                    borderRadius: 12,
                    width: 176,
                    height: 176,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <QrMark text={shareUrl} />
                </div>
                <div style={{ fontSize: 11, opacity: 0.72, textAlign: 'center' }}>
                  Quét mã QR bằng camera điện thoại để xem chat, tạo session mới và duyệt permission qua 4G/Wi-Fi.
                </div>
                <div style={{ display: 'flex', width: '100%', gap: 6 }}>
                  <input
                    readOnly
                    value={shareUrl}
                    style={{
                      flex: 1,
                      fontSize: 11,
                      padding: '5px 8px',
                      borderRadius: 7,
                      border: '1px solid var(--border, rgba(255,255,255,0.12))',
                      background: 'rgba(0,0,0,0.28)',
                      color: 'inherit'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(shareUrl).then(() => {
                        setCopied(true)
                        setTimeout(() => setCopied(false), 1800)
                      })
                    }}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 7,
                      border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                      background: 'rgba(255,255,255,0.06)',
                      color: 'inherit',
                      fontSize: 11,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, opacity: 0.72, lineHeight: 1.45 }}>
                Bấm <b>Enable</b> để tự tạo đường hầm HTTPS (Cloudflare Tunnel) + mã QR điều khiển toàn bộ ShanFlow từ điện thoại giống Claude Code Remote.
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  )
}
