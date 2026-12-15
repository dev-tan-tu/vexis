// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo, useState } from 'react'
import { useStore } from '../../store'
import type { Session } from '@shared/protocol'
import { StatusGlyph } from '../lib/StatusGlyph'
import { rosterGlyph } from '../lib/presence'
import { useRowFacts } from './row-facts'
import { MAIN_CHECKOUT, startSessionDrag } from './reorder'
import { SessionMenu } from './SessionMenu'
import { RenameInput } from './RenameInput'
import type { MenuPos } from './RailMenu'

function formatShortAge(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'now'
  const min = Math.floor(diffSec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day}d`
  const mo = Math.floor(day / 30)
  return `${mo}mo`
}

function PinnedRow({ session, active }: { session: Session; active: boolean }) {
  const { status, unseen, offline, listed } = useRowFacts(session)
  const openSession = useStore((s) => s.openSession)
  const openSessionInSplit = useStore((s) => s.openSessionInSplit)
  const togglePinSession = useStore((s) => s.togglePinSession)
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const [hovered, setHovered] = useState(false)

  const glyph = rosterGlyph(status, unseen, offline)
  const age = formatShortAge(session.lastActiveAt || session.createdAt)

  return (
    <>
      <div
        className={`s-item${active ? ' active' : ''}`}
        role="treeitem"
        data-session={session.id}
        data-project={session.projectId}
        aria-selected={active}
        tabIndex={-1}
        draggable={!editing}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={(e) => {
          if (editing) return
          if (e.altKey) {
            e.preventDefault()
            e.stopPropagation()
            openSessionInSplit(session.id)
            return
          }
          void openSession(session.id)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!editing) setMenu({ x: e.clientX, y: e.clientY })
        }}
        onDragStart={(e) => {
          startSessionDrag(e, session, listed ? session.worktree!.path : MAIN_CHECKOUT)
        }}
        style={{
          paddingLeft: 10,
          paddingRight: 8,
          gap: 6
        }}
      >
        <StatusGlyph glyph={glyph} />
        {editing ? (
          <RenameInput
            value={session.title}
            onCommit={(v) => {
              setEditing(false)
              useStore.getState().renameSession(session.id, v)
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <span className="s-title" style={{ flex: 1, minWidth: 0 }}>
            {session.title}
          </span>
        )}
        {hovered ? (
          <button
            type="button"
            title="Unpin chat"
            aria-label="Unpin chat"
            onClick={(e) => {
              e.stopPropagation()
              togglePinSession(session.id)
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-3)',
              cursor: 'pointer',
              padding: '0 2px',
              fontSize: 13,
              lineHeight: 1,
              flexShrink: 0
            }}
          >
            ×
          </button>
        ) : (
          <span
            style={{
              fontSize: 11,
              color: 'var(--text-3)',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {age}
          </span>
        )}
      </div>
      <SessionMenu session={session} pos={menu} onClose={() => setMenu(null)} onRename={() => setEditing(true)} />
    </>
  )
}

export function PinnedSection({ filter }: { filter: string }) {
  const pinnedIds = useStore((s) => s.pinnedSessionIds)
  const sessions = useStore((s) => s.sessions)
  const activeId = useStore((s) => s.activeId)
  const view = useStore((s) => s.view)

  const pinnedSessions = useMemo(() => {
    if (pinnedIds.length === 0) return []
    const pinSet = new Set(pinnedIds)
    const list = sessions.filter(
      (s) => !s.archived && pinSet.has(s.id) && (!filter || s.title.toLowerCase().includes(filter))
    )
    return list.sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0))
  }, [pinnedIds, sessions, filter])

  if (pinnedSessions.length === 0) return null

  return (
    <div style={{ marginBottom: 6 }}>
      <div className="sb-label" style={{ paddingBottom: 4, justifyContent: 'space-between', paddingRight: 10 }}>
        <span className="sb-ws">Pinned</span>
        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{pinnedSessions.length}</span>
      </div>
      <div role="group" aria-label="Pinned chats">
        {pinnedSessions.map((s) => (
          <PinnedRow key={s.id} session={s} active={view === 'session' && activeId === s.id} />
        ))}
      </div>
    </div>
  )
}
