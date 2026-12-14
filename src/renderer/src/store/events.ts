// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/// <reference types="vite/client" />
import type { AgentEvent } from '@shared/protocol'
import type { EventHandlers, StoreGet, StoreSet } from './slices/kit'
import type { State } from './types'
import { trace } from '../components/lib/trace'
import { workspaceEvents } from './slices/workspace'
import { sessionsEvents } from './slices/sessions'
import { turnEvents } from './slices/turn-events'
import { streamEvents } from './slices/stream'
import { tasksEvents } from './slices/tasks'
import { reviewEvents } from './slices/review'
import { messagingEvents } from './slices/messaging'
import { nestingEvents } from './slices/nesting'
import { notesEvents } from './slices/notes'
import { queueEvents } from './slices/queue'
import { composerEvents } from './slices/composer'
import { smartrunEvents } from './slices/smartrun'
import { smartrunAgentEvents } from './slices/smartrun-agent'
import { shellEvents } from './slices/shell'
import { worktreeEvents } from './slices/worktree'
import { remoteSyncEvents } from './slices/remote-sync'
import { accountEvents } from './slices/account'
import { nearLimitEvents } from './slices/near-limit'
import { turnNoticeEvents } from './slices/turn-notices'
import { engineAuthEvents } from './slices/engine-auth'
import { engineLimitsEvents } from './slices/engine-limits'
import { mcpRosterEvents } from './slices/mcp-roster'
import { browserEvents } from './slices/browser'
import { computerUseEvents } from './slices/computer-use'
import { browserPagesEvents } from '../components/browser/state/pages'
import { browserMenuEvents } from '../components/browser/state/menu'
import { browserAnnotateEvents } from '../components/browser/state/annotate'
import { scheduleEvents } from './slices/schedules'
import { toolWindowsEvents } from './slices/tool-windows'
import { pluginsEvents } from './slices/plugins'
import { asidesEvents } from './slices/asides'
import { updateEvents } from './slices/updates'
import { orchestrationEvents } from './slices/orchestration'

export { clearChangeTimer } from './slices/review'

const log = trace('event')

export const eventMaps = [
  workspaceEvents,
  sessionsEvents,
  turnEvents,
  streamEvents,
  tasksEvents,
  reviewEvents,
  messagingEvents,
  nestingEvents,
  scheduleEvents,
  notesEvents,
  queueEvents,
  composerEvents,
  smartrunEvents,
  smartrunAgentEvents,
  shellEvents,
  worktreeEvents,
  remoteSyncEvents,
  accountEvents,
  nearLimitEvents,
  turnNoticeEvents,
  engineAuthEvents,
  engineLimitsEvents,
  mcpRosterEvents,
  browserEvents,
  computerUseEvents,
  browserPagesEvents,
  browserMenuEvents,
  browserAnnotateEvents,
  toolWindowsEvents,
  pluginsEvents,
  asidesEvents,
  updateEvents,
  orchestrationEvents
] as const

type AllOf<U> = (U extends unknown ? (u: U) => void : never) extends (u: infer I) => void ? I : never

const handlers: EventHandlers<AgentEvent['type']> = Object.assign({}, ...eventMaps) as AllOf<(typeof eventMaps)[number]>

export function createHandleEvent(set: StoreSet, get: StoreGet) {
  return function handleEvent(e: AgentEvent): void {
    log('event', { type: e.type, sid: (e as { sessionId?: string }).sessionId })
    const handle = handlers[e.type] as
      | ((set: StoreSet, get: StoreGet, e: AgentEvent) => void)
      | undefined
    if (!handle && import.meta.env.DEV) {
      console.error(`[agent-event drift] no handler for unknown frame type "${e.type}"`, e)
    }
    handle?.(set, get, e)
  }
}

export function createHandleEvents(set: StoreSet, get: StoreGet) {
  return function handleEvents(events: AgentEvent[]): void {
    let draft = get()
    const patch: Partial<State> = {}
    const draftSet = ((partial: Partial<State> | ((s: State) => Partial<State>)) => {
      const p = typeof partial === 'function' ? partial(draft) : partial
      if (p === draft) return
      draft = { ...draft, ...p }
      Object.assign(patch, p)
    }) as StoreSet
    try {
      for (const e of events) (handlers[e.type] as ((set: StoreSet, get: StoreGet, e: AgentEvent) => void) | undefined)?.(draftSet, () => draft, e)
    } finally {
      if (Object.keys(patch).length) set(patch)
    }
  }
}
