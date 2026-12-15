// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { asAgentSessionId, asSessionId, SCHEMA_VERSION, type Project, type Session, type SessionWorktree } from '@shared/protocol'
import type { DiscoveredSession, ExternalSession, Ports } from '../ports'
import { samePath } from '../platform/path-key'
import { listedWorktree } from '../store/worktrees-meta'

type ImportPorts = Pick<Ports, 'sessionStore' | 'transcripts' | 'usage'> & Partial<Pick<Ports, 'worktreeMetaStore'>>

interface ImportRoot {
  path: string
  worktree?: SessionWorktree
}

export function importRoots(ports: ImportPorts, project: Project): ImportRoot[] {
  const listed = (ports.worktreeMetaStore?.listWorktreeMeta(project.id) ?? []).filter(listedWorktree)
  return [
    { path: project.path },
    ...listed.map(({ path, name, branch, base, createdBranch }) => ({ path, worktree: { path, name, branch, base, createdBranch } }))
  ]
}

const BACKGROUND_GAP_MS = 2 * 60_000
const BACKGROUND_EVERY_MS = 10 * 60_000
const RELIST_MS = [2_000, 5_000, 10_000, 20_000, 30_000]
const RELIST_FOR_MS = 10 * 60_000

export function transcriptRoots(ports: ImportPorts & Pick<Ports, 'projectStore'>): Array<{ id: string; path: string }> {
  return ports.projectStore.listProjects().flatMap((p) => importRoots(ports, p).map((r) => ({ id: p.id, path: r.path })))
}

function batched<T>(ports: ImportPorts, fn: () => T): T {
  return ports.sessionStore.withBatch ? ports.sessionStore.withBatch(fn) : fn()
}

interface ImportTarget {
  project: Project
  known: Map<string, Session>
  worktree?: SessionWorktree | undefined
}

function sessionsByAgentId(ports: ImportPorts): Map<string, Session> {
  const known = new Map<string, Session>()
  for (const s of ports.sessionStore.listAllSessions()) if (s.agentSessionId && !known.has(s.agentSessionId)) known.set(s.agentSessionId, s)
  return known
}

export function importProjectSessions(ports: ImportPorts, project: Project): boolean {
  return batched(ports, () => {
    const subAgents = ports.sessionStore.listSessions().filter((x) => x.projectId === project.id && x.agentSessionId?.startsWith('agent-'))
    for (const s of subAgents) ports.sessionStore.deleteSession(s.id)
    let changed = subAgents.length > 0
    const known = sessionsByAgentId(ports)
    for (const { path, worktree } of importRoots(ports, project))
      for (const found of ports.transcripts.discoverSessions(path)) changed = upsertDiscovered(ports, found, { project, known, worktree }) || changed
    return changed
  })
}

export async function importExternalSessions(ports: ImportPorts, project: Project, opts: { mayStart: boolean }): Promise<boolean> {
  let changed = false
  for (const { path, worktree } of importRoots(ports, project)) {
    const found = await ports.transcripts.discoverExternal?.(path, opts)
    if (found) {
      changed = batched(ports, () => {
        const to = { project, known: sessionsByAgentId(ports), worktree }
        return found.map((d) => upsertDiscovered(ports, d, to)).includes(true)
      }) || changed
    }
  }
  return changed
}

function upsertDiscovered(ports: ImportPorts, found: DiscoveredSession | ExternalSession, { project, known, worktree }: ImportTarget): boolean {
  if (ports.sessionStore.isHidden(found.agentSessionId)) return false
  const existing = known.get(found.agentSessionId)
  if (existing) {
    const nextTitle = found.renamed || !existing.customTitle ? found.title : existing.title
    const lastActiveAt = Math.max(existing.lastActiveAt, found.lastActiveAt)
    if (existing.title === nextTitle && existing.lastActiveAt === lastActiveAt) return false
    existing.title = nextTitle
    existing.lastActiveAt = lastActiveAt
    ports.sessionStore.upsertSession(existing)
    return true
  }
  const external: Partial<ExternalSession> = found
  const session: Session = {
    id: asSessionId(randomUUID()),
    projectId: project.id,
    projectPath: project.path,
    agentSessionId: asAgentSessionId(found.agentSessionId),
    ...(external.engine !== undefined && external.engine !== 'claude' && { engine: external.engine }),
    title: found.title,
    status: 'idle',
    createdAt: found.createdAt,
    lastActiveAt: found.lastActiveAt,
    archived: false,
    ...(worktree && { worktree }),
    ...(external.model !== undefined && { options: { model: external.model } }),
    schemaVersion: SCHEMA_VERSION
  }
  ports.sessionStore.upsertSession(session)
  known.set(found.agentSessionId, session)
  ports.usage?.count('session.imported', { source: external.engine === undefined || external.engine === 'claude' ? 'terminal' : external.engine })
  return true
}

