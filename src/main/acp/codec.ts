// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'node:fs'
import { posix, win32 } from 'node:path'
import {
  AGY_ACP_ID_PREFIX,
  AGY_DEFAULT_MODEL,
  AGY_SIGNED_OUT_MESSAGE,
  agyAgentSessionId,
  agyConversationId,
  agyModelId,
  agyThoughtLevel,
  agyWireModel,
  isAgyVerifyReply
} from '@shared/antigravity'
import {
  MUSE_ACP_ID_PREFIX,
  MUSE_DEFAULT_MODEL,
  MUSE_SIGNED_OUT_MESSAGE,
  museAgentSessionId,
  museConversationId,
  museModelId,
  museThoughtLevel,
  museWireModel
} from '@shared/muse'
import { asAgentSessionId, type AgentEngine, type AgentSessionId, type EngineAccountKind, type ExternalEngine, type ModelId, type ThinkingMode } from '@shared/protocol'

export interface AcpCodec {
  readonly engine: ExternalEngine
  readonly displayName: string
  readonly accountKind: EngineAccountKind
  readonly prefix: string
  readonly acpIdPrefix: string
  readonly defaultModel: ModelId
  readonly defaultModelDescription: string
  readonly signedOutMessage: string
  readonly acpArgv: readonly string[]
  readonly binaryName: string
  modelId(wireModel: string): ModelId
  wireModel(model: ModelId): string | undefined
  thoughtLevel(thinking: ThinkingMode | undefined): string | undefined
  agentSessionId(conversationId: string): AgentSessionId
  conversationId(agentSessionId: string): string
  isVerifyReply?(text: string): boolean
}

export const ANTIGRAVITY_CODEC: AcpCodec = {
  engine: 'antigravity',
  displayName: 'Antigravity',
  accountKind: 'google',
  prefix: 'agy:',
  acpIdPrefix: AGY_ACP_ID_PREFIX,
  defaultModel: AGY_DEFAULT_MODEL,
  defaultModelDescription: 'Antigravity’s own default',
  signedOutMessage: AGY_SIGNED_OUT_MESSAGE,
  acpArgv: ['acp', '--process-per-session'],
  binaryName: 'agy',
  modelId: agyModelId,
  wireModel: agyWireModel,
  thoughtLevel: agyThoughtLevel,
  agentSessionId: agyAgentSessionId,
  conversationId: agyConversationId,
  isVerifyReply: isAgyVerifyReply
}

export const MUSE_CODEC: AcpCodec = {
  engine: 'muse',
  displayName: 'Muse',
  accountKind: 'meta',
  prefix: 'muse:',
  acpIdPrefix: MUSE_ACP_ID_PREFIX,
  defaultModel: MUSE_DEFAULT_MODEL,
  defaultModelDescription: 'Muse Code’s own default',
  signedOutMessage: MUSE_SIGNED_OUT_MESSAGE,
  acpArgv: ['acp', '--trust-workspace'],
  binaryName: 'muse',
  modelId: museModelId,
  wireModel: museWireModel,
  thoughtLevel: museThoughtLevel,
  agentSessionId: museAgentSessionId,
  conversationId: museConversationId
}

export function makeAcpCodec(spec: {
  engine: ExternalEngine
  displayName: string
  accountKind?: EngineAccountKind | undefined
  prefix: string
  acpArgv: readonly string[]
  binaryName: string
  signedOutMessage?: string | undefined
}): AcpCodec {
  const defaultModel: ModelId = `${spec.prefix}default`
  return {
    engine: spec.engine,
    displayName: spec.displayName,
    accountKind: spec.accountKind ?? 'apiKey',
    prefix: spec.prefix,
    acpIdPrefix: 'acp_',
    defaultModel,
    defaultModelDescription: `${spec.displayName}’s own default`,
    signedOutMessage: spec.signedOutMessage ?? `${spec.displayName} is signed out. Sign in in Settings → ${spec.displayName}.`,
    acpArgv: spec.acpArgv,
    binaryName: spec.binaryName,
    modelId: (wireModel) => `${spec.prefix}${wireModel}`,
    wireModel: (model) => (!model.startsWith(spec.prefix) || model === defaultModel ? undefined : model.slice(spec.prefix.length) || undefined),
    thoughtLevel: (thinking) => (thinking === 'extra' ? 'xhigh' : thinking === 'low' || thinking === 'medium' || thinking === 'high' ? thinking : undefined),
    agentSessionId: (cid) => asAgentSessionId(`${spec.prefix}${cid}`),
    conversationId: (id) => {
      const cid = id.slice(spec.prefix.length)
      if (!id.startsWith(spec.prefix) || !cid) throw new Error(`Not a ${spec.displayName} agent session id: ${id}`)
      return cid
    }
  }
}

export type BinarySource = 'setting' | 'env' | 'path' | 'usual'
export type BinaryLocation = { kind: 'found'; path: string; source: BinarySource } | { kind: 'missing'; reason: string }

export interface LocateBinarySpec {
  binaryName: string
  envVar?: string | undefined
  extraUsualDirs?: ((input: { platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string }) => string[]) | undefined
}

export interface LocateBinaryInput {
  setting: string | undefined
  env: NodeJS.ProcessEnv
  devOverrides: boolean
  platform: NodeJS.Platform
  home: string
}

export type BinaryFileExists = (path: string) => boolean

export const isRegularFile: BinaryFileExists = (path) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const nonEmpty = (v: string | undefined): string | undefined => (v?.trim() ? v.trim() : undefined)
const pathApi = (platform: NodeJS.Platform): typeof posix => (platform === 'win32' ? win32 : posix)
const exeFor = (name: string, platform: NodeJS.Platform): string => (platform === 'win32' && !/\.\w+$/.test(name) ? `${name}.exe` : name)

export function locateAcpBinary(
  spec: LocateBinarySpec,
  input: LocateBinaryInput,
  exists: BinaryFileExists = isRegularFile
): BinaryLocation {
  const named = nonEmpty(input.setting)
  if (named) return exists(named) ? { kind: 'found', path: named, source: 'setting' } : { kind: 'missing', reason: `${named} does not exist` }
  const override = input.devOverrides && spec.envVar ? nonEmpty(input.env[spec.envVar]) : undefined
  if (override) return exists(override) ? { kind: 'found', path: override, source: 'env' } : { kind: 'missing', reason: `${override} does not exist` }
  const exe = exeFor(spec.binaryName, input.platform)
  const api = pathApi(input.platform)
  const dirs = (input.env.PATH ?? '').split(api.delimiter).filter(Boolean)
  const onPath = dirs.map((dir) => api.join(dir, exe)).find(exists)
  if (onPath) return { kind: 'found', path: onPath, source: 'path' }
  const defaults =
    input.platform === 'win32'
      ? [
          api.join(nonEmpty(input.env.LOCALAPPDATA) ?? api.join(input.home, 'AppData', 'Local'), spec.binaryName, 'bin'),
          api.join(input.home, '.local', 'bin')
        ]
      : [api.join(input.home, '.local', 'bin'), api.join(input.home, 'bin'), '/opt/homebrew/bin', '/usr/local/bin']
  const extra = spec.extraUsualDirs?.({ platform: input.platform, env: input.env, home: input.home }) ?? []
  const usual = [...extra, ...defaults].map((dir) => api.join(dir, exe)).find(exists)
  return usual ? { kind: 'found', path: usual, source: 'usual' } : { kind: 'missing', reason: `${spec.binaryName} is not installed` }
}

export function isAcpEngine(engine: AgentEngine): engine is 'antigravity' | 'muse' {
  return engine === 'antigravity' || engine === 'muse'
}
