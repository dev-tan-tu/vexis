// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync } from 'node:fs'
import type { EngineAuth, EngineBinaryInfo, EngineRecheck, EngineState } from '@shared/protocol'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import { logger } from '../../platform/logger'
import type { ProcessTable } from '../../platform/process-table'
import { modelsOf, readModels, writeModels, type AcpModel } from './models'
import type { AgyLocation } from './locate'
import { acpEnv, AcpProcess, AGY_ACP_ARGV, type LadderTimings, type SpawnAgy } from './process'
import { ACP_LOCAL, AcpRpcError, isAuthRequired } from './wire/rpc-error'
import { tierOf } from './session-open'
import type { InitializeParams, SessionState } from './wire/types'

const TTL_MS = 60_000
const PROBE_REQUEST_TIMEOUT_MS = 30_000
const log = logger('antigravity/acp-auth')

export interface AcpAuthDeps {
  locate(): AgyLocation
  spawn(path: string): SpawnAgy
  env: NodeJS.ProcessEnv
  table: ProcessTable
  clientInfo: InitializeParams['clientInfo']
  probeDir: string
  catalogFile: string
  codec?: AcpCodec | undefined
  email?: (() => string | undefined) | undefined
  ladder?: LadderTimings | undefined
  ttlMs?: number | undefined
  requestTimeoutMs?: number | undefined
  now?: (() => number) | undefined
}

interface Probed {
  state: EngineState
  detail?: string
  models?: AcpModel[]
  plan?: string | undefined
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class AcpAuth {
  private snapshot: EngineAuth | undefined
  private probedAt = 0
  private probing: Promise<EngineAuth> | undefined
  private running: AcpProcess | undefined
  private version: string | undefined
  private catalog: AcpModel[]
  private readonly listeners = new Set<(auth: EngineAuth) => void>()

  public constructor(private readonly deps: AcpAuthDeps) {
    this.catalog = readModels(deps.catalogFile)
  }

  public models(): readonly AcpModel[] {
    return this.catalog
  }

  public onChange(listener: (auth: EngineAuth) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  public check(recheck?: EngineRecheck): Promise<EngineAuth> {
    if (recheck === 'read') return Promise.resolve(this.snapshot ?? this.located())
    if (recheck !== 'restart' && this.snapshot && this.now() - this.probedAt < (this.deps.ttlMs ?? TTL_MS)) return Promise.resolve(this.snapshot)
    if (this.probing && recheck !== 'restart') return this.probing
    const run: Promise<EngineAuth> = (this.probing ?? Promise.resolve())
      .then(
        () => this.probe(),
        () => this.probe()
      )
      .finally(() => {
        if (this.probing === run) this.probing = undefined
      })
    this.probing = run
    return run
  }

  public signedOut(): void {
    this.probedAt = this.now()
    this.publish({ ...(this.snapshot ?? this.located()), state: 'signed-out', plan: undefined, email: undefined })
  }

  public planSeen(plan: string): void {
    const email = this.deps.email?.()
    if (this.snapshot?.plan === plan && this.snapshot.email === email) return
    this.snapshot = { ...(this.snapshot ?? this.located()), plan, email }
    for (const listener of this.listeners) listener(this.snapshot)
  }

  public dispose(): Promise<void> | undefined {
    return this.running?.stop()
  }

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }

  private async probe(): Promise<EngineAuth> {
    const located = this.deps.locate()
    if (located.kind === 'missing') return this.publish(this.authOf(located, { state: 'missing', detail: located.reason }))
    const probed = await this.ask(located.path)
    if (probed.state === 'ready') {
      this.catalog = probed.models ?? []
      writeModels(this.deps.catalogFile, this.catalog)
    }
    return this.publish(this.authOf(located, probed))
  }

  private located(): EngineAuth {
    const located = this.deps.locate()
    return this.authOf(located, located.kind === 'missing' ? { state: 'missing', detail: located.reason } : { state: 'unknown' })
  }

  private async ask(path: string): Promise<Probed> {
    let proc: AcpProcess
    try {
      mkdirSync(this.deps.probeDir, { recursive: true })
      const { env, table, clientInfo, ladder, probeDir } = this.deps
      const argv = [...(this.deps.codec?.acpArgv ?? AGY_ACP_ARGV)]
      proc = await AcpProcess.open(this.deps.spawn(path), { argv, env: acpEnv(env), cwd: probeDir }, { table, clientInfo, ...(ladder ? { ladder } : {}) })
    } catch (err) {
      const label = this.deps.codec?.binaryName ?? 'agy'
      log.warn(`${label} did not start: ${messageOf(err)}`)
      const unsupported = err instanceof AcpRpcError && err.code === ACP_LOCAL.badVersion
      return { state: unsupported ? 'unsupported' : 'cant-start', detail: messageOf(err) }
    }
    this.running = proc
    try {
      return await this.openSession(proc)
    } finally {
      this.running = undefined
      await proc.stop()
    }
  }

  private async openSession(proc: AcpProcess): Promise<Probed> {
    const { conn } = proc
    const version = conn.agentInfo.version
    if (version) this.version = version
    try {
      const state = await conn.request<SessionState>('session/new', { cwd: this.deps.probeDir, mcpServers: [] }, this.requestTimeout())
      if (conn.caps.sessionCapabilities?.close) await conn.request('session/close', { sessionId: state.sessionId }, this.requestTimeout()).catch(() => undefined)
      return { state: 'ready', models: modelsOf(state.configOptions), plan: tierOf(state) }
    } catch (err) {
      if (isAuthRequired(err)) return { state: 'signed-out' }
      log.warn(`agy session probe failed: ${messageOf(err)}`)
      return { state: 'cant-start', detail: messageOf(err) }
    }
  }

  private requestTimeout(): AbortSignal {
    return AbortSignal.timeout(this.deps.requestTimeoutMs ?? PROBE_REQUEST_TIMEOUT_MS)
  }

  private authOf(located: AgyLocation, probed: Probed): EngineAuth {
    const email = probed.state === 'ready' || probed.state === 'unknown' ? this.deps.email?.() : undefined
    const binary: EngineBinaryInfo | undefined =
      located.kind === 'found' ? { path: located.path, version: this.version ?? '', source: located.source === 'usual' ? 'path' : located.source } : undefined
    const codec = this.deps.codec ?? ANTIGRAVITY_CODEC
    return {
      engine: codec.engine,
      account: codec.accountKind,
      state: probed.state,
      checkedAt: this.now(),
      supportedVersions: 'ACP v1',
      modelCount: this.catalog.length,
      ...(binary ? { binary } : {}),
      ...(probed.plan ? { plan: probed.plan } : {}),
      ...(email ? { email } : {}),
      ...(probed.detail ? { detail: probed.detail } : {})
    }
  }

  private publish(auth: EngineAuth): EngineAuth {
    this.snapshot = auth
    this.probedAt = this.now()
    for (const listener of this.listeners) listener(auth)
    return auth
  }
}
