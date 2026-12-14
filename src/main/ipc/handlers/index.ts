// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HandlerContext, HandlerMap } from '../handler-context'
import { lifecycleHandlers } from './lifecycle'
import { projectHandlers } from './projects'
import { sessionHandlers } from './sessions'
import { worktreeHandlers } from './worktrees'
import { groupHandlers } from './groups'
import { workspaceHandlers } from './workspaces'
import { attachmentHandlers } from './attachments'
import { turnHandlers } from './turns'
import { permissionHandlers } from './permissions'
import { messagingHandlers } from './messaging'
import { nestingHandlers } from './nesting'
import { composerHandlers } from './composer'
import { sessionToolHandlers } from './session-tools'
import { changesHandlers } from './changes'
import { settingsHandlers } from './settings'
import { providerHandlers } from './providers'
import { projectConfigHandlers } from './project-config'
import { osHandlers } from './os'
import { fileViewerHandlers } from './file-viewer'
import { reviewHandlers } from './review'
import { vcsHandlers } from './vcs'
import { timeMachineHandlers } from './time-machine'
import { terminalHandlers } from './terminal'
import { searchHandlers } from './search'
import { quitHandlers } from './quit'
import { updateHandlers } from './updates'
import { usageAnalyticsHandlers } from './usage-analytics'
import { smartRunHandlers } from './smart-run'
import { remoteSyncHandlers } from './remote-sync'
import { engineHandlers } from './engines'
import { browserHandlers } from './browser'
import { computerHandlers } from './computer'
import { scheduleHandlers } from './schedules'
import { menuHandlers } from './menu'
import { toolWindowHandlers } from './tool-windows'
import { tasksWindowHandlers } from './tasks-window'
import { orchestrationHandlers } from './orchestration'

export {
  lifecycleHandlers,
  projectHandlers,
  sessionHandlers,
  worktreeHandlers,
  groupHandlers,
  workspaceHandlers,
  attachmentHandlers,
  turnHandlers,
  permissionHandlers,
  messagingHandlers,
  nestingHandlers,
  composerHandlers,
  sessionToolHandlers,
  changesHandlers,
  settingsHandlers,
  providerHandlers,
  projectConfigHandlers,
  osHandlers,
  fileViewerHandlers,
  reviewHandlers,
  vcsHandlers,
  timeMachineHandlers,
  terminalHandlers,
  searchHandlers,
  quitHandlers,
  updateHandlers,
  usageAnalyticsHandlers,
  smartRunHandlers,
  remoteSyncHandlers,
  engineHandlers,
  browserHandlers,
  computerHandlers,
  scheduleHandlers,
  menuHandlers,
  toolWindowHandlers,
  tasksWindowHandlers,
  orchestrationHandlers
}

export const HANDLER_FACTORIES: ((ctx: HandlerContext) => Partial<HandlerMap>)[] = [
  lifecycleHandlers,
  projectHandlers,
  sessionHandlers,
  worktreeHandlers,
  groupHandlers,
  workspaceHandlers,
  attachmentHandlers,
  turnHandlers,
  permissionHandlers,
  messagingHandlers,
  nestingHandlers,
  composerHandlers,
  sessionToolHandlers,
  changesHandlers,
  settingsHandlers,
  providerHandlers,
  projectConfigHandlers,
  osHandlers,
  fileViewerHandlers,
  reviewHandlers,
  vcsHandlers,
  timeMachineHandlers,
  terminalHandlers,
  searchHandlers,
  quitHandlers,
  updateHandlers,
  usageAnalyticsHandlers,
  smartRunHandlers,
  remoteSyncHandlers,
  engineHandlers,
  browserHandlers,
  computerHandlers,
  scheduleHandlers,
  menuHandlers,
  toolWindowHandlers,
  tasksWindowHandlers,
  orchestrationHandlers
]

export function allHandlers(ctx: HandlerContext): HandlerMap {
  return {
    ...lifecycleHandlers(ctx),
    ...projectHandlers(ctx),
    ...sessionHandlers(ctx),
    ...worktreeHandlers(ctx),
    ...groupHandlers(ctx),
    ...workspaceHandlers(ctx),
    ...attachmentHandlers(ctx),
    ...turnHandlers(ctx),
    ...permissionHandlers(ctx),
    ...messagingHandlers(ctx),
    ...nestingHandlers(ctx),
    ...composerHandlers(ctx),
    ...sessionToolHandlers(ctx),
    ...changesHandlers(ctx),
    ...settingsHandlers(ctx),
    ...providerHandlers(ctx),
    ...projectConfigHandlers(ctx),
    ...osHandlers(ctx),
    ...fileViewerHandlers(ctx),
    ...reviewHandlers(ctx),
    ...vcsHandlers(ctx),
    ...timeMachineHandlers(ctx),
    ...terminalHandlers(ctx),
    ...searchHandlers(ctx),
    ...quitHandlers(ctx),
    ...updateHandlers(ctx),
    ...usageAnalyticsHandlers(ctx),
    ...smartRunHandlers(ctx),
    ...remoteSyncHandlers(ctx),
    ...engineHandlers(ctx),
    ...browserHandlers(ctx),
    ...computerHandlers(ctx),
    ...scheduleHandlers(ctx),
    ...menuHandlers(),
    ...toolWindowHandlers(ctx),
    ...tasksWindowHandlers(ctx),
    ...orchestrationHandlers(ctx)
  }
}
