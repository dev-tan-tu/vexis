// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { AgentEngine, PipelinePresetId } from '@shared/protocol'
import { ENGINE_IDS, ENGINE_NAME } from '@shared/engines'
import { useStore } from '../store'
import { ENGINE_MARK } from './icons'
import { Button, Select } from './controls'

const api = window.api

export function ActionInbox() {
  const inbox = useStore((s) => s.actionInbox)
  const loadActionInbox = useStore((s) => s.loadActionInbox)
  const openSession = useStore((s) => s.openSession)
  const runVerificationGate = useStore((s) => s.runVerificationGate)
  const projects = useStore((s) => s.projects)
  const selectedProjectId = useStore((s) => s.selectedProjectId)
  const presets = useStore((s) => s.pipelinePresets)
  const pipelineRuns = useStore((s) => s.pipelineRuns)
  const loadPipelines = useStore((s) => s.loadPipelines)
  const startPipeline = useStore((s) => s.startPipeline)
  const cancelPipeline = useStore((s) => s.cancelPipeline)
  const telemetry = useStore((s) => s.processTelemetry)
  const loadTelemetry = useStore((s) => s.loadProcessTelemetry)

  const [presetId, setPresetId] = useState<PipelinePresetId>('implement-review-fix')
  const [projectId, setProjectId] = useState<string>(selectedProjectId ?? projects[0]?.id ?? '')
  const [primaryEngine, setPrimaryEngine] = useState<AgentEngine>('muse')
  const [reviewerEngine, setReviewerEngine] = useState<AgentEngine>('claude')
  const [prompt, setPrompt] = useState('')
  const [useWorktree, setUseWorktree] = useState(true)

  useEffect(() => {
    void loadActionInbox()
    void loadPipelines()
    void loadTelemetry()
  }, [loadActionInbox, loadPipelines, loadTelemetry])

  useEffect(() => {
    if (!projectId && (selectedProjectId || projects[0]?.id)) {
      setProjectId(selectedProjectId ?? projects[0]!.id)
    }
  }, [projectId, selectedProjectId, projects])

  const approveGate = async (requestId: string, allow: boolean) => {
    await api.answerPermission(requestId, allow ? 'allow-once' : 'deny')
    void loadActionInbox()
  }

  const launchPipeline = async () => {
    const pid = projectId || projects[0]?.id
    if (!pid || !prompt.trim()) return
    const targetProject = projects.find((p) => p.id === pid)
    if (!targetProject) return
    await startPipeline({
      presetId,
      projectId: targetProject.id,
      prompt: prompt.trim(),
      primaryEngine,
      reviewerEngine,
      useWorktree
    })
    setPrompt('')
  }

  const engineOptions = ENGINE_IDS.map((e) => ({ value: e, label: ENGINE_NAME[e] }))

  return (
    <div style={{ padding: '24px 28px', overflowY: 'auto', height: '100%', maxWidth: 960, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>Mission Control — Action Inbox</h2>
          <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>
            Pending approvals: {inbox?.pendingGateCount ?? 0} · Verification failures: {inbox?.verificationFailedCount ?? 0} · Review ready: {inbox?.reviewReadyCount ?? 0}
            {telemetry ? ` · Main RSS ${telemetry.appRssMb} MB (${telemetry.totalChildren} worker procs)` : ''}
          </div>
        </div>
        <Button small onClick={() => { void loadActionInbox(); void loadTelemetry() }}>
          Refresh
        </Button>
      </div>

      <section style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', opacity: 0.6, marginBottom: 10 }}>
          Attention Queue ({inbox?.items.length ?? 0})
        </div>
        {!inbox?.items.length && (
          <div style={{ padding: 16, borderRadius: 10, border: '1px solid var(--border)', opacity: 0.75, fontSize: 13 }}>
            All clear — no pending permission gates, verification failures, or unreviewed diffs.
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {inbox?.items.map((item) => {
            const Mark = ENGINE_MARK[item.engine]
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elev)'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <Mark aria-hidden />
                    <span>{item.sessionTitle}</span>
                    <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 6, background: 'var(--bg-hover)', opacity: 0.85 }}>
                      {item.kind}
                    </span>
                    {item.worktreeBranch && (
                      <span style={{ fontSize: 11, opacity: 0.65 }}>branch: {item.worktreeBranch}</span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>{item.summary}</div>
                  {item.detail && (
                    <pre style={{ fontSize: 11, opacity: 0.7, margin: '6px 0 0', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)' }}>
                      {item.detail}
                    </pre>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {item.kind === 'permission' && item.requestId && (
                    <>
                      <Button small variant="primary" onClick={() => void approveGate(item.requestId!, true)}>
                        Allow once
                      </Button>
                      <Button small onClick={() => void approveGate(item.requestId!, false)}>
                        Deny
                      </Button>
                    </>
                  )}
                  {(item.kind === 'verification-failed' || item.kind === 'review-ready') && (
                    <Button small onClick={() => void runVerificationGate(item.sessionId)}>
                      Re-verify
                    </Button>
                  )}
                  <Button small onClick={() => void openSession(item.sessionId)}>
                    Open
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', opacity: 0.6, marginBottom: 10 }}>
          Multi-Engine Pipeline Launcher
        </div>
        <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-elev)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Select
              ariaLabel="Pipeline preset"
              value={presetId}
              options={presets.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(v) => setPresetId(v as PipelinePresetId)}
            />
            {projects.length > 0 && (
              <Select
                ariaLabel="Pipeline project"
                value={projectId}
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
                onChange={(v) => setProjectId(v)}
              />
            )}
            <Select
              ariaLabel="Primary engine"
              value={primaryEngine}
              options={engineOptions}
              onChange={(v) => setPrimaryEngine(v as AgentEngine)}
            />
            <span style={{ fontSize: 12, opacity: 0.65 }}>→</span>
            <Select
              ariaLabel="Reviewer / secondary engine"
              value={reviewerEngine}
              options={engineOptions}
              onChange={(v) => setReviewerEngine(v as AgentEngine)}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={useWorktree} onChange={(e) => setUseWorktree(e.target.checked)} />
              Isolate in git worktree
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={prompt}
              placeholder="Describe the engineering task for the multi-engine pipeline…"
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void launchPipeline() }}
              style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'inherit', fontSize: 13 }}
            />
            <Button variant="primary" disabled={!prompt.trim() || !projects.length} onClick={() => void launchPipeline()}>
              Run pipeline
            </Button>
          </div>
        </div>

        {pipelineRuns.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            {pipelineRuns.map((run) => (
              <div
                key={run.id}
                style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-elev)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {run.prompt} <span style={{ fontSize: 11, opacity: 0.65 }}>({run.status})</span>
                  </div>
                  {run.status === 'running' && (
                    <Button small onClick={() => void cancelPipeline(run.id)}>
                      Cancel
                    </Button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {run.stages.map((st) => (
                    <div
                      key={st.id}
                      onClick={() => st.sessionId && void openSession(st.sessionId)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        fontSize: 12,
                        cursor: st.sessionId ? 'pointer' : 'default',
                        opacity: st.status === 'pending' ? 0.55 : 1
                      }}
                    >
                      <b>{st.label}</b>
                      {st.engine ? ` · ${ENGINE_NAME[st.engine]}` : ''} · {st.status}
                      {st.detail ? ` (${st.detail})` : ''}
                    </div>
                  ))}
                </div>
                {run.error && <div style={{ color: 'var(--danger, #e55)', fontSize: 12, marginTop: 6 }}>{run.error}</div>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