export class ExternalSessionImport {
  private lastBackground = -Infinity
  private interval: ReturnType<typeof setInterval> | undefined
  private unwatch: (() => void) | undefined
  private readonly following = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly projectRefreshTimers = new Map<string, ReturnType<typeof setTimeout>>()

  public constructor(
    private readonly ports: ImportPorts & Pick<Ports, 'projectStore'>,
    private readonly refreshed: () => void,
    private readonly now = Date.now,
    private readonly unknownFolder?: (cwd: string) => void
  ) {}

  public async project(project: Project, mayStart: boolean): Promise<void> {
    if (await importExternalSessions(this.ports, project, { mayStart })) this.refreshed()
  }

  public watch(): void {
    this.unwatch ??= this.ports.transcripts.watchExternal?.((id, cwd) => this.written(id, cwd))
  }

  public unwatchAll(): void {
    this.unwatch?.()
    for (const timer of this.following.values()) clearTimeout(timer)
    this.following.clear()
    for (const timer of this.projectRefreshTimers.values()) clearTimeout(timer)
    this.projectRefreshTimers.clear()
  }

  public written(agentSessionId: string, cwd: string): void {
    if (this.ports.sessionStore.isHidden(agentSessionId) || this.following.has(agentSessionId)) return
    const project = this.ports.projectStore.listProjects().find((p) => importRoots(this.ports, p).some((r) => samePath(r.path, cwd)))
    if (!project) {
      if (!this.listed(agentSessionId)) this.unknownFolder?.(cwd)
      return
    }
    if (this.listed(agentSessionId)) {
      this.scheduleProjectRefresh(project)
      return
    }
    this.follow(agentSessionId, project, this.now(), 0)
  }

  private scheduleProjectRefresh(project: Project): void {
    if (this.projectRefreshTimers.has(project.id)) return
    const timer = setTimeout(() => {
      this.projectRefreshTimers.delete(project.id)
      void this.project(project, false)
    }, 500)
    this.projectRefreshTimers.set(project.id, timer)
  }

  private follow(agentSessionId: string, project: Project, since: number, attempt: number): void {
    const delay = RELIST_MS[Math.min(attempt, RELIST_MS.length - 1)]
    const timer = setTimeout(async () => {
      if (!this.listed(agentSessionId)) await this.project(project, false)
      if (this.listed(agentSessionId) || this.now() - since >= RELIST_FOR_MS || !this.following.has(agentSessionId)) {
        this.following.delete(agentSessionId)
        return
      }
      this.follow(agentSessionId, project, since, attempt + 1)
    }, delay)
    this.following.set(agentSessionId, timer)
  }

  private listed(agentSessionId: string): boolean {
    return this.ports.sessionStore.findByAgentSessionId(agentSessionId) !== undefined || this.ports.sessionStore.isHidden(agentSessionId)
  }

  public onEngineAvailable(): Promise<void> {
    this.interval ??= setInterval(() => void this.background(), BACKGROUND_EVERY_MS)
    this.interval.unref?.()
    return this.everyProject()
  }

  public background(): Promise<void> {
    if (this.now() - this.lastBackground < BACKGROUND_GAP_MS) return Promise.resolve()
    this.lastBackground = this.now()
    return this.everyProject()
  }

  private async everyProject(): Promise<void> {
    let changed = false
    for (const p of this.ports.projectStore.listProjects()) changed = (await importExternalSessions(this.ports, p, { mayStart: false })) || changed
    if (changed) this.refreshed()
  }
}
