// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, BaseEvent } from './domain'

export type PluginPartKind =
  | 'skills'
  | 'mcpServers'
  | 'hooks'
  | 'apps'
  | 'agents'
  | 'scheduledTasks'
  | 'appTemplates'
  | 'lspServers'
  | 'outputStyles'

export interface PluginPart {
  kind: PluginPartKind
  name: string
  detail?: string
  description?: string
  signInUrl?: string
}

export interface PluginView {
  id: string
  name: string
  marketplace: string
  title?: string
  description?: string
  version?: string
  source?: string
  iconDataUrl?: string
  suggestedPrompts?: string[]
  enabled: boolean
  parts: PluginPart[]
  hooks?: 'trusted' | 'untrusted' | 'changed'
  failure?: string
}

export interface PluginMarketplace<P> {
  name: string
  title?: string
  failure?: string
  plugins: P[]
}

export interface PluginRoster {
  engine: AgentEngine
  marketplaces: Array<PluginMarketplace<PluginView>>
  capabilities: { hookTrust: boolean; catalog?: false }
}

export interface PluginOffer {
  id: string
  name: string
  marketplace: string
  title?: string
  description?: string
  version?: string
  iconUrl?: string
  installed: boolean
  parts?: PluginPart[]
}

export interface PluginCatalog {
  engine: AgentEngine
  marketplaces: Array<PluginMarketplace<PluginOffer>>
}

export interface PluginInstalled {
  signIns: PluginPart[]
}

export interface PluginsApi {
  pluginRoster(engine: AgentEngine, projectId: string): Promise<PluginRoster>
  pluginCatalog(engine: AgentEngine, projectId: string): Promise<PluginCatalog>
  setPluginEnabled(engine: AgentEngine, projectId: string, id: string, enabled: boolean): Promise<void>
  installPlugin(engine: AgentEngine, projectId: string, id: string): Promise<PluginInstalled>
  uninstallPlugin(engine: AgentEngine, projectId: string, id: string): Promise<void>
  trustPluginHooks(engine: AgentEngine, projectId: string, id: string): Promise<void>
}

export type PluginsEvent = BaseEvent & { type: 'session.plugins'; on: number }
