// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { sessionEngine } from '@shared/engines'
import type { AgentEvent, PermissionDecision, PermissionRequest } from '@shared/protocol'
import type { PermissionOutcome, PolicyStore, SessionStore } from '../../ports'
import { needsConfirm } from '../../tool-danger'
import type { StatusFacts } from '../status/status-authority'
import { logger } from '../../platform/logger'
import { PendingGate, type GateExpiry } from './pending-gate'
import { HeldCards, type HeldAnswer } from './held-cards'
import { isAutoAllowable, outcomeFor, requestOf, validated, type PermissionRequestArgs } from './permission-decision'
import { SANDBOX_NETWORK } from './claude-card'
import { CardGrants, EDIT_TOOLS } from './card-grants'

const plog = logger('permission-broker')

const DISMISSED: PermissionOutcome = { decision: 'deny', classification: 'user_reject', cancelled: true }
const TIMED_OUT: PermissionOutcome = { decision: 'deny', classification: 'user_reject', timedOut: true }
const HELD: PermissionOutcome = { decision: 'deny', classification: 'user_reject', held: true }

export const PLAN_APPROVED_LATER = 'The user approved the plan you presented earlier. Go ahead and carry it out.'

function allowedLater(label: string, asksAgain: boolean): string {
  const retry = asksAgain ? 'they will confirm it once more' : "it won't ask a second time"
  return `The user allowed the request you made earlier (${label}). Make that call again now — ${retry}.`
}

const grantKey = (toolName: string, input: unknown): string => `${toolName}\n${JSON.stringify(input)}`

function addTo(sets: Map<string, Set<string>>, sessionId: string, key: string): void {
  sets.set(sessionId, (sets.get(sessionId) ?? new Set<string>()).add(key))
}

function takeFrom(sets: Map<string, Set<string>>, sessionId: string, key: string): boolean {
  const set = sets.get(sessionId)
  if (!set?.delete(key)) return false
  if (set.size === 0) sets.delete(sessionId)
  return true
}

function expiredLabel(request: PermissionRequest): string {
  const input = request.input as { command?: unknown } | null
  return typeof input?.command === 'string' ? input.command : request.summary
}

interface PermissionMeta {
  toolName: string
  toolUseId?: string
  planText?: string
  request: PermissionRequest
}

export interface PlanGateResolution {
  sessionId: string
  toolUseId: string
  plan: string
  held?: true | undefined
}

export class PermissionBroker {
  private gate: PendingGate<PermissionOutcome, PermissionMeta>
  private readonly held: HeldCards<PermissionMeta>
  private readonly granted = new Map<string, Set<string>>()
  private readonly planGates = new Map<string, Set<string>>()
  public readonly grants = new CardGrants()

