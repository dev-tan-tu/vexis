// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexAgentSessionId } from '@shared/codex'
import type { AsideQuestion, AutoDenialApproval, EngineAuth, EngineLimits, EngineLimitWindow } from '@shared/protocol'
import type { EngineRecheck, PlanUsageSample, SupportedModel } from '@shared/protocol'
import type { CarryText } from '../transcript'
import { logger } from '../platform/logger'
import type {
  AgentRun,
  AsideAnswer,
  AsideStream,
  CarriedConversation,
  CodexAsideSource,
  CodexEnginePort,
  CrossAgentOutcome,
  CrossAgentSink,
  CrossAgentSpec,
  StartTurnParams
} from '../ports'
import { AdoptedThreads } from './adopted-threads'
import { CommandLedger } from './command-ledger'
import { CommandReaper, psProcessTable } from './command-reaper'
import { CodexCrossAgents } from './cross-agent'
import { DeveloperInstructions } from './developer-instructions'
import { EngineFeeds } from './engine-feeds'
import { EngineRemote } from './engine-remote'
import type { CodexEngineDeps } from './engine-deps'
import { EngineUpkeep } from './engine-upkeep'
import { CodexInstalls } from './download/installs'
import { launchVersionPolicy } from './env'
import { CodexTranscripts, type CodexThreadsAccess } from './history'
import { ItemIndex } from './item-index'
import { KnownChildren } from './known-children'
import { LIVE_FEATURES } from './live-features'
import { LoadedThreads, unloadedThreadOf } from './loaded-threads'
import { ThreadAppTools } from './mcp/thread-app-tools'
import { ThreadConfigLayers } from './mcp/thread-config-layers'
import { CodexModelCatalog } from './models'
import { RunRegistry } from './run-registry'
import { SavedCodexModels } from './saved-models'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { Turn } from './server/protocol/v2/Turn'
import type { RpcConnection } from './server/rpc'
import { CodexSupervisor, type CodexLaunchSpec, type CodexServerHandle, type ServerExit } from './server/supervisor'
import { failClosedReply } from './server-requests'
import { CodexSideFork } from './side-fork'
import { interruptTurn } from './stop'
import { CodexThreadCatalog } from './thread-catalog'
import { resumeThreadOf } from './thread-open'
import { ThreadRouter } from './thread-router'
import { CodexSessionTitles } from './session-title'
import { startCodexTurn, type CodexRunDeps } from './turn'

const log = logger('codex/engine')

export class CodexEngine implements CodexEnginePort, CodexThreadsAccess {
  public readonly engine = 'codex' as const
  public readonly transcripts: CodexTranscripts
  public readonly cancelInstall = (): void => this.deps.downloads?.cancel()
  private readonly supervisor: CodexSupervisor
  private readonly router = new ThreadRouter({
    idleFrame: (threadId, n) => this.registry.lateFrame(threadId, n),
    orphanTurn: (threadId, turnId) => this.orphanTurn(threadId, turnId),
    held: () => this.phone.held(),
    foreignTurn: (threadId, turnId) => this.phone.foreignTurn(threadId, turnId)
  })
  private readonly loaded = new LoadedThreads()
  private readonly feeds: EngineFeeds
  private readonly catalog = new CodexModelCatalog(
    (models, visible) => {
      this.saved.write(models)
      this.feeds.auth.catalogListed(visible)
    },
    () => this.deps.modelWindows?.() ?? new Map()
  )
  private readonly ledger = new CommandLedger()
  private readonly registry = new RunRegistry(this.ledger, () => this.feeds.auth.settled())
  private readonly items = new ItemIndex()
  private readonly configLayers = new ThreadConfigLayers()
  private readonly usageTotals = new Map<string, number>()
  private readonly reaper: CommandReaper
  private readonly upkeep: EngineUpkeep
  private readonly runDeps: CodexRunDeps
  private readonly appTools: ThreadAppTools
  private readonly sideFork: CodexSideFork
  private readonly crossAgents: CodexCrossAgents
  private readonly saved: SavedCodexModels
  private readonly phone: EngineRemote
  private readonly installs: CodexInstalls
  private isDisposing = false

