// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lazy, Suspense, useEffect } from 'react'
import { useStore, isDockShownView } from './store'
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
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const touchSessionVisit = useStore((s) => s.touchSessionVisit)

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

        <div className="main">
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
          </Suspense>
          {view === 'session' && activeId && (
            <ErrorBoundary key={activeId}>
              <Thread sessionId={activeId} />
            </ErrorBoundary>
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
