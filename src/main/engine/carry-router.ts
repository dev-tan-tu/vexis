// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { nominalContextWindow, type AgentEngine, type ExternalEngine, type HistoryPage } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import type { CarriedConversation, CarryRequest, CarrySeedParams, EngineCarry, ExternalEnginePort, TranscriptStore } from '../ports'
import { carryBudget, cutBeforePrompt, renderCarry } from '../transcript'
import { carryToCodex, type CarryToCodexDeps } from './carry-to-codex'

export type SeedClaude = (
  history: HistoryPage,
  anchor: string | undefined,
  seed: CarrySeedParams,
  from: { engine: AgentEngine; budget?: number | undefined }
) => Promise<CarriedConversation | undefined>

export interface CarryRouterDeps extends CarryToCodexDeps {
  history: Pick<TranscriptStore, 'getHistory'>
  seedClaude: SeedClaude
  external(engine: ExternalEngine): ExternalEnginePort | undefined
}

const windowOf = (model: string): number => nominalContextWindow({ value: model, description: '' })

export class CarryRouter implements EngineCarry {
  public constructor(private readonly deps: CarryRouterDeps) {}

  public into(target: AgentEngine, req: CarryRequest): Promise<CarriedConversation | undefined> {
    if (target === 'claude') return this.toClaude(req)
    if (target === 'codex' && req.source.engine === 'claude') return carryToCodex(this.deps, req.source)
    return this.toSeeded(target, req)
  }

  private async toClaude(req: CarryRequest): Promise<CarriedConversation | undefined> {
    return this.deps.seedClaude(await this.history(req), req.source.anchor, req.seed, { engine: req.source.engine })
  }

  private async toSeeded(target: ExternalEngine, req: CarryRequest): Promise<CarriedConversation | undefined> {
    const port = this.deps.external(target)
    if (!port?.seedCarry) throw new Error(`Forking onto ${ENGINE_NAME[target]} isn’t available.`)
    const items = cutBeforePrompt((await this.history(req)).items, req.source.anchor)
    const frame = renderCarry(items, req.source.engine, carryBudget(windowOf(req.seed.model)))
    return frame && port.seedCarry(frame, req.source.cwd)
  }

  private async history(req: CarryRequest): Promise<HistoryPage> {
    return this.deps.history.getHistory(req.source.cwd, req.source.agentSessionId, { all: true })
  }
}
