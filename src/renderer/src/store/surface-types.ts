// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DiffLine, InlineDoc } from '@shared/protocol'

export type PanelFacet = 'details' | 'changes' | 'tasks' | 'terminal' | 'files' | 'browser' | 'asides'

export interface GlanceTarget {
  path: string
  line?: number | undefined
  inline?: InlineDoc | undefined
  diff?: DiffLine[] | undefined
  walk?: { pics: GlancePic[]; at: number } | undefined
}

export interface GlancePic {
  src: string
  label: string
  full?: string | undefined
}

export interface FilesFile {
  path: string
  line?: number | undefined
  compare?: string | undefined
}

export type ReviewOpenIntent = 'commit' | { file: string; change?: number }

export type SettingsTab =
  | 'general'
  | 'engines'
  | 'claude'
  | 'codex'
  | 'antigravity'
  | 'muse'
  | 'orchestration'
  | 'permissions'
  | 'skillsapp'
  | 'shortcuts'
  | 'privacy'
  | 'project'
  | 'projpermissions'
  | 'projinstructions'
  | 'projtools'
  | 'skillsproj'
  | 'browserproj'
  | 'archivedproj'

export type SettingsScope = 'app' | 'project'
