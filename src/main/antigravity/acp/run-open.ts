// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PermissionMode } from '@shared/protocol'
import type { Logger } from '../../platform/logger'
import type { RemoteOpenFacts, StartTurnParams } from '../../ports'
import { NEXT_STEP_GUIDANCE } from '../../prompts/next-step-guidance'
import { AGY_PLAN_GUIDANCE } from '../../prompts/plan-guidance'
import { mediaCopier } from '../images'
import type { PromptLedger } from '../ledger'
import { workspacesOf } from '../conversation'
import { AcpNormalizer } from './normalize'
import { PhaseClock } from './phase-clock'
import type { AcpRunDeps, Live } from './run-deps'
import { AcpPipeline } from './run-pipeline'
import { AGY_COMPACT_ENV, agyStartLimit } from './compact'
import type { AcpSession, OpenRequest } from './sessions'
import { AcpStop } from './stop'
import type { SideUpdate } from './updates'

export const turnClock = (log: Logger): PhaseClock => new PhaseClock('turn', log)

export async function openSession(deps: AcpRunDeps, params: StartTurnParams, run: { cid: string; mode: PermissionMode; signal: AbortSignal; clock: PhaseClock; window: number }): Promise<AcpSession> {
  await deps.remoteReady?.(params.sessionId)
  const warm = deps.sessions.current(params.sessionId)
  const session = await deps.sessions.open(params.sessionId, run.cid, await openRequestOf(deps, params, run.mode, { signal: run.signal, window: run.window }))
  run.clock.mark(session === warm ? 'session reused' : 'agy up + session open')
  return session
}

export type OpenFacts = Omit<RemoteOpenFacts, 'resume' | 'permissionMode'>

export async function openRequestOf(
  deps: Pick<AcpRunDeps, 'appTools' | 'where' | 'settings' | 'windows' | 'extraMcpServers'>,
  params: OpenFacts,
  mode: PermissionMode,
  at: { signal?: AbortSignal; window?: number } = {}
): Promise<OpenRequest> {
  const appSpecs = await deps.appTools.servers(params.sessionId, params.nextStepsOff === true)
  const extraSpecs = deps.extraMcpServers?.(params.cwd) ?? []
  const seen = new Set(appSpecs.map((s) => s.name))
  const specs = [...appSpecs, ...extraSpecs.filter((s) => !seen.has(s.name))]
  const settings = deps.settings(params)
  const ownVar = params.compactAt === undefined && deps.where.env[AGY_COMPACT_ENV] !== undefined
  const compactAt = ownVar ? undefined : agyStartLimit(params.compactAt, at.window || deps.windows.of(settings.model))
  const guidance = [AGY_PLAN_GUIDANCE, ...(params.nextStepsOff === true ? [] : [NEXT_STEP_GUIDANCE])].join('\n\n')
  return { cwd: params.cwd, dirs: workspacesOf(params).slice(1), specs, where: deps.where, settings, mode, signal: at.signal, compactAt, compactDefault: params.compactAt === undefined, guidance }
}

export interface LiveHost {
  readonly deps: AcpRunDeps
  readonly ended: Promise<void>
  readonly normalizer: AcpNormalizer
  readonly clock: PhaseClock
  cid(): string
  emit(e: AgentEvent): void
  heard(): void
  side(update: SideUpdate): void
  running(): boolean
  forceEnd(): void
}

export function newLive(host: LiveHost, session: AcpSession): Live {
  const { deps, normalizer } = host
  const pipeline = new AcpPipeline({
    cid: () => host.cid(),
    nextIndex: session.meta.nextIndex,
    toolNames: session.profile.toolNames,
    normalizer,
    cache: deps.cache,
    record: deps.record,
    saveDir: deps.saveDir,
    emit: (e) => {
      host.heard()
      if (e.type === 'assistant.delta') host.clock.mark('first word')
      host.emit(e)
      if (e.type === 'action.updated' && e.status !== 'running' && host.running()) host.emit({ type: 'api.requesting', sessionId: e.sessionId })
    },
    side: (u) => host.side(u)
  })
  const steps = session.takeSteps()
  if (steps && !deps.cache.get(host.cid())) deps.cache.seed(host.cid(), steps)
  deps.cache.opened(host.cid())
  const { acpSessionId: sessionId, conn, process, mcpCommands } = session
  const stopper = new AcpStop({ sessionId, conn, process, mcpCommands, ended: host.ended, forceEnd: () => host.forceEnd(), timings: deps.timings, kill: deps.kill })
  return { session, pipeline, stopper }
}

export interface NormalizerHost {
  readonly deps: AcpRunDeps
  readonly params: StartTurnParams
  readonly turnId: string
  readonly ledger: PromptLedger
  cid(): string
}

export function newNormalizer({ deps, params, turnId, ledger, cid }: NormalizerHost): AcpNormalizer {
  return new AcpNormalizer({
    sessionId: params.sessionId,
    turnId,
    cwd: params.cwd,
    commit: () => ledger.commit(),
    media: mediaCopier(deps.saveDir, cid),
    autoCompactRatio: deps.profile.autoCompactRatio,
    compactAt: params.compactAt
  })
}
