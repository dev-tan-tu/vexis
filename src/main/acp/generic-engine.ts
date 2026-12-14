// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AsideQuestion, EngineAuth, EngineRecheck, EngineTerminalRun, ExternalEngine, SupportedModel } from '@shared/protocol'
import { logger } from '../platform/logger'
import { psProcessTable, type ProcessTable } from '../platform/process-table'
import type {
  AgentRun,
  AppToolHost,
  AnsweredQuestionEntry,
  AsideAnswer,
  AsideStream,
  CarriedConversation,
  CrossAgentOutcome,
  CrossAgentRunner,
  CrossAgentSink,
  CrossAgentSpec,
  EngineAsideSource,
  EnginePlugins,
  ExternalEnginePort,
  PtyCommand,
  SignInTerminal,
  StartTurnParams
} from '../ports'
import type { CarryText } from '../transcript'
import { AgyAppTools } from '../antigravity/app-tools'
import { workspacesOf } from '../antigravity/conversation'
import { HistoryCache } from '../antigravity/history-cache'
import { PromptLedgers } from '../antigravity/ledger'
import type { McpServerSpec } from '../antigravity/step-types'
import { TurnRecords } from '../antigravity/turn-records'
import type { AgyProfile } from '../antigravity/acp/agy-profile'
import { AcpAsides, type AsideFacts } from '../antigravity/acp/aside'
import { AcpAuth } from '../antigravity/acp/auth'
import { AgyWindows } from '../antigravity/acp/compact'
import { AcpCrossAgents } from '../antigravity/acp/cross-agent'
import { AcpHandoffs } from '../antigravity/acp/handoff'
import { toSupportedModels, type AcpModel } from '../antigravity/acp/models'
import { AcpPalette } from '../antigravity/acp/palette'
import { acpEnv, spawnAgy, type SpawnAgy } from '../antigravity/acp/process'
import { AcpRecordStore } from '../antigravity/acp/record'
import { AcpRun, type AcpRunDeps } from '../antigravity/acp/run'
import { AcpSessions } from '../antigravity/acp/sessions'
import { AcpTranscripts } from '../antigravity/acp/transcripts'
import type { SessionUpdate } from '../antigravity/acp/wire/types'
import { locateAcpBinary, type AcpCodec, type BinaryLocation, type LocateBinarySpec } from './codec'

const emptyPlugins = (engine: ExternalEngine): EnginePlugins => ({
  roster: async () => ({
    engine,
    marketplaces: [],
    capabilities: { hookTrust: false, catalog: false }
  }),
  catalog: async () => ({ engine, marketplaces: [] }),
  setEnabled: async () => undefined,
  install: async () => ({ signIns: [] }),
  uninstall: async () => undefined,
  trustHooks: async () => undefined
})

export interface GenericAcpEngineDeps {
  readonly codec: AcpCodec
  readonly profile: AgyProfile
  readonly binarySpec: LocateBinarySpec
  readonly userData: string
  readonly packaged: boolean
  readonly appVersion: string
  readonly env: NodeJS.ProcessEnv
  readonly appTools: AppToolHost
  readonly binarySetting?: (() => string | undefined) | undefined
  readonly fallbackModels?: readonly AcpModel[] | undefined
  readonly extraMcpServers?: ((cwd: string) => McpServerSpec[]) | undefined
  readonly signInCommand?: ((located: BinaryLocation, run: EngineTerminalRun, env: NodeJS.ProcessEnv) => PtyCommand | undefined) | undefined
  readonly driveSignInTerminal?: ((run: EngineTerminalRun, term: SignInTerminal) => void) | undefined
  readonly answeredQuestions?: ((agentSessionId: string) => AnsweredQuestionEntry[]) | undefined
  readonly processTable?: ProcessTable | undefined
  readonly platformName?: NodeJS.Platform | undefined
  readonly spawnOverride?: SpawnAgy | undefined
  readonly existsOverride?: ((path: string) => boolean) | undefined
}

export class GenericAcpEngine implements ExternalEnginePort, CrossAgentRunner {
  public readonly engine: ExternalEngine
  public readonly transcripts: AcpTranscripts
  public readonly records: TurnRecords
  public readonly palette: AcpPalette
  public readonly plugins: EnginePlugins
  private readonly log: ReturnType<typeof logger>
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

