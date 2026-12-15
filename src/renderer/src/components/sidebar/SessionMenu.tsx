// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore, inListedWorktree } from '../../store'
import type { Session } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import { childrenOf, parentOf } from '../../store/nesting'
import { IsoMark, NestUp } from '../icons'
import { RailMenu, RailSubMenu, type MenuPos } from './RailMenu'
import { ArchiveGlyph, CompactGlyph, DeleteGlyph, RenameGlyph, ScheduleGlyph, TagGlyph, Tick } from './menu-glyphs'
import { GroupChoices } from './GroupChoices'
import { RowSheet, type RowSheetKind } from './FamilySheets'
import { moveHeld, moveHeldBy, moveHeldTip } from '../../store/worktree-move'
import { trace } from '../lib/trace'
import { getT, useT } from '../../i18n'

const log = trace('sidebar')

const onOff = (v: boolean): string => getT()(v ? 'chrome.setting.on' : 'chrome.setting.off')

function IdleCompactSetting({ session, onClose }: { session: Session; onClose: () => void }) {
  const setSessionOption = useStore((s) => s.setSessionOption)
  const fromProject = useStore((s) => s.projects.find((p) => p.id === session.projectId)?.settings?.autoCompactIdle)
  const fromApp = useStore((s) => s.autoCompactIdle)
  const t = useT()
  if (!isClaudeSession(session)) return null
  const own = session.options?.autoCompactIdle
  const def = fromProject ?? fromApp
  const source = fromProject != null ? 'project' : 'app'

  const pick = (v: boolean | null): void => {
    onClose()
    log('rail-menu', { action: 'autoCompactIdle', sessionId: session.id, value: v })
    setSessionOption(session.id, { autoCompactIdle: v })
  }
  const line = (label: string, v: boolean | null, extra?: React.ReactNode) => {
    const on = v === null ? own == null : own === v
    return (
      <button
        role="menuitemradio"
        aria-checked={on}
        className={on ? 'cur' : undefined}
        data-tip={v === null ? t('chrome.setting.from', { source }) : undefined}
        onClick={() => pick(v)}
      >
        {label}
        {extra}
        <Tick on={on} held />
      </button>
    )
  }

  return (
    <>
      <div className="rail-div" />
      <RailSubMenu
        className="rm-set"
        icon={<CompactGlyph />}
        label={t('chrome.setting.idleCompact')}
        value={
          <span className={own != null ? 'rm-val set' : 'rm-val'} data-tip={own != null ? t('chrome.setting.setHere') : t('chrome.setting.defaultFrom', { source })}>
            {onOff(own ?? def)}
          </span>
        }
      >
        {line(t('chrome.setting.default'), null, <span className="rm-meta">{onOff(def)}</span>)}
        <div className="rail-div" />
        {line(onOff(true), true)}
        {line(onOff(false), false)}
      </RailSubMenu>
    </>
  )
}

function GroupBand({ session, onClose }: { session: Session; onClose: () => void }) {
  const t = useT()
  return (
    <>
      <div className="rail-div" />
      <RailSubMenu className="rm-group" icon={<TagGlyph />} label={t('chrome.group.moveTo')}>
        <GroupChoices sessions={[session]} onClose={onClose} />
      </RailSubMenu>
      {!session.worktree && !session.enteredWorktree && <MoveToWorktreeItem session={session} onClose={onClose} />}
    </>
  )
}

function MoveToWorktreeItem({ session, onClose }: { session: Session; onClose: () => void }) {
  const held = useStore((s) => moveHeldBy(s, session.projectId))
  const noGit = useStore((s) => s.gitInfo[session.projectId]?.isGit === false)
  const loadGitInfo = useStore((s) => s.loadGitInfo)
  const startMoveToWorktree = useStore((s) => s.startMoveToWorktree)
  const t = useT()
  useEffect(() => void loadGitInfo(session.projectId), [loadGitInfo, session.projectId])
  return (
    <button
      disabled={noGit}
      aria-disabled={held ? true : undefined}
      data-tip={noGit ? t('chrome.git.notRepo') : held ? moveHeldTip(held, session.id) : undefined}
      onClick={() => {
        if (held) return
        onClose()
        log('rail-menu', { action: 'moveToWorktree', sessionId: session.id })
        startMoveToWorktree(session.id)
      }}
    >
      <IsoMark />
      {t('chrome.palette.moveToWorktree')}
      {held && !noGit && <span className="rm-meta">{moveHeld()}</span>}
    </button>
  )
}