  public constructor(private readonly deps: CodexEngineDeps) {
    this.saved = new SavedCodexModels(deps.modelsFile)
    this.installs = new CodexInstalls(deps, { current: () => this.supervisor.current(), binaryChanged: () => this.binaryChanged() })
    this.reaper = new CommandReaper(deps.processTable ?? psProcessTable, deps.signalGroup)
    this.supervisor = new CodexSupervisor({
      resolveLaunch: () => this.launchSpec(),
      clientInfo: deps.clientInfo,
      versionPolicy: launchVersionPolicy(deps.launch),
      onNotification: (n) => this.tap(n),
      onServerRequest: (req) => this.router.request(req) ?? (this.phone.held() ? this.router.hold(req) : Promise.resolve(failClosedReply(req))),
      spawn: deps.spawn,
      wireTap: deps.wireTap,
      experimental: () => this.phone.wanted()
    })
    this.supervisor.onExit((exit) => this.serverExited(exit))
    const { supervisor, registry, ledger, reaper, loaded, router } = this
    const remote = { held: () => this.phone.held() }
    this.upkeep = new EngineUpkeep({ supervisor, registry, ledger, reaper, loaded, router, remote, watched: { keeps: (id) => this.phone.keeps(id) } }, deps.launch?.idle)
    this.feeds = new EngineFeeds({
      ensure: () => this.feedServer(),
      current: () => this.supervisor.current(),
      recycle: () => this.supervisor.recycle((serverPid) => this.reaper.endAll(serverPid)),
      resetCooldown: () => this.supervisor.resetCooldown(),
      relistCatalog: (handle) => this.catalog.relist(handle.rpc, handle.generation),
      idle: () => this.registry.idle(),
      binarySetting: () => deps.binarySetting?.(),
      loginStamp: () => deps.loginStamp?.(),
      limitHistory: deps.limitHistory,
      download: deps.downloads?.pkg
    })
    const access = { current: () => supervisor.current(), ensure: () => this.feedServer() }
    this.phone = new EngineRemote({ access, account: this.feeds.account, store: deps.remoteIntent, upkeep: this.upkeep, loaded, router, feeds: this.feeds })
    const catalog = new CodexThreadCatalog((mayStart) => (mayStart ? this.rpc() : this.supervisor.current()?.rpc))
    this.transcripts = new CodexTranscripts(this, deps, deps.turnWork, catalog)
    this.appTools = new ThreadAppTools(deps.appTools)
    this.sideFork = new CodexSideFork({ rpc: () => this.rpc(), router: this.router, appTools: this.appTools })
    this.crossAgents = new CodexCrossAgents({ rpc: () => this.rpc(), router: this.router })
    const titles = new CodexSessionTitles({ rpc: () => this.rpc(), router: this.router, catalog: this.catalog })
    this.runDeps = {
      server: () => this.server(),
      disposing: () => this.isDisposing,
      router: this.router,
      loaded: this.loaded,
      instructions: new DeveloperInstructions(),
      adopted: new AdoptedThreads(deps.guidedThreads ?? new Set<string>()),
      configLayers: this.configLayers,
      appTools: this.appTools,
      account: this.feeds.account,
      catalog: this.catalog,
      ledger: this.ledger,
      reaper: this.reaper,
      items: this.items,
      activeTurns: this.upkeep.activeTurns,
      children: new KnownChildren(),
      features: deps.features ?? LIVE_FEATURES,
      turnWork: deps.turnWork,
      usageTotals: this.usageTotals,
      titles,
      register: (threadId, run, sink) => this.registry.register(threadId, run, sink),
      trackStop: (threadId, flow) => this.registry.trackStop(threadId, flow),
      current: () => this.supervisor.current()
    }
    this.phone.boot()
  }

  public startTurn(params: StartTurnParams): AgentRun {
    const run = startCodexTurn(this.runDeps, params)
    this.registry.started(run, resumeThreadOf(params))
    return run
  }

  public async modelEntries(): Promise<SupportedModel[]> {
    return this.catalog.supported() ?? this.saved.read()
  }

  public dispose(): Promise<void> | undefined {
    this.isDisposing = true
    this.phone.dispose()
    return this.supervisor.dispose((serverPid) => this.reaper.endAll(serverPid))
  }

  public auth(recheck?: EngineRecheck): Promise<EngineAuth> { return this.feeds.auth.check(recheck) }

  public install(): Promise<EngineAuth> { return this.installs.install(this.feeds.auth) ?? this.auth() }

  public onAuthChanged(listener: (auth: EngineAuth) => void): () => void { return this.feeds.auth.onChange(listener) }

  public binaryChanged(): Promise<EngineAuth> { return this.feeds.auth.binaryChanged() }

  public releaseManifest(manifest: unknown): void { this.installs.manifestRead(manifest) }

  public limits(): Promise<EngineLimits | null> { return this.feeds.limits.read() }

  public onLimits(listener: (limits: EngineLimits) => void): () => void { return this.feeds.limits.onChange(listener) }

