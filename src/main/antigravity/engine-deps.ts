// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AppSettings } from '@shared/protocol'
import type { AnsweredQuestionEntry, AppToolHost } from '../ports'
import type { ProcessTable } from '../platform/process-table'
import type { McpServerSpec } from './step-types'
import type { AgyProfile } from './acp/agy-profile'
import type { AcpAuthDeps } from './acp/auth'
import type { FileExists } from './acp/locate'
import type { SpawnAgy } from './acp/process'
import type { AcpRemoteDeps } from './acp/remote'
import type { AcpRunDeps } from './acp/run'
import type { AcpSessionsDeps } from './acp/sessions'

export interface AcpOverrides {
  spawn?: SpawnAgy | undefined
  exists?: FileExists | undefined
  profile?: AgyProfile | undefined
  sessions?: Partial<AcpSessionsDeps> | undefined
  run?: Partial<AcpRunDeps> | undefined
  auth?: Partial<AcpAuthDeps> | undefined
  remote?: Pick<AcpRemoteDeps, 'commandMs'> | undefined
}

export interface AntigravityEngineDeps {
  userData: string
  packaged: boolean
  appVersion: string
  env: NodeJS.ProcessEnv
  appTools?: AppToolHost | undefined
  extraMcpServers?: ((cwd: string) => McpServerSpec[]) | undefined
  answeredQuestions?: ((agentSessionId: string) => AnsweredQuestionEntry[]) | undefined
  processTable?: ProcessTable | undefined
  platformName?: NodeJS.Platform | undefined
  overrides?: AcpOverrides | undefined
}
