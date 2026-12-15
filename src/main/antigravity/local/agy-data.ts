// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, copyFileSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { logger } from '../../platform/logger'

const log = logger('antigravity/local')

export function agyDataDir(home: string, env: NodeJS.ProcessEnv, devOverrides: boolean): string {
  const override = devOverrides ? env.CCUI_AGY_DATA : undefined
  return override || join(home, '.gemini', 'antigravity-cli')
}

export const agyDesktopDataDir = (home: string): string => join(home, '.gemini', 'antigravity')
export const defaultPlaygroundDir = (home: string): string => join(home, 'ShanFlow', 'Playground')

export const summariesFile = (dataDir: string): string => join(dataDir, 'conversation_summaries.db')
export const conversationsDir = (dataDir: string): string => join(dataDir, 'conversations')
export const conversationFile = (dataDir: string, agyId: string): string => join(conversationsDir(dataDir), `${agyId}.db`)

export function fileMtime(file: string): number {
  const at = (f: string): number => (existsSync(f) ? statSync(f).mtimeMs : 0)
  return Math.max(at(file), at(`${file}-wal`))
}

export function fresherConversationFile(dirs: readonly string[], agyId: string): string | undefined {
  let best: string | undefined
  let bestMtime = -1
  for (const dir of dirs) {
    const candidate = conversationFile(dir, agyId)
    if (!existsSync(candidate)) continue
    const mtime = fileMtime(candidate)
    if (!best || mtime > bestMtime) {
      best = candidate
      bestMtime = mtime
    }
  }
  return best
}

export function copyConversationIntoCli(srcFile: string, cliDir: string, agyId: string): void {
  const dstFile = conversationFile(cliDir, agyId)
  if (srcFile === dstFile) return
  const dstDir = conversationsDir(cliDir)
  mkdirSync(dstDir, { recursive: true })
  const tmp = join(dstDir, `.${agyId}.db.tmp`)
  try {
    const ok = readDb(
      srcFile,
      (db) => {
        db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`)
        return true
      },
      false
    )
    if (!ok) copyFileSync(srcFile, tmp)
    renameSync(tmp, dstFile)
  } finally {
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* ignore */
    }
  }
  const srcBrain = join(dirname(dirname(srcFile)), 'brain', agyId)
  const dstBrain = join(cliDir, 'brain', agyId)
  if (existsSync(srcBrain) && !existsSync(dstBrain)) {
    try {
      cpSync(srcBrain, dstBrain, { recursive: true })
    } catch (err) {
      log.warn(`brain copy for ${agyId} failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}

function source(file: string): string | URL {
  if (existsSync(`${file}-wal`)) return file
  const url = pathToFileURL(file)
  url.searchParams.set('immutable', '1')
  return url
}

export function readDb<T>(file: string, read: (db: DatabaseSync) => T, fallback: T): T {
  if (!existsSync(file)) return fallback
  const from = source(file)
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(from, { readOnly: true })
    return read(db)
  } catch (err) {
    log.warn(`read of ${file} failed: ${err instanceof Error ? err.message : String(err)}`)
    return fallback
  } finally {
    db?.close()
  }
}

export function changeStamp(file: string): string {
  const at = (f: string): number => (existsSync(f) ? statSync(f).mtimeMs : 0)
  return `${at(file)}:${at(`${file}-wal`)}`
}

const RUN_LOG = /^(?:acp-worker|acp-server|acp-login|cli)-(\d{8}_\d{6})/
const SIGNED_IN = /applyAuthResult: email=([^\s,]+@[^\s,]+)/g
const LOG_HEAD_BYTES = 256 * 1024
const LOG_LOOK_BACK = 10

export function agyAccountEmail(dataDir: string): string | undefined {
  const dir = join(dataDir, 'log')
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return undefined
  }
  const newest = names
    .flatMap((name) => {
      const stamp = RUN_LOG.exec(name)?.[1]
      return stamp ? [{ name, stamp }] : []
    })
    .sort((a, b) => b.stamp.localeCompare(a.stamp))
    .slice(0, LOG_LOOK_BACK)
  for (const { name } of newest) {
    const email = signedInAs(join(dir, name))
    if (email) return email
  }
  return undefined
}

function signedInAs(file: string): string | undefined {
  let fd: number | undefined
  try {
    fd = openSync(file, 'r')
    const head = Buffer.alloc(LOG_HEAD_BYTES)
    const got = readSync(fd, head, 0, LOG_HEAD_BYTES, 0)
    return [...head.toString('utf8', 0, got).matchAll(SIGNED_IN)].pop()?.[1]
  } catch {
    return undefined
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
