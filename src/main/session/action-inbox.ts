// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngine } from '@shared/engines'
import { sessionRoot, type ActionInboxItem, type ActionInboxSnapshot, type AgentEvent, type PermissionRequest, type Session, type VerificationSummary } from '@shared/protocol'

export interface ActionInboxDeps {
  listSessions(): Session[]
  openPermissions(): Array<{ sessionId: string; requestId: string; request: PermissionRequest }>
  hasOpenGate(sessionId: string): boolean
  verificationOf(sessionId: string): VerificationSummary | null
  changedFileCount(cwd: string): Promise<number>
  emit(event: AgentEvent): void
}

export class ActionInbox {
  private lastPushedAt = 0
  private pushTimer: ReturnType<typeof setTimeout> | undefined

  public constructor(private readonly deps: ActionInboxDeps) {}

  public async snapshot(): Promise<ActionInboxSnapshot> {
    const sessions = this.deps.listSessions().filter((s) => !s.archived)
    const byId = new Map(sessions.map((s) => [s.id as string, s]))
    const items: ActionInboxItem[] = []
    const seenGateSessions = new Set<string>()

    for (const perm of this.deps.openPermissions()) {
      const s = byId.get(perm.sessionId)
      if (!s) continue
      seenGateSessions.add(s.id)
      items.push({
        id: `perm:${perm.requestId}`,
        kind: 'permission',
        sessionId: s.id,
        projectId: s.projectId,
        sessionTitle: s.title,
        engine: sessionEngine(s),
        summary: perm.request.summary || `Approve ${perm.request.toolName}`,
        detail: perm.request.toolName,
        createdAt: s.lastActiveAt,
        requestId: perm.requestId,
        ...(s.worktree?.branch ? { worktreeBranch: s.worktree.branch } : {})
      })
    }

    for (const s of sessions) {
      if (!seenGateSessions.has(s.id) && (s.status === 'awaiting-input' || s.status === 'awaiting-permission' || this.deps.hasOpenGate(s.id))) {
        seenGateSessions.add(s.id)
        items.push({
          id: `gate:${s.id}`,
          kind: s.status === 'awaiting-input' ? 'question' : 'permission',
          sessionId: s.id,
          projectId: s.projectId,
          sessionTitle: s.title,
          engine: sessionEngine(s),
          summary: s.status === 'awaiting-input' ? 'Waiting for your answer' : 'Waiting for approval',
          createdAt: s.lastActiveAt,
          ...(s.worktree?.branch ? { worktreeBranch: s.worktree.branch } : {})
        })
      }

      const verify = this.deps.verificationOf(s.id)
      if (verify?.state === 'failed') {
        items.push({
          id: `verify:${s.id}`,
          kind: 'verification-failed',
          sessionId: s.id,
          projectId: s.projectId,
          sessionTitle: s.title,
          engine: sessionEngine(s),
          summary: `Verification failed (${verify.command ?? 'checks'})`,
          detail: verify.tail?.split('\n').slice(-4).join('\n'),
          createdAt: verify.updatedAt,
          verification: verify,
          ...(s.worktree?.branch ? { worktreeBranch: s.worktree.branch } : {})
        })
      }
    }

    // Check recently active idle sessions (cap to 20 distinct roots to keep git probing fast) for unreviewed diffs.
    const seenRoots = new Set<string>()
    const candidates: typeof sessions = []
    for (const s of sessions
      .filter((x) => x.status === 'idle' && !seenGateSessions.has(x.id))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)) {
      const root = sessionRoot(s)
      if (seenRoots.has(root)) continue
      seenRoots.add(root)
      candidates.push(s)
      if (candidates.length >= 20) break
    }

    const diffCounts = await Promise.all(
      candidates.map(async (s) => ({
        session: s,
        changed: await this.deps.changedFileCount(sessionRoot(s)).catch(() => 0)
      }))
    )

    for (const { session: s, changed } of diffCounts) {
      if (changed <= 0) continue
      const verify = this.deps.verificationOf(s.id)
      items.push({
        id: `review:${s.id}`,
        kind: 'review-ready',
        sessionId: s.id,
        projectId: s.projectId,
        sessionTitle: s.title,
        engine: sessionEngine(s),
        summary: `${changed} changed ${changed === 1 ? 'file' : 'files'} ready for review`,
        createdAt: s.lastActiveAt,
        changedFiles: changed,
        ...(s.worktree?.branch ? { worktreeBranch: s.worktree.branch } : {}),
        ...(verify ? { verification: verify } : {})
      })
    }

    const priority = (k: ActionInboxItem['kind']): number =>
      k === 'permission' || k === 'question' || k === 'elicitation' || k === 'message-gate' || k === 'start-gate' || k === 'schedule-gate'
        ? 0
        : k === 'verification-failed'
          ? 1
          : 2

    items.sort((a, b) => priority(a.kind) - priority(b.kind) || b.createdAt - a.createdAt)

    const pendingGateCount = items.filter((i) => priority(i.kind) === 0).length
    const verificationFailedCount = items.filter((i) => i.kind === 'verification-failed').length
    const reviewReadyCount = items.filter((i) => i.kind === 'review-ready').length

    return {
      items,
      pendingGateCount,
      reviewReadyCount,
      verificationFailedCount,
      updatedAt: Date.now()
    }
  }

  public schedulePublish(): void {
    const now = Date.now()
    if (this.pushTimer) return
    const delay = now - this.lastPushedAt < 400 ? 400 : 120
    this.pushTimer = setTimeout(() => {
      this.pushTimer = undefined
      this.lastPushedAt = Date.now()
      void this.snapshot()
        .then((snapshot) => this.deps.emit({ type: 'inbox.updated', snapshot }))
        .catch(() => undefined)
    }, delay)
    this.pushTimer.unref?.()
  }

  public dispose(): void {
    clearTimeout(this.pushTimer)
    this.pushTimer = undefined
  }
}
