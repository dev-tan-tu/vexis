// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { WorkspaceSlice } from './slices/workspace'
import type { SessionsSlice } from './slices/sessions'
import type { TurnSlice } from './slices/turn'
import type { TasksSlice } from './slices/tasks'
import type { ReviewSlice } from './slices/review'
import type { ChangesPlaceSlice } from './slices/changes-place'
import type { FilesPlaceSlice } from './slices/files-place'
import type { ReviewVcsSlice } from './slices/review-vcs'
import type { MessagingSlice } from './slices/messaging'
import type { QueueSlice } from './slices/queue'
import type { ComposerSlice } from './slices/composer'
import type { AsidesSlice } from './slices/asides'
import type { AsidePlacementSlice } from './slices/aside-placement'
import type { AsideSimpleSlice } from './slices/aside-simple'
import type { SmartRunSlice } from './slices/smartrun'
import type { SmartRunAgentSlice } from './slices/smartrun-agent'
import type { TerminalSlice } from './slices/terminal'
import type { TermLayoutSlice } from './slices/term-layout'
import type { ShellSlice } from './slices/shell'
import type { RailSlice } from './slices/rail'
import type { ProjectFocusSlice } from './slices/project-focus'
import type { RowSelectSlice } from './slices/row-select'
import type { GlanceSlice } from './slices/glance'
import type { NavHistorySlice } from './slices/nav-history'
import type { TasksSurfaceSlice } from './slices/tasks-surface'
import type { SearchSlice } from './slices/search'
import type { SettingsSlice } from './slices/settings'
import type { ThreadDisplaySlice } from './slices/thread-display'
import type { InsightsSlice } from './slices/insights'
import type { WorktreeSlice } from './slices/worktree'
import type { RemoteSyncSlice } from './slices/remote-sync'
import type { AccountSlice } from './slices/account'
import type { SignInSlice } from './slices/sign-in'
import type { NearLimitSlice } from './slices/near-limit'
import type { TurnNoticesSlice } from './slices/turn-notices'
import type { FilesSlice } from './slices/files'
import type { MediaSlice } from './slices/media'
import type { TimeMachineSlice } from './slices/time-machine'
import type { GitHistorySlice } from './slices/git-history'
import type { CodeReviewWalkSlice } from './slices/code-review-walk'
import type { EngineAuthSlice } from './slices/engine-auth'
import type { EngineLimitsSlice } from './slices/engine-limits'
import type { UpdateSlice } from './slices/updates'
import type { UsageAnalyticsSlice } from './slices/usage-analytics'
import type { McpRosterSlice } from './slices/mcp-roster'
import type { PluginsSlice } from './slices/plugins'
import type { DenialApproveSlice } from './slices/denial-approve'
import type { ElicitationSlice } from './slices/elicitation'
import type { NestingSlice } from './slices/nesting'
import type { BrowserSlice } from './slices/browser'
import type { ComputerUseSlice } from './slices/computer-use'
import type { BrowserOwn } from '../components/browser/state/kit'
import type { DetailsSlice } from './slices/details'
import type { SchedulesSlice } from './slices/schedules'
import type { PlacementsSlice } from './slices/placements'
import type { ToolWindowsSlice } from './slices/tool-windows'
import type { ThreadSnapSlice } from './slices/thread-snap'
import type { OrchestrationSlice } from './slices/orchestration'

export type { ThreadItem, ThreadNotice, CompactMeta } from './thread-types'
export type { WfLogLine, WorkflowPlan, SessionTask, TurnChangesScope } from './task-types'
export type {
  PanelFacet,
  GlanceTarget,
  GlancePic,
  FilesFile,
  ReviewOpenIntent,
  SettingsTab,
  SettingsScope
} from './surface-types'
export type {
  QueuedPrompt,
  ComposerDoc,
  DocSeg,
  TerminalTag,
  ComposerBlock,
  MediaPayload,
  HeldFile,
  SkillInfo
} from './composer-types'
export type { AsideEntry, Aside, AsideQuote, AsidePage, AsideState, AsideReveal } from './aside-types'
export type { SessionUsage, Forecast } from './usage-types'

export type View = 'firstrun' | 'new' | 'history' | 'session' | 'dashboard' | 'usage' | 'files' | 'schedules' | 'inbox' | 'remote' | 'plugins' | 'plugin-app'

export const MAGNIFY_SIZES = [18, 21, 24, 28]

export interface State
  extends WorkspaceSlice,
    SessionsSlice,
    TurnSlice,
    TasksSlice,
    ReviewSlice,
    ChangesPlaceSlice,
    FilesPlaceSlice,
    ReviewVcsSlice,
    MessagingSlice,
    QueueSlice,
    ComposerSlice,
    AsidesSlice,
    AsidePlacementSlice,
    AsideSimpleSlice,
    SmartRunSlice,
    SmartRunAgentSlice,
    TerminalSlice,
    TermLayoutSlice,
    ShellSlice,
    RailSlice,
    ProjectFocusSlice,
    RowSelectSlice,
    GlanceSlice,
    NavHistorySlice,
    TasksSurfaceSlice,
    SearchSlice,
    SettingsSlice,
    ThreadDisplaySlice,
    InsightsSlice,
    WorktreeSlice,
    RemoteSyncSlice,
    AccountSlice,
    SignInSlice,
    NearLimitSlice,
    TurnNoticesSlice,
    FilesSlice,
    MediaSlice,
    TimeMachineSlice,
    GitHistorySlice,
    CodeReviewWalkSlice,
    EngineAuthSlice,
    EngineLimitsSlice,
    UpdateSlice,
    UsageAnalyticsSlice,
    McpRosterSlice,
    PluginsSlice,
    DenialApproveSlice,
    ElicitationSlice,
    NestingSlice,
    BrowserSlice,
    ComputerUseSlice,
    BrowserOwn,
    DetailsSlice,
    SchedulesSlice,
    PlacementsSlice,
    ToolWindowsSlice,
    ThreadSnapSlice,
    OrchestrationSlice {
  init(): Promise<void>
  handleEvent(e: AgentEvent): void
  handleEvents(events: AgentEvent[]): void
}
