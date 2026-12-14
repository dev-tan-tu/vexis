// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ExternalEngine } from '@shared/protocol'
import type {
  AgentRun,
  CrossAgentRunner,
  EngineMcpRoster,
  EnginePalette,
  EnginePlugins,
  ExternalEnginePort,
  ExternalTranscripts,
  StartTurnParams,
  UsageTurnSource
} from '../ports'
import type { ExternalSubAgentReads } from './engine-subagents'

export interface RegisteredExternalEngine {
  readonly engine: ExternalEngine
  readonly port: ExternalEnginePort
  readonly startTurn: (p: StartTurnParams) => AgentRun
  readonly transcripts: ExternalTranscripts
  readonly subagents?: ExternalSubAgentReads | undefined
  readonly crossAgent?: CrossAgentRunner | undefined
  readonly usageTurns?: UsageTurnSource | undefined
  readonly mcpRoster?: EngineMcpRoster | undefined
  readonly palette?: EnginePalette | undefined
  readonly plugins?: EnginePlugins | undefined
  readonly sessionPid?: ((sessionId: string) => number | undefined) | undefined
}

export class EngineRegistry {
  private readonly entries = new Map<ExternalEngine, RegisteredExternalEngine>()

  public register(entry: RegisteredExternalEngine): this {
    this.entries.set(entry.engine, entry)
    return this
  }

  public get(engine: ExternalEngine): RegisteredExternalEngine | undefined {
    return this.entries.get(engine)
  }

  public all(): RegisteredExternalEngine[] {
    return [...this.entries.values()]
  }

  public portsMap(): Partial<Record<ExternalEngine, ExternalEnginePort>> {
    const out: Partial<Record<ExternalEngine, ExternalEnginePort>> = {}
    for (const [k, v] of this.entries) out[k] = v.port
    return out
  }

  public turnRoutes(): Partial<Record<ExternalEngine, (p: StartTurnParams) => AgentRun>> {
    const out: Partial<Record<ExternalEngine, (p: StartTurnParams) => AgentRun>> = {}
    for (const [k, v] of this.entries) out[k] = v.startTurn
    return out
  }

  public transcriptStores(): Partial<Record<ExternalEngine, ExternalTranscripts>> {
    const out: Partial<Record<ExternalEngine, ExternalTranscripts>> = {}
    for (const [k, v] of this.entries) out[k] = v.transcripts
    return out
  }

  public subagentReads(): Partial<Record<ExternalEngine, ExternalSubAgentReads>> {
    const out: Partial<Record<ExternalEngine, ExternalSubAgentReads>> = {}
    for (const [k, v] of this.entries) if (v.subagents) out[k] = v.subagents
    return out
  }

  public crossAgentRunners(claude: CrossAgentRunner): Partial<Record<AgentEngine, CrossAgentRunner>> {
    const out: Partial<Record<AgentEngine, CrossAgentRunner>> = { claude }
    for (const [k, v] of this.entries) if (v.crossAgent) out[k] = v.crossAgent
    return out
  }

  public usageTurnSources(): Partial<Record<ExternalEngine, UsageTurnSource>> {
    const out: Partial<Record<ExternalEngine, UsageTurnSource>> = {}
    for (const [k, v] of this.entries) if (v.usageTurns) out[k] = v.usageTurns
    return out
  }

  public mcpRosters(): Partial<Record<ExternalEngine, EngineMcpRoster>> {
    const out: Partial<Record<ExternalEngine, EngineMcpRoster>> = {}
    for (const [k, v] of this.entries) if (v.mcpRoster) out[k] = v.mcpRoster
    return out
  }

  public palettes(): Partial<Record<ExternalEngine, EnginePalette>> {
    const out: Partial<Record<ExternalEngine, EnginePalette>> = {}
    for (const [k, v] of this.entries) if (v.palette) out[k] = v.palette
    return out
  }

  public plugins(claude: EnginePlugins): Partial<Record<AgentEngine, EnginePlugins>> {
    const out: Partial<Record<AgentEngine, EnginePlugins>> = { claude }
    for (const [k, v] of this.entries) if (v.plugins) out[k] = v.plugins
    return out
  }

  public sessionPid(engine: ExternalEngine, sessionId: string): number | undefined {
    return this.entries.get(engine)?.sessionPid?.(sessionId)
  }
}
