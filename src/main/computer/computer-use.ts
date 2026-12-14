// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, AgentEvent, ComputerApp, ComputerPermission, PermissionMode } from '@shared/protocol'
import type { ComputerDesktop, ComputerHost, RunningApp, ScreenPoint, ScreenShot, SettingsStore, UsageCounter } from '../ports'
import { AppApprovals } from './app-approvals'
import { ComputerHold } from './computer-hold'
import { computerError } from './errors'
import { isEscapeCombo, isSystemCombo } from './system-keys'

export type ComputerAsk =
  | { kind: 'computerEnable'; tool: string; engine: AgentEngine }
  | { kind: 'computerAccess'; tool: string; missing: ComputerPermission[] }
  | { kind: 'computerApps'; tool: string; apps: ComputerApp[] }

export type ComputerAnswer = 'allow' | 'deny' | 'turn-off'

export interface ComputerSessions {
  titleOf(sessionId: string): string
  engineOf(sessionId: string): AgentEngine
  modeOf(sessionId: string): PermissionMode | undefined
}

export interface ComputerUseDeps {
  desktop: ComputerDesktop
  host: ComputerHost
  settings: Pick<SettingsStore, 'getSettings' | 'saveSettings'>
  sessions: ComputerSessions
  ask(sessionId: string, ask: ComputerAsk, signal: AbortSignal): Promise<ComputerAnswer>
  stopTurn(sessionId: string): void
  emit(event: AgentEvent): void
  usage?: UsageCounter | undefined
  settleMs?: number
}

export interface Seen {
  shot: ScreenShot
  front: RunningApp | undefined
}

const SETTLE_MS = 400

export class ComputerUse {
  public readonly desktop: ComputerDesktop
  private readonly hold: ComputerHold
  private readonly approvals = new AppApprovals()
  private readonly asking = new Map<string, Promise<void>>()

  public constructor(private readonly deps: ComputerUseDeps) {
    this.desktop = deps.desktop
    this.hold = new ComputerHold({
      host: deps.host,
      emit: deps.emit,
      usage: deps.usage,
      stopTurn: deps.stopTurn,
      titleOf: deps.sessions.titleOf
    })
  }

  public async admit(sessionId: string, tool: string, signal: AbortSignal, screen: boolean): Promise<void> {
    const setting = this.deps.settings.getSettings().computerUse
    if (setting === 'off') throw computerError.off()
    if (this.deps.sessions.modeOf(sessionId) === 'plan') throw computerError.planMode()
    if (setting === undefined) await this.once(`enable:${sessionId}`, () => this.enable(sessionId, tool, signal))
    if (screen) this.hold.assertFree(sessionId)
    await this.once(`access:${sessionId}`, () => this.permissions(sessionId, tool, signal))
    if (signal.aborted) throw computerError.stopped()
    if (screen) this.hold.take(sessionId, this.deps.sessions.engineOf(sessionId))
  }

  public async requestAccess(sessionId: string, names: readonly string[], signal: AbortSignal): Promise<string> {
    const running = await this.desktop.apps()
    const asked = unique(names).map((name) => resolve(running, name))
    const own = asked.filter((app) => this.deps.host.isOwn(app))
    const fresh = asked.filter((app) => !this.deps.host.isOwn(app) && !this.approvals.allows(sessionId, app))
    const lines = own.length ? ["Vexis itself can't be allowed: it is the app you are running in."] : []
    if (fresh.length) {
      const apps = fresh.map((app) => this.cardApp(app))
      const answer = await this.deps.ask(sessionId, { kind: 'computerApps', tool: 'request_access', apps }, signal)
      if (answer !== 'allow') throw computerError.declinedApps(appNames(fresh))
      this.approvals.allow(sessionId, fresh)
    }
    const allowed = asked.filter((app) => this.approvals.allows(sessionId, app))
    if (allowed.length) lines.unshift(`Allowed for this conversation: ${appNames(allowed)}.`)
    return lines.join('\n')
  }

