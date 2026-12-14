// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  AgentQuestion,
  ElicitationAnswer,
  PermissionDecision,
  PermissionRequest,
  QuestionAnswer,
  ScheduleAnswer,
  ScheduleNote,
  StartAnswer
} from '@shared/protocol'
import type {
  AnsweredQuestionEntry,
  AnsweredQuestionStore,
  ExternalUrlOpener,
  UserInputAsk,
  McpElicitationRequest,
  NestRecordStore,
  PermissionOutcome,
  ToolPermissionRequest
} from '../../ports'
import { ElicitationBroker } from './elicitation-broker'
import type { StatusFacts } from '../status/status-authority'
import type { CardGrants } from './card-grants'
import { PermissionBroker, type PlanGateResolution } from './permission-broker'
import type { HeldAnswer } from './held-cards'
import { AsyncQuestions } from './async-questions'
import { MessagingBroker } from '../messaging/messaging'
import { StartGateBroker } from '../lineage/start-gate'
import { ScheduleGate } from '../schedule/schedule-gate'
import { UnattendedSessions } from '../schedule/unattended'
import type { GateExpiry } from './pending-gate'
import {
  QuestionBroker,
  QUESTION_DISMISSED,
  QUESTION_HANDOFF_NOTE,
  QUESTION_HELD,
  QUESTION_UNATTENDED_ANSWER,
  answeredEntry,
  formatAnswers,
  parseQuestions,
  type QuestionReply
} from './question-broker'
import { SendTrustRegistry } from '../messaging/send-trust'
import type { PolicyStore, SessionStore, UsageCounter } from '../../ports'
import { permissionArgs } from './permission-decision'
import { logger } from '../../platform/logger'

const glog = logger('gate-registry')

const answersOf = (reply: QuestionReply): string[][] | null =>
  reply === QUESTION_HELD || reply === QUESTION_DISMISSED ? null : reply

export interface GateRegistryExtras {
  onGateSettled?: (sessionId: string, requestId: string) => void
  urlOpener?: ExternalUrlOpener | undefined
  nestRecords?: NestRecordStore | undefined
  answeredQuestions?: AnsweredQuestionStore | undefined
  usage?: UsageCounter | undefined
  deadlineMs?: number | undefined
  sendPrompt: (sessionId: string, prompt: string) => Promise<unknown>
  sendOwnPrompt: (sessionId: string, text: string, answer: QuestionAnswer) => void
}

export class GateRegistry {
  private readonly broker: PermissionBroker
  public readonly cardGrants: CardGrants
  public readonly messaging: MessagingBroker
  public readonly starts: StartGateBroker
  public readonly schedules: ScheduleGate
  public readonly unattended: UnattendedSessions
  private readonly questions: QuestionBroker
  public readonly asyncQuestions: AsyncQuestions
  private readonly elicitations: ElicitationBroker
  private readonly sendTrust: SendTrustRegistry

  private readonly onGateSettled: (sessionId: string, requestId: string) => void

  public constructor(
    private readonly emit: (event: AgentEvent) => void,
    status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    private readonly sessions: SessionStore,
    policies: PolicyStore,
    private readonly extras: GateRegistryExtras
  ) {
    this.onGateSettled = extras.onGateSettled ?? (() => {})
    this.unattended = new UnattendedSessions(extras.deadlineMs)
    const expiry: GateExpiry = {
      deadlines: this.unattended,
      noteExpired: (sessionId, card, label, immediate) =>
        this.note(sessionId, { kind: 'expired', card, label, ...(immediate ? { immediate } : {}) })
    }
    this.sendTrust = new SendTrustRegistry(emit, sessions)
    this.broker = new PermissionBroker(emit, status, policies, sessions, expiry)
    this.cardGrants = this.broker.grants
    this.messaging = new MessagingBroker(emit, status, expiry)
    this.starts = new StartGateBroker(emit, status, expiry)
    this.schedules = new ScheduleGate(emit, status, this.unattended)
    this.questions = new QuestionBroker(emit, status)
    this.asyncQuestions = new AsyncQuestions(emit, {
      send: (id, text, answer) => extras.sendOwnPrompt(id, text, answer),
      record: (id, entry) => this.recordAnswered(id, entry),
      count: (kind) => extras.usage?.count(kind)
    })
    this.elicitations = new ElicitationBroker(emit, status, extras.urlOpener, expiry)
  }

