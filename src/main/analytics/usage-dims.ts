// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { modelEngine, sessionEngine } from '@shared/engines'
import { parseProviderModel } from '@shared/providers'
import type {
  ClaudeLogin,
  ExternalEngine,
  CompactInitiator,
  FailureKind,
  ModelId,
  Session,
  ThinkingMode,
  ToolWindowTool,
  UsageDimValue,
  UsageDims
} from '@shared/protocol'
import type { TurnConfig, UsageCounter } from '../ports'

const CLAUDE_FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'] as const
const EXTERNAL_FAMILY: Record<ExternalEngine, UsageDimValue<'family'>> = { codex: 'gpt', antigravity: 'gemini', muse: 'muse' }

export function usageFamily(model: ModelId): UsageDimValue<'family'> {
  const engine = modelEngine(model)
  if (engine !== 'claude') return EXTERNAL_FAMILY[engine]
  if (parseProviderModel(model).provider) return 'other'
  if (model === 'default') return 'opus'
  const lower = model.toLowerCase()
  return CLAUDE_FAMILIES.find((family) => lower.includes(family)) ?? 'other'
}

const usageEffort = (thinking: ThinkingMode | undefined): UsageDimValue<'effort'> =>
  thinking === 'extra' ? 'xhigh' : (thinking ?? 'none')

export const turnDims = (c: Pick<TurnConfig, 'engine' | 'model' | 'thinking' | 'permissionMode'>): UsageDims<'turn.sent'> => ({
  engine: c.engine,
  family: usageFamily(c.model),
  effort: usageEffort(c.thinking),
  mode: c.permissionMode
})

export const engineDims = (session: Session | undefined): { engine?: UsageDimValue<'engine'> } =>
  session ? { engine: sessionEngine(session) } : {}

const NETWORK = /ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|network/i

export function failureCategory(e: { failure: FailureKind; message: string; planLimit?: true }): UsageDimValue<'failure'> {
  if (e.planLimit) return 'plan-limit'
  if (e.failure !== 'other' && e.failure !== 'engine') return e.failure
  return NETWORK.test(e.message) ? 'network' : e.failure
}

export const compactionTrigger = (initiator: CompactInitiator | undefined): UsageDimValue<'trigger'> =>
  initiator === 'manual' ? 'manual' : 'auto'

const PLANS = ['pro', 'max', 'team', 'enterprise'] as const

export function usagePlan(plan: string | undefined, login: ClaudeLogin): UsageDimValue<'plan'> {
  if (login !== null && login !== 'unread') return 'api-key'
  const lower = plan?.toLowerCase()
  return PLANS.find((p) => p === lower) ?? 'unknown'
}

export const TOOL_PANEL: Record<ToolWindowTool, UsageDimValue<'panel'>> = {
  files: 'files',
  changes: 'changes',
  terminal: 'terminal',
  browser: 'browser',
  tasks: 'background-tasks'
}

export function countAttachments(usage: UsageCounter | undefined, attached?: { images?: unknown[] | undefined; files?: unknown[] | undefined }): void {
  if (attached?.images?.length) usage?.count('attachment.added', { attachment: 'image' })
  if (attached?.files?.length) usage?.count('attachment.added', { attachment: 'file' })
}
