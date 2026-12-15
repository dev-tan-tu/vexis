// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { agyConversationId, agyThoughtLevel, agyWireModel } from '@shared/antigravity'
import type { AgyTerminalRun, AsideQuestion, EngineAuth, EngineRecheck, SupportedModel } from '@shared/protocol'
import { logger } from '../platform/logger'
import { psProcessTable } from '../platform/process-table'
import type { AgentRun, AsideAnswer, AsideStream, CarriedConversation, CrossAgentOutcome, CrossAgentRunner, CrossAgentSink, CrossAgentSpec, EngineAsideSource, ExternalEnginePort, PtyCommand, SignInTerminal, StartTurnParams } from '../ports'
import type { CarryText } from '../transcript'
import { AgyAppTools } from './app-tools'
import { workspacesOf } from './conversation'
import type { AntigravityEngineDeps } from './engine-deps'
import { HistoryCache } from './history-cache'
import { PromptLedgers } from './ledger'
import { TurnRecords } from './turn-records'
import { AGY_PROFILE_DEFAULTS } from './acp/agy-profile'
import { AcpAsides, type AsideFacts } from './acp/aside'
import { AcpAuth } from './acp/auth'
import { AgyWindows } from './acp/compact'
import { AcpCrossAgents } from './acp/cross-agent'
import { AcpHandoffs } from './acp/handoff'
import { locateAgy, type AgyLocation } from './acp/locate'
import { agySetupCommand, type SetupInput } from './acp/setup-command'
import { toSupportedModels } from './acp/models'
import { AcpPalette } from './acp/palette'
import { AgyPlugins } from './acp/plugins'
import { acpEnv, spawnAgy, type SpawnAgy } from './acp/process'
import { AcpRecordStore } from './acp/record'
import { AgyImports } from './acp/agy-imports'
import { AgyOwnSessions } from './acp/own-sessions'
import { agyAccountEmail, agyDataDir, agyDesktopDataDir, defaultPlaygroundDir } from './local/agy-data'
import { AgySummaries } from './local/summaries'
import { AcpRemote } from './acp/remote'
import { AcpRun, type AcpRunDeps } from './acp/run'
import { openRequestOf } from './acp/run-open'
import { AcpSessions } from './acp/sessions'
import { typeSignOut } from './acp/sign-out'
import { AcpTranscripts } from './acp/transcripts'
import type { SessionUpdate } from './acp/wire/types'
import { AgyUsage } from './acp/usage'

const log = logger('antigravity/engine')

export class AntigravityEngine implements ExternalEnginePort, CrossAgentRunner {
  public readonly engine = 'antigravity' as const
  public readonly transcripts: AcpTranscripts
  public readonly records: TurnRecords
  public readonly palette: AcpPalette
  public readonly plugins: AgyPlugins
  public readonly limitFeed: AgyUsage
  public readonly sessionRemote: AcpRemote
  private readonly signIn: AcpAuth
  private readonly appTools: AgyAppTools
  private readonly ledgers: PromptLedgers
  private readonly sessions: AcpSessions
  private readonly runDeps: AcpRunDeps
  private readonly handoffs: AcpHandoffs
  private readonly asides: AcpAsides
  private readonly crossAgents: AcpCrossAgents
  private readonly runs = new Set<AcpRun>()
  private readonly lastTurn = new Map<string, Pick<StartTurnParams, 'cwd' | 'additionalDirectories' | 'model' | 'thinking'>>()
  private readonly spentBySession = new Map<string, number>()
  private readonly probeDir: string

