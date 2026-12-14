// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import type { Persistence } from './store'
import { evaluateUnifiedPolicies } from '../session/gates/unified-policy'

export interface PermissionPolicy {
  projectPath: string
  toolName: string
  decision: 'allow' | 'deny'
  engine?: AgentEngine | 'all' | undefined
  savedFrom?: string | undefined
  savedAt?: number | undefined
}

export class PoliciesStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public findPolicy(
    projectPath: string,
    toolName: string,
    input?: Record<string, unknown>,
    engine?: AgentEngine
  ): PermissionPolicy | undefined {
    const exact = this.data.permissionPolicies.find(
      (p) => p.projectPath === projectPath && p.toolName === toolName && (!p.engine || p.engine === 'all' || !engine || p.engine === engine)
    )
    if (exact) return exact
    return evaluateUnifiedPolicies(this.data.permissionPolicies, { projectPath, toolName, input, engine })
  }

  public listAllPolicies(): PermissionPolicy[] {
    return [...this.data.permissionPolicies]
  }

  public savePolicy(policy: PermissionPolicy): void {
    const i = this.data.permissionPolicies.findIndex(
      (p) => p.projectPath === policy.projectPath && p.toolName === policy.toolName
    )
    if (i >= 0) this.data.permissionPolicies[i] = policy
    else this.data.permissionPolicies.push(policy)
    this.persist.flush()
  }

  public listPolicies(projectPath: string): PermissionPolicy[] {
    return this.data.permissionPolicies.filter((p) => p.projectPath === projectPath || p.projectPath === '*')
  }

  public removePolicy(projectPath: string, toolName: string): void {
    const i = this.data.permissionPolicies.findIndex(
      (p) => p.projectPath === projectPath && p.toolName === toolName
    )
    if (i < 0) return
    this.data.permissionPolicies.splice(i, 1)
    this.persist.flush()
  }
}
