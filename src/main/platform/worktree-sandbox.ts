// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { SandboxAvailability } from '@shared/protocol'

const SEATBELT_BIN = '/usr/bin/sandbox-exec'
const BWRAP_PATHS = ['/usr/bin/bwrap', '/usr/local/bin/bwrap']

function findBwrap(exists: (p: string) => boolean = existsSync): string | undefined {
  return BWRAP_PATHS.find((p) => exists(p))
}

export function detectSandboxAvailability(
  platform: NodeJS.Platform = process.platform,
  exists: (p: string) => boolean = existsSync
): SandboxAvailability {
  if (platform === 'darwin') {
    if (exists(SEATBELT_BIN)) {
      return { supported: true, backend: 'seatbelt', binaryPath: SEATBELT_BIN }
    }
    return { supported: false, backend: 'none', reason: '/usr/bin/sandbox-exec not found' }
  }
  if (platform === 'linux') {
    const bwrap = findBwrap(exists)
    if (bwrap) return { supported: true, backend: 'bwrap', binaryPath: bwrap }
    return { supported: false, backend: 'none', reason: 'bubblewrap (bwrap) is not installed' }
  }
  return { supported: false, backend: 'none', reason: `OS worktree sandbox is not available on ${platform}` }
}

function escapeSchemeString(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function defaultEngineWritableDirs(home: string = homedir()): string[] {
  return [
    join(home, '.claude'),
    join(home, '.codex'),
    join(home, '.gemini'),
    join(home, '.muse'),
    join(home, '.cache'),
    join(home, '.npm')
  ]
}

export function buildSeatbeltProfile(worktreePath: string, extraWritablePaths: readonly string[] = []): string {
  const allowed = [
    resolve(worktreePath),
    '/tmp',
    '/private/tmp',
    '/private/var/folders',
    '/dev/null',
    '/dev/tty',
    '/dev/ptmx',
    ...extraWritablePaths.map((p) => resolve(p))
  ]
  const unique = [...new Set(allowed)]
  const rules = unique.map((p) => `  (subpath "${escapeSchemeString(p)}")`).join('\n')
  return [
    '(version 1)',
    '(allow default)',
    '(deny file-write*)',
    '(allow file-write*',
    rules,
    ')',
    '(allow file-write* (regex #"^/dev/ttys[0-9]+$"))'
  ].join('\n')
}

export interface SandboxedCommand {
  command: string
  args: string[]
  sandboxed: boolean
  backend: SandboxAvailability['backend']
  cleanup?: (() => void) | undefined
}

export interface SandboxWrapOptions {
  worktreePath: string
  extraWritablePaths?: readonly string[] | undefined
  platform?: NodeJS.Platform | undefined
  exists?: ((p: string) => boolean) | undefined
  home?: string | undefined
  profileDir?: string | undefined
}

export function wrapWithWorktreeSandbox(
  command: string,
  args: string[],
  opts: SandboxWrapOptions
): SandboxedCommand {
  const platform = opts.platform ?? process.platform
  const availability = detectSandboxAvailability(platform, opts.exists)
  if (!availability.supported || !availability.binaryPath) {
    return { command, args, sandboxed: false, backend: 'none' }
  }

  const extras = opts.extraWritablePaths ?? defaultEngineWritableDirs(opts.home)
  if (availability.backend === 'seatbelt') {
    const dir = opts.profileDir ?? join(tmpdir(), 'shanflow-sandbox')
    mkdirSync(dir, { recursive: true })
    const profilePath = join(dir, `wt-${randomUUID().slice(0, 8)}.sb`)
    writeFileSync(profilePath, buildSeatbeltProfile(opts.worktreePath, extras), 'utf8')
    return {
      command: availability.binaryPath,
      args: ['-f', profilePath, command, ...args],
      sandboxed: true,
      backend: 'seatbelt',
      cleanup: () => rmSync(profilePath, { force: true })
    }
  }

  // Linux bubblewrap: mount root read-only, bind worktree and engine dirs read-write.
  const bwrapArgs: string[] = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp']
  const writable = [...new Set([resolve(opts.worktreePath), ...extras.map((p) => resolve(p))])]
  for (const p of writable) {
    if ((opts.exists ?? existsSync)(p)) bwrapArgs.push('--bind', p, p)
  }
  bwrapArgs.push('--', command, ...args)
  return {
    command: availability.binaryPath,
    args: bwrapArgs,
    sandboxed: true,
    backend: 'bwrap'
  }
}