  public constructor(private readonly deps: AntigravityEngineDeps) {
    this.plugins = new AgyPlugins({ spawn: (argv, cwd) => this.spawn(argv, acpEnv(deps.env), cwd) })
    this.palette = new AcpPalette((cwd, quick) => this.plugins.skills(cwd, quick))
    const over = deps.overrides ?? {}
    const profile = over.profile ?? AGY_PROFILE_DEFAULTS
    const dir = join(deps.userData, 'antigravity')
    this.probeDir = join(dir, 'acp-probe')
    const saveDir = (): string => join(dir, 'conversations')
    const table = deps.processTable ?? psProcessTable
    const platformName = deps.platformName ?? process.platform
    const clientInfo = { name: 'shanflow', version: deps.appVersion }
    const own: AgyOwnSessions = new AgyOwnSessions(join(dir, 'agy-own-sessions.json'), () => record.sessionIds())
    const record = new AcpRecordStore(saveDir, (id) => own.add(id))
    const cache = new HistoryCache()
    this.ledgers = new PromptLedgers(saveDir())
    const home = deps.env.HOME ?? homedir()
    const dataDir = (): string => agyDataDir(home, deps.env, this.devOverrides)
    const extraDataDirs = (): readonly string[] => {
      if (this.devOverrides && deps.env.CCUI_AGY_DATA) return []
      const desktop = agyDesktopDataDir(home)
      return desktop === dataDir() ? [] : [desktop]
    }
    const fallbackFolder = (): string | undefined => {
      const playground = defaultPlaygroundDir(home)
      return existsSync(playground) ? playground : undefined
    }
    const imports = new AgyImports({
      dataDir,
      extraDataDirs,
      summaries: new AgySummaries(dataDir, extraDataDirs, fallbackFolder),
      own,
      record,
      ledgers: this.ledgers
    })
    this.records = new TurnRecords(saveDir)
    this.appTools = new AgyAppTools(deps.appTools)
    this.signIn = new AcpAuth({
      locate: () => this.locate(),
      spawn: (path) => over.spawn ?? spawnAgy(path),
      env: deps.env,
      table,
      clientInfo,
      probeDir: this.probeDir,
      catalogFile: join(dir, 'acp-models.json'),
      email: () => agyAccountEmail(dataDir()),
      ...over.auth
    })
    const observe = (id: string, u: SessionUpdate): void => {
      this.sessionRemote.heard(id, u)
      this.palette.observe(id, u)
    }
    const closed = (id: string): void => this.sessionRemote.closed(id)
    this.sessions = new AcpSessions({ spawn: (argv, env, cwd) => this.spawn(argv, env, cwd), env: deps.env, table, clientInfo, profile, record, cache, observe, closed, adopt: (cid) => imports.adopt(cid), tier: (plan) => this.signIn.planSeen(plan), ...over.sessions })
    this.runDeps = {
      sessions: this.sessions,
      ledgers: this.ledgers,
      records: this.records,
      record,
      cache,
      appTools: this.appTools,
      profile,
      extraMcpServers: deps.extraMcpServers,
      where: { env: deps.env, platform: platformName, home: deps.env.HOME ?? homedir() },
      saveDir,
      spent: (sessionId, cid, turnTokens) => this.spend(sessionId, cid, turnTokens),
      settings: (p) => ({ model: agyWireModel(p.model), thoughtLevel: agyThoughtLevel(p.thinking) }),
      windows: new AgyWindows(),
      signedOut: () => this.signIn.signedOut(),
      live: (run, on) => void (on ? this.runs.add(run) : this.runs.delete(run)),
      side: (update, host) => this.palette.push(update, host),
      remoteReady: (sessionId) => this.sessionRemote.ready(sessionId),
      ...over.run
    }
    this.sessionRemote = new AcpRemote({ sessions: this.sessions, profile, liveRun: (id) => [...this.runs].find((r) => r.params.sessionId === id), openRequest: (facts) => openRequestOf(this.runDeps, facts, facts.permissionMode), ...over.remote })
    const shared = { cache, record, ledgers: this.ledgers, records: this.records, saveDir }
    this.transcripts = new AcpTranscripts({ ...shared, answeredQuestions: deps.answeredQuestions, running: (cid) => this.running(cid), handoffs: () => this.handoffs, imports })
    this.handoffs = new AcpHandoffs({ ...shared, history: async (id) => this.transcripts.items(id) })
    this.asides = new AcpAsides({
      spawn: (argv, env, cwd) => this.spawn(argv, env, cwd),
      env: deps.env,
      table,
      clientInfo,
      profile,
      where: this.runDeps.where,
      ladder: over.sessions?.ladder,
      own: (id) => own.add(id),
      facts: (sessionId, source) => this.asideFacts(sessionId, source),
      frame: (thread) => this.handoffs.frameOf(agyConversationId(thread), undefined)
    })
    this.limitFeed = new AgyUsage({
      spawn: (argv) => {
        mkdirSync(this.probeDir, { recursive: true })
        return this.spawn(argv, acpEnv(deps.env), this.probeDir)
      }
    })
    this.signIn.onChange((a) => {
      if (a.state === 'signed-out') this.sessions.dropIdle('signed out')
    })
    this.crossAgents = new AcpCrossAgents({ spawn: (argv, env, cwd) => this.spawn(argv, env, cwd), env: deps.env, table, clientInfo, profile, where: this.runDeps.where, ladder: over.sessions?.ladder, own: (id) => own.add(id) })
  }

  public startTurn(params: StartTurnParams): AgentRun {
    const { cwd, additionalDirectories, model, thinking } = params
    this.lastTurn.set(params.sessionId, { cwd, model, thinking, ...(additionalDirectories ? { additionalDirectories } : {}) })
    if (params.resume !== undefined) this.handoffs.turnStarting(agyConversationId(params.resume))
    return new AcpRun(this.runDeps, params)
  }

