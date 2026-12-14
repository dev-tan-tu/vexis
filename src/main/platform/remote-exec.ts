// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #3: Remote SSH & Docker Execution Targets
 *
 * Lets ShanFlow run agent commands / verification / tool workloads against:
 *  - Local host (default)
 *  - Docker container (`docker exec` on running container or `docker run --rm` with bind mount)
 *  - Remote SSH server (`ssh -p <port> user@host "cd <workdir> && ..."`)
 */
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type ExecutionTargetKind = 'local' | 'docker' | 'ssh'

export interface ExecutionTarget {
  id: string
  name: string
  kind: ExecutionTargetKind
  /** Docker container name/ID or image (when `dockerMode === 'run'`). */
  dockerTarget?: string | undefined
  dockerMode?: 'exec' | 'run' | undefined
  mountLocal?: boolean | undefined
  /** SSH connection fields. */
  sshHost?: string | undefined
  sshUser?: string | undefined
  sshPort?: number | undefined
  sshIdentityFile?: string | undefined
  /** Working directory inside the container or remote host. */
  workdir?: string | undefined
  createdAt: number
}

export interface ExecutionInvocation {
  command: string
  args: string[]
  cwd?: string | undefined
}

export interface TargetProbeResult {
  ok: boolean
  targetId: string
  kind: ExecutionTargetKind
  latencyMs: number
  summary: string
  error?: string | undefined
}

export interface TargetExecResult {
  exitCode: number
  stdout: string
  stderr: string
  durationMs: number
  invocation: string
}

export function shellQuote(arg: string): string {
  if (/^[a-zA-Z0-9_./:@%+=,-]+$/.test(arg)) return arg
  return `'${arg.replace(/'/g, `'\\''`)}'`
}

export function buildExecInvocation(
  target: ExecutionTarget,
  shellCommand: string,
  localCwd?: string
): ExecutionInvocation {
  if (target.kind === 'local') {
    const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh'
    const args = process.platform === 'win32' ? ['/c', shellCommand] : ['-lc', shellCommand]
    return { command: shell, args, cwd: target.workdir || localCwd }
  }

  if (target.kind === 'docker') {
    const dt = (target.dockerTarget ?? '').trim()
    if (!dt) throw new Error(`Docker target "${target.name}" is missing container/image name`)
    const workdir = (target.workdir ?? '/workspace').trim() || '/workspace'
    if (target.dockerMode === 'run') {
      const args = ['run', '--rm', '-i', '-w', workdir]
      if (target.mountLocal && localCwd) {
        args.push('-v', `${localCwd}:${workdir}`)
      }
      args.push(dt, '/bin/sh', '-lc', shellCommand)
      return { command: 'docker', args }
    }
    return {
      command: 'docker',
      args: ['exec', '-i', '-w', workdir, dt, '/bin/sh', '-lc', shellCommand]
    }
  }

  // SSH target
  const host = (target.sshHost ?? '').trim()
  if (!host) throw new Error(`SSH target "${target.name}" is missing host`)
  const user = (target.sshUser ?? '').trim()
  const dest = user ? `${user}@${host}` : host
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8']
  if (target.sshPort && target.sshPort > 0 && target.sshPort !== 22) {
    args.push('-p', String(target.sshPort))
  }
  if (target.sshIdentityFile?.trim()) {
    args.push('-i', target.sshIdentityFile.trim())
  }
  const remoteCmd = target.workdir?.trim()
    ? `cd ${shellQuote(target.workdir.trim())} && ${shellCommand}`
    : shellCommand
  args.push(dest, remoteCmd)
  return { command: 'ssh', args }
}

function execAsync(
  command: string,
  args: string[],
  opts: { cwd?: string | undefined; timeoutMs?: number }
): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> {
  const started = Date.now()
  return new Promise((resolvePromise) => {
    execFile(
      command,
      args,
      {
        ...(opts.cwd ? { cwd: opts.cwd } : {}),
        timeout: opts.timeoutMs ?? 60_000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8'
      },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - started
        const code = err && typeof (err as { code?: unknown }).code === 'number'
          ? (err as unknown as { code: number }).code
          : err
            ? 1
            : 0
        resolvePromise({
          exitCode: code,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? (err && !stderr ? err.message : '')),
          durationMs
        })
      }
    )
  })
}

export class ExecutionTargetStore {
  private readonly filePath: string
  private targets: ExecutionTarget[] = []

  constructor(dataDir: string) {
    this.filePath = join(dataDir, 'execution-targets.json')
    this.load()
  }

  private load(): void {
    try {
      if (existsSync(this.filePath)) {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as ExecutionTarget[]
        if (Array.isArray(parsed)) this.targets = parsed
      }
    } catch {
      this.targets = []
    }
  }

  private saveAll(): void {
    mkdirSync(dirname(this.filePath), { recursive: true })
    writeFileSync(this.filePath, JSON.stringify(this.targets, null, 2), 'utf8')
  }

  public list(): ExecutionTarget[] {
    return [...this.targets]
  }

  public get(id: string): ExecutionTarget | undefined {
    return this.targets.find((t) => t.id === id)
  }

  public upsert(input: Omit<ExecutionTarget, 'id' | 'createdAt'> & { id?: string | undefined }): ExecutionTarget {
    const id = input.id?.trim() || `tgt_${randomBytes(5).toString('hex')}`
    const existingIdx = this.targets.findIndex((t) => t.id === id)
    const entry: ExecutionTarget = {
      ...input,
      id,
      name: input.name.trim() || id,
      createdAt: existingIdx >= 0 ? this.targets[existingIdx]!.createdAt : Date.now()
    }
    if (existingIdx >= 0) this.targets[existingIdx] = entry
    else this.targets.push(entry)
    this.saveAll()
    return entry
  }

  public remove(id: string): boolean {
    const before = this.targets.length
    this.targets = this.targets.filter((t) => t.id !== id)
    if (this.targets.length !== before) {
      this.saveAll()
      return true
    }
    return false
  }

  public async probe(id: string, localCwd?: string): Promise<TargetProbeResult> {
    const target = this.get(id)
    if (!target) {
      return {
        ok: false,
        targetId: id,
        kind: 'local',
        latencyMs: 0,
        summary: 'Target not found',
        error: `Execution target not found: ${id}`
      }
    }
    try {
      const inv = buildExecInvocation(target, 'uname -srm && pwd', localCwd)
      const res = await execAsync(inv.command, inv.args, { cwd: inv.cwd, timeoutMs: 12_000 })
      const ok = res.exitCode === 0
      return {
        ok,
        targetId: id,
        kind: target.kind,
        latencyMs: res.durationMs,
        summary: ok ? res.stdout.trim().replace(/\s+/g, ' · ') : `Exit ${res.exitCode}`,
        ...(ok ? {} : { error: res.stderr.trim() || `Exited with code ${res.exitCode}` })
      }
    } catch (err) {
      return {
        ok: false,
        targetId: id,
        kind: target.kind,
        latencyMs: 0,
        summary: 'Failed',
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }

  public async runCommand(id: string, shellCommand: string, localCwd?: string): Promise<TargetExecResult> {
    const target = this.get(id)
    if (!target) throw new Error(`Execution target not found: ${id}`)
    const inv = buildExecInvocation(target, shellCommand, localCwd)
    const res = await execAsync(inv.command, inv.args, { cwd: inv.cwd, timeoutMs: 120_000 })
    return {
      ...res,
      invocation: `${inv.command} ${inv.args.map(shellQuote).join(' ')}`
    }
  }
}
