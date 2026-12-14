// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #7a: Cross-Engine Rules & Memory Sync
 *
 * Inspects and synchronizes repository-level agent instruction files across
 * Claude (`CLAUDE.md`), Codex (`AGENTS.md`), Muse (`.muse/rules.md`),
 * Antigravity (`.antigravity/rules.md`), and Cursor (`.cursorrules`).
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export interface EngineRuleTarget {
  engine: string
  relPath: string
}

export const ENGINE_RULE_TARGETS: EngineRuleTarget[] = [
  { engine: 'claude', relPath: 'CLAUDE.md' },
  { engine: 'codex', relPath: 'AGENTS.md' },
  { engine: 'muse', relPath: '.muse/rules.md' },
  { engine: 'antigravity', relPath: '.antigravity/rules.md' },
  { engine: 'cursor', relPath: '.cursorrules' }
]

export interface EngineRuleFileStatus {
  engine: string
  relPath: string
  absPath: string
  exists: boolean
  bytes: number
  hash?: string | undefined
  updatedAt?: number | undefined
}

export interface ProjectRulesInspection {
  cwd: string
  files: EngineRuleFileStatus[]
  inSync: boolean
  recommendedSource?: string | undefined
}

export interface ProjectRulesSyncResult {
  cwd: string
  sourceRelPath: string
  hash: string
  synced: string[]
  skipped: string[]
}

const MANAGED_HEADER_RE = /^<!--\s*shanflow-rules-sync:.*?-->\r?\n+/s

function stripManagedHeader(content: string): string {
  return content.replace(MANAGED_HEADER_RE, '').trim()
}

function contentHash(content: string): string {
  return createHash('sha256').update(stripManagedHeader(content), 'utf8').digest('hex').slice(0, 12)
}

export function inspectProjectRules(cwd: string): ProjectRulesInspection {
  const absCwd = resolve(cwd)
  const files: EngineRuleFileStatus[] = ENGINE_RULE_TARGETS.map((t) => {
    const absPath = join(absCwd, t.relPath)
    if (!existsSync(absPath)) {
      return { engine: t.engine, relPath: t.relPath, absPath, exists: false, bytes: 0 }
    }
    const raw = readFileSync(absPath, 'utf8')
    const st = statSync(absPath)
    return {
      engine: t.engine,
      relPath: t.relPath,
      absPath,
      exists: true,
      bytes: st.size,
      hash: contentHash(raw),
      updatedAt: Math.round(st.mtimeMs)
    }
  })

  const existing = files.filter((f) => f.exists)
  const uniqueHashes = new Set(existing.map((f) => f.hash))
  const inSync = existing.length >= 2 && uniqueHashes.size === 1
  const newest = [...existing].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
  return {
    cwd: absCwd,
    files,
    inSync,
    recommendedSource: newest?.relPath
  }
}

export function syncProjectRules(
  cwd: string,
  sourceRelPath: string,
  targetRelPaths?: string[]
): ProjectRulesSyncResult {
  const absCwd = resolve(cwd)
  const sourceAbs = join(absCwd, sourceRelPath)
  if (!existsSync(sourceAbs)) {
    throw new Error(`Source rules file does not exist: ${sourceAbs}`)
  }
  const body = stripManagedHeader(readFileSync(sourceAbs, 'utf8'))
  const hash = contentHash(body)
  const targets = (targetRelPaths?.length ? targetRelPaths : ENGINE_RULE_TARGETS.map((t) => t.relPath)).filter(
    (rel) => rel !== sourceRelPath
  )

  const synced: string[] = []
  const skipped: string[] = []
  const banner = `<!-- shanflow-rules-sync: source=${sourceRelPath} hash=${hash} -->\n\n`

  for (const rel of targets) {
    const destAbs = join(absCwd, rel)
    if (existsSync(destAbs)) {
      const existingHash = contentHash(readFileSync(destAbs, 'utf8'))
      if (existingHash === hash) {
        skipped.push(rel)
        continue
      }
    }
    mkdirSync(dirname(destAbs), { recursive: true })
    writeFileSync(destAbs, `${banner}${body}\n`, 'utf8')
    synced.push(rel)
  }

  return { cwd: absCwd, sourceRelPath, hash, synced, skipped }
}
