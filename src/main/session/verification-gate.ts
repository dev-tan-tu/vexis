// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { asSessionId, sessionRoot, type AgentEvent, type Session, type VerificationSummary } from '@shared/protocol'
import { logger } from '../platform/logger'

const log = logger('verification-gate')
const TAIL_CAP = 3_500
const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_MAX_RETRIES = 2

export interface VerificationCommandResult {
  exitCode: number | null
  tail: string
  command: string
}

export type VerificationRunner = (cwd: string, command: string, env: NodeJS.ProcessEnv, timeoutMs?: number) => Promise<VerificationCommandResult>

export interface VerificationGateDeps {
  getSession(sessionId: string): Session | undefined
  isEnabled(): boolean
  configuredCommand(): string | undefined
  maxRetries(): number
  resolveEnv(): Promise<NodeJS.ProcessEnv>
  changedFileCount(cwd: string): Promise<number>
  sendFixPrompt(sessionId: string, prompt: string): Promise<unknown>
  emit(event: AgentEvent): void
  runner?: VerificationRunner | undefined
  onSummaryChanged?: ((summary: VerificationSummary) => void) | undefined
}

export function detectVerificationCommand(cwd: string, configured?: string): string | undefined {
  const explicit = configured?.trim()
  if (explicit) return explicit
  const pkgPath = join(cwd, 'package.json')
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> }
      const scripts = pkg.scripts ?? {}
      if (scripts.typecheck && scripts.test) return 'npm run typecheck && npm test'
      if (scripts.typecheck) return 'npm run typecheck'
      if (scripts.test && !scripts.test.includes('no test specified')) return 'npm test'
      if (scripts.lint) return 'npm run lint'
      if (scripts.build) return 'npm run build'
    } catch {
      /* ignore invalid package.json */
    }
  }
  if (existsSync(join(cwd, 'Cargo.toml'))) return 'cargo check'
  if (existsSync(join(cwd, 'go.mod'))) return 'go test ./...'
  if (existsSync(join(cwd, 'pyproject.toml')) || existsSync(join(cwd, 'pytest.ini'))) return 'pytest'
  return undefined
}

export function runShellVerification(
  cwd: string,
  command: string,
  env: NodeJS.ProcessEnv,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<VerificationCommandResult> {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32'
    const child = spawn(isWin ? 'cmd.exe' : '/bin/sh', isWin ? ['/d', '/s', '/c', command] : ['-c', command], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let out = ''
    const append = (chunk: Buffer): void => {
      out = (out + chunk.toString('utf8')).slice(-TAIL_CAP)
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM')
      } catch {
        /* ignore */
      }
      resolve({ exitCode: 124, tail: `${out}\n[verification timed out after ${Math.round(timeoutMs / 1000)}s]`.trim(), command })
    }, timeoutMs)
    child.once('error', (err) => {
      clearTimeout(timer)
      resolve({ exitCode: 1, tail: err.message, command })
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolve({ exitCode: code, tail: out.trim(), command })
    })
  })
}

export class VerificationGate {
  private readonly summaries = new Map<string, VerificationSummary>()
  private readonly attempts = new Map<string, number>()
  private readonly inflight = new Set<string>()

  public constructor(private readonly deps: VerificationGateDeps) {}

  public statusOf(sessionId: string): VerificationSummary | null {
    return this.summaries.get(sessionId) ?? null
  }

  public allSummaries(): VerificationSummary[] {
    return [...this.summaries.values()]
  }

  public resetAttempts(sessionId: string): void {
    this.attempts.delete(sessionId)
  }

  public dropSession(sessionId: string): void {
    this.summaries.delete(sessionId)
    this.attempts.delete(sessionId)
    this.inflight.delete(sessionId)
  }

