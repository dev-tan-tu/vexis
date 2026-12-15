// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { createHash } from 'crypto'
import { readFile } from 'fs/promises'
import { homedir, userInfo } from 'os'
import { join } from 'path'

const KEYCHAIN_SERVICE = 'Claude Code-credentials'
const KEYCHAIN_TIMEOUT_MS = 5_000
const PLAIN_USERNAME = /^[a-zA-Z0-9._-]+$/
const FALLBACK_ACCOUNT = 'claude-code-user'
const EXPIRY_SKEW_MS = 60_000

export interface OauthToken {
  readonly accessToken: string
  readonly trustedDeviceToken?: string
}

export type OauthRead =
  | { readonly ok: true; readonly token: OauthToken }
  | { readonly ok: false; readonly stale: boolean }

interface StoredCredentials {
  readonly claudeAiOauth?: { readonly accessToken?: unknown; readonly expiresAt?: unknown }
}

export async function readOauthToken(): Promise<OauthRead> {
  const fromEnv = process.env.CLAUDE_CODE_OAUTH_TOKEN
  if (fromEnv) return ok(fromEnv)
  const fromFile = await readCredentialsFile()
  const raw = fromFile ?? (process.env.VEXIS_USE_OS_KEYCHAIN === '1' ? await readKeychain() : undefined)
  if (!raw) return { ok: false, stale: false }
  return parseCredentials(raw)
}

function ok(accessToken: string): OauthRead {
  const trusted = process.env.CLAUDE_CODE_TRUSTED_DEVICE_TOKEN
  return { ok: true, token: { accessToken, ...(trusted ? { trustedDeviceToken: trusted } : {}) } }
}

function parseCredentials(raw: string): OauthRead {
  let parsed: StoredCredentials
  try {
    parsed = JSON.parse(raw) as StoredCredentials
  } catch {
    return { ok: false, stale: false }
  }
  const oauth = parsed.claudeAiOauth
  const accessToken = typeof oauth?.accessToken === 'string' ? oauth.accessToken : ''
  if (!accessToken) return { ok: false, stale: false }
  const expiresAt = typeof oauth?.expiresAt === 'number' ? oauth.expiresAt : undefined
  if (expiresAt !== undefined && expiresAt - EXPIRY_SKEW_MS <= Date.now())
    return { ok: false, stale: true }
  return ok(accessToken)
}

function keychainService(): string {
  const secure = process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR
  const dir = secure !== undefined ? secure : (process.env.CLAUDE_CONFIG_DIR ?? '')
  if (!dir) return KEYCHAIN_SERVICE
  const hash = createHash('sha256').update(dir.normalize('NFC')).digest('hex').substring(0, 8)
  return `${KEYCHAIN_SERVICE}-${hash}`
}

function readKeychain(): Promise<string | undefined> {
  if (process.platform !== 'darwin') return Promise.resolve(undefined)
  const account = keychainAccount()
  const args = ['find-generic-password', '-a', account, '-w', '-s', keychainService()]
  return new Promise((resolve) => {
    execFile(
      'security',
      args,
      { encoding: 'utf-8', timeout: KEYCHAIN_TIMEOUT_MS, windowsHide: true },
      (err, stdout) => resolve(err ? undefined : stdout.trim() || undefined)
    )
  })
}

function keychainAccount(): string {
  let name: string
  try {
    name = process.env.USER || userInfo().username
  } catch {
    return FALLBACK_ACCOUNT
  }
  return PLAIN_USERNAME.test(name) ? name : FALLBACK_ACCOUNT
}

async function readCredentialsFile(): Promise<string | undefined> {
  const dir = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
  try {
    return await readFile(join(dir, '.credentials.json'), 'utf-8')
  } catch {
    return undefined
  }
}
