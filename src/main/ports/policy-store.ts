// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import type { PermissionPolicy } from '../store/policies'

export interface PolicyStore {
  findPolicy(
    projectPath: string,
    toolName: string,
    input?: Record<string, unknown>,
    engine?: AgentEngine
  ): PermissionPolicy | undefined
  savePolicy(policy: PermissionPolicy): void
  listPolicies(projectPath: string): PermissionPolicy[]
  listAllPolicies?(): PermissionPolicy[]
  removePolicy(projectPath: string, toolName: string): void
}
