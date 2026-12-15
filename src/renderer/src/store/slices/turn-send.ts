// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  PageNotesPart,
  PromptFile,
  PromptImage,
  SendMention,
  SendReceipt,
  TerminalOutputPart
} from '@shared/protocol'
import { withTerminalOutput } from '@shared/terminal-output'
import type { ComposerDoc, QueuedPrompt, TerminalTag, ThreadItem } from '../types'
import { appendItem, nextId } from '../helpers'
import { filterThread, mapThread } from '../thread-ops'
import { trackSteer, userBubble } from '../steer-state'
import { endRunPatch } from '../run-end'
import { turnRunning } from '../session-status'
import { returnToComposer } from '../composer-return'
import type { StoreGet, StoreSet } from './kit'
import { trace } from '../../components/lib/trace'
import { dropSessionDeadlines } from './schedules'
import { requestRise, requestSnap } from './thread-snap'
import { dropQueued, keepQueued, showQueued } from './queue'
import { commandRun } from './turn-context'

const api = window.api
const log = trace('store')

export interface SendPayload {
  sessionId: string
  text: string
  images?: PromptImage[] | undefined
  force?: boolean | undefined
  mention?: SendMention | undefined
  files?: PromptFile[] | undefined
  doc?: ComposerDoc | undefined
  pageNotes?: PageNotesPart | undefined
  terminals?: TerminalTag[] | undefined
  terminalOutput?: TerminalOutputPart[] | undefined
}

type Shown = 'row' | 'steer' | 'bubble'

interface Draft {
  itemId: string
  payload: SendPayload
  statusAt: number | undefined
}

interface Sent extends Draft {
  shown: Shown
}

function hasNothingToSend(payload: SendPayload): boolean {
  return !payload.text.trim() && !payload.images?.length && !payload.files?.length
}

const hasMarks = (get: StoreGet, id: string): boolean => !!get().browserMarks[id]?.length

async function takeTerminalOutput(payload: SendPayload): Promise<SendPayload> {
  const tags = payload.terminals ?? []
  if (!tags.length) return payload
  const terminalOutput = await Promise.all(
    tags.map(async ({ terminalId, name }) => {
      const snap = await api.terminalSnapshot(terminalId).catch(() => null)
      return snap ? { name, cwd: snap.cwd, excerpt: snap.excerpt } : { name }
    })
  )
  return { ...payload, terminalOutput }
}

const hasExtras = (get: StoreGet, id: string, typed: SendPayload): boolean =>
  hasMarks(get, id) || !!typed.terminals?.length

async function withExtras(get: StoreGet, id: string, typed: SendPayload): Promise<SendPayload> {
  return takeTerminalOutput(hasMarks(get, id) ? await withPageNotes(get, id, typed) : typed)
}

async function withPageNotes(get: StoreGet, id: string, payload: SendPayload): Promise<SendPayload> {
  const pageNotes = await get().takePageNotes(id)
  return pageNotes ? { ...payload, pageNotes } : payload
}

const asQueued = ({ text, images, files, mention, doc, pageNotes, terminalOutput }: SendPayload): QueuedPrompt => ({
  text,
  images,
  files,
  mention,
  doc,
  pageNotes,
  terminalOutput
})

function clearDonePlan(get: StoreGet, id: string): void {
  const steps = get().plans[id]
  if (steps?.length && steps.every((p) => p.status === 'done')) get().clearPlans(id)
}

function recordOptimisticSend(set: StoreSet, get: StoreGet, id: string): void {
  if (turnRunning(get(), id)) return
  const run = { startedAt: Date.now(), outChars: 0, tokens: 0 }
  set((s) => ({ runMeta: { ...s.runMeta, [id]: run } }))
}

function show(set: StoreSet, get: StoreGet, d: Draft): Shown {
  const { itemId, payload: p } = d
  const id = p.sessionId
  const running = turnRunning(get(), id)
  if (!p.force && (running || !!get().queueView[id]?.paused)) {
    showQueued(set, id, itemId, asQueued(p))
    return 'row'
  }
  return showBubble(set, get, d, !!p.force && running)
}

function showBubble(set: StoreSet, get: StoreGet, { itemId, payload: p }: Draft, steer: boolean): Shown {
  const id = p.sessionId
  clearDonePlan(get, id)
  appendItem(set, id, userBubble(itemId, p, steer))
  set((s) => ({ ...requestSnap(s, id), ...(steer ? {} : requestRise(s, id, itemId)) }))
  if (steer) set((s) => trackSteer(s, id, itemId, asQueued(p)))
  recordOptimisticSend(set, get, id)
  return steer ? 'steer' : 'bubble'
}

