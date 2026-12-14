// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, McpAuthOutcome, McpRoster, McpServerFull, McpServerView } from '@shared/protocol'
import type { EngineMcpRoster, ProjectConfigService } from '../ports'
import type { McpServerSpec } from '../antigravity/step-types'

export interface UnifiedMcpDeps {
  engine: AgentEngine
  projectConfig: Pick<ProjectConfigService, 'listMcpServerConfigs'>
}

export function toMcpServerSpecs(servers: readonly McpServerFull[], disabled: ReadonlySet<string>): McpServerSpec[] {
  const specs: McpServerSpec[] = []
  for (const s of servers) {
    if (s.projectDisabled || disabled.has(s.name)) continue
    if (s.scope === 'project' && s.approval?.state === 'rejected') continue
    if (s.config.type === 'stdio') {
      specs.push({
        name: s.name,
        command: s.config.command,
        args: s.config.args ?? [],
        env: s.config.env ?? {},
        relay: false
      })
    } else if (s.config.type === 'http' || s.config.type === 'sse') {
      specs.push({
        name: s.name,
        url: s.config.url,
        headers: s.config.headers ?? {}
      })
    }
  }
  return specs
}

export class AcpEngineMcpRoster implements EngineMcpRoster {
  private readonly disabledByCwd = new Map<string, Set<string>>()
  private readonly listeners = new Set<() => void>()

  public constructor(private readonly deps: UnifiedMcpDeps) {}

  public specsFor(cwd: string): McpServerSpec[] {
    const disabled = this.disabledByCwd.get(cwd) ?? new Set<string>()
    return toMcpServerSpecs(this.deps.projectConfig.listMcpServerConfigs(cwd), disabled)
  }

  public async roster(cwd: string): Promise<McpRoster> {
    const configs = this.deps.projectConfig.listMcpServerConfigs(cwd)
    const disabled = this.disabledByCwd.get(cwd) ?? new Set<string>()
    const servers: McpServerView[] = configs.map((s) => {
      const isOff = s.projectDisabled || disabled.has(s.name)
      const transport = s.config.type === 'stdio' ? 'stdio' : s.config.type
      return {
        name: s.name,
        source: s.scope,
        engineSource: 'shanflow-unified',
        transport,
        state: isOff ? 'disabled' : 'connected',
        signIn: 'none',
        editable: true,
        toggleable: true,
        ...(isOff ? { disabledBy: s.projectDisabled ? 'project' : 'session' } : {}),
        ...(s.declaredIn ? { declaredIn: s.declaredIn } : {}),
        runs: s.config.type === 'stdio' ? { command: s.config.command, ...(s.config.args ? { args: s.config.args } : {}) } : { url: s.config.url },
        tools: []
      }
    })
    return {
      engine: this.deps.engine,
      capabilities: {
        hasProjectApproval: false,
        pushesStatus: false,
        connectorKind: null,
        toggleApplies: 'nextOpen',
        disableTiers: ['session'],
        signOut: false,
        addServer: true,
        testConnection: false
      },
      freshness: 'config-only',
      servers
    }
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  public async setEnabled(cwd: string, name: string, enabled: boolean): Promise<void> {
    const set = this.disabledByCwd.get(cwd) ?? new Set<string>()
    if (enabled) set.delete(name)
    else set.add(name)
    if (set.size === 0) this.disabledByCwd.delete(cwd)
    else this.disabledByCwd.set(cwd, set)
    for (const l of this.listeners) l()
  }

  public async signIn(): Promise<McpAuthOutcome> {
    return { kind: 'failed', error: 'Interactive MCP OAuth sign-in is configured through Claude or Codex settings.' }
  }
}
