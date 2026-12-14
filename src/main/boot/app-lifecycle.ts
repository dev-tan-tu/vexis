// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'fs'
import { join } from 'path'
import { app, nativeImage, powerMonitor } from 'electron'
import type { AgentEvent, QuitFacts } from '@shared/protocol'
import { createWindow, reopenMainWindow } from '../windows/main-window'
import { keepAppWindowsUnzoomed } from '../windows/window-shared'
import { logger } from '../platform/logger'

const log = logger('quit')

export class QuitGate {
  private confirmed = false
  private reopen = false
  public get isConfirmed(): boolean {
    return this.confirmed
  }
  public get reopens(): boolean {
    return this.reopen
  }
  public confirm(): void {
    this.confirmed = true
  }
  public reopenAfter(): void {
    this.reopen = true
  }
  public cancelReopen(): void {
    this.reopen = false
  }
}

export interface ShutdownTargets {
  disposeManager(): Promise<void> | undefined
  closeAppTools(): void
  disposeDiagramValidator(): void
  stopLocalHistory(): void
  disposeTerminals(): void
  disposeSmartRuns(): void
  flushTimelineGloss(): void
  shutdownProviders(): void
}

export type QuitDecision = 'proceed' | 'sheet' | 'reopen'
export function decideQuit(facts: QuitFacts, hasLiveWindow: boolean): QuitDecision {
  const nothingAtStake =
    facts.running === 0 && facts.queued === 0 && facts.large === 0 && !facts.scheduled && !facts.processes
  if (nothingAtStake) return 'proceed'
  if (hasLiveWindow) return 'sheet'
  return facts.scheduled ? 'reopen' : 'proceed'
}

export interface AppLifecycleDeps {
  quit: QuitGate
  emit(event: AgentEvent): void
  quitFacts(): QuitFacts
  hasLiveWindow(): boolean
  preWarmBoot(): void
  ensureProxy(): void | Promise<void>
  reconcileLocalHistory(): void
  importSessions(): void
  quitting(via: 'user' | 'shutdown', busy: boolean): Promise<void> | undefined
  installUpdate(): boolean
  shutdown: ShutdownTargets
}

export interface AppLifecycle {
  holdClose(): boolean
  machineEnding(): void
}

export function registerAppLifecycle(deps: AppLifecycleDeps): AppLifecycle {
  let ending = false
  const machineEnding = (): void => {
    ending = true
  }
  keepAppWindowsUnzoomed()
  app.whenReady().then(() => {
    if (process.platform === 'darwin' && !app.isPackaged && app.dock) {
      const devIconPath = join(app.getAppPath(), 'build', 'icon.png')
      if (existsSync(devIconPath)) {
        const icon = nativeImage.createFromPath(devIconPath)
        if (!icon.isEmpty()) app.dock.setIcon(icon)
      }
    }
    createWindow()
    powerMonitor.on('shutdown', machineEnding)
    if (process.env.E2E_HEADLESS !== '1') deps.preWarmBoot()
    void deps.ensureProxy()
    deps.reconcileLocalHistory()
    deps.importSessions()
    app.on('activate', () => reopenMainWindow('dock or relaunch'))
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('second-instance', (_e, argv) => reopenMainWindow(`second launch ${argv.join(' ')}`))

  const opensSheet = (hasLiveWindow: boolean): boolean => {
    const asked = deps.quitFacts()
    const facts = ending ? { ...asked, scheduled: undefined, scheduledNext: undefined } : asked
    const decision = decideQuit(facts, hasLiveWindow)
    log.info(`[${process.pid}] quit asked: ${decision}`, facts)
    if (decision === 'proceed') return false
    if (decision === 'reopen') reopenMainWindow('quit with a schedule on')
    deps.emit({ type: 'quit.sheet', facts })
    return true
  }

  app.on('before-quit', (e) => {
    if (!deps.quit.isConfirmed) {
      if (opensSheet(deps.hasLiveWindow())) return e.preventDefault()
      deps.quit.confirm()
    }
    if (deps.installUpdate()) {
      deps.quit.cancelReopen()
      e.preventDefault()
    }
  })

  let draining = false
  app.on('will-quit', (e) => {
    if (draining) return
    log.info(`[${process.pid}] will-quit: shutting down${deps.quit.reopens ? ', then reopening' : ''}`)
    if (deps.quit.reopens) app.relaunch()
    const facts = deps.quitFacts()
    const usageSent = deps.quitting(ending ? 'shutdown' : 'user', facts.running + facts.queued > 0)
    const t = deps.shutdown
    const codexGone = t.disposeManager()
    t.closeAppTools()
    t.disposeDiagramValidator()
    t.stopLocalHistory()
    t.disposeTerminals()
    t.disposeSmartRuns()
    t.flushTimelineGloss()
    t.shutdownProviders()
    const holds = [codexGone && 'the Codex app-server', usageSent && 'the last usage batch'].filter(Boolean)
    log.info(`[${process.pid}] will-quit: ${holds.length > 0 ? `holding for ${holds.join(' and ')}` : 'done'}`)
    if (!codexGone && !usageSent) return
    draining = true
    e.preventDefault()
    void Promise.allSettled([codexGone, usageSent]).finally(() => app.quit())
  })

  return { holdClose: () => !deps.quit.isConfirmed && opensSheet(deps.hasLiveWindow()), machineEnding }
}
