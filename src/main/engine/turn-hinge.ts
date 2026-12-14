// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ExternalEngine } from '@shared/protocol'
import { ENGINE_NAME, aName, agentSessionEngine, modelEngine } from '@shared/engines'
import type { AgentRun, AgentTurns, StartTurnParams } from '../ports'

type StartTurnFn = (p: StartTurnParams) => AgentRun
type ReviveRunFn = AgentTurns['reviveRun']
type OpenAsideForkFn = NonNullable<AgentTurns['openAsideFork']>

export function routeStartTurn(
  claude: StartTurnFn,
  codex: StartTurnFn,
  more: Partial<Record<ExternalEngine, StartTurnFn>> = {}
): StartTurnFn {
  const routes: Partial<Record<AgentEngine, StartTurnFn>> = { claude, codex, ...more }
  return (p) => {
    const resumes = p.resume === undefined ? p.engine : (agentSessionEngine(p.resume) ?? 'claude')
    if (resumes !== p.engine)
      throw new Error(`A${aName(p.engine).slice(1)} turn can't resume ${aName(resumes)} conversation.`)
    const start = routes[p.engine]
    if (!start) throw new Error(`${ENGINE_NAME[p.engine]} isn’t available in this build.`)
    return start(p)
  }
}

export function claudeOnlyRevive(revive: ReviveRunFn): ReviveRunFn {
  return (p) => {
    if (p.engine !== 'claude') throw new Error('reviveRun is Claude-only')
    return revive(p)
  }
}

export function claudeOnlyAsideFork(open: OpenAsideForkFn): OpenAsideForkFn {
  return (p) => {
    if (modelEngine(p.model) !== 'claude') throw new Error('openAsideFork is Claude-only')
    return open(p)
  }
}
