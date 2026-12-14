// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import type {
  AgentEngine,
  AgentEvent,
  PipelinePreset,
  PipelineRunRequest,
  PipelineRunView,
  PipelineStageView,
  Session,
  SessionId,
  VerificationSummary
} from '@shared/protocol'
import { logger } from '../platform/logger'

const log = logger('pipeline-runner')

export const PIPELINE_PRESETS: readonly PipelinePreset[] = [
  {
    id: 'implement-review-fix',
    name: 'Implement → Cross-Engine Review → Auto-Fix',
    description: 'Primary engine implements the task (optionally in a worktree), Reviewer engine audits the diff, then Primary engine fixes any findings.',
    stages: [
      { id: 'implement', label: 'Implement', role: 'implement' },
      { id: 'review', label: 'Cross-Engine Review', role: 'review' },
      { id: 'fix', label: 'Apply Fixes & Verify', role: 'fix' }
    ]
  },
  {
    id: 'plan-implement-verify',
    name: 'Plan → Implement → Verification Gate',
    description: 'Primary engine writes a concrete architecture plan, hands off to the implementing engine, and runs automated verification checks.',
    stages: [
      { id: 'plan', label: 'Architecture Plan', role: 'plan' },
      { id: 'implement', label: 'Implement Changes', role: 'implement' },
      { id: 'verify', label: 'Verification Gate', role: 'verify' }
    ]
  }
]

export interface PipelineRunnerDeps {
  createSession(projectId: string, engine: AgentEngine, useWorktree: boolean): Promise<Session>
  forkToEngine(sessionId: string, targetEngine: AgentEngine): Promise<Session>
  sendPromptAndWait(sessionId: string, prompt: string, signal: AbortSignal): Promise<{ ok: boolean; error?: string | undefined }>
  runVerification(sessionId: string): Promise<VerificationSummary>
  emit(event: AgentEvent): void
}

export class PipelineRunner {
  private readonly runs = new Map<string, PipelineRunView>()
  private readonly aborts = new Map<string, AbortController>()

  public constructor(private readonly deps: PipelineRunnerDeps) {}

  public presets(): PipelinePreset[] {
    return [...PIPELINE_PRESETS]
  }

  public listRuns(): PipelineRunView[] {
    return [...this.runs.values()].sort((a, b) => b.startedAt - a.startedAt)
  }

  public start(req: PipelineRunRequest): PipelineRunView {
    const preset = PIPELINE_PRESETS.find((p) => p.id === req.presetId)
    if (!preset) throw new Error(`Unknown pipeline preset: ${req.presetId}`)
    const id = `pipe-${randomUUID().slice(0, 8)}`
    const stages: PipelineStageView[] = preset.stages.map((s) => ({
      id: s.id,
      label: s.label,
      engine: s.role === 'review' ? req.reviewerEngine : s.role === 'verify' ? undefined : req.primaryEngine,
      status: 'pending'
    }))
    const view: PipelineRunView = {
      id,
      presetId: req.presetId,
      projectId: req.projectId,
      prompt: req.prompt,
      status: 'running',
      stages,
      startedAt: Date.now()
    }
    const abort = new AbortController()
    this.runs.set(id, view)
    this.aborts.set(id, abort)
    this.publish(view)
    void this.execute(view, req, abort.signal)
    return view
  }

  public cancel(runId: string): boolean {
    const abort = this.aborts.get(runId)
    const run = this.runs.get(runId)
    if (!abort || !run || run.status !== 'running') return false
    abort.abort()
    run.status = 'cancelled'
    run.endedAt = Date.now()
    for (const s of run.stages) {
      if (s.status === 'pending' || s.status === 'running') s.status = 'skipped'
    }
    this.publish(run)
    return true
  }

  private async execute(run: PipelineRunView, req: PipelineRunRequest, signal: AbortSignal): Promise<void> {
    try {
      if (req.presetId === 'implement-review-fix') {
        await this.runImplementReviewFix(run, req, signal)
      } else {
        await this.runPlanImplementVerify(run, req, signal)
      }
      if (!signal.aborted && run.status === 'running') {
        run.status = 'completed'
        run.endedAt = Date.now()
        this.publish(run)
      }
    } catch (err) {
      if (signal.aborted) return
      const msg = err instanceof Error ? err.message : String(err)
      log.warn(`pipeline ${run.id} failed: ${msg}`)
      run.status = 'failed'
      run.error = msg
      run.endedAt = Date.now()
      this.publish(run)
    } finally {
      this.aborts.delete(run.id)
    }
  }

