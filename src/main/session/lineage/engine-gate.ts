// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, EngineUnavailableReason, ExternalEngine, PlanUsageBucket } from '@shared/protocol'
import { isExternalEngine } from '@shared/engines'
import { externalEngine, limitFeed, type Ports } from '../../ports'

type EngineGatePorts = Pick<Ports, 'codexEngine' | 'antigravityEngine' | 'museEngine' | 'externalEngines' | 'planUsageCache'>

export class EngineGate {
  public constructor(private readonly ports: EngineGatePorts) {}

  public async unavailable(engine: AgentEngine): Promise<EngineUnavailableReason | undefined> {
    return isExternalEngine(engine) ? this.external(engine) : this.claude()
  }

  private claude(): EngineUnavailableReason | undefined {
    const usage = this.ports.planUsageCache?.get()?.usage
    const now = Date.now()
    const walled = (b: PlanUsageBucket | null | undefined): boolean =>
      !!b && b.utilization >= 100 && Date.parse(b.resetsAt) > now
    return walled(usage?.fiveHour) || walled(usage?.sevenDay) ? 'limit' : undefined
  }

  private async external(engine: ExternalEngine): Promise<EngineUnavailableReason | undefined> {
    const port = externalEngine(this.ports, engine)
    if (!port) return 'missing'
    try {
      const { state } = await port.auth()
      if (state === 'missing' || state === 'unsupported' || state === 'cant-start') return 'missing'
      if (state === 'signed-out' || state === 'rejected') return 'signed-out'
      return (await limitFeed(this.ports, engine)?.limits())?.reached ? 'limit' : undefined
    } catch {
      return 'missing'
    }
  }
}