  public async apps(sessionId: string): Promise<{ app: RunningApp; allowed: boolean }[]> {
    const running = await this.desktop.apps()
    return running.filter((app) => !this.deps.host.isOwn(app)).map((app) => ({ app, allowed: this.approvals.allows(sessionId, app) }))
  }

  public async openApp(sessionId: string, name: string): Promise<RunningApp> {
    if (!this.approvals.allowsName(sessionId, name)) throw computerError.notAllowedName(name)
    const app = await this.desktop.openApp(name)
    if (!app) throw computerError.noSuchApp(name)
    if (this.deps.host.isOwn(app)) throw computerError.ownApp()
    this.approvals.allow(sessionId, [app])
    return app
  }

  public async appAt(sessionId: string, point: ScreenPoint): Promise<RunningApp> {
    const app = await this.desktop.appAt(point)
    if (!app) throw computerError.noAppAt(point.x, point.y)
    if (this.deps.host.isOwn(app)) throw computerError.ownApp()
    if (!this.approvals.allows(sessionId, app)) throw computerError.notAllowedAt(app, point.x, point.y)
    return app
  }

  public async front(sessionId: string): Promise<RunningApp> {
    const app = await this.desktop.frontmost()
    if (app && this.deps.host.isOwn(app)) throw computerError.ownApp()
    if (!app || !this.approvals.allows(sessionId, app)) throw computerError.notAllowedFront(app)
    return app
  }

  public async pressKey(combo: string): Promise<void> {
    if (isSystemCombo(combo, this.desktop.platform)) throw computerError.systemKey(combo)
    const press = (): Promise<void> => this.desktop.key(combo)
    await (isEscapeCombo(combo) ? this.hold.withoutEscape(press) : press())
  }

  public async see(afterAction = false): Promise<Seen> {
    if (afterAction) await new Promise((r) => setTimeout(r, this.deps.settleMs ?? SETTLE_MS))
    const [shot, front] = await Promise.all([this.desktop.screenshot(), this.desktop.frontmost()])
    return { shot, front }
  }

  public release(sessionId: string): void {
    this.hold.release(sessionId)
  }

  public forget(sessionId: string): void {
    this.hold.release(sessionId)
    this.approvals.forget(sessionId)
  }

  private once(key: string, ask: () => Promise<void>): Promise<void> {
    const inFlight = this.asking.get(key)
    if (inFlight) return inFlight
    const asked = ask().finally(() => this.asking.delete(key))
    this.asking.set(key, asked)
    return asked
  }

  private async enable(sessionId: string, tool: string, signal: AbortSignal): Promise<void> {
    const engine = this.deps.sessions.engineOf(sessionId)
    const answer = await this.deps.ask(sessionId, { kind: 'computerEnable', tool, engine }, signal)
    if (answer === 'turn-off') {
      this.deps.settings.saveSettings({ computerUse: 'off' })
      throw computerError.turnedOff()
    }
    if (answer !== 'allow') throw computerError.notNow()
    this.deps.settings.saveSettings({ computerUse: 'on' })
  }

  private async permissions(sessionId: string, tool: string, signal: AbortSignal): Promise<void> {
    const missing = this.desktop.missingPermissions()
    if (!missing.length) return
    const answer = await this.deps.ask(sessionId, { kind: 'computerAccess', tool, missing }, signal)
    if (answer !== 'allow') throw computerError.noPermission(missing)
    const still = this.desktop.missingPermissions()
    if (still.length) throw computerError.noPermission(still)
  }

  private cardApp(app: RunningApp): ComputerApp {
    const warning = this.desktop.warningOf(app)
    return { id: app.id, name: app.name, ...(warning ? { warning } : {}) }
  }
}

const unique = (names: readonly string[]): string[] => [...new Set(names.map((n) => n.trim()).filter(Boolean))]

const appNames = (apps: readonly RunningApp[]): string => apps.map((a) => a.name).join(', ')

function resolve(running: readonly RunningApp[], name: string): RunningApp {
  const k = name.toLowerCase()
  return running.find((a) => a.id.toLowerCase() === k || a.name.toLowerCase() === k) ?? { id: name, name, pid: 0 }
}
