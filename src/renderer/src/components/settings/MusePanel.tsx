// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { ModelId, ThinkingMode } from '@shared/protocol'
import { MUSE_DEFAULT_MODEL, MUSE_DEFAULT_THINKING, MUSE_INSTALL_CMD } from '@shared/muse'
import { capsOf } from '@shared/engines'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { engineModels } from '../composer/engine-models'
import { listedModel } from '../lib/model-label'
import { useEngineRecheck } from '../newsession/EngineNotice'
import { CascadeNote, SetGroup, SettingRow } from './controls'
import { EFFORT_OPTIONS } from './options'
import { EngineHead } from './EngineStatus'
import { withCurrent } from './engine-controls'
import { EngineCompactGroup } from './EngineCompactRow'
import { Button, Select } from '../controls'

const EFFORTS = EFFORT_OPTIONS.filter((o) => capsOf('muse').efforts.includes(o.value))
const api = window.api
const ONEPLUS_LAN_PROXY = 'http://192.168.10.175:8899'
const PUBLIC_WS_RELAY = 'wss://muse-proxy.khanhhub.cc.cd/ws'

function NewSessionRows() {
  const model = useStore((s) => s.museModel ?? MUSE_DEFAULT_MODEL)
  const setModel = useStore((s) => s.setMuseModel)
  const thinking = useStore((s) => s.museThinking ?? MUSE_DEFAULT_THINKING)
  const setThinking = useStore((s) => s.setMuseThinking)
  const supportedModels = useStore((s) => s.supportedModels)
  const models = engineModels(supportedModels, 'muse').map((m) => ({ value: m.value, label: m.displayName }))
  const value = listedModel(model, supportedModels)
  const t = useT()
  return (
    <SetGroup label={t('settings.newSessions.group')}>
      <SettingRow
        label={t('settings.start.model')}
        teach={t('settings.newSessions.modelTeachOwn', { engine: 'Muse', source: 'Meta' })}
      >
        <Select
          className="cascade-pick"
          value={value}
          ariaLabel={t('settings.newSessions.engineModelAria', { engine: 'Muse' })}
          options={withCurrent(models, value)}
          onChange={(v) => setModel(v as ModelId)}
        />
      </SettingRow>
      <SettingRow label={t('settings.start.effort')} teach={t('settings.muse.effortTeach')}>
        <Select
          className="cascade-pick"
          value={thinking}
          ariaLabel={t('settings.newSessions.engineEffortAria', { engine: 'Muse' })}
          options={EFFORTS}
          onChange={(v) => setThinking(v as ThinkingMode)}
        />
      </SettingRow>
    </SetGroup>
  )
}

