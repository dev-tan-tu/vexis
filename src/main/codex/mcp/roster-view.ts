// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AuthWithoutConnectors, McpCapabilities, McpRoster, McpServerView, McpSource } from '@shared/protocol'
import type { CodexAppFacts, CodexAppsState } from './apps'
import { scrubUrls } from './display-url'
import type { CodexMcpFacts, CodexMcpRosterView } from './roster'
import type { CodexMcpOrigin } from './status-map'

export const CODEX_MCP_CAPABILITIES: McpCapabilities = {
  hasProjectApproval: false,
  pushesStatus: true,
  connectorKind: 'chatgpt-apps',
  toggleApplies: 'nextOpen',
  disableTiers: ['everywhere'],
  signOut: false,
  addServer: false,
  testConnection: false
}

type NoChatGpt = Extract<CodexAppsState, { state: 'needs-chatgpt-login' }>['account']

const WITHOUT_CHATGPT: Record<NoChatGpt, AuthWithoutConnectors> = { apiKey: 'api-key', bedrock: 'bedrock', provider: 'provider', meta: 'provider' }

function appsAbsent(apps: CodexAppsState | undefined): McpRoster['connectors'] {
  if (apps?.state === 'needs-chatgpt-login') return WITHOUT_CHATGPT[apps.account]
  return apps?.state === 'unavailable' ? 'unreadable' : undefined
}

const SOURCE: Record<CodexMcpOrigin, McpSource> = { user: 'user', project: 'project', managed: 'managed', plugin: 'plugin', unknown: 'user' }
const BLOCKED: Partial<Record<CodexMcpOrigin, NonNullable<McpServerView['toggleBlocked']>>> = { project: 'project-file', managed: 'managed' }

function stateOf(row: CodexMcpFacts, unread: boolean): Pick<McpServerView, 'state' | 'error'> {
  if (row.status === 'not-running' && unread) return { state: 'unknown' }
  return row.error ? { state: row.status, error: scrubUrls(row.error) } : { state: row.status }
}

function serverView(row: CodexMcpFacts, view: CodexMcpRosterView): McpServerView {
  const blocked = row.switchable ? undefined : BLOCKED[row.origin]
  const runs = view.runs[row.name]
  return {
    name: row.name,
    source: SOURCE[row.origin],
    engineSource: row.origin,
    transport: row.transport === 'http' ? 'http' : 'stdio',
    ...stateOf(row, view.threadId === undefined || view.configOnly === true),
    signIn: row.transport === 'http' ? 'oauth' : 'none',
    editable: false,
    toggleable: row.switchable,
    ...(blocked ? { toggleBlocked: blocked } : {}),
    ...(row.switchable && !row.enabled ? { disabledBy: 'everywhere' as const } : {}),
    ...(runs ? { runs } : {}),
    ...(row.plugin ? { plugin: row.plugin } : {}),
    tools: row.tools.map((name) => ({ name }))
  }
}

function appView(app: CodexAppFacts, servers: ReadonlySet<string>): McpServerView {
  return {
    name: app.name,
    source: 'connector',
    engineSource: 'chatgpt-app',
    transport: 'connector',
    state: !app.enabled ? 'disabled' : app.accessible ? 'connected' : 'needs-auth',
    signIn: 'connector',
    editable: false,
    toggleable: !servers.has(app.name),
    ...(app.enabled ? {} : { disabledBy: 'everywhere' as const }),
    tools: []
  }
}

export function codexMcpRoster(view: CodexMcpRosterView): McpRoster {
  const servers = new Set(view.servers.map((s) => s.name))
  const apps = view.apps?.state === 'ready' ? view.apps.apps.map((app) => appView(app, servers)) : []
  const absent = appsAbsent(view.apps)
  return {
    engine: 'codex',
    capabilities: CODEX_MCP_CAPABILITIES,
    freshness: view.configOnly ? 'config-only' : view.threadId === undefined ? 'roster-handle' : 'live',
    servers: [...view.servers.map((row) => serverView(row, view)), ...apps],
    ...(absent ? { connectors: absent } : {})
  }
}
