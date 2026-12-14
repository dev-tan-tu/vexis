// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  DEFAULT_SETTINGS,
  type AgentEngine,
  type EngineCapabilities,
  type ExternalEngine,
  type ModelId,
  type Session,
  type ThinkingMode
} from './protocol'

export const CODEX_PREFIX = 'codex:'
export const CODEX_DEFAULT_MODEL: ModelId = 'codex:default'
export const CODEX_DEFAULT_THINKING: ThinkingMode = 'high'
export const AGY_PREFIX = 'agy:'
export const AGY_DEFAULT_MODEL: ModelId = 'agy:default'
export const AGY_DEFAULT_THINKING: ThinkingMode = 'high'
export const MUSE_PREFIX = 'muse:'
export const MUSE_DEFAULT_MODEL: ModelId = 'muse:default'
export const MUSE_DEFAULT_THINKING: ThinkingMode = 'high'

export interface EngineEntry {
  readonly id: AgentEngine
  readonly name: string
  readonly prefix: '' | 'codex:' | 'agy:' | 'muse:'
  readonly defaultModel: ModelId
  readonly defaultThinking: ThinkingMode
  readonly settingsKeys?: {
    model: 'codexModel' | 'antigravityModel' | 'museModel'
    thinking: 'codexThinking' | 'antigravityThinking' | 'museThinking'
    compact: 'codexCompactAt' | 'antigravityCompactAt' | 'museCompactAt'
  }
  readonly capabilities: EngineCapabilities
}

export const ENGINE_IDS: readonly AgentEngine[] = ['claude', 'codex', 'antigravity', 'muse']
export const EXTERNAL_ENGINES: readonly ExternalEngine[] = ['codex', 'antigravity', 'muse']

export const ENGINES: Readonly<Record<AgentEngine, EngineEntry>> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    prefix: '',
    defaultModel: DEFAULT_SETTINGS.model,
    defaultThinking: DEFAULT_SETTINGS.thinking,
    capabilities: {
      modes: ['default', 'acceptEdits', 'plan', 'auto', 'bypass'],
      liveMode: true,
      efforts: ['low', 'medium', 'high', 'extra', 'max', 'ultra'],
      steer: { lands: 'settle', withdrawable: true },
      skills: 'claude-disk',
      mcp: 'claude-disk',
      asides: true,
      rewind: true,
      fork: true,
      carryTo: ['codex', 'antigravity', 'muse'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: true,
      idleCompact: true,
      remote: 'claude-bridge'
    }
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    prefix: CODEX_PREFIX,
    defaultModel: CODEX_DEFAULT_MODEL,
    defaultThinking: CODEX_DEFAULT_THINKING,
    settingsKeys: { model: 'codexModel', thinking: 'codexThinking', compact: 'codexCompactAt' },
    capabilities: {
      modes: ['default', 'acceptEdits', 'auto', 'bypass'],
      liveMode: false,
      efforts: ['low', 'medium', 'high', 'extra', 'ultra'],
      steer: { lands: 'fold', withdrawable: false },
      skills: 'engine',
      mcp: 'engine',
      asides: true,
      rewind: true,
      fork: true,
      carryTo: ['claude', 'antigravity', 'muse'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: false,
      idleCompact: false,
      remote: 'codex-env'
    }
  },
  antigravity: {
    id: 'antigravity',
    name: 'Antigravity',
    prefix: AGY_PREFIX,
    defaultModel: AGY_DEFAULT_MODEL,
    defaultThinking: AGY_DEFAULT_THINKING,
    settingsKeys: { model: 'antigravityModel', thinking: 'antigravityThinking', compact: 'antigravityCompactAt' },
    capabilities: {
      modes: ['default', 'acceptEdits', 'plan', 'auto', 'bypass'],
      liveMode: true,
      efforts: ['low', 'medium', 'high', 'extra'],
      steer: { lands: 'fold', withdrawable: false },
      skills: 'engine',
      mcp: 'engine',
      asides: true,
      rewind: true,
      fork: true,
      carryTo: ['claude', 'codex', 'muse'],
      limits: true,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: false,
      idleCompact: false,
      remote: 'session-command'
    }
  },
  muse: {
    id: 'muse',
    name: 'Muse',
    prefix: MUSE_PREFIX,
    defaultModel: MUSE_DEFAULT_MODEL,
    defaultThinking: MUSE_DEFAULT_THINKING,
    settingsKeys: { model: 'museModel', thinking: 'museThinking', compact: 'museCompactAt' },
    capabilities: {
      modes: ['default', 'acceptEdits', 'plan', 'auto', 'bypass'],
      liveMode: true,
      efforts: ['low', 'medium', 'high', 'extra'],
      steer: { lands: 'fold', withdrawable: false },
      skills: 'engine',
      mcp: 'engine',
      asides: true,
      rewind: true,
      fork: true,
      carryTo: ['claude', 'codex', 'antigravity'],
      limits: false,
      schedules: true,
      nests: true,
      subAgents: true,
      unsend: false,
      idleCompact: false,
      remote: false
    }
  }
}

export const ENGINE_NAME: Readonly<Record<AgentEngine, string>> = {
  claude: ENGINES.claude.name,
  codex: ENGINES.codex.name,
  antigravity: ENGINES.antigravity.name,
  muse: ENGINES.muse.name
}

export const knownEngine = (s: { engine?: string | undefined }): boolean =>
  s.engine === undefined || Object.hasOwn(ENGINE_NAME, s.engine)

export const aName = (e: AgentEngine): string => `${/^[AEIOU]/.test(ENGINE_NAME[e]) ? 'an' : 'a'} ${ENGINE_NAME[e]}`

export const ENGINE_NAMES_RE = ENGINE_IDS.map((e) => ENGINE_NAME[e]).join('|')

type EngineFacts = Pick<Session, 'engine' | 'agentSessionId'>

function prefixed(id: string): AgentEngine | undefined {
  return EXTERNAL_ENGINES.find((e) => id.startsWith(ENGINES[e].prefix))
}

export function modelEngine(model: ModelId): AgentEngine {
  return prefixed(model) ?? 'claude'
}

export function agentSessionEngine(id: string | undefined): AgentEngine | undefined {
  return id === undefined ? undefined : (prefixed(id) ?? 'claude')
}

export function sessionEngine(s: EngineFacts): AgentEngine {
  return s.engine ?? agentSessionEngine(s.agentSessionId) ?? 'claude'
}

export function isClaudeSession(s: EngineFacts): boolean {
  return sessionEngine(s) === 'claude'
}

export const capsOf = (e: AgentEngine): EngineCapabilities => ENGINES[e].capabilities

export const offersRemote = (s: EngineFacts): boolean => capsOf(sessionEngine(s)).remote !== false

export const planAllowed = (e: AgentEngine): boolean => capsOf(e).modes.includes('plan')

export function engineByName(name: string): AgentEngine | undefined {
  return ENGINE_IDS.find((e) => ENGINE_NAME[e] === name)
}

export function carryTargets(engine: AgentEngine): readonly AgentEngine[] {
  return capsOf(engine).carryTo
}

export function engineModelId(engine: AgentEngine, raw: string): ModelId {
  return modelEngine(raw) === engine ? raw : `${ENGINES[engine].prefix}${raw}`
}

export function enginesWith(has: (caps: EngineCapabilities) => boolean): AgentEngine[] {
  return ENGINE_IDS.filter((e) => has(capsOf(e)))
}

export function isExternalEngine(e: AgentEngine): e is ExternalEngine {
  return e !== 'claude'
}