  public constructor(private readonly deps: GenericAcpEngineDeps) {
    const { codec, profile } = deps
    this.engine = codec.engine
    this.plugins = emptyPlugins(codec.engine)
    this.log = logger(`${codec.engine}/acp-engine`)
    const dir = join(deps.userData, codec.engine)
    this.probeDir = join(dir, 'acp-probe')
    const saveDir = (): string => join(dir, 'conversations')
    const table = deps.processTable ?? psProcessTable
    const platformName = deps.platformName ?? process.platform
    const clientInfo = { name: 'shanflow', version: deps.appVersion }
    const record = new AcpRecordStore(saveDir)
    const cache = new HistoryCache()
    this.ledgers = new PromptLedgers(saveDir())
    this.records = new TurnRecords(saveDir, codec)
    this.appTools = new AgyAppTools(deps.appTools)
    this.palette = new AcpPalette(async () => [])

    this.signIn = new AcpAuth({
      locate: () => this.locate(),
      spawn: (path) => deps.spawnOverride ?? spawnAgy(path),
      env: deps.env,
      table,
      clientInfo,
      probeDir: this.probeDir,
      catalogFile: join(dir, 'acp-models.json'),
      codec
    })

    const observe = (id: string, u: SessionUpdate): void => {
      this.palette.observe(id, u)
    }

    this.sessions = new AcpSessions({
      spawn: (argv, env, cwd) => this.spawn(argv, env, cwd),
      env: deps.env,
      table,
      clientInfo,
      profile,
      codec,
      record,
      cache,
      observe,
      tier: (plan) => this.signIn.planSeen(plan)
    })

    this.runDeps = {
      sessions: this.sessions,
      ledgers: this.ledgers,
      records: this.records,
      record,
      cache,
      appTools: this.appTools,
      profile,
      codec,
      extraMcpServers: deps.extraMcpServers,
      where: { env: deps.env, platform: platformName, home: deps.env.HOME ?? homedir() },
      saveDir,
      spent: (sessionId, cid, turnTokens) => this.spend(sessionId, cid, turnTokens),
      settings: (p) => ({ model: codec.wireModel(p.model), thoughtLevel: codec.thoughtLevel(p.thinking) }),
      windows: new AgyWindows(),
      signedOut: () => this.signIn.signedOut(),
      live: (run, on) => void (on ? this.runs.add(run) : this.runs.delete(run)),
      side: (update, host) => this.palette.push(update, host)
    }

    const shared = { cache, record, ledgers: this.ledgers, records: this.records, saveDir, codec }
    this.transcripts = new AcpTranscripts({
      ...shared,
      answeredQuestions: deps.answeredQuestions,
      running: (cid) => this.running(cid),
      handoffs: () => this.handoffs
    })
    this.handoffs = new AcpHandoffs({ ...shared, history: async (id) => this.transcripts.items(id) })
    this.asides = new AcpAsides({
      spawn: (argv, env, cwd) => this.spawn(argv, env, cwd),
      env: deps.env,
      table,
      clientInfo,
      profile,
      codec,
      where: this.runDeps.where,
      facts: (sessionId, source) => this.asideFacts(sessionId, source),
      frame: (thread) => this.handoffs.frameOf(codec.conversationId(thread), undefined)
    })
    this.crossAgents = new AcpCrossAgents({
      spawn: (argv, env, cwd) => this.spawn(argv, env, cwd),
      env: deps.env,
      table,
      clientInfo,
      profile,
      codec,
      where: this.runDeps.where
    })

    this.signIn.onChange((a) => {
      if (a.state === 'signed-out') this.sessions.dropIdle('signed out')
    })
  }

  public startTurn(params: StartTurnParams): AgentRun {
    const { cwd, additionalDirectories, model, thinking } = params
    this.lastTurn.set(params.sessionId, { cwd, model, thinking, ...(additionalDirectories ? { additionalDirectories } : {}) })
    if (params.resume !== undefined) this.handoffs.turnStarting(this.deps.codec.conversationId(params.resume))
    return new AcpRun(this.runDeps, params)
  }

  public auth(recheck?: EngineRecheck): Promise<EngineAuth> {
    return this.signIn.check(recheck)
  }

  public binaryChanged(): Promise<EngineAuth> {
    return this.signIn.check('restart')
  }

  public onAuthChanged(listener: (auth: EngineAuth) => void): () => void {
    return this.signIn.onChange(listener)
  }

  public modelEntries(): Promise<SupportedModel[]> {
    const located = this.locate()
    const probed = this.signIn.models()
    if (probed.length > 0) return Promise.resolve(toSupportedModels(probed, this.deps.codec))
    if (located.kind === 'found' || this.deps.fallbackModels?.length) {
      return Promise.resolve(toSupportedModels(this.deps.fallbackModels ?? [], this.deps.codec))
    }
    return Promise.resolve([])
  }

  public signInCommand(run: EngineTerminalRun = 'login'): PtyCommand | undefined {
    const env = acpEnv(this.deps.env)
    return this.deps.signInCommand?.(this.locate(), run, env)
  }

  public driveSignInTerminal(run: EngineTerminalRun, term: SignInTerminal): void {
    this.deps.driveSignInTerminal?.(run, term)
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
    this.palette.forget(sessionId)
    this.lastTurn.delete(sessionId)
    this.spentBySession.delete(sessionId)
    this.appTools.dropSession(sessionId)
    void this.sessions.drop(sessionId)
  }

  public dispose(): Promise<void> | undefined {
    const probe = this.signIn.dispose()
    const busy = this.sessions.active || this.runs.size > 0 || this.asides.active || this.crossAgents.active
    for (const run of [...this.runs]) run.kill()
    const gone = Promise.all([this.sessions.dispose(), this.asides.dispose(), this.crossAgents.dispose(), probe]).then(
      () => undefined,
      (err: unknown) => this.log.warn(`dispose: ${err instanceof Error ? err.message : String(err)}`)
    )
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
    return {
      cwd: 'thread' in source ? this.ledgers.of(this.deps.codec.conversationId(source.thread)).cwd() : source.cwd,
      dirs: [],
      settings: {}
    }
  }

  private get devOverrides(): boolean {
    return !this.deps.packaged || this.deps.env.E2E_HEADLESS === '1'
  }

  private locate(): BinaryLocation {
    const { deps, devOverrides } = this
    return locateAcpBinary(
      deps.binarySpec,
      {
        setting: deps.binarySetting?.(),
        env: deps.env,
        devOverrides,
        platform: deps.platformName ?? process.platform,
        home: deps.env.HOME ?? homedir()
      },
      deps.existsOverride
    )
  }

  private spawn(argv: string[], env: NodeJS.ProcessEnv, cwd: string): ReturnType<SpawnAgy> {
    const located = this.locate()
    if (located.kind === 'missing') throw new Error(`${this.deps.codec.binaryName} isn’t installed (${located.reason}).`)
    mkdirSync(this.probeDir, { recursive: true })
    return (this.deps.spawnOverride ?? spawnAgy(located.path))(argv, env, cwd)
  }
}