function withdraw(set: StoreSet, sent: Sent): void {
  const { itemId, payload } = sent
  const id = payload.sessionId
  if (sent.shown === 'row') return set((s) => dropQueued(s, id, itemId))
  set((s) => {
    const { [itemId]: _steer, ...steers } = s.steerPayloads[id] ?? {}
    return {
      threads: filterThread(s.threads, id, (it) => it.id !== itemId),
      steerPayloads: { ...s.steerPayloads, [id]: steers }
    }
  })
}

function unrun(set: StoreSet, get: StoreGet, sent: Sent): void {
  const id = sent.payload.sessionId
  if (sent.shown === 'bubble' && get().localStatusAt[id] === sent.statusAt) set((s) => endRunPatch(s, id, 'rejected'))
}

function commandReceipt(
  set: StoreSet,
  get: StoreGet,
  sent: Sent,
  receipt: Extract<SendReceipt, { kind: 'command' }>
): void {
  const { payload } = sent
  const id = payload.sessionId
  withdraw(set, sent)
  if (receipt.usage) returnToComposer(get, id, payload)
  else get().restorePageNotes(payload.pageNotes)
  if (receipt.command === 'loop') return unrun(set, get, sent)
  const { command } = receipt
  if (turnRunning(get(), id)) set((s) => commandRun(s, id, command))
}

function reconcile(set: StoreSet, get: StoreGet, sent: Sent, receipt: SendReceipt): void {
  const { itemId, payload, shown } = sent
  const id = payload.sessionId
  if (receipt.kind !== 'command' || receipt.command !== 'loop') set((s) => dropSessionDeadlines(s, id))
  if (receipt.kind === 'command') return commandReceipt(set, get, sent, receipt)
  if (receipt.kind === 'queued') {
    if (shown === 'row' || (shown === 'steer' && !get().steerPayloads[id]?.[itemId])) return
    withdraw(set, sent)
    set((s) => keepQueued(s, id, itemId, asQueued(payload)))
    return unrun(set, get, sent)
  }
  get().adoptTitleFromPrompt(id, payload.text)
  if (shown !== 'row') return
  set((s) => dropQueued(s, id, itemId))
  showBubble(set, get, sent, receipt.kind === 'steered')
}

function recover(set: StoreSet, get: StoreGet, sent: Sent, err: unknown): void {
  const { itemId, payload } = sent
  const id = payload.sessionId
  log.error('api.sendPrompt.err', { sid: id, err: err instanceof Error ? err.message : String(err) })
  if (sent.shown === 'bubble') {
    const failed = (it: ThreadItem): ThreadItem => (it.id === itemId && it.role === 'user' ? { ...it, failed: true } : it)
    set((s) => ({ ...endRunPatch(s, id, 'rejected'), threads: mapThread(s.threads, id, failed) }))
  } else {
    withdraw(set, sent)
    returnToComposer(get, id, payload)
  }
  const message = err instanceof Error ? err.message : String(err)
  appendItem(set, id, { id: nextId(), role: 'notice', notice: { kind: 'send-failed', message } })
}

async function fire(set: StoreSet, get: StoreGet, sent: Sent): Promise<void> {
  const { itemId, payload: p } = sent
  const id = p.sessionId
  log('api.sendPrompt', { sid: id, shown: sent.shown, terminals: p.terminalOutput?.length ?? 0 })
  let receipt: SendReceipt
  try {
    receipt = await api.sendPrompt(id, withTerminalOutput(p.text, p.terminalOutput ?? []), {
      attachments: { images: p.images, files: p.files, ...(p.pageNotes ? { pageNotes: p.pageNotes } : {}) },
      ...(p.mention ? { mention: p.mention } : {}),
      clientMsgId: itemId,
      ...(p.force ? { steer: true } : {})
    })
  } catch (err) {
    return recover(set, get, sent, err)
  }
  log('api.sendPrompt.ok', { sid: id, receipt: receipt.kind })
  reconcile(set, get, sent, receipt)
}

export async function sendPrompt(set: StoreSet, get: StoreGet, typed: SendPayload): Promise<void> {
  const { sessionId: id, text, images, files, mention, force } = typed
  if (hasNothingToSend(typed) && !hasMarks(get, id)) return
  log('send', {
    sid: id,
    force,
    len: text.length,
    images: images?.length ?? 0,
    files: files?.length ?? 0,
    mention: !!mention,
    running: turnRunning(get(), id)
  })
  const payload = hasExtras(get, id, typed) ? await withExtras(get, id, typed) : typed
  get().bumpSessionActivity(id)
  const draft = { itemId: nextId(), payload, statusAt: get().localStatusAt[id] }
  await fire(set, get, { ...draft, shown: show(set, get, draft) })
}
