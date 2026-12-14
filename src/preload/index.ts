// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { contextBridge, webUtils } from 'electron'
import {
  CHANNELS,
  type AgentEvent,
  type BridgeFn,
  type CommandName,
  type PreloadNonCommand,
  type Platform
} from '@shared/protocol'
import { allBrowserCommands } from './browser'
import { changesBridge } from './changes'
import { command, listen } from './command'
import { composerCommands } from './composer'
import { asideCommands } from './asides'
import { engineCommands } from './engines'
import { fileViewerBridge } from './file-viewer'
import { mcpCommands } from './mcp'
import { messagingCommands } from './messaging'
import { organizationCommands } from './organization'
import { orchestrationCommands } from './orchestration'
import { osCommands } from './os'
import { projectCommands } from './projects'
import { remoteSyncCommands } from './remote-sync'
import { sessionCommands } from './sessions'
import { sessionToolCommands } from './session-tools'
import { settingsCommands } from './settings'
import { terminalBridge } from './terminals'
import { toolWindowBridge } from './tool-windows'
import { turnCommands } from './turns'
import { updateCommands } from './updates'
import { usageCommands } from './usage'

const platform: Platform =
  process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'win32' : 'linux'

const api: { [K in CommandName]: BridgeFn<K> } & PreloadNonCommand = {
  platform,
  homeDir: process.env.HOME ?? process.env.USERPROFILE ?? '',
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  rendererReady: command('rendererReady'),
  confirmQuit: command('confirmQuit'),
  dismissQuit: command('dismissQuit'),
  quitProcesses: command('quitProcesses'),
  popupAppMenu: (at) => command('popupAppMenu')(at),

  ...projectCommands,
  ...sessionCommands,
  ...usageCommands,
  ...organizationCommands,
  ...messagingCommands,
  ...composerCommands,
  ...asideCommands,
  ...sessionToolCommands,
  ...changesBridge,
  ...settingsCommands,
  ...mcpCommands,
  ...osCommands,
  ...engineCommands,
  ...fileViewerBridge,
  ...terminalBridge,
  ...remoteSyncCommands,
  ...turnCommands,
  ...updateCommands,
  ...allBrowserCommands,
  ...toolWindowBridge,
  ...orchestrationCommands,

  onEvent: listen<AgentEvent>(CHANNELS.event),
  onMenuCommand: listen<string>(CHANNELS.menuCommand)
}

contextBridge.exposeInMainWorld('api', api)
