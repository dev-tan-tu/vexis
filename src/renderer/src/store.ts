// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { create } from 'zustand'
import type { State, View } from './store/types'
import { applyTheme, resolveTheme, applyDensity } from './store/helpers'
import { createHandleEvent, createHandleEvents } from './store/events'
import { applyDocZoom, applyFontSizes } from './fontScale'
import { applyMutedContrast } from './mutedContrast'
import { seedSendTrust } from './store/slices/messaging'
import { createWorkspaceSlice } from './store/slices/workspace'
import { createSessionsSlice } from './store/slices/sessions'
import { createTurnSlice } from './store/slices/turn'
import { createTasksSlice } from './store/slices/tasks'
import { createReviewSlice } from './store/slices/review'
import { createChangesPlaceSlice } from './store/slices/changes-place'
import { createFilesPlaceSlice } from './store/slices/files-place'
import { createReviewVcsSlice } from './store/slices/review-vcs'
import { createMessagingSlice } from './store/slices/messaging'
import { createQueueSlice } from './store/slices/queue'
import { createComposerSlice } from './store/slices/composer'
import { createAsidesSlice } from './store/slices/asides'
import { createAsidePlacementSlice } from './store/slices/aside-placement'
import { createAsideSimpleSlice } from './store/slices/aside-simple'
import { createSmartRunSlice } from './store/slices/smartrun'
import { createSmartRunAgentSlice } from './store/slices/smartrun-agent'
import { createTerminalSlice } from './store/slices/terminal'
import { createTermLayoutSlice } from './store/slices/term-layout'
import { createShellSlice } from './store/slices/shell'
import { createRailSlice } from './store/slices/rail'
import { createProjectFocusSlice } from './store/slices/project-focus'
import { createRowSelectSlice } from './store/slices/row-select'
import { createGlanceSlice } from './store/slices/glance'
import { createNavHistorySlice } from './store/slices/nav-history'
import { createTasksSurfaceSlice } from './store/slices/tasks-surface'
import { createSearchSlice } from './store/slices/search'
import { createSettingsSlice } from './store/slices/settings'
import { createThreadDisplaySlice } from './store/slices/thread-display'
import { settingsState } from './store/settings-state'
import { createInsightsSlice } from './store/slices/insights'
import { createWorktreeSlice } from './store/slices/worktree'
import { createRemoteSyncSlice } from './store/slices/remote-sync'
import { createAccountSlice } from './store/slices/account'
import { createSignInSlice, watchSignIn } from './store/slices/sign-in'
import { createNearLimitSlice } from './store/slices/near-limit'
import { createTurnNoticesSlice } from './store/slices/turn-notices'
import { createFilesSlice } from './store/slices/files'
import { createMediaSlice } from './store/slices/media'
import { createTimeMachineSlice } from './store/slices/time-machine'
import { createGitHistorySlice } from './store/slices/git-history'
import { createCodeReviewWalkSlice } from './store/slices/code-review-walk'
import { createEngineAuthSlice } from './store/slices/engine-auth'
import { createEngineLimitsSlice } from './store/slices/engine-limits'
import { createUpdateSlice } from './store/slices/updates'
import { createUsageAnalyticsSlice } from './store/slices/usage-analytics'
import { createMcpRosterSlice } from './store/slices/mcp-roster'
import { createPluginsSlice } from './store/slices/plugins'
import { createDenialApproveSlice } from './store/slices/denial-approve'
import { createElicitationSlice } from './store/slices/elicitation'
import { createNestingSlice } from './store/slices/nesting'
import { createBrowserSlice } from './store/slices/browser'
import { createComputerUseSlice } from './store/slices/computer-use'
import { createBrowserPagesSlice } from './components/browser/state/pages'
import { createBrowserMenuSlice } from './components/browser/state/menu'
import { createBrowserAnnotateSlice } from './components/browser/state/annotate'
import { bindBrowserStore } from './components/browser/state/bound'
import { overlayAbove } from './store/surface-ladder'
import { createDetailsSlice } from './store/slices/details'
import { createSchedulesSlice } from './store/slices/schedules'
import { createPlacementsSlice } from './store/slices/placements'
import { createToolWindowsSlice } from './store/slices/tool-windows'
import { createThreadSnapSlice } from './store/slices/thread-snap'
import { createOrchestrationSlice } from './store/slices/orchestration'
import { carryFoldDefault } from './store/fold-carry'
import { seedStatuses } from './store/session-status'
import { intakeEvents } from './store/event-intake'