  public limitHistory(): PlanUsageSample[] { return this.feeds.limits.history() }

  public forget(): void { this.feeds.limits.forget() }

  public approveDeniedAction(reviewId: string, rootThreadId: string): Promise<AutoDenialApproval> {
    return this.feeds.denials.approve(reviewId, rootThreadId)
  }

  public onPlanWall(listener: (windows: EngineLimitWindow[]) => void): () => void { return this.feeds.limits.onWall(listener) }

  public runCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
    return this.crossAgents.runCrossAgent(spec, sink)
  }

  public askAside(sessionId: string, source: CodexAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null> {
    return this.sideFork.ask(sessionId, source, ask, stream)
  }

  public dropSession(sessionId: string): void {
    this.usageTotals.delete(sessionId)
    this.appTools.dropSession(sessionId)
    for (const threadId of this.registry.dropSession(sessionId)) {
      this.upkeep.dropThread(threadId)
      this.markUnloaded(threadId)
    }
  }

  public get mcp(): EngineFeeds['mcp'] { return this.feeds.mcp }
  public get remote(): CodexEnginePort['remote'] { return this.phone.remote }
  public onForeignTurn(listener: Parameters<CodexEnginePort['onForeignTurn']>[0]): () => void { return this.phone.onForeignTurn(listener) }
  public get signIn(): CodexEnginePort['signIn'] { return this.feeds.signIn }

  public async rpc(): Promise<RpcConnection> {
    return (await this.server()).rpc
  }

  public async seedCarry(frame: CarryText, cwd: string): Promise<CarriedConversation> {
    const rpc = await this.rpc()
    const { thread } = await rpc.request('thread/start', {
      cwd,
      ephemeral: false,
      developerInstructions: frame.text
    })
    return {
      agentSessionId: codexAgentSessionId(thread.id),
      turns: frame.turns,
      summary: false,
      omitted: frame.omitted
    }
  }

  public runningVersion(): string | undefined {
    return this.supervisor.current()?.version
  }

  public markUnloaded(threadId: string): void {
    this.loaded.unmark(threadId)
    this.router.forget(threadId)
    this.registry.forgetThread(threadId)
    this.configLayers.forget(threadId)
  }

  public settle(threadId: string, timeoutMs: number): Promise<void> {
    return this.registry.stopEnded(threadId, timeoutMs)
  }

  public rootRead(turns: readonly Turn[]): void {
    this.runDeps.children.seed(turns)
  }

  private launchSpec(): Promise<CodexLaunchSpec> {
    return this.installs.launchSpec(this.feeds.auth.launchBinary())
  }

  private server(): Promise<CodexServerHandle> {
    this.upkeep.touch()
    return this.ensured()
  }

  private feedServer(): Promise<CodexServerHandle> {
    this.upkeep.arm()
    return this.ensured()
  }

  private async ensured(): Promise<CodexServerHandle> {
    try {
      const handle = await this.supervisor.ensure()
      this.feeds.auth.serverReady(handle)
      this.phone.serverReady(handle)
      return handle
    } catch (err) {
      if (!this.isDisposing && this.installs.startFailed(err)) return this.ensured()
      if (!this.isDisposing) this.feeds.auth.serverFailed(err)
      throw err
    }
  }

  private tap(n: ServerNotification): void {
    this.feeds.observe(n, this.supervisor.current()?.generation ?? 0)
    this.ledger.observe(n)
    if (n.method === 'item/completed') this.feeds.auth.settled()
    this.items.observe(n)
    this.upkeep.observe(n)
    const unloaded = unloadedThreadOf(n)
    if (unloaded !== undefined) this.loaded.unmark(unloaded)
    this.router.dispatch(n)
    if (unloaded !== undefined) this.markUnloaded(unloaded)
    if (n.method === 'thread/closed') this.appTools.unloaded(n.params.threadId)
  }

  private serverExited(exit: ServerExit): void {
    this.upkeep.serverExited(exit)
    this.feeds.serverExited(exit.generation)
    this.ledger.clear()
    this.items.clear()
    this.appTools.serverExited()
    this.router.serverLost(new Error(`codex app-server generation ${exit.generation} exited (code ${exit.code}, signal ${exit.signal})`))
  }

  private orphanTurn(threadId: string, turnId: string): void {
    const handle = this.supervisor.current()
    if (!handle || this.isDisposing) return
    log.warn(`sub-agent ${threadId} started turn ${turnId} after its run settled: interrupting it`)
    void interruptTurn(handle.rpc, { threadId, turnId })
  }
}