  public hasOpenGate(sessionId: string): boolean {
    return (
      this.broker.has(sessionId) ||
      this.questions.has(sessionId) ||
      this.elicitations.has(sessionId) ||
      this.messaging.has(sessionId) ||
      this.starts.has(sessionId) ||
      this.schedules.has(sessionId)
    )
  }

  public cancelGates(sessionId: string): void {
    glog.debug(`[${sessionId.slice(0, 8)}] cancelGates (fail-closed sweep)`)
    this.broker.cancel(sessionId)
    this.messaging.cancel(sessionId)
    this.starts.cancel(sessionId)
    this.schedules.cancel(sessionId)
    this.questions.cancel(sessionId)
    this.elicitations.cancel(sessionId)
  }

  public note(sessionId: string, note: ScheduleNote): void {
    const record = { kind: 'schedule', at: Date.now(), note } as const
    this.extras.nestRecords?.append(sessionId, record)
    this.emit({ type: 'nest.record', sessionId, record })
  }

  public elicit(sessionId: string, req: McpElicitationRequest, signal: AbortSignal): Promise<ElicitationAnswer> {
    return this.elicitations.ask(sessionId, req, signal)
  }

  public async answerStartSessions(requestId: string, answers: StartAnswer[]): Promise<void> {
    const done = await this.starts.answer(requestId, answers)
    if (done) this.onGateSettled(done.sessionId, requestId)
  }

  public answerSchedule(requestId: string, answer: ScheduleAnswer): void {
    const sid = this.schedules.answer(requestId, answer)
    if (sid) this.onGateSettled(sid, requestId)
  }

  public async answerElicitation(requestId: string, answer: ElicitationAnswer): Promise<void> {
    const sid = await this.elicitations.answer(requestId, answer)
    if (sid) this.onGateSettled(sid, requestId)
  }

  public clearTrust(sessionId: string): void {
    this.sendTrust.clear(sessionId)
  }

  public isTrusted(fromSessionId: string, targetSessionId: string, allApplies: boolean): boolean {
    return this.sendTrust.isTrusted(fromSessionId, targetSessionId, allApplies)
  }

  public requestPermission(sessionId: string, projectPath: string, req: ToolPermissionRequest): Promise<PermissionOutcome> {
    return this.broker.request(permissionArgs(sessionId, projectPath, req))
  }

  public consumePlanGate(sessionId: string, toolUseId: string): boolean {
    return this.broker.consumePlanGate(sessionId, toolUseId)
  }

  public answerPlan(requestId: string, allow: boolean): PlanGateResolution | undefined {
    const res = this.broker.answerPlan(requestId, allow)
    if (res && !res.held) this.onGateSettled(res.sessionId, requestId)
    return res
  }

  public async askQuestion(
    sessionId: string,
    input: Record<string, unknown>,
    toolUseId: string,
    signal?: AbortSignal
  ): Promise<string | null> {
    const questions = parseQuestions(input)
    if (this.answeredUnattended(sessionId, questions)) return QUESTION_UNATTENDED_ANSWER
    const reply = await this.questions.ask(sessionId, questions, toolUseId, signal)
    this.recordAnswered(sessionId, answeredEntry(questions, toolUseId, reply))
    if (reply === QUESTION_HELD) return QUESTION_HANDOFF_NOTE
    const answers = answersOf(reply)
    return answers ? formatAnswers(questions, answers) : null
  }

  public async askUserInput(
    sessionId: string,
    questions: AgentQuestion[],
    toolUseId: string,
    { signal, anchor }: UserInputAsk = {}
  ): Promise<string[][] | null> {
    if (this.answeredUnattended(sessionId, questions)) return questions.map(() => [QUESTION_UNATTENDED_ANSWER])
    const reply = await this.questions.ask(sessionId, questions, toolUseId, signal)
    this.recordAnswered(sessionId, answeredEntry(questions, toolUseId, reply, anchor))
    return answersOf(reply)
  }