export function MusePanel({ active }: { active: boolean }) {
  const auth = useStore((s) => s.engineAuth.muse)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  const checking = useStore((s) => s.engineChecking)
  const checkAgain = useStore((s) => s.checkEngineAgain)
  const museProxyUrl = useStore((s) => s.museProxyUrl)
  const setMuseProxyUrl = useStore((s) => s.setMuseProxyUrl)
  const museProxyToken = useStore((s) => s.museProxyToken)
  const setMuseProxyToken = useStore((s) => s.setMuseProxyToken)
  const museProfile = useStore((s) => s.museProfile)
  const museProfiles = useStore((s) => s.museProfiles)
  const metaProvider = useStore((s) => s.providers.find((p) => p.id === 'meta'))
  const setMuseProfile = useStore((s) => s.setMuseProfile)
  const addMuseProfile = useStore((s) => s.addMuseProfile)
  const removeMuseProfile = useStore((s) => s.removeMuseProfile)
  const [proxyDraft, setProxyDraft] = useState(museProxyUrl)
  const [tokenDraft, setTokenDraft] = useState(museProxyToken)
  const [newProfileName, setNewProfileName] = useState('')
  const [copiedCmd, setCopiedCmd] = useState(false)
  const t = useT()

  useEffect(() => {
    setProxyDraft(museProxyUrl)
  }, [museProxyUrl])

  useEffect(() => {
    setTokenDraft(museProxyToken)
  }, [museProxyToken])

  useEffect(() => {
    if (active) void loadEngineAuth(undefined, 'muse')
  }, [loadEngineAuth, active])
  useEngineRecheck(false, active)

  const binaryPath = auth?.binary?.path
  const installCmd = window.api.platform === 'win32' ? MUSE_INSTALL_CMD.windows : MUSE_INSTALL_CMD.posix

  const chooseBinary = async () => {
    await api.chooseEngineBinary('muse')
    await loadEngineAuth('restart', 'muse')
  }

  const clearBinary = async () => {
    await api.clearEngineBinary('muse')
    await loadEngineAuth('restart', 'muse')
  }

  const saveProxy = async (url: string, token = tokenDraft) => {
    setProxyDraft(url)
    setMuseProxyUrl(url)
    setMuseProxyToken(token)
    await loadEngineAuth('restart', 'muse')
  }

  const switchProfile = async (profile: string) => {
    setMuseProfile(profile)
    await loadEngineAuth('restart', 'muse')
  }

  const handleAddProfile = async () => {
    const clean = newProfileName.trim()
    if (!clean) return
    addMuseProfile(clean)
    setNewProfileName('')
    await loadEngineAuth('restart', 'muse')
  }

  const loginCmd = [
    museProxyUrl ? `HTTPS_PROXY=${museProxyUrl} HTTP_PROXY=${museProxyUrl}` : '',
    museProfile && museProfile !== 'default'
      ? `MUSE_HOME="$HOME/Library/Application Support/ShanFlow-Dev/muse/profiles/${museProfile}" XDG_CONFIG_HOME="$HOME/Library/Application Support/ShanFlow-Dev/muse/profiles/${museProfile}"`
      : '',
    `${binaryPath ?? 'muse'} login`
  ]
    .filter(Boolean)
    .join(' ')

  const copyLoginCmd = async () => {
    await navigator.clipboard.writeText(loginCmd)
    setCopiedCmd(true)
    setTimeout(() => setCopiedCmd(false), 1800)
  }

  const profileOptions = [
    { value: 'default', label: 'default (~/.config/muse)' },
    ...museProfiles.map((p) => ({ value: p, label: p }))
  ]

  return (
    <>
      <EngineHead engine="muse" />
      <SetGroup label="Muse Code CLI (ACP)">
        <SettingRow
          label="CLI Binary"
          consq={binaryPath ? `${binaryPath}${auth?.binary?.version ? ` · ${auth.binary.version}` : ''}` : `Not found — install via: ${installCmd}`}
          teach="Meta’s Muse Code CLI (`muse`), connected natively over Agent Client Protocol (`muse acp`)."
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <Button small onClick={() => void chooseBinary()}>
              Choose…
            </Button>
            {auth?.binary?.source === 'setting' && (
              <Button small onClick={() => void clearBinary()}>
                Automatic
              </Button>
            )}
            <Button small disabled={checking} onClick={() => void checkAgain('restart', 'muse')}>
              {checking ? 'Checking…' : 'Check again'}
            </Button>
          </div>
        </SettingRow>
        <SettingRow
          label="VPN / Relay Proxy"
          consq={
            museProxyUrl
              ? museProxyUrl.startsWith('ws')
                ? `Public WebSocket relay via ${museProxyUrl} (works anywhere, no LAN/VPN)`
                : `Routing Muse traffic via ${museProxyUrl}`
              : 'Direct connection (no proxy)'
          }
          teach="Supports both public WebSocket relays (`wss://...` via Cloudflare Tunnel — works anywhere) and HTTP proxies (`http://...`)."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <input
                type="text"
                value={proxyDraft}
                placeholder="wss://muse-proxy.khanhhub.cc.cd/ws"
                onChange={(e) => setProxyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveProxy(proxyDraft)
                }}
                style={{
                  width: 240,
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-input, transparent)',
                  color: 'inherit',
                  fontSize: 12
                }}
              />
              <Button small onClick={() => void saveProxy(proxyDraft)}>
                Save
              </Button>
              {museProxyUrl !== PUBLIC_WS_RELAY && (
                <Button small onClick={() => void saveProxy(PUBLIC_WS_RELAY)}>
                  Public Relay
                </Button>
              )}
              {museProxyUrl !== ONEPLUS_LAN_PROXY && (
                <Button small onClick={() => void saveProxy(ONEPLUS_LAN_PROXY)}>
                  LAN Proxy
                </Button>
              )}
              {museProxyUrl && (
                <Button small onClick={() => void saveProxy('', '')}>
                  Clear
                </Button>
              )}
            </div>
            {(proxyDraft.startsWith('ws') || museProxyUrl.startsWith('ws') || tokenDraft) && (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="password"
                  value={tokenDraft}
                  placeholder="Relay token (Bearer)"
                  onChange={(e) => setTokenDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveProxy(proxyDraft, tokenDraft)
                  }}
                  style={{
                    width: 240,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-input, transparent)',
                    color: 'inherit',
                    fontSize: 12
                  }}
                />
                <Button small onClick={() => void saveProxy(proxyDraft, tokenDraft)}>
                  Save token
                </Button>
              </div>
            )}
          </div>
        </SettingRow>
        <SettingRow
          label="Account Profile"
          consq={`Active profile: ${museProfile || 'default'} (${profileOptions.length} total)`}
          teach="Each profile isolates Muse credentials so you can switch between multiple Meta Muse accounts in 1 click when hitting rate limits."
        >
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Select
              className="cascade-pick"
              value={museProfile || 'default'}
              ariaLabel="Muse account profile"
              options={profileOptions}
              onChange={(v) => void switchProfile(v)}
            />
            <input
              type="text"
              value={newProfileName}
              placeholder="acc2"
              onChange={(e) => setNewProfileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddProfile()
              }}
              style={{
                width: 84,
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-input, transparent)',
                color: 'inherit',
                fontSize: 12
              }}
            />
            <Button small onClick={() => void handleAddProfile()}>
              + Add
            </Button>
            {museProfile && museProfile !== 'default' && (
              <Button small onClick={() => removeMuseProfile(museProfile)}>
                Remove
              </Button>
            )}
          </div>
        </SettingRow>
        <SettingRow
          label="Authentication"
          consq={
            metaProvider?.enabled && metaProvider?.hasKey
              ? `Using Muse2API backend (${metaProvider.baseUrl}) — native Muse CLI harness active without Meta developer login${auth?.state === 'ready' ? ` · ${auth.modelCount} models ready` : ''}`
              : auth?.state === 'ready'
                ? `Signed in (${auth.modelCount} models discovered via ACP)`
                : auth?.detail || 'Enable Meta Model API (Muse2API) in Settings → Claude, or run `muse login` in Terminal.'
          }
          teach="When Meta Model API (Muse2API) is enabled with a key, Vexis automatically bridges the native `muse acp` harness to your self-hosted Muse2API server."
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <Button small onClick={() => void copyLoginCmd()}>
              {copiedCmd ? 'Copied!' : 'Copy login cmd'}
            </Button>
            <Button small onClick={() => void navigator.clipboard.writeText(installCmd)}>
              Copy install cmd
            </Button>
          </div>
        </SettingRow>
      </SetGroup>
      <NewSessionRows />
      <EngineCompactGroup engine="muse" />
      <CascadeNote>{t('settings.muse.notEndorsed')}</CascadeNote>
    </>
  )
}
