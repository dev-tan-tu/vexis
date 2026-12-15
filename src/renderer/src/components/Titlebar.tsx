// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { offersRemote } from '@shared/engines'
import type { Session } from '@shared/protocol'
import { useStore, isDockShownView, type View } from '../store'
import { runFailed } from '../rail'
import { PanelIcon, SidebarIcon } from './icons'
import { AppMenuButton } from './titlebar/AppMenuButton'
import { AttentionRoster } from './titlebar/AttentionRoster'
import { NavPair } from './titlebar/NavPair'
import { ContextMeter } from './titlebar/ContextMeter'
import { ParentCrumb } from './titlebar/ParentCrumb'
import { ScheduledCrumb } from './titlebar/ScheduledCrumb'
import { RemoteControl } from './titlebar/RemoteControl'
import { CompanionRemoteButton } from './titlebar/CompanionRemoteButton'
import { SplitChatButton } from './titlebar/SplitChatButton'
import { RepeatChip, RunChip } from './titlebar/ScheduleChip'
import { UpdateLink } from './titlebar/UpdateLink'
import { SessionTitle } from './titlebar/SessionTitle'
import { TitlebarMessages } from './titlebar/TitlebarMessages'
import { WorkspaceSwitch } from './titlebar/WorkspaceSwitch'
import { keyTip } from './lib/chords'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../i18n'
import { TEST_IDS } from '../testids'

const offersPhone = (view: View, session: Session | undefined): boolean =>
  view === 'session' && !!session && offersRemote(session)

const onWindows = (): boolean => window.api.platform === 'win32'

const VIEW_NAME: Partial<Record<View, MessageKey>> = {
  new: 'chrome.palette.newSession',
  history: 'chrome.titlebar.history',
  schedules: 'chrome.palette.scheduled'
}

function TitleText({ view }: { view: View }) {
  const name = VIEW_NAME[view]
  const t = useT()
  return name ? <>Vexis <span className="repo">— {t(name)}</span></> : <>Vexis</>
}

function PlaceTitle({ view, session }: { view: View; session: Session | undefined }) {
  const onTaskPage = useStore((s) => s.view === 'schedules' && s.schedules.some((t) => t.id === s.scheduleTaskId))
  if (view === 'session' && session) return <SessionTitle session={session} />
  if (onTaskPage) return <ScheduledCrumb />
  return (
    <span className="tb-title-text">
      <TitleText view={view} />
    </span>
  )
}

export function Titlebar() {
  const view = useStore((s) => s.view)
  const toggleSideHidden = useStore((s) => s.toggleSideHidden)
  const railAuto = useStore((s) => s.railAuto)
  const sideShown = useStore((s) => !s.sideHidden)
  const sideAttn = useStore((s) => s.sideHidden && runFailed(s))
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const openCommandPalette = useStore((s) => s.openCommandPalette)
  const t = useT()

  const session = useStore((s) => s.sessions.find((x) => x.id === s.activeId))

  const showSidebarToggle = view !== 'firstrun'
  const showTools = view === 'session'
  const sideTip = t(sideShown ? 'chrome.titlebar.hideSide' : 'chrome.titlebar.showSide')

  return (
    <div className={`titlebar drag${onWindows() ? ' win' : ''}`} data-testid={TEST_IDS.titlebar}>
      <div className="tb-left">
        {onWindows() && <AppMenuButton />}
        {showSidebarToggle && (
          <button className="tb-btn" aria-label={t('chrome.palette.toggleSidebar')} data-tip={t('chrome.palette.toggleSidebar')} {...keyTip('sidebar')} onClick={toggleSidebar}>
            <SidebarIcon />
          </button>
        )}
        {}
        {showSidebarToggle && (
          <>
            <WorkspaceSwitch />
            <NavPair />
          </>
        )}
      </div>
      <div className="tb-title">
        {offersPhone(view, session) && <RemoteControl />}
        <ParentCrumb />
        <RunChip />
        <PlaceTitle view={view} session={session} />
        <RepeatChip />
      </div>
      <div className="tb-right no-drag">
        <UpdateLink />
        {showTools && <ContextMeter />}
        {view !== 'firstrun' && <AttentionRoster />}
        <TitlebarMessages />
        {view !== 'firstrun' && <SplitChatButton />}
        {view !== 'firstrun' && <CompanionRemoteButton />}
        {view !== 'firstrun' && (
          <button
            className="tb-btn cmd-btn"
            aria-label={t('chrome.palette.commands')}
            data-tip={t('chrome.palette.commands')}
            {...keyTip('palette')}
            onClick={() => openCommandPalette()}
          >
            {t('chrome.palette.commands')}
          </button>
        )}
        {isDockShownView(view) && !railAuto && (
          <button
            className={`tb-btn tb-side${sideAttn ? ' attn' : ''}`}
            data-tip={sideTip}
            {...keyTip('sidePanel')}
            aria-label={sideTip}
            aria-expanded={sideShown}
            onClick={toggleSideHidden}
          >
            <PanelIcon />
          </button>
        )}
      </div>
    </div>
  )
}