  public constructor(
    private emit: (event: AgentEvent) => void,
    private status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    private policies: Pick<PolicyStore, 'findPolicy'>,
    private sessions: Pick<SessionStore, 'getSession'>,
    expiry?: GateExpiry
  ) {
    this.gate = new PendingGate<PermissionOutcome, PermissionMeta>(
      emit,
      { decision: 'deny', classification: 'user_reject' },
      {
        deadlines: expiry?.deadlines,
        expired: TIMED_OUT,
        onExpire: (p, requestId, immediate) => {
          plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: nobody answered, denied`)
          this.status.gateSettled(p.sessionId, requestId)
          expiry?.noteExpired(p.sessionId, 'permission', expiredLabel(p.meta.request), immediate)
        }
      }
    )
    this.held = new HeldCards(emit, status)
  }

  public async request(args: PermissionRequestArgs): Promise<PermissionOutcome> {
    if (args.kind === 'plan' && args.toolUseId) addTo(this.planGates, args.sessionId, args.toolUseId)
    const auto = args.foreign ? undefined : ((isAutoAllowable(args) ? this.autoOutcome(args) : undefined) ?? this.fromGrants(args))
    if (auto) return auto
    if (args.signal?.aborted) {
      plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: dismissed before it opened`)
      return DISMISSED
    }

    const id = randomUUID()
    plog.info(
      `[${args.sessionId.slice(0, 8)}] permission request: ${args.toolName}${args.agentId ? ` (subagent ${args.agentId})` : ''}${args.danger ? ` [${args.danger}]` : ''}`
    )
    const request = requestOf(id, args)
    return new Promise<PermissionOutcome>((resolve) => {
      const opened = this.gate.register(id, {
        resolve,
        sessionId: args.sessionId,
        meta: {
          toolName: args.toolName,
          ...(args.toolUseId !== undefined ? { toolUseId: args.toolUseId } : {}),
          ...(args.kind === 'plan' && typeof args.input.plan === 'string' ? { planText: args.input.plan } : {}),
          request
        }
      })
      if (!opened) return
      this.emit({ type: 'permission.request', sessionId: args.sessionId, request })
      this.status.gateOpened(args.sessionId, id, args.kind === 'plan' ? 'plan' : 'permission')
      if (!args.signal) return
      this.gate.dismissOnAbort(args.signal, id, DISMISSED, (_p, reason) => {
        plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: dismissed (${reason})`)
        this.status.gateSettled(args.sessionId, id)
      })
    })
  }

  private autoOutcome(args: PermissionRequestArgs): PermissionOutcome | undefined {
    const saved = !this.isReview(args.sessionId) && args.toolName !== SANDBOX_NETWORK
    const session = this.sessions.getSession(args.sessionId)
    const engine = session ? sessionEngine(session) : undefined
    const policy = saved ? this.policies.findPolicy(args.projectPath, args.toolName, args.input, engine) : undefined
    if (policy) {
      plog.debug(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: policy ${policy.decision} (auto)`)
      return policy.decision === 'allow'
        ? { decision: 'allow', classification: 'user_permanent' }
        : outcomeFor('deny', false)
    }
    if (!takeFrom(this.granted, args.sessionId, grantKey(args.toolName, args.input))) return undefined
    plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: allowed earlier while held (auto)`)
    return outcomeFor('allow-once', false)
  }

  private fromGrants(args: PermissionRequestArgs): PermissionOutcome | undefined {
    if (args.kind === 'plan' || needsConfirm(args.danger) || args.approval?.approvalKind === 'browserSite')
      return undefined
    if (!this.grants.allows(args.sessionId, requestOf('', args))) return undefined
    plog.info(`[${args.sessionId.slice(0, 8)}] ${args.toolName}: allowed by an earlier card (auto)`)
    return outcomeFor('allow-once', args.approval !== undefined)
  }

  public answer(requestId: string, decision: PermissionDecision): string | undefined {
    const p = this.gate.take(requestId)
    if (!p) return undefined
    const { request } = p.meta
    const valid = validated(decision, request)
    const downgraded = valid === decision ? '' : ` (not offered: ${decision})`
    plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: ${valid}${downgraded}`)

    this.keep(p.sessionId, valid, request)
    this.status.gateSettled(p.sessionId, requestId)
    p.resolve(outcomeFor(valid, request.approvalKind !== undefined, request.approvalKind === 'browserSite'))
    return p.sessionId
  }

  private keep(sessionId: string, decision: PermissionDecision, request: PermissionRequest): void {
    if (request.approvalKind === 'browserSite') return
    if (decision === 'allow-all-commands') this.grants.grantAllCommands(sessionId, request.toolName)
    if (decision === 'allow-turn') this.grants.grant(sessionId, 'turn', request)
    if (decision === 'allow-session')
      this.grants.grant(sessionId, EDIT_TOOLS.has(request.toolName) ? 'turn' : 'session', request)
  }

  public hold(sessionId: string): boolean {
    const held = this.held.hold(this.gate, sessionId, (meta) => ({ meta, answer: HELD }))
    if (held) plog.info(`[${sessionId.slice(0, 8)}] permission held (${held}) — card stays open`)
    return held > 0
  }

  public hasHeld(sessionId: string): boolean {
    return this.held.has(sessionId)
  }

  public dropHeld(sessionId: string): void {
    this.held.drop(sessionId)
  }

  public answerHeld(requestId: string, decision: PermissionDecision): HeldAnswer | undefined {
    const h = this.held.take(requestId)
    if (!h) return undefined
    const valid = validated(decision, h.meta.request)
    plog.info(`[${h.sessionId.slice(0, 8)}] ${h.meta.toolName}: held → ${valid}`)
    if (valid === 'deny' || valid === 'turn-off') return undefined
    this.keep(h.sessionId, valid, h.meta.request)
    addTo(this.granted, h.sessionId, grantKey(h.meta.toolName, h.meta.request.input))
    const asksAgain = needsConfirm(h.meta.request.danger)
    return { sessionId: h.sessionId, prompt: allowedLater(expiredLabel(h.meta.request), asksAgain) }
  }

  private isReview(sessionId: string): boolean {
    return this.sessions.getSession(sessionId)?.readOnly === 'review'
  }

  public sessionOf(requestId: string): string | undefined {
    return this.gate.sessionOf(requestId)
  }

  public kindOf(requestId: string): 'plan' | 'permission' | undefined {
    const meta = this.gate.metaOf(requestId)
    return meta === undefined ? undefined : (meta.request.kind ?? 'permission')
  }

  public openRequests(sessionId: string): PermissionRequest[] {
    return this.gate.openFor(sessionId).map((g) => g.meta.request)
  }

  public allOpenRequests(): Array<{ sessionId: string; requestId: string; request: PermissionRequest }> {
    return this.gate.allOpen().map((g) => ({ sessionId: g.sessionId, requestId: g.requestId, request: g.meta.request }))
  }

  public answerPlan(requestId: string, allow: boolean): PlanGateResolution | undefined {
    const p = this.gate.take(requestId)
    if (!p) return this.answerHeldPlan(requestId, allow)
    plog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.toolName}: plan ${allow ? 'approve' : 'keep-planning'}`)
    this.status.gateSettled(p.sessionId, requestId)
    p.resolve(outcomeFor(allow ? 'allow-once' : 'deny', false))
    return { sessionId: p.sessionId, toolUseId: p.meta.toolUseId ?? '', plan: p.meta.planText ?? '' }
  }

  private answerHeldPlan(requestId: string, allow: boolean): PlanGateResolution | undefined {
    const h = this.held.take(requestId)
    if (!h) return undefined
    plog.info(`[${h.sessionId.slice(0, 8)}] ${h.meta.toolName}: held plan ${allow ? 'approve' : 'keep-planning'}`)
    return { sessionId: h.sessionId, toolUseId: h.meta.toolUseId ?? '', plan: h.meta.planText ?? '', held: true }
  }

  public consumePlanGate(sessionId: string, toolUseId: string): boolean {
    return takeFrom(this.planGates, sessionId, toolUseId)
  }

  public has(sessionId: string): boolean {
    return this.gate.has(sessionId)
  }

  public cancel(sessionId: string): void {
    this.granted.delete(sessionId)
    this.planGates.delete(sessionId)
    this.gate.cancel(sessionId, (p, requestId) => {
      plog.warn(`[${sessionId.slice(0, 8)}] permission gate cancelled (fail-closed deny): ${p.meta.toolName}`)
      this.status.gateSettled(sessionId, requestId)
    })
  }
}
