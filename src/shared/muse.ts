// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asAgentSessionId, type AgentSessionId, type ModelId, type ThinkingMode } from './protocol'
import { MUSE_DEFAULT_MODEL, MUSE_PREFIX } from './engines'

export { MUSE_PREFIX, MUSE_DEFAULT_MODEL, MUSE_DEFAULT_THINKING } from './engines'

export const MUSE_ACP_ID_PREFIX = 'acp_'

export function isMuseModel(model: ModelId | undefined): boolean {
  return model?.startsWith(MUSE_PREFIX) ?? false
}

export function museModelId(wireModel: string): ModelId {
  return `${MUSE_PREFIX}${wireModel}`
}

export function museThoughtLevel(thinking: ThinkingMode | undefined): string | undefined {
  return thinking === 'extra' ? 'xhigh' : thinking === 'low' || thinking === 'medium' || thinking === 'high' ? thinking : undefined
}

export function museWireModel(model: ModelId): string | undefined {
  if (!isMuseModel(model) || model === MUSE_DEFAULT_MODEL) return undefined
  return model.slice(MUSE_PREFIX.length) || undefined
}

export function museAgentSessionId(conversationId: string): AgentSessionId {
  return asAgentSessionId(`${MUSE_PREFIX}${conversationId}`)
}

export function museConversationId(agentSessionId: string): string {
  const conversationId = agentSessionId.slice(MUSE_PREFIX.length)
  if (!agentSessionId.startsWith(MUSE_PREFIX) || !conversationId) {
    throw new Error(`Not a Muse agent session id: ${agentSessionId}`)
  }
  return conversationId
}

export const MUSE_INSTALL_CMD = {
  posix: 'curl -fsSL https://dev.meta.ai/install.sh | bash',
  windows: 'irm https://dev.meta.ai/install.ps1 | iex'
} as const

export const MUSE_SIGNED_OUT_MESSAGE = 'Muse Code is signed out. Sign in with your Meta account or Meta Model API key in Settings → Muse.'

export interface MuseFallbackModel {
  readonly value: string
  readonly name: string
  readonly description: string
  readonly current?: true
}

export const MUSE_FALLBACK_MODELS: readonly MuseFallbackModel[] = [
  {
    value: 'muse-spark-1.3',
    name: 'Muse Spark 1.3',
    description: 'Meta’s flagship long-horizon coding model for multi-file engineering and multi-agent tasks.',
    current: true
  },
  {
    value: 'muse-spark-1.2',
    name: 'Muse Spark 1.2',
    description: 'Balanced Muse Spark model for repository-scale coding and tool workflows.'
  },
  {
    value: 'muse-ember',
    name: 'Muse Ember',
    description: 'High-throughput model optimized for fast subtasks, side chats, and rapid iterations.'
  }
]
