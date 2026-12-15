// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session, SessionStatus } from '@shared/protocol'
import { without } from './session-sweep'
import type { State } from './types'

type StatusState = Pick<State, 'statuses' | 'presenceLit' | 'runMeta' | 'runPhase'>

export function turnRunning(s: Pick<State, 'runMeta'>, sid: string | null | undefined): boolean {
  return !!sid && !!s.runMeta[sid]
}

const AT_REST = new Set<SessionStatus | undefined>([undefined, 'idle', 'stopped', 'error'])

export function sessionStatus(s: StatusState, sid: string): SessionStatus | undefined {
  const status = s.statuses[sid]
  const ownRun = turnRunning(s, sid) || !!s.runPhase[sid]?.awaitingCompact
  return s.presenceLit[sid] || (ownRun && AT_REST.has(status)) ? 'running' : status
}

const WAITING = new Set<SessionStatus | undefined>(['awaiting-input', 'awaiting-permission'])

export function turnUnderWay(s: StatusState, sid: string): boolean {
  const status = sessionStatus(s, sid)
  return status === 'running' || (WAITING.has(status) && turnRunning(s, sid) && !s.runPhase[sid]?.turnDone)
}

type Overrides = [sid: string, status: SessionStatus][]

let shown: { from: StatusState; over: Overrides; out: Record<string, SessionStatus> } | undefined

const sameSources = (a: StatusState, b: StatusState): boolean =>
  a.statuses === b.statuses && a.runMeta === b.runMeta && a.runPhase === b.runPhase && a.presenceLit === b.presenceLit

function sameRecord(a: Record<string, SessionStatus>, b: Record<string, SessionStatus>): boolean {
  if (a === b) return true
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
}

const sameOverrides = (a: Overrides, b: Overrides): boolean =>
  a.length === b.length && a.every(([sid, status], i) => b[i]![0] === sid && b[i]![1] === status)

function overrides(s: StatusState): Overrides {
  const over: Overrides = []
  for (const sid of new Set([...Object.keys(s.runMeta), ...Object.keys(s.runPhase), ...Object.keys(s.presenceLit)])) {
    const status = sessionStatus(s, sid)
    if (status && s.statuses[sid] !== status) over.push([sid, status])
  }
  return over
}

export function shownStatuses(s: StatusState): Record<string, SessionStatus> {
  if (shown && sameSources(shown.from, s)) return shown.out
  const over = overrides(s)
  let out: Record<string, SessionStatus>
  if (shown && shown.from.statuses === s.statuses && sameOverrides(shown.over, over)) out = shown.out
  else {
    out = over.length ? { ...s.statuses, ...Object.fromEntries(over) } : s.statuses
    if (shown && sameRecord(shown.out, out)) out = shown.out
  }
  const { statuses, runMeta, runPhase, presenceLit } = s
  shown = { from: { statuses, runMeta, runPhase, presenceLit }, over, out }
  return out
}

export function statusPatch(s: State, sid: string, status: SessionStatus): Partial<State> {
  const now = Date.now()
  const shouldBump =
    status === 'running' ||
    status === 'idle' ||
    status === 'awaiting-permission' ||
    status === 'awaiting-input'
  const sessions = shouldBump
    ? s.sessions.map((x) => (x.id === sid ? { ...x, status, lastActiveAt: Math.max(x.lastActiveAt, now) } : x))
    : s.sessions
  return {
    sessions,
    statuses: { ...s.statuses, [sid]: status },
    localStatusAt: { ...s.localStatusAt, [sid]: now },
    ...(s.presenceLit[sid] ? { presenceLit: without(s.presenceLit, sid) } : {})
  }
}

export const seedStatuses = (sessions: readonly Session[]): Pick<State, 'statuses'> => ({
  statuses: Object.fromEntries(sessions.map((x) => [x.id, x.status]))
})