  private async runImplementReviewFix(run: PipelineRunView, req: PipelineRunRequest, signal: AbortSignal): Promise<void> {
    // Stage 1: Implement
    const implStage = run.stages[0]!
    implStage.status = 'running'
    this.publish(run)
    const primary = await this.deps.createSession(req.projectId, req.primaryEngine, req.useWorktree !== false)
    implStage.sessionId = primary.id
    this.publish(run)
    const implRes = await this.deps.sendPromptAndWait(primary.id, req.prompt, signal)
    if (signal.aborted) return
    if (!implRes.ok) {
      implStage.status = 'failed'
      implStage.detail = implRes.error
      throw new Error(implRes.error ?? 'Implementation stage failed')
    }
    implStage.status = 'completed'
    this.publish(run)

    // Stage 2: Cross-Engine Review
    const reviewStage = run.stages[1]!
    reviewStage.status = 'running'
    this.publish(run)
    const reviewer =
      req.reviewerEngine !== req.primaryEngine
        ? await this.deps.forkToEngine(primary.id, req.reviewerEngine)
        : primary
    reviewStage.sessionId = reviewer.id
    this.publish(run)
    const reviewPrompt =
      'Review all uncommitted changes in this workspace thoroughly for bugs, edge cases, type issues, and missing tests. List concrete actionable findings with file paths and line numbers.'
    const revRes = await this.deps.sendPromptAndWait(reviewer.id, reviewPrompt, signal)
    if (signal.aborted) return
    if (!revRes.ok) {
      reviewStage.status = 'failed'
      reviewStage.detail = revRes.error
      throw new Error(revRes.error ?? 'Review stage failed')
    }
    reviewStage.status = 'completed'
    this.publish(run)

    // Stage 3: Fix & Verify
    const fixStage = run.stages[2]!
    fixStage.status = 'running'
    fixStage.sessionId = primary.id
    this.publish(run)
    const fixPrompt =
      'Inspect the latest changes and address any bugs, type errors, or edge cases you find, then make sure tests/typecheck pass.'
    const fixRes = await this.deps.sendPromptAndWait(primary.id, fixPrompt, signal)
    if (signal.aborted) return
    if (!fixRes.ok) {
      fixStage.status = 'failed'
      fixStage.detail = fixRes.error
      throw new Error(fixRes.error ?? 'Fix stage failed')
    }
    const ver = await this.deps.runVerification(primary.id)
    fixStage.detail = ver.state === 'passed' ? `Verified (${ver.command})` : ver.state === 'failed' ? `Verification failed (${ver.command})` : undefined
    fixStage.status = ver.state === 'failed' ? 'failed' : 'completed'
    if (ver.state === 'failed') throw new Error(`Verification failed: ${ver.command ?? 'checks'}`)
    this.publish(run)
  }

  private async runPlanImplementVerify(run: PipelineRunView, req: PipelineRunRequest, signal: AbortSignal): Promise<void> {
    const planStage = run.stages[0]!
    planStage.status = 'running'
    this.publish(run)
    const planner = await this.deps.createSession(req.projectId, req.primaryEngine, req.useWorktree !== false)
    planStage.sessionId = planner.id
    this.publish(run)
    const planRes = await this.deps.sendPromptAndWait(
      planner.id,
      `Design a concise, file-by-file implementation plan (do not edit files yet) for:\n\n${req.prompt}`,
      signal
    )
    if (signal.aborted) return
    if (!planRes.ok) {
      planStage.status = 'failed'
      planStage.detail = planRes.error
      throw new Error(planRes.error ?? 'Plan stage failed')
    }
    planStage.status = 'completed'
    this.publish(run)

    const implStage = run.stages[1]!
    implStage.status = 'running'
    implStage.engine = req.reviewerEngine
    this.publish(run)
    const implementer: Session =
      req.reviewerEngine !== req.primaryEngine
        ? await this.deps.forkToEngine(planner.id, req.reviewerEngine)
        : planner
    implStage.sessionId = implementer.id
    this.publish(run)
    const implRes = await this.deps.sendPromptAndWait(
      implementer.id,
      'Execute the implementation plan above completely and cleanly.',
      signal
    )
    if (signal.aborted) return
    if (!implRes.ok) {
      implStage.status = 'failed'
      implStage.detail = implRes.error
      throw new Error(implRes.error ?? 'Implementation stage failed')
    }
    implStage.status = 'completed'
    this.publish(run)

    const verifyStage = run.stages[2]!
    verifyStage.status = 'running'
    verifyStage.sessionId = implementer.id as SessionId
    this.publish(run)
    const ver = await this.deps.runVerification(implementer.id)
    verifyStage.detail = ver.command ? `${ver.state}: ${ver.command}` : ver.state
    verifyStage.status = ver.state === 'failed' ? 'failed' : 'completed'
    if (ver.state === 'failed') throw new Error(`Verification failed: ${ver.command ?? 'checks'}`)
    this.publish(run)
  }

  private publish(run: PipelineRunView): void {
    this.deps.emit({ type: 'pipeline.updated', run: structuredClone(run) })
  }
}
