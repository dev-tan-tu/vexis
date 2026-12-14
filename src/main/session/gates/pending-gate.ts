// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, ExpiredCard, GateCancelReason } from '@shared/protocol'

export function abortReason(signal: AbortSignal): GateCancelReason {
  return signal.reason === 'resolved' || signal.reason === 'error' ? 'resolved' : 'turn-ended'
}

export interface PendingEntry<T, M> {
  resolve: (value: T) => void
  readonly sessionId: string
  readonly meta: M
}

export interface GateDeadlines {
  delayFor(sessionId: string): number | undefined
  expired(sessionId: string): void
}

export interface GateExpiry {
  readonly deadlines: GateDeadlines
  noteExpired(sessionId: string, card: ExpiredCard, label: string, immediate: boolean): void
}

export interface PendingGateOptions<T, M> {
  deadlines?: GateDeadlines | undefined
  expired?: T
  onExpire?: (entry: PendingEntry<T, M>, requestId: string, immediate: boolean) => void
}

export class PendingGate<T, M = undefined> {
  private readonly pending = new Map<string, PendingEntry<T, M>>()

  public constructor(
    private readonly emit: (event: AgentEvent) => void,
    private readonly failClosed: T,
    private readonly opts: PendingGateOptions<T, M> = {}
  ) {}

  public register(requestId: string, entry: PendingEntry<T, M>): boolean {
    const delay = this.opts.deadlines?.delayFor(entry.sessionId)
    if (delay === 0) {
      this.opts.onExpire?.(entry, requestId, true)
      entry.resolve(this.opts.expired ?? this.failClosed)
      return false
    }
    this.pending.set(requestId, entry)
    if (delay !== undefined) this.arm(requestId, entry, delay)
    return true
  }

  private arm(requestId: string, entry: PendingEntry<T, M>, delay: number): void {
    const timer = setTimeout(() => this.expire(requestId, entry.sessionId), delay)
    const resolve = entry.resolve
    entry.resolve = (value) => {
      clearTimeout(timer)
      resolve(value)
    }
    const at = Date.now() + delay
    void Promise.resolve().then(() => {
      if (this.pending.get(requestId) === entry)
        this.emit({ type: 'gate.deadline', sessionId: entry.sessionId, requestId, at })
    })
  }

  private expire(requestId: string, sessionId: string): void {
    const deadlines = this.opts.deadlines
    if (!this.pending.has(requestId) || deadlines?.delayFor(sessionId) === undefined) return
    deadlines.expired(sessionId)
    const value = this.opts.expired ?? this.failClosed
    this.dismiss(requestId, 'expired', value, (entry) => this.opts.onExpire?.(entry, requestId, false))
  }

  public take(requestId: string): PendingEntry<T, M> | undefined {
    const entry = this.pending.get(requestId)
    if (entry) this.pending.delete(requestId)
    return entry
  }

  public sessionOf(requestId: string): string | undefined {
    return this.pending.get(requestId)?.sessionId
  }

  public metaOf(requestId: string): M | undefined {
    return this.pending.get(requestId)?.meta
  }

  public has(sessionId: string): boolean {
    for (const p of this.pending.values()) if (p.sessionId === sessionId) return true
    return false
  }

  public openFor(sessionId: string): Array<{ requestId: string; meta: M }> {
    const open: Array<{ requestId: string; meta: M }> = []
    for (const [id, p] of this.pending) if (p.sessionId === sessionId) open.push({ requestId: id, meta: p.meta })
    return open
  }

  public allOpen(): Array<{ sessionId: string; requestId: string; meta: M }> {
    const open: Array<{ sessionId: string; requestId: string; meta: M }> = []
    for (const [id, p] of this.pending) open.push({ sessionId: p.sessionId, requestId: id, meta: p.meta })
    return open
  }

  public takeAll(sessionId: string): Array<{ requestId: string; entry: PendingEntry<T, M> }> {
    const taken: Array<{ requestId: string; entry: PendingEntry<T, M> }> = []
    for (const [id, p] of this.pending) {
      if (p.sessionId !== sessionId) continue
      this.pending.delete(id)
      taken.push({ requestId: id, entry: p })
    }
    return taken
  }

  public dismiss(
    requestId: string,
    reason: GateCancelReason,
    value: T,
    beforeResolve?: (entry: PendingEntry<T, M>) => void
  ): boolean {
    const entry = this.take(requestId)
    if (!entry) return false
    beforeResolve?.(entry)
    entry.resolve(value)
    this.emit({ type: 'gate.cancelled', sessionId: entry.sessionId, requestId, reason })
    return true
  }

  public dismissOnAbort(
    signal: AbortSignal,
    requestId: string,
    value: T,
    beforeResolve: (entry: PendingEntry<T, M>, reason: GateCancelReason) => void
  ): void {
    const onAbort = (): void => {
      const reason = abortReason(signal)
      this.dismiss(requestId, reason, value, (entry) => beforeResolve(entry, reason))
    }
    const entry = this.pending.get(requestId)
    if (!entry) return
    signal.addEventListener('abort', onAbort, { once: true })
    const resolve = entry.resolve
    entry.resolve = (value) => {
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
  }

  public cancel(sessionId: string, beforeResolve?: (entry: PendingEntry<T, M>, requestId: string) => void): void {
    for (const [id, p] of this.pending) {
      if (p.sessionId !== sessionId) continue
      this.pending.delete(id)
      beforeResolve?.(p, id)
      p.resolve(this.failClosed)
      this.emit({ type: 'gate.cancelled', sessionId, requestId: id })
    }
  }
}
