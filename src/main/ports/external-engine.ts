// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AsideQuestion, EngineAuth, EngineRecheck, EngineTerminalRun, ExternalEngine, SupportedModel } from '@shared/protocol'
import type { AsideAnswer } from './agent-run'
import type { AsideStream } from './aside-fork'
import type { CarriedConversation } from './engine-carry'
import type { CarryText } from '../transcript'
import type { PtyCommand, SignInTerminal } from './pty'
import type { EngineLimitFeed } from './engine-limit-feed'
import type { SessionRemotePort } from './session-remote'

export interface ExternalEnginePort {
  readonly engine: ExternalEngine
  modelEntries(): Promise<SupportedModel[]>
  auth(recheck?: EngineRecheck): Promise<EngineAuth>
  onAuthChanged(listener: (auth: EngineAuth) => void): () => void
  install?(): Promise<EngineAuth>
  cancelInstall?(): void
  askAside?(sessionId: string, source: EngineAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null>
  seedCarry?(frame: CarryText, cwd: string): Promise<CarriedConversation>
  binaryChanged?(): Promise<EngineAuth>
  signInCommand?(run?: EngineTerminalRun): PtyCommand | undefined
  driveSignInTerminal?(run: EngineTerminalRun, term: SignInTerminal): void
  readonly limitFeed?: EngineLimitFeed | undefined
  readonly sessionRemote?: SessionRemotePort | undefined
  dropSession(sessionId: string): void
  dispose(): Promise<void> | undefined
}

export type EngineAsideSource = ({ thread: string } | { cwd: string }) & { nextStepsOff?: boolean | undefined }
