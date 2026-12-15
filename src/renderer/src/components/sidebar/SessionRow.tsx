// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, useRef } from 'react'
import { useStore } from '../../store'
import { isolatedIn, type AgentEngine, type Session } from '@shared/protocol'
import { IsoMark } from '../icons'
import { EngineMark } from '../engines/EngineMark'
import { rosterGlyph, statusVerb } from '../lib/presence'
import { StatusGlyph } from '../lib/StatusGlyph'
import type { MenuPos } from './RailMenu'
import { RenameInput } from './RenameInput'
import { SessionMenu } from './SessionMenu'
import { MAIN_CHECKOUT, startSessionDrag } from './reorder'
import { FamilyMarks, nestClass, rowTitle, type RowNest } from './FamilyMarks'
import { RepeatMark } from './ScheduleMarks'
import { useRowFacts } from './row-facts'
import { RowMore, rowKeys } from './row-keys'
import { endSelection, selectClick } from './row-select'
import { multiSelected } from '../../store/slices/row-select'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { TEST_IDS } from '../../testids'

const log = trace('sidebar')

export interface Reorder {
  manual: boolean
  dropClass: '' | ' dragging' | ' drop-before' | ' drop-after'
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onDragEnd: () => void
}

export interface RowDnd {
  manual: boolean
  start: (s: Session) => void
  over: (e: React.DragEvent, s: Session) => void
  drop: (e: React.DragEvent, s: Session) => void
  end: () => void
}

export function SessionRow({
  session,
  active,
  reorder,
  engine,
  nest,
  level
}: {
  session: Session
  active: boolean
  reorder: Reorder
  level: number
  engine?: AgentEngine | undefined
  nest?: RowNest | undefined
}) {
  const { status, unseen, offline, ask, inbox, listed, runName, repeat, picked } = useRowFacts(session)
  const verb = statusVerb(status, unseen, offline, ask)
  const iso = listed ? undefined : isolatedIn(session)
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const openMenu = (pos: MenuPos): void => {
    const s = useStore.getState()
    if (picked && multiSelected(s)) return s.openSelMenu({ kind: 'verbs', pos })
    endSelection()
    setMenu(pos)
  }
  const grabbedGrip = useRef(false)

  return (
    <div
      className={`s-item${active ? ' active' : ''}${picked ? ' ms-sel' : ''}${session.archived ? ' archived' : ''}${nestClass(nest)}${reorder.dropClass}`}
      data-testid={TEST_IDS.sessionRow}
      data-tip={rowTitle(nest, session.title, status, verb)}
      role="treeitem"
      data-session={session.id}
      data-project={session.projectId}
      aria-labelledby={`srow-${session.id}`}
      aria-level={level}
      aria-selected={active}
      aria-expanded={nest?.role === 'parent' ? !nest.folded : undefined}
      tabIndex={-1}
      onKeyDown={rowKeys({ rename: () => setEditing(true), menu: openMenu })}
      onClick={(e) => {
        if (editing) return
        if (e.altKey) {
          e.preventDefault()
          e.stopPropagation()
          endSelection()
          log('session-split', { sessionId: session.id })
          useStore.getState().openSessionInSplit(session.id)
          return
        }
        if (selectClick(e, session, nest?.role === 'child')) return
        endSelection()
        log('session-select', { sessionId: session.id })
        void useStore.getState().openSession(session.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!editing) openMenu({ x: e.clientX, y: e.clientY })
      }}
      draggable={!editing && nest?.role !== 'child'}
      onMouseDown={(e) => {
        if (e.shiftKey) e.preventDefault()
        grabbedGrip.current = !!(e.target as HTMLElement).closest('.s-title')
      }}
      onDragStart={(e) => {
        if (reorder.manual && !grabbedGrip.current) {
          e.preventDefault()
          return
        }
        startSessionDrag(e, session, listed ? session.worktree!.path : MAIN_CHECKOUT)
        reorder.onDragStart()
      }}
      onDragOver={reorder.onDragOver}
      onDrop={reorder.onDrop}
      onDragEnd={() => {
        grabbedGrip.current = false
        reorder.onDragEnd()
      }}
    >
      {editing ? (
        <RenameInput
          value={session.title}
          onCommit={(v) => { setEditing(false); log('rename-commit', { kind: 'session', sessionId: session.id }); useStore.getState().renameSession(session.id, v) }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <span
            id={`srow-${session.id}`}
            className="s-title"
            data-tip={runName ? `${session.title} · ${runName}` : session.title}
            onDoubleClick={(e) => { e.stopPropagation(); setEditing(true) }}
          >
            {runName ? `${session.title} · ${runName}` : session.title}
          </span>
          <FamilyMarks sessionId={session.id} nest={nest} />
          {inbox > 0 && <span className="inbox">{inbox}</span>}
          {iso && (
            <span
              className="iso"
              data-tip={iso.branch ? t('chrome.session.isolatedOn', { branch: iso.branch }) : t('chrome.session.isolated')}
            >
              <IsoMark />
            </span>
          )}
          <RepeatMark repeat={repeat} />
          {}
          {engine && <EngineMark engine={engine} className="s-eng" />}
          <RowMore onOpen={openMenu} />
        </>
      )}
      <StatusGlyph glyph={rosterGlyph(status, unseen, offline)} />
      <SessionMenu
        session={session}
        pos={menu}
        onClose={() => setMenu(null)}
        onRename={() => setEditing(true)}
      />
    </div>
  )
}
