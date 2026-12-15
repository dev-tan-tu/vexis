// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense, useEffect, useState } from 'react'
import { sessionEngine } from '@shared/engines'
import { useStore, isDockShownView } from './store'
import { hasSessionDrag, readDraggedSessionId } from './components/sidebar/reorder'
import { Titlebar } from './components/Titlebar'
import { Sidebar } from './components/Sidebar'
import { FirstRun } from './components/FirstRun'
import { NewSession } from './components/NewSession'
import { History } from './components/History'
import { Thread } from './components/thread'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RightDock } from './components/RightDock'
import { BrowserHost } from './components/browser/BrowserHost'
import { AgentDrillIn } from './components/agents/AgentDrillIn'
import { FocusedConversation } from './components/FocusedConversation'
import { MagnifySheet } from './components/thread/prose/MagnifySheet'
import { AsidesView } from './components/AsidesView'
import { SelectionToolbar } from './components/SelectionToolbar'
import { CommandPalette } from './components/CommandPalette'
import { Glance } from './components/Glance'
import { ExitSheet } from './components/ExitSheet'
import { UpdateSheet } from './components/titlebar/UpdateSheet'
import { SignInSheet } from './components/signin/SignInSheet'
import { NearLimitSheet } from './components/near-limit/NearLimitSheet'
import { useGlobalShortcuts } from './keymap'
import { useFocusAfterSwitch } from './session-nav'
import { useNavRecorder } from './place-nav'
import { useDockGeometry } from './dockGeometry'
import { startCrestRetimer } from './components/lib/crestRetime'
import { HouseTooltip } from './components/lib/overlay/HouseTooltip'
import { TurnNotices } from './components/titlebar/TurnNotices'
import { trace } from './components/lib/trace'
import { Facts } from './components/lib/FactDot'

const InsightsView = lazy(() => import('./components/insights/InsightsView').then((m) => ({ default: m.InsightsView })))
const UsageDetail = lazy(() => import('./components/UsageDetail').then((m) => ({ default: m.UsageDetail })))
const SchedulesView = lazy(() => import('./components/schedules/SchedulesView').then((m) => ({ default: m.SchedulesView })))
const FilesView = lazy(() => import('./components/FilesView').then((m) => ({ default: m.FilesView })))
const ActionInbox = lazy(() => import('./components/ActionInbox').then((m) => ({ default: m.ActionInbox })))
const RemoteHub = lazy(() => import('./components/RemoteHub').then((m) => ({ default: m.RemoteHub })))
const PluginsHub = lazy(() => import('./components/PluginsHub').then((m) => ({ default: m.PluginsHub })))
const PluginAppPanel = lazy(() => import('./components/PluginAppPanel').then((m) => ({ default: m.PluginAppPanel })))
const Settings = lazy(() => import('./components/Settings').then((m) => ({ default: m.Settings })))
const McpModal = lazy(() => import('./components/McpModal').then((m) => ({ default: m.McpModal })))
const PluginsModal = lazy(() => import('./components/plugins/PluginsModal').then((m) => ({ default: m.PluginsModal })))
const ScheduleForm = lazy(() => import('./components/schedules/ScheduleForm').then((m) => ({ default: m.ScheduleForm })))
const NewWorktreeForm = lazy(() => import('./components/worktree/NewWorktreeForm').then((m) => ({ default: m.NewWorktreeForm })))
const SignOutSheet = lazy(() => import('./components/signin/SignOutSheet').then((m) => ({ default: m.SignOutSheet })))
const CodexSignInSheet = lazy(() => import('./components/signin/CodexSignInSheet').then((m) => ({ default: m.CodexSignInSheet })))
const AntigravitySetUpSheet = lazy(() =>
  import('./components/signin/AntigravityGoogleSetUp').then((m) => ({ default: m.AntigravitySetUpSheet }))
)

const log = trace('app')
const nav = trace('nav')

