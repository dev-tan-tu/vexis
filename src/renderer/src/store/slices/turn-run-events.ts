// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { beginSteerFold, prefersReducedMotion, returnSteer, settleSteerRow } from '../helpers'
import type { EventHandlers } from './kit'
import { trace } from '../../components/lib/trace'
import { resolveForecast } from './composer'
import { appendItem } from '../thread-ops'
import { settleIdlePatch } from '../run-end'
import { patchPhase } from '../run-phase'
import { statusPatch } from '../session-status'
import { afterIdle } from './turn-terminal-events'
import { keyFoldedSteer } from '../steer-state'

const evlog = trace('event')

export const runEvents: EventHandlers<
  'status' | 'turn.started' | 'turn.handoff' | 'api.retry' | 'api.requesting' | 'steer.folded' | 'steer.returned'
> = {
  'status': (set, get, e) => {
    const sid = e.sessionId
    evlog('status', { sid, status: e.status })
    const before = get()
    set((s) => ({
      ...statusPatch(s, sid, e.status),
      ...(e.status === 'idle' ? settleIdlePatch(s, sid) : {}),
      ...(e.status === 'idle' || e.status === 'running' ? {} : patchPhase(s, sid, { clearingContext: undefined }))
    }))
    if (e.status === 'idle') afterIdle(get, sid, before)
  },

  'turn.started': (set, get, e) => {
    const sid = e.sessionId
    evlog('turn.started', { sid, wake: !!e.wake })
    get().bumpSessionActivity(sid)
    if (e.wake) appendItem(set, sid, { id: e.turnId, role: 'wake', tasks: e.wake, at: Date.now() })
    const traits = e.steerTraits
    if (traits) set((s) => ({ steerTraits: { ...s.steerTraits, [sid]: traits } }))
    set((s) => {
      const resolved = resolveForecast(s, sid)
      const { [sid]: _handoff, ...bgHandoffs } = s.bgHandoffs
      return s.runMeta[sid]
        ? { ...resolved, bgHandoffs }
        : {
            ...resolved,
            bgHandoffs,
            runMeta: {
              ...s.runMeta,
              [sid]: {
                startedAt: Date.now(),
                outChars: 0,
                tokens: 0
              }
            }
          }
    })
    set((s) => patchPhase(s, sid, { turnDone: undefined }))
  },

  'turn.handoff': (set, _get, e) => {
    const sid = e.sessionId
    evlog('turn.handoff', { sid })
    set((s) => {
      const meta = s.runMeta[sid]
      return meta ? { runMeta: { ...s.runMeta, [sid]: { ...meta, handedOff: true } } } : s
    })
  },

  'api.retry': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => patchPhase(s, sid, { retrying: { attempt: e.attempt, max: e.maxRetries } }))
  },

  'api.requesting': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => patchPhase(s, sid, { apiWait: { since: Date.now() } }))
  },

  'steer.folded': (set, get, e) => {
    evlog('steer.folded', { sid: e.sessionId, clientMsgId: e.clientMsgId })
    const { promptId } = e
    if (promptId) set((s) => keyFoldedSteer(s, e.sessionId, e.clientMsgId, promptId))
    const beat = get().activeId === e.sessionId && !prefersReducedMotion()
    set((s) =>
      beat ? beginSteerFold(s, e.sessionId, e.clientMsgId) : settleSteerRow(s, e.sessionId, e.clientMsgId)
    )
  },

  'steer.returned': (set, _get, e) => {
    evlog('steer.returned', { sid: e.sessionId, clientMsgId: e.clientMsgId })
    set((s) => returnSteer(s, e.sessionId, e.clientMsgId))
  }
}
