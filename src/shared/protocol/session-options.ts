// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PageNotesPart } from './browser-annotate'
import type { SendMention } from './messaging'
import type { ModelId, PermissionMode, ThinkingMode } from './models'
import type { PermissionDecision, PlanDecision } from './permissions'
import type { TaskOutputTail } from './tasks-window'

export type SessionSort = 'time' | 'alpha' | 'none'

export type ThinkingDisplay = 'hidden' | 'collapsed' | 'expanded'

export type NetworkMode = 'off' | 'on'

export interface SessionOptions {
  model: ModelId
  permissionMode: PermissionMode
  thinking: ThinkingMode
  autoCompactIdle: boolean
  autoCompactCeiling: number
  thinkingDisplay?: ThinkingDisplay | undefined
  skills?: string[] | undefined
  fallbackModel?: ModelId | undefined
  network?: NetworkMode | undefined
  codexModel?: ModelId | undefined
  codexThinking?: ThinkingMode | undefined
  antigravityModel?: ModelId | undefined
  antigravityThinking?: ThinkingMode | undefined
  museModel?: ModelId | undefined
  museThinking?: ThinkingMode | undefined
  compactAt?: number | undefined
  codexCompactAt?: number | undefined
  antigravityCompactAt?: number | undefined
  museCompactAt?: number | undefined
  outputStyle?: string | undefined
  fastMode?: boolean | undefined
}

export type OptionOverrides = Partial<SessionOptions>

export type OptionPatch = { [K in keyof SessionOptions]?: SessionOptions[K] | null }

export interface PromptImage {
  mediaType: string
  data: string
}

export interface PromptFile {
  id: string
  name: string
  mediaType: string
  size: number
  path?: string | undefined
}

export type SteerRetractOutcome = 'dropped' | 'too-late' | 'unsupported'
export interface SteerRetractResult {
  outcome: SteerRetractOutcome
}

export interface SteerTraits {
  lands: 'fold' | 'settle'
  withdrawable: boolean
}

export interface SendPromptParams {
  overrides?: OptionOverrides
  attachments?: { images?: PromptImage[] | undefined; files?: PromptFile[] | undefined; pageNotes?: PageNotesPart | undefined }
  mention?: SendMention
  clientMsgId?: string
  steer?: boolean
}

export type SendCommand = 'compact' | 'clear'

export type SendReceipt =
  | { kind: 'started' }
  | { kind: 'steered' }
  | { kind: 'queued' }
  | { kind: 'command'; command: SendCommand | 'loop'; usage?: true }

export interface TurnApi {
  stageAttachment(sessionId: string, name: string, mediaType: string, dataBase64: string): Promise<PromptFile>
  stageAttachmentPath(sessionId: string, path: string, mediaType: string): Promise<PromptFile>
  unstageAttachment(sessionId: string, id: string): Promise<void>
  sendPrompt(sessionId: string, prompt: string, params?: SendPromptParams): Promise<SendReceipt>
  runCommand(sessionId: string, command: SendCommand): Promise<SendReceipt>
  interrupt(sessionId: string, opts?: { unsend?: boolean }): Promise<void>
  stopTask(sessionId: string, taskId: string): Promise<void>
  getTaskOutput(sessionId: string, taskId: string): Promise<TaskOutputTail | null>
  retractSteer(sessionId: string, clientMsgId: string): Promise<SteerRetractResult>
  sendSteersNow(sessionId: string): Promise<void>
  answerPermission(requestId: string, decision: PermissionDecision): Promise<void>
  answerPlanDecision(requestId: string, decision: PlanDecision): Promise<void>
  answerQuestion(requestId: string, answers: string[][] | null, sessionId: string): Promise<void>
}