  public async onTurnCompleted(sessionId: string): Promise<VerificationSummary | null> {
    if (!this.deps.isEnabled()) return null
    const session = this.deps.getSession(sessionId)
    if (!session || session.readOnly === 'review') return null
    const cwd = sessionRoot(session)
    const changed = await this.deps.changedFileCount(cwd).catch(() => 0)
    if (changed <= 0) return null
    return this.verify(sessionId, true)
  }

  public async verify(sessionId: string, autoRetry = false): Promise<VerificationSummary> {
    const session = this.deps.getSession(sessionId)
    const sid = asSessionId(sessionId)
    const maxRetries = Math.max(0, this.deps.maxRetries() ?? DEFAULT_MAX_RETRIES)
    if (!session) {
      return { sessionId: sid, state: 'idle', attempt: 0, maxRetries, updatedAt: Date.now() }
    }
    if (this.inflight.has(sessionId)) {
      return this.summaries.get(sessionId) ?? { sessionId: sid, state: 'running', attempt: this.attempts.get(sessionId) ?? 1, maxRetries, updatedAt: Date.now() }
    }

    const cwd = sessionRoot(session)
    const command = detectVerificationCommand(cwd, this.deps.configuredCommand())
    if (!command) {
      const skipped: VerificationSummary = { sessionId: sid, state: 'idle', attempt: 0, maxRetries, updatedAt: Date.now() }
      this.publish(skipped)
      return skipped
    }

    const attempt = (this.attempts.get(sessionId) ?? 0) + 1
    this.attempts.set(sessionId, attempt)
    this.inflight.add(sessionId)
    this.publish({ sessionId: sid, state: 'running', attempt, maxRetries, command, updatedAt: Date.now() })

    try {
      const env = await this.deps.resolveEnv()
      const runner = this.deps.runner ?? runShellVerification
      const res = await runner(cwd, command, env)
      const passed = res.exitCode === 0
      const summary: VerificationSummary = {
        sessionId: sid,
        state: passed ? 'passed' : 'failed',
        attempt,
        maxRetries,
        command: res.command,
        exitCode: res.exitCode,
        ...(res.tail ? { tail: res.tail } : {}),
        updatedAt: Date.now()
      }
      this.publish(summary)
      if (passed) {
        this.attempts.delete(sessionId)
        this.deps.emit({ type: 'turn.notice', sessionId: sid, failed: false, text: `Verification passed: ${command}` })
      } else if (autoRetry && attempt <= maxRetries) {
        log.info(`[${sessionId.slice(0, 8)}] verification failed (attempt ${attempt}/${maxRetries}), feeding back to agent`)
        this.deps.emit({
          type: 'turn.notice',
          sessionId: sid,
          failed: true,
          text: `Verification failed (${command}, exit ${res.exitCode ?? 'unknown'}) — retrying (${attempt}/${maxRetries})`
        })
        const fixPrompt = [
          `Automated Verification Gate failed after your last turn (attempt ${attempt}/${maxRetries}).`,
          `Command: \`${command}\``,
          `Exit code: ${res.exitCode ?? 'unknown'}`,
          '',
          'Output tail:',
          '```',
          res.tail || '(no output)',
          '```',
          '',
          'Please fix the root cause and make sure the verification command passes cleanly.'
        ].join('\n')
        void this.deps.sendFixPrompt(sessionId, fixPrompt).catch((err) => {
          log.warn(`[${sessionId.slice(0, 8)}] failed to dispatch verification retry: ${err instanceof Error ? err.message : String(err)}`)
        })
      } else {
        this.deps.emit({
          type: 'turn.notice',
          sessionId: sid,
          failed: true,
          text: `Verification failed: ${command} (exit ${res.exitCode ?? 'unknown'})`
        })
      }
      return summary
    } finally {
      this.inflight.delete(sessionId)
    }
  }

  private publish(summary: VerificationSummary): void {
    this.summaries.set(summary.sessionId, summary)
    this.deps.emit({ type: 'verification.updated', summary })
    this.deps.onSummaryChanged?.(summary)
  }
}
