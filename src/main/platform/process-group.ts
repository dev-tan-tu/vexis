// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { spawn, type ChildProcessByStdio } from 'child_process'
import type { Readable, Writable } from 'stream'
import { wrapWithWorktreeSandbox } from './worktree-sandbox'

export interface ProcessGroupOptions {
  cwd?: string | undefined
  env?: NodeJS.ProcessEnv | undefined
  onStderr?: ((data: string) => void) | undefined
  signal?: AbortSignal | undefined
  sandboxWorktree?: string | undefined
}

export type PipedChild = ChildProcessByStdio<Writable, Readable, Readable>

export interface ProcessGroup {
  child: PipedChild
  killTree: (signal?: NodeJS.Signals) => boolean
}

export const isSinglePid = (pid: number | undefined): pid is number =>
  pid !== undefined && Number.isInteger(pid) && pid > 1 && pid !== process.pid

export function spawnProcessGroup(command: string, args: string[], options: ProcessGroupOptions = {}): ProcessGroup {
  const wrapped = options.sandboxWorktree
    ? wrapWithWorktreeSandbox(command, args, { worktreePath: options.sandboxWorktree })
    : { command, args, sandboxed: false, backend: 'none' as const, cleanup: undefined }
  const child = spawn(wrapped.command, wrapped.args, {
    cwd: options.cwd,
    env: options.env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  })
  if (wrapped.cleanup) {
    const clean = wrapped.cleanup
    child.once('exit', () => clean())
    child.once('error', () => clean())
  }
  const { onStderr, signal } = options
  if (onStderr) child.stderr.on('data', (d: Buffer) => onStderr(d.toString()))

  const directKill = child.kill.bind(child)
  const killTree = (sig: NodeJS.Signals = 'SIGTERM'): boolean => {
    const grouped = child.pid !== undefined && killGroup(child.pid, sig)
    try {
      return directKill(sig) || grouped
    } catch {
      return grouped
    }
  }

  if (signal) {
    if (signal.aborted) killTree('SIGKILL')
    else signal.addEventListener('abort', () => killTree('SIGKILL'), { once: true })
  }
  return { child, killTree }
}

function killGroup(pid: number, signal: NodeJS.Signals): boolean {
  if (!isSinglePid(pid)) return false
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    } else {
      process.kill(-pid, signal)
    }
    return true
  } catch {
    return false
  }
}
