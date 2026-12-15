// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo } from 'react'
import { useStore, projectsForWorkspace } from '../store'
import { Plus, Search, BarChart } from './icons'
import { AccountFoot } from './sidebar/AccountFoot'
import { SelectionLayer } from './sidebar/SelectionBar'
import { EngineUsageBox } from './sidebar/EngineUsageBox'
import { ProjectRow } from './sidebar/ProjectRow'
import { PinnedSection } from './sidebar/PinnedSection'
import { focusedProject } from '../store/slices/project-focus'
import { ScheduledNavRow } from './sidebar/ScheduledNavRow'
import { ListLabel, useSideFind } from './sidebar/SideFind'
import { startResize } from './sidebar/resize'
import { useAltPeek } from './sidebar/useAltPeek'
import { useSessionTree } from './sidebar/tree-nav'
import { trace } from './lib/trace'
import { chordAria, chordLabel } from './lib/chords'
import { useT } from '../i18n'
import { TEST_IDS } from '../testids'

const log = trace('sidebar')

export function Sidebar() {
  const allProjects = useStore((s) => s.projects)
  const allSessions = useStore((s) => s.sessions)
  const activeWorkspaceId = useStore((s) => s.activeWorkspaceId)
  const selectedProjectId = useStore((s) => s.selectedProjectId)
  const view = useStore((s) => s.view)
  const addProject = useStore((s) => s.addProject)
  const selectProject = useStore((s) => s.selectProject)
  const openNew = useStore((s) => s.openNew)
  const openSearch = useStore((s) => s.openSearch)
  const openDashboard = useStore((s) => s.openDashboard)
  const openInbox = useStore((s) => s.openInbox)
  const openRemote = useStore((s) => s.openRemote)
  const openPluginsHub = useStore((s) => s.openPluginsHub)
  const pluginUiApps = useStore((s) => s.pluginUiApps)
  const activePluginAppId = useStore((s) => s.activePluginAppId)
  const loadPluginUiApps = useStore((s) => s.loadPluginUiApps)
  const openPluginApp = useStore((s) => s.openPluginApp)

  useEffect(() => {
    void loadPluginUiApps()
  }, [loadPluginUiApps])
  const inboxCount = useStore((s) => (s.actionInbox?.pendingGateCount ?? 0) + (s.actionInbox?.verificationFailedCount ?? 0))
  const sessionSort = useStore((s) => s.sessionSort)
  const engAlways = useStore((s) => s.sessionEngineIcons === 'always')
  const firstRun = useStore((s) => s.firstRun)
  const focus = useStore(focusedProject)
  const tree = useSessionTree()
  const find = useSideFind(tree.focus)
  useAltPeek()

  const projects = useMemo(
    () => projectsForWorkspace(allProjects, activeWorkspaceId).filter((p) => !focus || p.id === focus),
    [allProjects, activeWorkspaceId, focus]
  )

  const q = find.q
  const visibleProjects = q
    ? projects.filter((p) => allSessions.some((s) => s.projectId === p.id && s.title.toLowerCase().includes(q)))
    : projects
  function newSession() {
    const pid = projects.some((p) => p.id === selectedProjectId)
      ? selectedProjectId!
      : projects[0]?.id
    if (!pid) {
      log('new-session', { action: 'addProject' })
      addProject()
      return
    }
    log('new-session', { projectId: pid })
    selectProject(pid)
    openNew()
  }

  const t = useT()
  return (
    <aside className={`sidebar${engAlways ? ' eng-always' : ''}`} data-region="sidebar" data-testid={TEST_IDS.sidebar} tabIndex={-1} onKeyDown={find.onKeyDown}>
      {}
      <div className="side-scroll">
        <nav className="nav">
          <button
            className="no-drag"
            data-testid={TEST_IDS.sidebarNewSession}
            onClick={newSession}
            disabled={projects.length === 0}
            aria-keyshortcuts={chordAria('newSession')}
          >
            <Plus />
            {t('chrome.palette.newSession')}
            <span className="nav-key">{chordLabel('newSession')}</span>
          </button>
          <a
            className={view === 'history' ? 'active' : ''}
            data-testid={TEST_IDS.sidebarSearch}
            onClick={openSearch}
            data-tip={t('chrome.palette.searchAll')}
            aria-keyshortcuts={chordAria('searchAll')}
          >
            <Search />
            {t('common.search')}
            <span className="nav-key">{chordLabel('searchAll')}</span>
          </a>
          <a
            className={view === 'inbox' ? 'active' : ''}
            onClick={openInbox}
            data-tip="Mission Control — Action Inbox & Pipelines"
          >
            <BarChart />
            Action Inbox
            {inboxCount > 0 && <span className="nav-key">{inboxCount}</span>}
          </a>
          <a
            className={view === 'plugins' ? 'active' : ''}
            onClick={openPluginsHub}
            data-tip="Plugins Manager — Antigravity, Claude Code & Codex plugins"
          >
            <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="2" width="5" height="5" rx="1.2" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" />
            </svg>
            Plugins
          </a>
          {pluginUiApps.map((pApp) => (
            <a
              key={pApp.pluginId}
              className={view === 'plugin-app' && activePluginAppId === pApp.pluginId ? 'active' : ''}
              onClick={() => openPluginApp(pApp.pluginId)}
              data-tip={pApp.description || `Open ${pApp.title} panel`}
            >
              {pApp.iconDataUrl ? (
                <img
                  src={pApp.iconDataUrl}
                  alt=""
                  style={{ width: 15, height: 15, borderRadius: 4, objectFit: 'contain', flexShrink: 0 }}
                />
              ) : (
                <BarChart />
              )}
              {pApp.title.replace(/\s+Bridge$/i, '')}
            </a>
          ))}
          <a
            className={view === 'remote' ? 'active' : ''}
            onClick={openRemote}
            data-tip="Remote SSH/Docker, Mobile Companion, Checkpoints & Rules Sync"
          >
            <BarChart />
            Remote &amp; Hub
          </a>
          <a
            className={view === 'dashboard' || view === 'usage' ? 'active' : ''}
            onClick={openDashboard}
            aria-keyshortcuts={chordAria('insights')}
          >
            <BarChart />
            {t('chrome.palette.insights')}
            <span className="nav-key">{chordLabel('insights')}</span>
          </a>
          <ScheduledNavRow />
        </nav>

        {!firstRun && <PinnedSection filter={q} />}
        {!firstRun && <ListLabel find={find} />}

        {}
        <div
          ref={tree.ref}
          hidden={firstRun}
          className={`projects${sessionSort === 'none' ? ' manual' : ''}`}
          role="tree"
          aria-label={t('chrome.palette.scope.sessions')}
          onKeyDown={tree.onKeyDown}
          onFocus={tree.onFocus}
          onBlur={tree.onBlur}
        >
          {projects.length === 0 && <p className="side-none">{t('chrome.sidebar.noProjects')}</p>}
          {q && visibleProjects.length === 0 && <p className="side-none">{t('chrome.recent.noMatch')}</p>}
          {visibleProjects.map((p) => (
            <ProjectRow key={p.id} project={p} filter={q} />
          ))}
        </div>
      </div>

      <EngineUsageBox />
      <AccountFoot />
      <SelectionLayer />

      <div className="sidebar-resizer no-drag" onMouseDown={startResize} />
    </aside>
  )
}
