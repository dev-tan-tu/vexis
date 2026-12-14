// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asAgentSessionId, type AgentSessionId, type EngineAuth, type ExternalEngine, type ModelId, type Session } from './protocol'
import { CODEX_DEFAULT_MODEL, CODEX_PREFIX, sessionEngine } from './engines'

export {
  CODEX_PREFIX,
  CODEX_DEFAULT_MODEL,
  CODEX_DEFAULT_THINKING,
  ENGINE_NAME,
  modelEngine,
  sessionEngine
} from './engines'

type EngineFacts = Pick<Session, 'engine' | 'agentSessionId'>

export function isCodexModel(model: ModelId | undefined): boolean {
  return model?.startsWith(CODEX_PREFIX) ?? false
}

export function codexModelId(wireModel: string): ModelId {
  return `${CODEX_PREFIX}${wireModel}`
}

export function codexWireModel(model: ModelId): string | undefined {
  if (!isCodexModel(model) || model === CODEX_DEFAULT_MODEL) return undefined
  return model.slice(CODEX_PREFIX.length) || undefined
}

export function isCodexAgentSessionId(id: string | undefined): boolean {
  return id?.startsWith(CODEX_PREFIX) ?? false
}

export function codexAgentSessionId(threadId: string): AgentSessionId {
  return asAgentSessionId(`${CODEX_PREFIX}${threadId}`)
}

export function codexThreadId(agentSessionId: string): string {
  const threadId = agentSessionId.slice(CODEX_PREFIX.length)
  if (!isCodexAgentSessionId(agentSessionId) || !threadId) {
    throw new Error(`Not a Codex agent session id: ${agentSessionId}`)
  }
  return threadId
}

export function isCodexSession(s: EngineFacts): boolean {
  return sessionEngine(s) === 'codex'
}

export function newerThanTestedNote(version: string, testedMax: string): string {
  return `Codex ${version} is newer than the version Vexis was tested with (${testedMax}).`
}

export function enginesMixed(auth: Partial<Record<ExternalEngine, Pick<EngineAuth, 'state'>>>): boolean {
  return Object.values(auth).some((a) => a?.state === 'ready')
}

export const CODEX_SIGNED_OUT_MESSAGE = 'Codex isn’t signed in. Run `codex login` (or `codex login --with-api-key`) in a terminal, then retry.'
export const CODEX_LOGIN_EXPIRED_MESSAGE = 'Codex’s ChatGPT sign-in expired. Run `codex login` in a terminal, then retry.'
export const CODEX_CREDENTIALS_REJECTED_MESSAGE =
  'Codex’s credentials were turned down (401). Run `codex login` in a terminal, or fix the model provider’s credentials in your Codex config, then retry.'
