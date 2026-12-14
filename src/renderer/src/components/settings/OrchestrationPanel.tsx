// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { CascadeNote, SetGroup, SettingRow } from './controls'
import { Button, Select } from '../controls'
import { WorkspacePowerupsSection } from './WorkspacePowerupsSection'

const RETRY_OPTIONS = [
  { value: '0', label: '0 (report only)' },
  { value: '1', label: '1 retry' },
  { value: '2', label: '2 retries' },
  { value: '3', label: '3 retries' }
]

const HIBERNATE_OPTIONS = [
  { value: '0', label: 'Off' },
  { value: '5', label: '5 minutes' },
  { value: '15', label: '15 minutes' },
  { value: '30', label: '30 minutes' },
  { value: '60', label: '60 minutes' }
]

export function OrchestrationPanel({ active }: { active: boolean }) {
  const verificationGateEnabled = useStore((s) => s.verificationGateEnabled)
  const verificationGateMaxRetries = useStore((s) => s.verificationGateMaxRetries)
  const verificationGateCommand = useStore((s) => s.verificationGateCommand)
  const setVerificationGateEnabled = useStore((s) => s.setVerificationGateEnabled)
  const setVerificationGateMaxRetries = useStore((s) => s.setVerificationGateMaxRetries)
  const setVerificationGateCommand = useStore((s) => s.setVerificationGateCommand)

  const worktreeSandboxEnabled = useStore((s) => s.worktreeSandboxEnabled)
  const setWorktreeSandboxEnabled = useStore((s) => s.setWorktreeSandboxEnabled)
  const sandboxAvailability = useStore((s) => s.sandboxAvailability)
  const loadSandboxAvailability = useStore((s) => s.loadSandboxAvailability)

  const sessionHibernateAfterMin = useStore((s) => s.sessionHibernateAfterMin)
  const setSessionHibernateAfterMin = useStore((s) => s.setSessionHibernateAfterMin)
  const hibernatedSessions = useStore((s) => s.hibernatedSessions)
  const hibernateIdleSessions = useStore((s) => s.hibernateIdleSessions)

  const enginePacks = useStore((s) => s.enginePacks)
  const enginePackTemplates = useStore((s) => s.enginePackTemplates)
  const enginePacksDir = useStore((s) => s.enginePacksDir)
  const loadEnginePacks = useStore((s) => s.loadEnginePacks)
  const saveEnginePack = useStore((s) => s.saveEnginePack)
  const deleteEnginePack = useStore((s) => s.deleteEnginePack)

  const telemetry = useStore((s) => s.processTelemetry)
  const loadTelemetry = useStore((s) => s.loadProcessTelemetry)
  const killSessionProcessTree = useStore((s) => s.killSessionProcessTree)

  const [cmdDraft, setCmdDraft] = useState(verificationGateCommand)
  const [packId, setPackId] = useState('')
  const [packName, setPackName] = useState('')
  const [packBin, setPackBin] = useState('')
  const [packArgs, setPackArgs] = useState('acp')
  const [hibernateMsg, setHibernateMsg] = useState<string | null>(null)

  useEffect(() => {
    setCmdDraft(verificationGateCommand)
  }, [verificationGateCommand])

  useEffect(() => {
    if (!active) return
    void loadEnginePacks()
    void loadSandboxAvailability()
    void loadTelemetry()
  }, [active, loadEnginePacks, loadSandboxAvailability, loadTelemetry])

  const addCustomPack = async () => {
    if (!packId.trim() || !packName.trim() || !packBin.trim()) return
    await saveEnginePack({
      id: packId.trim().toLowerCase(),
      name: packName.trim(),
      binary: packBin.trim(),
      acpArgs: packArgs.trim().split(/\s+/).filter(Boolean),
      enabled: true
    })
    setPackId('')
    setPackName('')
    setPackBin('')
    setPackArgs('acp')
  }

  return (
    <>
      <SetGroup label="Verification Gate">
        <SettingRow
          label="Auto-verify after coding turns"
          consq="Runs project typecheck/test automatically when files change and feeds failures back to the agent."
          teach="Auto-detects package.json (typecheck/test), Cargo.toml, go.mod, or pytest unless a custom command is set."
        >
          <Button
            small
            variant={verificationGateEnabled ? 'primary' : 'secondary'}
            onClick={() => setVerificationGateEnabled(!verificationGateEnabled)}
          >
            {verificationGateEnabled ? 'Enabled' : 'Off'}
          </Button>
        </SettingRow>
        <SettingRow label="Max auto-fix retries" consq="How many failure rounds to send back before flagging in Action Inbox.">
          <Select
            className="cascade-pick"
            ariaLabel="Verification Gate max retries"
            value={String(verificationGateMaxRetries)}
            options={RETRY_OPTIONS}
            onChange={(v) => setVerificationGateMaxRetries(Number(v))}
          />
        </SettingRow>
        <SettingRow label="Custom verification command" consq="Leave blank to auto-detect per repository.">
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={cmdDraft}
              placeholder="e.g. npm run typecheck && npm test"
              onChange={(e) => setCmdDraft(e.target.value)}
              onBlur={() => setVerificationGateCommand(cmdDraft)}
              style={{ width: 220, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-elev)', color: 'inherit' }}
            />
            <Button small onClick={() => setVerificationGateCommand(cmdDraft)}>
              Save
            </Button>
          </div>
        </SettingRow>
      </SetGroup>

      <SetGroup label="OS-Level Worktree Sandbox & Memory Hygiene">
        <SettingRow
          label="OS Worktree Write Sandbox"
          consq={
            sandboxAvailability?.supported
              ? `Available via ${sandboxAvailability.backend} (${sandboxAvailability.binaryPath}). Restricts writes to the active worktree + engine dirs.`
              : sandboxAvailability?.reason ?? 'Checking platform sandbox backend…'
          }
          teach="Wraps ACP worker processes in macOS Seatbelt (sandbox-exec) or Linux bubblewrap (bwrap) so parallel auto/bypass runs cannot write outside their worktree."
        >
          <Button
            small
            disabled={!sandboxAvailability?.supported}
            variant={worktreeSandboxEnabled ? 'primary' : 'secondary'}
            onClick={() => setWorktreeSandboxEnabled(!worktreeSandboxEnabled)}
          >
            {worktreeSandboxEnabled ? 'Enabled' : 'Off'}
          </Button>
        </SettingRow>
        <SettingRow
          label="Session UI Hibernation"
          consq={`${Object.keys(hibernatedSessions).length} background thread(s) currently hibernated${hibernateMsg ? ` · ${hibernateMsg}` : ''}`}
          teach="Automatically unloads heavy off-screen thread caches for idle background sessions while keeping CLI processes and history intact."
        >
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Select
              className="cascade-pick"
              ariaLabel="Session UI hibernation timeout"
              value={String(sessionHibernateAfterMin)}
              options={HIBERNATE_OPTIONS}
              onChange={(v) => setSessionHibernateAfterMin(Number(v))}
            />
            <Button
              small
              onClick={() => {
                const n = hibernateIdleSessions(0.0001)
                setHibernateMsg(`hibernated ${n}`)
              }}
            >
              Hibernate now
            </Button>
          </div>
        </SettingRow>
      </SetGroup>

      <SetGroup label="Declarative ACP Engine Packs">
        <SettingRow
          label="Installed Engine Packs"
          consq={enginePacksDir ? `Directory: ${enginePacksDir}` : 'Drop *.json packs in ~/.shanflow/engines/'}
          teach="Declarative JSON packs let you register any ACP-compatible CLI agent without modifying Vexis’s core."
        >
          <Button small onClick={() => void loadEnginePacks()}>
            Reload packs
          </Button>
        </SettingRow>
        {enginePacks.map((p) => (
          <SettingRow
            key={p.id}
            label={`${p.name} (${p.id})`}
            consq={p.valid ? `${p.binary} ${p.acpArgs.join(' ')} · ${p.origin}` : `Invalid: ${p.error}`}
          >
            <Button small onClick={() => void deleteEnginePack(p.id)}>
              Remove
            </Button>
          </SettingRow>
        ))}
        <SettingRow label="Quick-install built-in ACP templates" consq="Install Muse Code, OpenCode, or Gemini CLI pack definitions.">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {enginePackTemplates.map((tpl) => (
              <Button
                key={tpl.id}
                small
                onClick={() =>
                  void saveEnginePack({
                    id: tpl.id,
                    name: tpl.name.replace(' (Template)', ''),
                    binary: tpl.binary,
                    acpArgs: tpl.acpArgs,
                    envVar: tpl.envVar,
                    installCmd: tpl.installCmd,
                    description: tpl.description,
                    enabled: true,
                    defaultModels: tpl.defaultModels
                  })
                }
              >
                + {tpl.id}
              </Button>
            ))}
          </div>
        </SettingRow>
        <SettingRow label="Add custom ACP pack" consq="Register any local ACP CLI binary.">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="id (e.g. goose)"
              value={packId}
              onChange={(e) => setPackId(e.target.value)}
              style={{ width: 95, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-elev)', color: 'inherit' }}
            />
            <input
              type="text"
              placeholder="Name"
              value={packName}
              onChange={(e) => setPackName(e.target.value)}
              style={{ width: 105, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-elev)', color: 'inherit' }}
            />
            <input
              type="text"
              placeholder="binary"
              value={packBin}
              onChange={(e) => setPackBin(e.target.value)}
              style={{ width: 85, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-elev)', color: 'inherit' }}
            />
            <input
              type="text"
              placeholder="acp args"
              value={packArgs}
              onChange={(e) => setPackArgs(e.target.value)}
              style={{ width: 70, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-elev)', color: 'inherit' }}
            />
            <Button small variant="primary" onClick={() => void addCustomPack()}>
              Add
            </Button>
          </div>
        </SettingRow>
      </SetGroup>

      <SetGroup label="Live Process Telemetry">
        <SettingRow
          label="Main process & agent trees"
          consq={
            telemetry
              ? `Main RSS: ${telemetry.appRssMb} MB · Tracked child processes: ${telemetry.totalChildren}`
              : 'Loading process telemetry…'
          }
        >
          <Button small onClick={() => void loadTelemetry()}>
            Refresh
          </Button>
        </SettingRow>
        {telemetry?.sessions.map((s) => (
          <SettingRow
            key={s.sessionId}
            label={`${s.engine} · PID ${s.pid}`}
            consq={`${s.processCount} proc(s) · ${s.rssMb} MB RSS · ${s.cpuPercent}% CPU`}
          >
            <Button small onClick={() => void killSessionProcessTree(s.sessionId)}>
              Kill tree
            </Button>
          </SettingRow>
        ))}
      </SetGroup>

      <WorkspacePowerupsSection active={active} />

      <CascadeNote>SQLite WAL + FTS5 persistence is active automatically on supported Electron Node runtimes.</CascadeNote>
    </>
  )
}
