// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sessionEngine } from '@shared/engines'
import { useStore } from '../../store'

const ENGINE_BADGE: Record<string, { label: string; color: string }> = {
  antigravity: { label: 'AGY', color: '#93c5fd' },
  muse: { label: 'Muse', color: '#d8b4fe' },
  claude: { label: 'Claude', color: '#fdba74' },
  codex: { label: 'Codex', color: '#6ee7b7' }
}

export function SplitChatButton(): React.JSX.Element {
  const activeId = useStore((s) => s.activeId)
  const sessions = useStore((s) => s.sessions)
  const splitSessionIds = useStore((s) => s.splitSessionIds)
  const openSessionInSplit = useStore((s) => s.openSessionInSplit)
  const closeSplitSession = useStore((s) => s.closeSplitSession)
  const clearSplitSessions = useStore((s) => s.clearSplitSessions)

  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 44, right: 140 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const activeSplits = splitSessionIds.filter((id) => sessions.some((s) => s.id === id))
  const totalPanes = activeSplits.length > 1 ? activeSplits.length : activeId ? 1 : 0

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
    }
    setOpen((v) => !v)
  }

  const candidates = sessions
    .filter((s) => !s.archived && s.id !== activeId)
    .slice(0, 18)

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="tb-btn cmd-btn"
        aria-label="Split View (Multi-Chat)"
        aria-expanded={open}
        data-tip="Mở nhiều chat cạnh nhau (hoặc giữ Option + Click vào session ở sidebar)"
        onClick={toggleOpen}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
      >
        <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
          <rect x="1.8" y="2.4" width="12.4" height="11.2" rx="1.8" />
          <path d="M8 2.6v10.8" />
        </svg>
        <span>Split</span>
        {activeSplits.length > 0 && (
          <span
            style={{
              fontSize: 10,
              fontWeight: 600,
              padding: '0 5px',
              borderRadius: 999,
              background: 'rgba(59,130,246,0.22)',
              color: '#93c5fd'
            }}
          >
            {totalPanes}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Split View Sessions"
            style={{
              position: 'fixed',
              top: pos.top,
              right: pos.right,
              width: 300,
              maxHeight: 420,
              zIndex: 9999,
              borderRadius: 12,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'var(--panel, #121216)',
              boxShadow: '0 18px 48px rgba(0,0,0,0.6)',
              padding: 12,
              color: 'var(--text, #e4e4e7)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Split Chats ({totalPanes}/3)</div>
                <div style={{ fontSize: 11, opacity: 0.65 }}>Mẹo: giữ Option + Click ở sidebar</div>
              </div>
              {activeSplits.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearSplitSessions()
                    setOpen(false)
                  }}
                  style={{
                    fontSize: 11,
                    padding: '4px 8px',
                    borderRadius: 7,
                    border: '1px solid rgba(248,113,113,0.35)',
                    background: 'rgba(248,113,113,0.12)',
                    color: '#fca5a5',
                    cursor: 'pointer'
                  }}
                >
                  Đóng tất cả
                </button>
              )}
            </div>

            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 320 }}>
              {candidates.map((s) => {
                const isOpen = activeSplits.includes(s.id)
                const eng = sessionEngine(s)
                const badge = ENGINE_BADGE[eng] ?? { label: eng, color: '#a1a1aa' }
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      if (isOpen) closeSplitSession(s.id)
                      else openSessionInSplit(s.id)
                      setOpen(false)
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 9px',
                      borderRadius: 8,
                      border: isOpen ? '1px solid rgba(59,130,246,0.5)' : '1px solid transparent',
                      background: isOpen ? 'rgba(59,130,246,0.14)' : 'rgba(255,255,255,0.03)',
                      color: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontSize: 12.5
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {s.title || s.id}
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 600, color: badge.color, flexShrink: 0 }}>
                      {isOpen ? '✓ Open' : badge.label}
                    </span>
                  </button>
                )
              })}
              {candidates.length === 0 && (
                <div style={{ fontSize: 12, opacity: 0.6, padding: '8px 4px' }}>Chưa có session khác để mở cạnh nhau.</div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
