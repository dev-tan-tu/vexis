// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useState } from 'react'
import type {
  EngineCostDashboardView,
  ExecutionTargetView,
  FsCheckpointView,
  LivePreviewView,
  ProjectRulesView,
  TargetProbeView,
  WebCompanionStatusView
} from '@shared/protocol'
import { useStore } from '../../store'
import { Button, Select } from '../controls'
import { LiveQuotaStrip } from '../insights/LiveQuotaStrip'
import { QrMark } from '../lib/QrMark'
import { SetGroup, SettingRow } from './controls'

const api = window.api

const TARGET_KIND_OPTIONS = [
  { value: 'docker', label: 'Docker' },
  { value: 'ssh', label: 'SSH' }
]

const COMPANION_BIND_OPTIONS = [
  { value: '127.0.0.1', label: 'Local / Tunnel (127.0.0.1)' },
  { value: '0.0.0.0', label: 'LAN + Tunnel (0.0.0.0)' }
]

export function WorkspacePowerupsSection({ active }: { active: boolean }) {
  const projects = useStore((s) => s.projects)
  const sessions = useStore((s) => s.sessions)
  const activeSessionId = sessions[0]?.id ?? 'manual'
  const activeProjectPath = projects[0]?.path ?? ''

  // #2 Filesystem Checkpoints
  const [checkpoints, setCheckpoints] = useState<FsCheckpointView[]>([])
  const [cpMsg, setCpMsg] = useState<string | null>(null)

  // #3 Remote SSH / Docker Targets
  const [targets, setTargets] = useState<ExecutionTargetView[]>([])
  const [tgtKind, setTgtKind] = useState<'docker' | 'ssh'>('docker')
  const [tgtName, setTgtName] = useState('')
  const [tgtHostOrContainer, setTgtHostOrContainer] = useState('')
  const [tgtUser, setTgtUser] = useState('root')
  const [tgtWorkdir, setTgtWorkdir] = useState('/workspace')
  const [probeMap, setProbeMap] = useState<Record<string, TargetProbeView>>({})

  // #5 Live Previews
  const [previews, setPreviews] = useState<LivePreviewView[]>([])

  // #6 Web Companion
  const [companion, setCompanion] = useState<WebCompanionStatusView | null>(null)
  const [companionHost, setCompanionHost] = useState('127.0.0.1')
  const [companionPort, setCompanionPort] = useState('4399')
  const [copiedUrl, setCopiedUrl] = useState(false)

  // #7 Rules Sync & Cost Dashboard
  const [rules, setRules] = useState<ProjectRulesView | null>(null)
  const [rulesMsg, setRulesMsg] = useState<string | null>(null)
  const [costDash, setCostDash] = useState<EngineCostDashboardView | null>(null)

  const refreshAll = useCallback(async () => {
    const [cps, tgts, prevs, comp, dash] = await Promise.all([
      api.listCheckpoints(undefined, activeProjectPath || undefined).catch(() => []),
      api.listExecutionTargets().catch(() => []),
      api.listLivePreviews().catch(() => []),
      api.getWebCompanionStatus().catch(() => null),
      api.getEngineCostDashboard().catch(() => null)
    ])
    setCheckpoints(cps)
    setTargets(tgts)
    setPreviews(prevs)
    setCompanion(comp)
    setCostDash(dash)
    if (activeProjectPath) {
      const r = await api.inspectProjectRules(activeProjectPath).catch(() => null)
      setRules(r)
    }
  }, [activeProjectPath])

  useEffect(() => {
    if (active) void refreshAll()
  }, [active, refreshAll])

  const captureNow = async () => {
    if (!activeProjectPath) return
    const cp = await api.captureCheckpoint(activeSessionId ?? 'manual', activeProjectPath, 'Manual snapshot')
    setCpMsg(`Saved ${cp.id} (${cp.fileCount} files)`)
    await refreshAll()
  }

  const restoreCp = async (id: string) => {
    const res = await api.restoreCheckpoint(id, false)
    setCpMsg(
      res.ok
        ? `Restored ${res.restoredFiles.length} file(s), removed ${res.removedFiles.length}. Safety: ${res.safetyCheckpointId}`
        : `Restore failed: ${res.error}`
    )
    await refreshAll()
  }

  const addTarget = async () => {
    if (!tgtName.trim() || !tgtHostOrContainer.trim()) return
    await api.saveExecutionTarget(
      tgtKind === 'docker'
        ? {
            name: tgtName.trim(),
            kind: 'docker',
            dockerTarget: tgtHostOrContainer.trim(),
            dockerMode: 'exec',
            workdir: tgtWorkdir.trim() || '/workspace'
          }
        : {
            name: tgtName.trim(),
            kind: 'ssh',
            sshHost: tgtHostOrContainer.trim(),
            sshUser: tgtUser.trim() || 'root',
            sshPort: 22,
            workdir: tgtWorkdir.trim() || '~'
          }
    )
    setTgtName('')
    setTgtHostOrContainer('')
    await refreshAll()
  }

  const probeTarget = async (id: string) => {
    const res = await api.probeExecutionTarget(id, activeProjectPath || undefined)
    setProbeMap((m) => ({ ...m, [id]: res }))
  }

  const toggleCompanion = async () => {
    if (companion?.running) {
      setCompanion(await api.stopWebCompanion())
    } else {
      const port = Number(companionPort) || 4399
      setCompanion(await api.startWebCompanion({ host: companionHost, port, tunnel: true }))
    }
  }

  const syncRulesNow = async (sourceRel: string) => {
    if (!activeProjectPath) return
    const res = await api.syncProjectRules(activeProjectPath, sourceRel)
    setRulesMsg(`Synced ${sourceRel} -> ${res.synced.length} file(s) (${res.synced.join(', ') || 'already up to date'})`)
    await refreshAll()
  }

  const inputStyle = {
    padding: '4px 6px',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg-elev)',
    color: 'inherit'
  }

  return (
    <>
      <LiveQuotaStrip compact />

      <SetGroup label="Filesystem Checkpoints & Rewind (#2)">
        <SettingRow
          label="Shadow Git Snapshots"
          consq={cpMsg ?? (activeProjectPath ? `Workspace: ${activeProjectPath}` : 'Add a project to capture snapshots.')}
          teach="Stores snapshots in an isolated shadow git dir under userData — never touches your real .git history."
        >
          <Button small variant="primary" disabled={!activeProjectPath} onClick={() => void captureNow()}>
            Capture snapshot
          </Button>
        </SettingRow>
        {checkpoints.slice(0, 6).map((cp) => (
          <SettingRow
            key={cp.id}
            label={`${cp.label} (${cp.id})`}
            consq={`${cp.fileCount} files · ${new Date(cp.createdAt).toLocaleTimeString()}`}
          >
            <Button small onClick={() => void restoreCp(cp.id)}>
              Restore files
            </Button>
          </SettingRow>
        ))}
      </SetGroup>

      <SetGroup label="Remote SSH & Docker Execution (#3)">
        <SettingRow label="Add Docker / SSH target" consq="Probe or run commands inside a container or remote Linux host.">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Select
              className="cascade-pick"
              ariaLabel="Execution target kind"
              value={tgtKind}
              options={TARGET_KIND_OPTIONS}
              onChange={(v) => setTgtKind(v as 'docker' | 'ssh')}
            />
            <input placeholder="name" value={tgtName} onChange={(e) => setTgtName(e.target.value)} style={{ ...inputStyle, width: 90 }} />
            <input
              placeholder={tgtKind === 'docker' ? 'container name' : 'host / IP'}
              value={tgtHostOrContainer}
              onChange={(e) => setTgtHostOrContainer(e.target.value)}
              style={{ ...inputStyle, width: 120 }}
            />
            {tgtKind === 'ssh' && (
              <input placeholder="user" value={tgtUser} onChange={(e) => setTgtUser(e.target.value)} style={{ ...inputStyle, width: 70 }} />
            )}
            <input placeholder="workdir" value={tgtWorkdir} onChange={(e) => setTgtWorkdir(e.target.value)} style={{ ...inputStyle, width: 95 }} />
            <Button small variant="primary" onClick={() => void addTarget()}>
              Add
            </Button>
          </div>
        </SettingRow>
        {targets.map((t) => {
          const probe = probeMap[t.id]
          return (
            <SettingRow
              key={t.id}
              label={`${t.name} (${t.kind})`}
              consq={
                probe
                  ? probe.ok
                    ? `OK (${probe.latencyMs}ms): ${probe.summary}`
                    : `Failed: ${probe.error ?? probe.summary}`
                  : t.kind === 'docker'
                    ? `docker exec ${t.dockerTarget} (${t.workdir ?? '/workspace'})`
                    : `ssh ${t.sshUser ?? 'root'}@${t.sshHost} (${t.workdir ?? '~'})`
              }
            >
              <div style={{ display: 'flex', gap: 6 }}>
                <Button small onClick={() => void probeTarget(t.id)}>
                  Probe
                </Button>
                <Button small onClick={() => void api.deleteExecutionTarget(t.id).then(refreshAll)}>
                  Remove
                </Button>
              </div>
            </SettingRow>
          )
        })}
      </SetGroup>

      <SetGroup label="Smart Live Previews & Visual Picker (#5)">
        <SettingRow
          label="Auto-detected dev servers"
          consq={previews.length ? `${previews.length} active localhost preview(s) detected.` : 'Run a dev server in Terminal to auto-detect localhost:PORT.'}
        >
          <Button small onClick={() => void refreshAll()}>
            Refresh
          </Button>
        </SettingRow>
        {previews.map((p) => (
          <SettingRow key={p.url} label={p.url} consq={`Port ${p.port} · from ${p.source}`}>
            <a href={p.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, textDecoration: 'underline' }}>
              Open
            </a>
          </SettingRow>
        ))}
      </SetGroup>

      <SetGroup label="Mobile / Web Companion Remote Control (#6)">
        <SettingRow
          label="Companion HTTP + SSE Server"
          consq={
            companion?.running
              ? `Running on ${companion.host}:${companion.port} — ready for LAN or Cloudflare Tunnel.`
              : 'Approve permissions & reply to sessions from your phone.'
          }
        >
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Select
              className="cascade-pick"
              ariaLabel="Companion bind address"
              value={companionHost}
              options={COMPANION_BIND_OPTIONS}
              onChange={(v) => setCompanionHost(v)}
            />
            <input value={companionPort} onChange={(e) => setCompanionPort(e.target.value)} style={{ ...inputStyle, width: 65 }} />
            <Button small variant={companion?.running ? 'secondary' : 'primary'} onClick={() => void toggleCompanion()}>
              {companion?.running ? 'Stop' : 'Start'}
            </Button>
          </div>
        </SettingRow>
        {companion?.running && (
          <SettingRow
            label={companion.publicUrl ? 'Public HTTPS Remote (Cloudflare Tunnel)' : 'Authenticated Companion URL'}
            consq={companion.publicUrl ?? companion.lanUrls[0] ?? companion.localUrl}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ background: '#fff', padding: 6, borderRadius: 8, width: 72, height: 72 }}>
                <QrMark text={companion.publicUrl ?? companion.lanUrls[0] ?? companion.localUrl} />
              </div>
              <Button
                small
                onClick={() => {
                  const u = companion.publicUrl ?? companion.lanUrls[0] ?? companion.localUrl
                  void navigator.clipboard?.writeText(u).then(() => {
                    setCopiedUrl(true)
                    setTimeout(() => setCopiedUrl(false), 1800)
                  })
                }}
              >
                {copiedUrl ? 'Copied' : 'Copy URL'}
              </Button>
            </div>
          </SettingRow>
        )}
      </SetGroup>

      <SetGroup label="Cross-Engine Rules Sync & Cost Dashboard (#7)">
        <SettingRow
          label="Rules Sync Matrix"
          consq={
            rulesMsg ??
            (rules
              ? `${rules.files.filter((f) => f.exists).length}/${rules.files.length} engine rule files present · ${rules.inSync ? 'All in sync' : 'Drift detected'}`
              : 'Add a project to inspect engine rules.')
          }
        >
          <Button
            small
            variant="primary"
            disabled={!rules?.recommendedSource}
            onClick={() => rules?.recommendedSource && void syncRulesNow(rules.recommendedSource)}
          >
            {rules?.recommendedSource ? `Sync from ${rules.recommendedSource}` : 'No rules file'}
          </Button>
        </SettingRow>
        {rules && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '4px 0 10px' }}>
            {rules.files.map((f) => {
              const color = f.exists ? (rules.inSync ? '#22c55e' : '#f59e0b') : '#64748b'
              return (
                <span
                  key={f.relPath}
                  style={{
                    fontSize: 11,
                    padding: '3px 9px',
                    borderRadius: 999,
                    border: `1px solid ${color}66`,
                    background: `${color}16`,
                    color
                  }}
                >
                  {f.engine}: {f.relPath} {f.exists ? `(${f.bytes}B)` : '(missing)'}
                </span>
              )
            })}
          </div>
        )}
        <SettingRow
          label="Multi-Engine Token, Cost & Verify Rate"
          consq={
            costDash
              ? `${costDash.totalSessions} sessions · ${costDash.totalTokens.toLocaleString()} est. tokens · ~$${costDash.totalEstimatedCostUsd.toFixed(4)} est.`
              : 'Loading dashboard…'
          }
        >
          <Button small onClick={() => void refreshAll()}>
            Refresh
          </Button>
        </SettingRow>
        {costDash && costDash.engines.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, padding: '6px 0 10px' }}>
            {costDash.engines.map((row) => {
              const sharePct = costDash.totalTokens > 0 ? Math.round((row.estimatedTokens / costDash.totalTokens) * 100) : 0
              return (
                <div
                  key={row.engine}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border, rgba(255,255,255,0.08))',
                    background: 'rgba(0,0,0,0.16)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                    <span>{row.engine}</span>
                    <span>{row.selfHosted ? '$0' : `~$${row.estimatedCostUsd.toFixed(3)}`}</span>
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.72, margin: '3px 0 6px' }}>
                    {row.sessions} sessions · {row.estimatedTokens.toLocaleString()} tok
                    {row.verifyPassRate !== null ? ` · ${row.verifyPassRate}% pass` : ''}
                  </div>
                  <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${sharePct}%`, background: '#38bdf8', borderRadius: 999 }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </SetGroup>
    </>
  )
}
