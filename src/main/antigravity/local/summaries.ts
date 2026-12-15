// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { samePath } from '../../platform/path-key'
import { changeStamp, fresherConversationFile, readDb, summariesFile } from './agy-data'

export interface AgySummary {
  agyId: string
  title: string
  folder: string
  lastActiveAt: number
}

interface Row {
  conversation_id: string
  title: string
  preview: string
  workspace_uris: string
  last_modified_time: string
  project_id: string
}

const QUERY = `select conversation_id, title, preview, workspace_uris, last_modified_time, project_id from conversation_summaries
  where parent_conversation_id = '' and nesting_depth = 0 and step_count > 0`

const FALLBACK_TITLE = 'Antigravity session'
const SPECIAL_PROJECT_IDS = new Set(['', 'outside-of-project', 'default-cli-project'])

export function agyTime(s: string): number {
  const ms = Date.parse(s.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(ms) ? 0 : ms
}

function parseUris(uris: string): string[] {
  try {
    const parsed: unknown = JSON.parse(uris)
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.startsWith('file:'))
      : []
  } catch {
    return []
  }
}

function firstFolderOf(uris: string): string | undefined {
  const first = parseUris(uris)[0]
  if (!first) return undefined
  try {
    return fileURLToPath(first)
  } catch {
    return undefined
  }
}

function existingFolderOf(uris: string): string | undefined {
  for (const uri of parseUris(uris)) {
    try {
      const path = fileURLToPath(uri)
      if (existsSync(path)) return path
    } catch {
      continue
    }
  }
  return undefined
}

export class AgySummaries {
  private cached: { stamp: string; list: AgySummary[] } | undefined

  public constructor(
    private readonly dataDir: () => string,
    private readonly extraDataDirs?: () => readonly string[],
    private readonly fallbackFolder?: () => string | undefined
  ) {}

  public all(): AgySummary[] {
    const dirs = [...new Set([this.dataDir(), ...(this.extraDataDirs?.() ?? [])])]
    const fallback = this.fallbackFolder?.()
    const stamp = `${dirs.map((d) => changeStamp(summariesFile(d))).join('|')}|${fallback ?? ''}`
    if (this.cached?.stamp === stamp) return this.cached.list

    const rows = dirs.flatMap((d) =>
      readDb(summariesFile(d), (db) => db.prepare(QUERY).all() as unknown as Row[], [])
    )

    const projectFolders = new Map<string, string>()
    for (const r of rows) {
      if (!r.project_id || SPECIAL_PROJECT_IDS.has(r.project_id) || projectFolders.has(r.project_id)) continue
      const existing = existingFolderOf(r.workspace_uris)
      if (existing) projectFolders.set(r.project_id, existing)
    }

    const merged = new Map<string, AgySummary>()
    for (const r of rows) {
      if (!fresherConversationFile(dirs, r.conversation_id)) continue
      const folder =
        existingFolderOf(r.workspace_uris) ??
        (r.project_id ? projectFolders.get(r.project_id) : undefined) ??
        firstFolderOf(r.workspace_uris) ??
        fallback
      if (!folder) continue
      const title = (r.title || r.preview).trim().split('\n', 1)[0] || FALLBACK_TITLE
      const lastActiveAt = agyTime(r.last_modified_time)
      const prev = merged.get(r.conversation_id)
      if (!prev) {
        merged.set(r.conversation_id, { agyId: r.conversation_id, title, folder, lastActiveAt })
      } else if (lastActiveAt >= prev.lastActiveAt) {
        merged.set(r.conversation_id, {
          agyId: r.conversation_id,
          title: title === FALLBACK_TITLE ? prev.title : title,
          folder,
          lastActiveAt
        })
      } else if (prev.title === FALLBACK_TITLE && title !== FALLBACK_TITLE) {
        prev.title = title
      }
    }

    const list = [...merged.values()]
    this.cached = { stamp, list }
    return list
  }

  public inFolder(folder: string): AgySummary[] {
    return this.all().filter((s) => samePath(s.folder, folder))
  }

  public byId(agyId: string): AgySummary | undefined {
    return this.all().find((s) => s.agyId === agyId)
  }
}