export type {
  View,
  SessionUsage,
  ThreadItem,
  ThreadNotice,
  CompactMeta,
  SessionTask,
  WorkflowPlan,
  WfLogLine,
  GlancePic
} from './store/types'
export {
  absoluteTime,
  browserOnScreen,
  browserPageDocked,
  browserShownId,
  cacheHitPct,
  formatTokens,
  filesFileDocked,
  filesFullShown,
  groupsForProject,
  isDockShownView,
  panelOpen,
  projectsForWorkspace,
  relAgo,
  relShort,
  relTime,
  reviewDockShown,
  railAway,
  railFloatHeld,
  sessionBands,
  inListedWorktree,
  freeBandName,
  bandNameTaken,
  topLevel,
  sessionsForProject,
  sortSessions,
  tasksDetailId,
  termDockShown,
  workflowDrillId
} from './store/helpers'
export type { Band } from './store/helpers'
export { unsendPhase } from './store/slices/turn-unsend'

const api = window.api

let unsubscribeEvents: (() => void) | null = null
let unsubscribeOpened: (() => void) | null = null
let mediaCleanup: (() => void) | null = null

export const useStore = create<State>((set, get, store) => ({
  ...createWorkspaceSlice(set, get, store),
  ...createSessionsSlice(set, get, store),
  ...createTurnSlice(set, get, store),
  ...createTasksSlice(set, get, store),
  ...createReviewSlice(set, get, store),
  ...createChangesPlaceSlice(set, get, store),
  ...createFilesPlaceSlice(set, get, store),
  ...createReviewVcsSlice(set, get, store),
  ...createMessagingSlice(set, get, store),
  ...createQueueSlice(set, get, store),
  ...createComposerSlice(set, get, store),
  ...createAsidesSlice(set, get, store),
  ...createAsidePlacementSlice(set, get, store),
  ...createAsideSimpleSlice(set, get, store),
  ...createSmartRunSlice(set, get, store),
  ...createSmartRunAgentSlice(set, get, store),
  ...createTerminalSlice(set, get, store),
  ...createTermLayoutSlice(set, get, store),
  ...createShellSlice(set, get, store),
  ...createRailSlice(set, get, store),
  ...createProjectFocusSlice(set, get, store),
  ...createRowSelectSlice(set, get, store),
  ...createGlanceSlice(set, get, store),
  ...createNavHistorySlice(set, get, store),
  ...createTasksSurfaceSlice(set, get, store),
  ...createSearchSlice(set, get, store),
  ...createSettingsSlice(set, get, store),
  ...createThreadDisplaySlice(set, get, store),
  ...createInsightsSlice(set, get, store),
  ...createWorktreeSlice(set, get, store),
  ...createRemoteSyncSlice(set, get, store),
  ...createAccountSlice(set, get, store),
  ...createSignInSlice(set, get, store),
  ...createNearLimitSlice(set, get, store),
  ...createTurnNoticesSlice(set, get, store),
  ...createFilesSlice(set, get, store),
  ...createMediaSlice(set, get, store),
  ...createTimeMachineSlice(set, get, store),
  ...createGitHistorySlice(set, get, store),
  ...createCodeReviewWalkSlice(set, get, store),
  ...createEngineAuthSlice(set, get, store),
  ...createEngineLimitsSlice(set, get, store),
  ...createUpdateSlice(set, get, store),
  ...createUsageAnalyticsSlice(set, get, store),
  ...createMcpRosterSlice(set, get, store),
  ...createPluginsSlice(set, get, store),
  ...createDenialApproveSlice(set, get, store),
  ...createElicitationSlice(set, get, store),
  ...createNestingSlice(set, get, store),
  ...createBrowserSlice(set, get, store),
  ...createComputerUseSlice(set, get, store),
  ...createBrowserPagesSlice(set, get),
  ...createBrowserMenuSlice(set, get),
  ...createBrowserAnnotateSlice(set, get),
  ...createDetailsSlice(set, get, store),
  ...createSchedulesSlice(set, get, store),
  ...createPlacementsSlice(set, get, store),
  ...createToolWindowsSlice(set, get, store),
  ...createThreadSnapSlice(set, get, store),
  ...createOrchestrationSlice(set, get, store),

  async init() {
    const [projects, projectLinks, sessions, groups, workspaces, workspaceTabs, account, settings] =
      await Promise.all([
        api.listProjects(),
        api.listProjectLinks(),
        api.listSessions(),
        api.listGroups(),
        api.listWorkspaces(),
        api.getWorkspaceTabs(),
        api.getAccount(),
        api.getSettings()
      ])
    const theme = resolveTheme(settings.themePref)
    applyTheme(theme)
    applyDensity(settings.density)
    applyDocZoom(settings.appFontScale)
    applyFontSizes(settings)
    applyMutedContrast(settings.mutedTextContrast)

    const lastActive = [...sessions]
      .filter((s) => !s.archived)
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0]
    const landing: View = projects.length === 0 ? 'firstrun' : lastActive ? 'session' : 'new'

    const resumedProject = lastActive
      ? projects.find((p) => p.id === lastActive.projectId)
      : undefined
    const activeWorkspaceId = resumedProject?.workspaceId ?? workspaceTabs.activeId

    set({
      projects,
      projectLinks,
      sessions,
      sendTrust: seedSendTrust({}, sessions),
      groups,
      workspaces,
      activeWorkspaceId,
      account,
      ...seedStatuses(sessions),
      theme,
      ...settingsState(settings),
      view: landing === 'session' ? 'new' : landing,
      selectedProjectId: lastActive?.projectId ?? projects[0]?.id ?? null,
      navPlaces: landing === 'new' ? [{ view: 'new' }] : [],
      navAt: landing === 'new' ? 0 : -1
    })
    if (landing === 'session' && lastActive) get().openSession(lastActive.id)
    const carried = carryFoldDefault(localStorage)
    if (carried && carried !== settings.workedSections) get().setWorkedSections(carried)
    void get().loadWorktrees()
    void get().loadNearLimit().catch(() => {})
    void get().loadSchedules()
    void get().loadUpdateState()
    void get().loadAnalytics()
    void get().loadActionInbox()
    void get().loadSandboxAvailability()
    setInterval(() => {
      get().hibernateIdleSessions()
    }, 60_000)

    mediaCleanup?.()
    watchSignIn(get)
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onMediaChange = (): void => {
      if (get().themePref === 'system') {
        const t = resolveTheme('system')
        applyTheme(t)
        set({ theme: t })
      }
    }
    media.addEventListener('change', onMediaChange)
    mediaCleanup = () => media.removeEventListener('change', onMediaChange)

    unsubscribeEvents?.()
    unsubscribeEvents = intakeEvents(api.onEvent, store)
    unsubscribeOpened?.()
    unsubscribeOpened = api.onPtyData((m) => {
      if (m.kind === 'opened') get().addTerminal(m.info)
      if (m.kind === 'reveal') get().revealAgentTerminal(m.sessionId, m.terminalId)
    })
    api.rendererReady()
    void get().hydrateBrowser().catch(() => {})
    void get().hydrateToolWindows().catch(() => {})
    api.listRunning().then((ids) => get().applyPresence(ids))
    api
      .getSupportedModels()
      .then((m) => get().setSupportedModels(m))
      .catch(() => {})
    api
      .listProviders()
      .then((p) => set({ providers: p }))
      .catch(() => {})
    api
      .listArchivedSessions()
      .then((a) => set({ archivedSessions: a }))
      .catch(() => {})
  },

  handleEvent: createHandleEvent(set, get),
  handleEvents: createHandleEvents(set, get)
}))

bindBrowserStore(useStore, {
  overlayAbove: () => overlayAbove(useStore.getState()),
  stop: () => {
    const sid = useStore.getState().activeId
    if (sid) void useStore.getState().interrupt(sid)
  },
  projectSettings: (projectId) => {
    useStore.getState().selectProject(projectId)
    useStore.getState().openSettings('browserproj')
  },
  openPath: (path) => void api.openInBrowser(path).catch(() => {}),
  shotToMessage: (pageId) => void useStore.getState().snapshotBrowserPage(pageId)
})