  private recordAnswered(sessionId: string, entry: AnsweredQuestionEntry | undefined): void {
    const agentSessionId = this.sessions.getSession(sessionId)?.agentSessionId
    if (entry && agentSessionId) this.extras.answeredQuestions?.record(agentSessionId, entry)
  }

  private answeredUnattended(sessionId: string, questions: AgentQuestion[]): boolean {
    if (!this.unattended.isMarked(sessionId)) return false
    const first = questions[0]
    glog.info(`[${sessionId.slice(0, 8)}] question in an unattended run, answered at once (${questions.length})`)
    this.note(sessionId, { kind: 'expired', card: 'question', label: first?.question || first?.header || '' })
    return true
  }

  public async answerQuestion(requestId: string, answers: string[][] | null, sessionId?: string): Promise<void> {
    const sid = this.questions.answer(requestId, answers)
    const held = sid ? undefined : this.questions.answerHeld(requestId, answers)
    if (sid || held) this.extras.usage?.count(answers ? 'question.answered' : 'question.dismissed')
    if (sid) return this.onGateSettled(sid, requestId)
    if (held) return this.tellAgent(held)
    if (sessionId) this.asyncQuestions.answer(sessionId, requestId, answers)
  }

  private async tellAgent(held: HeldAnswer | undefined): Promise<void> {
    if (!held) return
    await this.extras.sendPrompt(held.sessionId, held.prompt).catch((err: unknown) => {
      glog.warn(`[${held.sessionId.slice(0, 8)}] a held card's answer did not reach the agent (${err instanceof Error ? err.message : String(err)})`)
      throw err
    })
  }

  public holdGates(sessionId: string): boolean {
    const question = this.questions.hold(sessionId)
    const permission = this.broker.hold(sessionId)
    const send = this.messaging.holdConfirms(sessionId)
    return question || permission || send
  }

  public hasHeldGate(sessionId: string): boolean {
    return this.questions.hasHeld(sessionId) || this.broker.hasHeld(sessionId) || this.messaging.hasHeld(sessionId)
  }

  public dropHeldGates(sessionId: string): void {
    this.questions.dropHeld(sessionId)
    this.broker.dropHeld(sessionId)
    this.messaging.dropHeld(sessionId)
  }

  public answerDisambiguation(requestId: string, targetSessionId: string | null): void {
    const sid = this.messaging.answerDisambiguation(requestId, targetSessionId)
    if (sid) this.onGateSettled(sid, requestId)
  }

  public answerSendConfirm(requestId: string, send: boolean, trust?: boolean, editedBody?: string): void {
    const p = this.messaging.answerConfirm(requestId, send, send ? editedBody : undefined)
    if (p && send && trust && p.targetId) this.sendTrust.grant(p.sessionId, p.targetId)
    if (p) this.onGateSettled(p.sessionId, requestId)
  }

  public setSendTrust(sessionId: string, all: boolean, targets: string[]): void {
    this.sendTrust.set(sessionId, all, targets)
  }

  public async answerPermission(requestId: string, decision: PermissionDecision): Promise<void> {
    const sid = this.broker.answer(requestId, decision)
    const held = sid ? undefined : this.broker.answerHeld(requestId, decision)
    if (sid || held) this.extras.usage?.count(decision === 'deny' || decision === 'turn-off' ? 'permission.denied' : 'permission.allowed')
    if (!sid) return this.tellAgent(held)
    this.onGateSettled(sid, requestId)
  }

  public answerPermissionFrom(sessionId: string, requestId: string, decision: PermissionDecision): void {
    if (this.broker.sessionOf(requestId) !== sessionId) return
    void this.answerPermission(requestId, decision)
  }

  public sessionOfPermission(requestId: string): string | undefined {
    return this.broker.sessionOf(requestId)
  }

  public permissionKindOf(requestId: string): 'plan' | 'permission' | undefined {
    return this.broker.kindOf(requestId)
  }

  public openPermissionRequests(sessionId: string): PermissionRequest[] {
    return this.broker.openRequests(sessionId)
  }

  public allOpenPermissions(): Array<{ sessionId: string; requestId: string; request: PermissionRequest }> {
    return this.broker.allOpenRequests()
  }
}