  public auth(recheck?: EngineRecheck): Promise<EngineAuth> {
    return this.signIn.check(recheck)
  }

  public onAuthChanged(listener: (auth: EngineAuth) => void): () => void {
    return this.signIn.onChange(listener)
  }

  public modelEntries(): Promise<SupportedModel[]> {
    return Promise.resolve(this.locate().kind === 'found' ? toSupportedModels(this.signIn.models()) : [])
  }

  public signInCommand(run: AgyTerminalRun = 'login'): PtyCommand | undefined {
    const env = acpEnv(this.deps.env)
    const located = this.locate()
    if (located.kind !== 'found') return run === 'login' ? { ...agySetupCommand(this.setupInput()), env } : undefined
    if (run !== 'verify') return { file: located.path, args: run === 'login' ? ['acp', '--login'] : [], env }
    mkdirSync(this.probeDir, { recursive: true })
    return { file: located.path, args: ['-p', 'Reply with OK'], env, cwd: this.probeDir }
  }

  public driveSignInTerminal(run: AgyTerminalRun, term: SignInTerminal): void {
    if (run !== 'logout') return
    void typeSignOut(term, async () => (await this.signIn.check('restart')).state).then((outcome) => log.info(`sign out: typed /logout, ${outcome}`))
  }

  public askAside(sessionId: string, source: EngineAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null> {
    return this.asides.ask(sessionId, source, ask, stream)
  }

  public runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
    return this.crossAgents.runCrossAgent(spec, sink)
  }

  public seedCarry(frame: CarryText, cwd: string): Promise<CarriedConversation> {
    return Promise.resolve(this.handoffs.seedCarry(frame, cwd))
  }

  public sessionPid(sessionId: string): number | undefined {
    return this.sessions.current(sessionId)?.process.pid
  }

  public dropSession(sessionId: string): void {
    this.sessionRemote.forget(sessionId)
    this.palette.forget(sessionId)
    this.lastTurn.delete(sessionId)
    this.spentBySession.delete(sessionId)
    this.appTools.dropSession(sessionId)
    void this.sessions.drop(sessionId)
  }

  public dispose(): Promise<void> | undefined {
    this.sessionRemote.dispose()
    const probe = this.signIn.dispose()
    const busy = this.sessions.active || this.runs.size > 0 || this.asides.active || this.crossAgents.active
    for (const run of [...this.runs]) run.kill()
    const gone = Promise.all([this.sessions.dispose(), this.asides.dispose(), this.crossAgents.dispose(), probe]).then(() => undefined, (err: unknown) => log.warn(`dispose: ${err instanceof Error ? err.message : String(err)}`))
    return busy || probe ? gone : undefined
  }

  private running(cid: string): boolean {
    return [...this.runs].some((r) => r.cid === cid)
  }

  private spend(sessionId: string, cid: string, turnTokens: number): number {
    const total = (this.spentBySession.get(sessionId) ?? this.records.spent(cid)) + turnTokens
    this.spentBySession.set(sessionId, total)
    return total
  }

  private asideFacts(sessionId: string, source: EngineAsideSource): AsideFacts {
    const p = this.lastTurn.get(sessionId)
    if (p) return { cwd: p.cwd, dirs: workspacesOf(p).slice(1), settings: this.runDeps.settings(p) }
    return { cwd: 'thread' in source ? this.ledgers.of(agyConversationId(source.thread)).cwd() : source.cwd, dirs: [], settings: {} }
  }

  private setupInput(): SetupInput {
    const { env } = this.deps
    return { platform: this.deps.platformName ?? process.platform, home: env.HOME ?? homedir(), localAppData: env.LOCALAPPDATA }
  }

  private get devOverrides(): boolean {
    return !this.deps.packaged || this.deps.env.E2E_HEADLESS === '1'
  }

  private locate(): AgyLocation {
    const { deps, devOverrides } = this
    return locateAgy({ setting: undefined, env: deps.env, devOverrides, platform: deps.platformName ?? process.platform, home: deps.env.HOME ?? homedir() }, deps.overrides?.exists)
  }

  private spawn(argv: string[], env: NodeJS.ProcessEnv, cwd: string): ReturnType<SpawnAgy> {
    const located = this.locate()
    if (located.kind === 'missing') throw new Error(`agy isn’t installed (${located.reason}).`)
    return (this.deps.overrides?.spawn ?? spawnAgy(located.path))(argv, env, cwd)
  }
}
