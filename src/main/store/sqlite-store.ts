// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { asSessionId, type AgentEngine, type HistoryItem, type SearchHit, type SearchPassage } from '@shared/protocol'
import { logger } from '../platform/logger'
import { loadJsonFileSync } from '../platform/atomic-write'
import { migrateStore, withoutEphemeralWorkflowTier } from './store-migration'
import type { Persistence, StoreShape } from './store'

const log = logger('store/sqlite')
const FLUSH_DELAY_MS = 250
const MAX_PASSAGES_PER_HIT = 20

interface SqliteStatement {
  run(...params: unknown[]): unknown
  get(...params: unknown[]): Record<string, unknown> | undefined
  all(...params: unknown[]): Array<Record<string, unknown>>
}

interface SqliteDatabase {
  exec(sql: string): void
  prepare(sql: string): SqliteStatement
  close(): void
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => SqliteDatabase
}

function loadNodeSqlite(): NodeSqliteModule | null {
  try {
    const req = createRequire(import.meta.url)
    const mod = req('node:sqlite') as NodeSqliteModule
    return typeof mod?.DatabaseSync === 'function' ? mod : null
  } catch {
    return null
  }
}

export function sqliteAvailable(): boolean {
  return loadNodeSqlite() !== null
}

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS kv_sections (
  section TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS transcript_meta (
  session_id TEXT PRIMARY KEY,
  agent_session_id TEXT NOT NULL,
  engine TEXT NOT NULL,
  version TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
  session_id UNINDEXED,
  who UNINDEXED,
  anchor UNINDEXED,
  body,
  tokenize='unicode61'
);
`

export interface FtsIndex {
  needsIndex(sessionId: string, version: string): boolean
  upsertSession(sessionId: string, agentSessionId: string, engine: AgentEngine, version: string, items: readonly (HistoryItem | undefined)[]): void
  removeSession(sessionId: string): void
  search(query: string, allowedSessionIds: ReadonlySet<string>, limit?: number): SearchHit[]
}

function ftsQueryLiteral(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/"/g, '').trim())
    .filter(Boolean)
  if (!tokens.length) return ''
  return tokens.map((t) => `"${t}"*`).join(' AND ')
}

function hashOf(s: string): string {
  return createHash('sha1').update(s).digest('hex')
}

export class SqlitePersistence implements Persistence, FtsIndex {
  private readonly db: SqliteDatabase
  public readonly data: StoreShape
  private readonly sectionHashes = new Map<string, string>()
  private dirty = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private batchDepth = 0
  private closed = false

  public constructor(
    dbPath: string,
    empty: StoreShape,
    legacyJsonPath?: string
  ) {
    const mod = loadNodeSqlite()
    if (!mod) throw new Error('node:sqlite is unavailable in this runtime')
    const dir = dirname(dbPath)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    this.db = new mod.DatabaseSync(dbPath)
    this.db.exec(SCHEMA_SQL)
    this.data = this.load(empty, legacyJsonPath)
    if (migrateStore(this.data)) this.dirty = true
    this.flushNow()
    process.on('exit', () => this.close())
  }

  private load(empty: StoreShape, legacyJsonPath?: string): StoreShape {
    const rows = this.db.prepare('SELECT section, json, hash FROM kv_sections').all()
    if (rows.length > 0) {
      const merged: Record<string, unknown> = structuredClone(empty) as unknown as Record<string, unknown>
      for (const row of rows) {
        const section = String(row.section)
        const json = String(row.json)
        this.sectionHashes.set(section, String(row.hash))
        try {
          merged[section] = JSON.parse(json) as unknown
        } catch (err) {
          log.warn(`corrupt sqlite section ${section}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      return merged as unknown as StoreShape
    }

    if (legacyJsonPath && existsSync(legacyJsonPath)) {
      const loaded = loadJsonFileSync<Partial<StoreShape>>(legacyJsonPath)
      if (loaded.present) {
        log.info(`migrated legacy JSON store into SQLite WAL database`)
        this.dirty = true
        return { ...structuredClone(empty), ...loaded.value }
      }
    }
    this.dirty = true
    return structuredClone(empty)
  }

  public flush(): void {
    this.dirty = true
    if (this.batchDepth === 0) this.timer ??= setTimeout(() => this.flushNow(), FLUSH_DELAY_MS)
  }

  public withBatch<T>(fn: () => T): T {
    this.batchDepth++
    try {
      return fn()
    } finally {
      this.batchDepth--
      if (this.batchDepth === 0) this.flushNow()
    }
  }

  public flushNow(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.dirty || this.closed) return
    const cleaned = withoutEphemeralWorkflowTier(this.data) as unknown as Record<string, unknown>
    const upsert = this.db.prepare(
      'INSERT INTO kv_sections (section, json, hash, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(section) DO UPDATE SET json=excluded.json, hash=excluded.hash, updated_at=excluded.updated_at'
    )
    const del = this.db.prepare('DELETE FROM kv_sections WHERE section = ?')
    const now = Date.now()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const [section, value] of Object.entries(cleaned)) {
        if (value === undefined) {
          if (this.sectionHashes.has(section)) {
            del.run(section)
            this.sectionHashes.delete(section)
          }
          continue
        }
        const json = JSON.stringify(value)
        const h = hashOf(json)
        if (this.sectionHashes.get(section) === h) continue
        upsert.run(section, json, h, now)
        this.sectionHashes.set(section, h)
      }
      this.db.exec('COMMIT')
      this.dirty = false
    } catch (err) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        /* ignore rollback failure */
      }
      log.error(`sqlite flush failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  public needsIndex(sessionId: string, version: string): boolean {
    if (this.closed) return false
    const row = this.db.prepare('SELECT version FROM transcript_meta WHERE session_id = ?').get(sessionId)
    return !row || String(row.version) !== version
  }

  public upsertSession(
    sessionId: string,
    agentSessionId: string,
    engine: AgentEngine,
    version: string,
    items: readonly (HistoryItem | undefined)[]
  ): void {
    if (this.closed) return
    const delFts = this.db.prepare('DELETE FROM transcript_fts WHERE session_id = ?')
    const insFts = this.db.prepare('INSERT INTO transcript_fts (session_id, who, anchor, body) VALUES (?, ?, ?, ?)')
    const insMeta = this.db.prepare(
      'INSERT INTO transcript_meta (session_id, agent_session_id, engine, version, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET agent_session_id=excluded.agent_session_id, engine=excluded.engine, version=excluded.version, updated_at=excluded.updated_at'
    )
    this.db.exec('BEGIN IMMEDIATE')
    try {
      delFts.run(sessionId)
      items.forEach((item, anchor) => {
        if (!item || (item.kind !== 'user' && item.kind !== 'assistant')) return
        const text = item.text.trim()
        if (!text) return
        insFts.run(sessionId, item.kind === 'user' ? 'you' : 'agent', anchor, text)
      })
      insMeta.run(sessionId, agentSessionId, engine, version, Date.now())
      this.db.exec('COMMIT')
    } catch (err) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      log.warn(`fts upsert failed for ${sessionId}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  public removeSession(sessionId: string): void {
    if (this.closed) return
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('DELETE FROM transcript_fts WHERE session_id = ?').run(sessionId)
      this.db.prepare('DELETE FROM transcript_meta WHERE session_id = ?').run(sessionId)
      this.db.exec('COMMIT')
    } catch {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
    }
  }

  public search(query: string, allowedSessionIds: ReadonlySet<string>, limit = 20): SearchHit[] {
    if (this.closed) return []
    const matchExpr = ftsQueryLiteral(query)
    if (!matchExpr) return []
    try {
      const rows = this.db
        .prepare(
          `SELECT session_id, who, anchor, snippet(transcript_fts, 3, '', '', '…', 18) AS snip FROM transcript_fts WHERE transcript_fts MATCH ? LIMIT ?`
        )
        .all(matchExpr, limit * 10)
      const bySession = new Map<string, { passages: SearchPassage[]; matches: number }>()
      for (const r of rows) {
        const sid = String(r.session_id)
        if (!allowedSessionIds.has(sid)) continue
        let bucket = bySession.get(sid)
        if (!bucket) {
          if (bySession.size >= limit) continue
          bucket = { passages: [], matches: 0 }
          bySession.set(sid, bucket)
        }
        bucket.matches += 1
        if (bucket.passages.length < MAX_PASSAGES_PER_HIT) {
          bucket.passages.push({
            who: String(r.who) === 'you' ? 'you' : 'agent',
            snippet: String(r.snip ?? '').replace(/\s+/g, ' ').trim(),
            anchor: Number(r.anchor ?? 0)
          })
        }
      }
      return [...bySession.entries()].map(([sid, b]) => ({
        sessionId: asSessionId(sid),
        passages: b.passages,
        matches: b.matches
      }))
    } catch (err) {
      log.warn(`fts search failed: ${err instanceof Error ? err.message : String(err)}`)
      return []
    }
  }

  public close(): void {
    if (this.closed) return
    this.flushNow()
    this.closed = true
    try {
      this.db.close()
    } catch {
      /* ignore */
    }
  }
}

export function tryOpenSqlitePersistence(
  dbPath: string,
  empty: StoreShape,
  legacyJsonPath?: string
): SqlitePersistence | null {
  if (!sqliteAvailable()) return null
  try {
    return new SqlitePersistence(dbPath, empty, legacyJsonPath)
  } catch (err) {
    log.warn(`SQLite WAL init failed, falling back to JSON store: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}