function useDetachParent(session: Session): { title?: string | undefined; archived: boolean } {
  const listed = useStore((s) => parentOf(s.sessions, session))
  const shelved = useStore((s) => s.archivedSessions.find((x) => x.id === session.parentId))
  if (listed) return { title: listed.title, archived: false }
  return { title: shelved?.title, archived: !!shelved }
}

interface MenuProps {
  session: Session
  onClose: () => void
  onRename: () => void
}

function PinGlyph({ filled }: { filled?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.8 2.2 13.8 6.2 11.4 8.6l-.7 3.1-2.5-2.5L4.4 13l-1.4-1.4 3.8-3.8-2.5-2.5 3.1-.7z" />
    </svg>
  )
}

function SplitGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="1.8" />
      <line x1="8" y1="2.5" x2="8" y2="13.5" />
    </svg>
  )
}

function MenuItems({ session, pos, onClose, onRename, openSheet }: MenuProps & { pos: MenuPos; openSheet: (sheet: RowSheetKind) => void }) {
  const archiveSession = useStore((s) => s.archiveSession)
  const openScheduleForm = useStore((s) => s.openScheduleForm)
  const pinned = useStore((s) => s.pinnedSessionIds.includes(session.id))
  const togglePinSession = useStore((s) => s.togglePinSession)
  const openSessionInSplit = useStore((s) => s.openSessionInSplit)
  const parent = useDetachParent(session)
  const kids = useStore((s) => childrenOf(s.sessions, session.id).length)
  const inWorktree = useStore((s) => inListedWorktree(s, session))
  const t = useT()

  return (
    <RailMenu pos={pos} onClose={onClose} className="ctx-menu">
      <button
        onClick={() => {
          onClose()
          log('rail-menu', { action: pinned ? 'unpin' : 'pin', sessionId: session.id })
          togglePinSession(session.id)
        }}
      >
        <PinGlyph filled={pinned} />
        {pinned ? 'Unpin chat' : 'Pin chat'}
      </button>
      <button
        onClick={() => {
          onClose()
          log('rail-menu', { action: 'openSplit', sessionId: session.id })
          openSessionInSplit(session.id)
        }}
      >
        <SplitGlyph />
        Open Side by Side
      </button>
      <div className="rail-div" />
      <button onClick={() => { onClose(); onRename() }}>
        <RenameGlyph />
        {t('common.rename')}
      </button>
      <button
        onClick={() => {
          onClose()
          log('rail-menu', { action: 'schedulePrompt', sessionId: session.id })
          openScheduleForm({ target: { kind: 'session', sessionId: session.id }, projectId: session.projectId })
        }}
      >
        <ScheduleGlyph />
        {t('chrome.session.schedulePrompt')}
      </button>
      {}
      {session.parentId && (
        <button onClick={() => { onClose(); log('rail-menu', { action: 'detach', sessionId: session.id }); openSheet({ kind: 'detach', at: pos, parentTitle: parent.title }) }}>
          <NestUp /> {parent.title ? t('chrome.session.detachFrom', { parent: parent.title }) : t('chrome.session.detachParent')}
        </button>
      )}
      {!session.parentId && !inWorktree && <GroupBand session={session} onClose={onClose} />}
      <IdleCompactSetting session={session} onClose={onClose} />
      <div className="rail-div" />
      <button
        onClick={() => {
          onClose()
          if (kids > 0) return openSheet({ kind: 'archive' })
          log('rail-menu', { action: 'archive', sessionId: session.id })
          void archiveSession(session.id)
        }}
      >
        <ArchiveGlyph />
        {t('chrome.sheet.archive')}
      </button>
      <button className="danger" onClick={() => { onClose(); openSheet({ kind: 'delete' }) }}>
        <DeleteGlyph />
        {t('common.delete')}
      </button>
    </RailMenu>
  )
}

export function SessionMenu({ session, pos, onClose, onRename }: MenuProps & { pos: MenuPos | null }) {
  const [sheet, setSheet] = useState<RowSheetKind | null>(null)
  return (
    <>
      {pos && <MenuItems session={session} pos={pos} onClose={onClose} onRename={onRename} openSheet={setSheet} />}
      {sheet && <RowSheet sheet={sheet} session={session} onClose={() => setSheet(null)} />}
    </>
  )
}
