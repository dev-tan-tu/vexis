// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, ChildOutcome, ExternalEngine, Session } from '@shared/protocol'
import { isExternalEngine, sessionEngine } from '@shared/engines'
import { isAuthError } from '../../transcript'
import { externalEngine, limitFeed, type Ports } from '../../ports'
import type { TurnFacts } from '../turn/turn-ends'

type TrackerPorts = Pick<Ports, 'codexEngine' | 'antigravityEngine' | 'museEngine' | 'externalEngines'>

const epochMs = (at: number): number => (at < 1e12 ? at * 1000 : at)

export class TurnOutcomeTracker {
  private claudeResetAt: number | undefined

  public constructor(private readonly ports: TrackerPorts) {}

  public observe(e: AgentEvent): void {
    if (e.type === 'rate.limit' && e.status === 'rejected' && e.resetsAt !== undefined)
      this.claudeResetAt = epochMs(e.resetsAt)
  }

  public async outcome(child: Session, facts: TurnFacts): Promise<ChildOutcome> {
    const engine = sessionEngine(child)
    const external = isExternalEngine(engine) ? engine : undefined
    if (facts.walled) {
      const resetsAt = external ? await this.engineResetAt(external) : this.claudeResetAt
      return resetsAt === undefined ? { kind: 'limit' } : { kind: 'limit', resetsAt }
    }
    if (facts.error !== undefined) return (await this.signedOut(external, facts.error)) ? { kind: 'signed-out' } : { kind: 'failed' }
    return facts.interrupted || facts.stopped ? { kind: 'stopped' } : { kind: 'finished' }
  }

  private async signedOut(external: ExternalEngine | undefined, error: string): Promise<boolean> {
    if (!external) return isAuthError(error)
    const state = (await externalEngine(this.ports, external)?.auth())?.state
    return state === 'signed-out' || state === 'rejected'
  }

  private async engineResetAt(engine: ExternalEngine): Promise<number | undefined> {
    const windows = (await limitFeed(this.ports, engine)?.limits())?.windows ?? []
    const resets = windows
      .filter((w) => w.usedPercent >= 100 && w.resetsAt !== undefined)
      .map((w) => Date.parse(w.resetsAt ?? ''))
      .filter((at) => !Number.isNaN(at))
    return resets.length > 0 ? Math.max(...resets) : undefined
  }
}