export default function App() {
  const init = useStore((s) => s.init)
  const view = useStore((s) => s.view)
  const browserAway = useStore((s) => s.toolWindows.find((w) => w.tool === 'browser')?.scope.sessionId)
  const activeId = useStore((s) => s.activeId)
  const sessions = useStore((s) => s.sessions)
  const splitSessionIds = useStore((s) => s.splitSessionIds)
  const activePluginAppId = useStore((s) => s.activePluginAppId)
  const openSessionInSplit = useStore((s) => s.openSessionInSplit)
  const reorderSplitPanes = useStore((s) => s.reorderSplitPanes)
  const closeSplitSession = useStore((s) => s.closeSplitSession)
  const focusSplitPane = useStore((s) => s.focusSplitPane)
  const focusSplitSolo = useStore((s) => s.focusSplitSolo)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const touchSessionVisit = useStore((s) => s.touchSessionVisit)
  const [dropSide, setDropSide] = useState<'left' | 'right' | null>(null)
  const [dragPaneId, setDragPaneId] = useState<string | null>(null)

  const splitPaneIds = splitSessionIds.filter((id) => sessions.some((s) => s.id === id))
  const isSplitActive = splitPaneIds.length > 1

  useEffect(() => {
    if (activeId) touchSessionVisit(activeId)
  }, [activeId, touchSessionVisit])

  useEffect(() => {
    log('init')
    init()
    startCrestRetimer()
  }, [init])

  useEffect(() => {
    nav('view', { view })
  }, [view])

  useGlobalShortcuts()
  useFocusAfterSwitch()
  useNavRecorder()

  const sidebarShown = view !== 'firstrun' && sidebarOpen
  const dockShown = isDockShownView(view)
  const dock = useDockGeometry(dockShown)
  const cols = [sidebarShown ? 'var(--sidebar-w)' : null, '1fr', dock.gridTrack]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={`window${dock.classes}`}
      style={
        {
          '--dock-panel-w': dock.panelW,
          '--dock-w': dock.dockW ?? '0px',
          '--dock-track': dock.dockTrack ?? '0px',
          '--main-left': sidebarShown ? 'var(--sidebar-w)' : '0px'
        } as React.CSSProperties
      }
    >
      <Titlebar />
      <div
        className={`body${dockShown ? ' dock-static' : ''}`}
        style={{ gridTemplateColumns: cols } as React.CSSProperties}
      >
        {sidebarShown && <Sidebar />}

        <div
          className="main"
          style={{ position: 'relative' }}
          onDragOver={(e) => {
            if (!hasSessionDrag(e)) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            const rect = e.currentTarget.getBoundingClientRect()
            setDropSide(e.clientX - rect.left < rect.width / 2 ? 'left' : 'right')
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null)
          }}
          onDrop={(e) => {
            if (!hasSessionDrag(e)) return
            e.preventDefault()
            const sid = readDraggedSessionId(e)
            const side = dropSide ?? 'right'
            setDropSide(null)
            if (sid) openSessionInSplit(sid, side)
          }}
        >
          {dropSide && (
            <div
              style={{
                position: 'absolute',
                top: 8,
                bottom: 8,
                left: dropSide === 'left' ? 8 : '50%',
                right: dropSide === 'right' ? 8 : '50%',
                zIndex: 40,
                pointerEvents: 'none',
                borderRadius: 12,
                border: '2px dashed rgba(96, 165, 250, 0.85)',
                background: 'rgba(59, 130, 246, 0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#dbeafe',
                fontSize: 13,
                fontWeight: 500
              }}
            >
              {dropSide === 'left' ? 'Thả để mở bên trái' : 'Thả để mở bên phải'}
            </div>
          )}
          {view === 'firstrun' && <FirstRun />}
          {view === 'new' && <NewSession />}
          {view === 'history' && <History />}
          <Suspense fallback={null}>
            {view === 'dashboard' && <InsightsView />}
            {view === 'usage' && <UsageDetail />}
            {view === 'schedules' && <SchedulesView />}
            {view === 'files' && <FilesView />}
            {view === 'inbox' && <ActionInbox />}
            {view === 'remote' && <RemoteHub />}
            {view === 'plugins' && <PluginsHub />}
            {view === 'plugin-app' && activePluginAppId && <PluginAppPanel pluginId={activePluginAppId} />}
          </Suspense>
          {view === 'session' && activeId && !isSplitActive && (
            <ErrorBoundary key={activeId}>
              <Thread sessionId={activeId} />
            </ErrorBoundary>
          )}
          {view === 'session' && isSplitActive && (
            <div
              className="split-chat-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${splitPaneIds.length}, minmax(0, 1fr))`,
                height: '100%',
                minHeight: 0,
                width: '100%',
                overflow: 'hidden'
              }}
            >
              {splitPaneIds.map((sid, idx) => {
                const sess = sessions.find((s) => s.id === sid)
                const eng = sess ? sessionEngine(sess) : 'claude'
                const focused = sid === activeId
                return (
                  <div
                    key={sid}
                    onMouseDownCapture={() => {
                      if (!focused) focusSplitPane(sid)
                    }}
                    onFocusCapture={() => {
                      if (!focused) focusSplitPane(sid)
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      minWidth: 0,
                      minHeight: 0,
                      height: '100%',
                      borderLeft: idx > 0 ? '1px solid var(--border, rgba(255,255,255,0.08))' : undefined,
                      borderTop: focused ? '2px solid var(--accent, #3b82f6)' : '2px solid transparent',
                      position: 'relative',
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      draggable
                      onDragStart={(e) => {
                        setDragPaneId(sid)
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', sid)
                      }}
                      onDragOver={(e) => {
                        if (dragPaneId && dragPaneId !== sid) e.preventDefault()
                      }}
                      onDrop={(e) => {
                        if (dragPaneId && dragPaneId !== sid) {
                          e.preventDefault()
                          e.stopPropagation()
                          reorderSplitPanes(dragPaneId, sid)
                        }
                        setDragPaneId(null)
                      }}
                      onDragEnd={() => setDragPaneId(null)}
                      title="Kéo để đổi vị trí khung chat"
                      style={{
                        height: 32,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '0 10px',
                        background: 'var(--panel, #121216)',
                        borderBottom: '1px solid var(--border, rgba(255,255,255,0.08))',
                        fontSize: 12,
                        cursor: 'grab'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            textTransform: 'uppercase',
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'rgba(255,255,255,0.06)',
                            color: 'var(--text-2-base, #a1a1aa)',
                            flexShrink: 0
                          }}
                        >
                          {eng}
                        </span>
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            color: 'var(--text, #e4e4e7)'
                          }}
                        >
                          {sess?.title || sid}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          title="Mở toàn màn hình chat này"
                          onClick={() => focusSplitSolo(sid)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-2-base, #9a9aa4)',
                            cursor: 'pointer',
                            padding: '2px 5px',
                            borderRadius: 5,
                            fontSize: 11
                          }}
                        >
                          ⤢
                        </button>
                        <button
                          type="button"
                          title="Đóng khung chat này"
                          onClick={() => closeSplitSession(sid)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-2-base, #9a9aa4)',
                            cursor: 'pointer',
                            padding: '2px 5px',
                            borderRadius: 5,
                            fontSize: 13,
                            lineHeight: 1
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                      <ErrorBoundary key={sid}>
                        <Thread sessionId={sid} />
                      </ErrorBoundary>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {view === 'session' && <AgentDrillIn />}
          {view === 'session' && <FocusedConversation />}
          {view === 'session' && <MagnifySheet />}
          {view === 'session' && <SelectionToolbar />}
        </div>

        {dockShown && <RightDock />}
        {}
        {view === 'session' && <AsidesView />}
      </div>
      <BrowserHost away={browserAway} />
      <Suspense fallback={null}>
        <Settings />
        <McpModal />
        <PluginsModal />
      </Suspense>
      <CommandPalette />
      <Glance />
      {}
      <Suspense fallback={null}>
        <ScheduleForm />
        <NewWorktreeForm />
      </Suspense>
      <NearLimitSheet />
      <TurnNotices />
      <SignInSheet />
      <Suspense fallback={null}>
        <CodexSignInSheet />
        <AntigravitySetUpSheet />
        <SignOutSheet />
      </Suspense>
      <UpdateSheet />
      <ExitSheet />
      <HintToast />
      <HouseTooltip />
    </div>
  )
}

function HintToast() {
  const hint = useStore((s) => s.hint)
  return (
    <div className={hint ? 'app-hint' : 'vh'} role="status">
      {hint && <Facts text={hint} />}
    </div>
  )
}
