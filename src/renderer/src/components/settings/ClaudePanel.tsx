// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { AUTO_COMPACT_DEFAULT_AT, type ModelId, type Project, type ThinkingMode } from '@shared/protocol'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { claudeNeedsSetUp, claudeSignedOut } from '../../store/sign-in-state'
import { trace } from '../lib/trace'
import { engineModels } from '../composer/engine-models'
import { listedModel } from '../lib/model-label'
import { EFFORT_OPTIONS } from './options'
import { CEILING_STOPS, fmtCeiling } from './ceiling'
import { CascadeSelect, SetGroup, SettingRow } from './controls'
import { Button, Select, Switch } from '../controls'
import { ClaudeProviders } from './ClaudeProviders'
import { ClaudeTools } from './ClaudeTools'
import { EngineHead, useClaudeAccount } from './EngineStatus'
import { OutputStyleRow } from './OutputStyleRow'
import { FactDot } from '../lib/FactDot'
import { Row } from './CodexRows'

const log = trace('settings')

function write<T>(key: string, value: T, apply: (v: T) => void): void {
  log('write', { scope: 'app', key, value })
  apply(value)
}

function AccountRows() {
  const claude = useStore((s) => s.account.claude)
  const signedOut = useStore(claudeSignedOut)
  const setUp = useStore(claudeNeedsSetUp)
  const openSignIn = useStore((s) => s.openSignIn)
  const t = useT()
  return (
    <>
      {signedOut ? (
        <SettingRow label={t('settings.account.label')} teach={t('settings.claude.account.signInTeach')}>
          <Button small onClick={() => openSignIn('settings')}>
            {setUp ? t('settings.account.setUp') : t('settings.account.signIn')}
          </Button>
        </SettingRow>
      ) : (
        <Row
          label={t('settings.account.label')}
          teach={t('settings.claude.account.teach')}
          ctl={
            <>
              <span className="prov-state">{claude?.email ?? '—'}</span>
              <Button small onClick={() => openSignIn('settings', { engine: 'claude', signOut: true })}>
                {t('settings.account.signOut')}
              </Button>
            </>
          }
        />
      )}
      <SettingRow label={t('settings.version.label')} teach={t('settings.claude.version.teach')}>
        <span className="prov-state">
          {t('settings.claude.version.bundled')}
          {claude?.version && (
            <>
              <FactDot />
              {claude.version}
            </>
          )}
        </span>
      </SettingRow>
    </>
  )
}

function NewSessionRows() {
  const model = useStore((s) => s.model)
  const setModel = useStore((s) => s.setModel)
  const thinking = useStore((s) => s.thinking)
  const setThinking = useStore((s) => s.setThinking)
  const supportedModels = useStore((s) => s.supportedModels)
  const t = useT()
  return (
    <SetGroup label={t('settings.newSessions.group')}>
      <SettingRow label={t('settings.start.model')} teach={t('settings.newSessions.modelTeach', { engine: 'Claude' })}>
        <Select
          className="cascade-pick"
          value={listedModel(model, supportedModels)}
          ariaLabel={t('settings.newSessions.modelAria')}
          options={engineModels(supportedModels, 'claude').map((m) => ({ value: m.value, label: m.displayName }))}
          onChange={(v) => write('model', v as ModelId, setModel)}
        />
      </SettingRow>
      <SettingRow label={t('settings.start.effort')} teach={t('settings.claude.effortTeach')}>
        <Select
          className="cascade-pick"
          value={thinking}
          ariaLabel={t('settings.newSessions.effortAria')}
          options={EFFORT_OPTIONS}
          onChange={(v) => write('thinking', v as ThinkingMode, setThinking)}
        />
      </SettingRow>
      <OutputStyleRow />
    </SetGroup>
  )
}

function CompactionRows() {
  const autoCompactCeiling = useStore((s) => s.autoCompactCeiling)
  const setAutoCompactCeiling = useStore((s) => s.setAutoCompactCeiling)
  const autoCompactIdle = useStore((s) => s.autoCompactIdle)
  const setAutoCompactIdle = useStore((s) => s.setAutoCompactIdle)
  const t = useT()
  return (
    <SetGroup label={t('settings.compact.group')}>
      <SettingRow label={t('settings.compact.label')} teach={t('settings.start.compactTeach')}>
        <CascadeSelect
          ariaLabel={t('settings.compact.label')}
          value={autoCompactCeiling ? String(autoCompactCeiling) : ''}
          inheritLabel={t('settings.defaultOf', { value: `~${fmtCeiling(AUTO_COMPACT_DEFAULT_AT)}` })}
          options={CEILING_STOPS.map((n) => ({ value: String(n), label: fmtCeiling(n) }))}
          onChange={(v) => write('autoCompactCeiling', v ? Number(v) : 0, setAutoCompactCeiling)}
        />
      </SettingRow>
      <SettingRow
        label={t('settings.start.idle')}
        teach={t('settings.claude.idleTeach')}
        consq={t('settings.claude.idleConsq')}
      >
        <Switch
          ariaLabel={t('settings.start.idle')}
          on={autoCompactIdle}
          onChange={(v) => write('autoCompactIdle', v, setAutoCompactIdle)}
        />
      </SettingRow>
    </SetGroup>
  )
}

export function ClaudePanel({ project, active }: { project?: Project | undefined; active: boolean }) {
  const t = useT()
  useClaudeAccount(active)
  const setSupportedModels = useStore((s) => s.setSupportedModels)
  useEffect(() => {
    if (active)
      window.api
        .recheckClaudeModels()
        .then((m) => m.length > 0 && setSupportedModels(m))
        .catch(() => {})
  }, [active, setSupportedModels])
  return (
    <>
      <EngineHead engine="claude" />
      <AccountRows />
      <NewSessionRows />
      <CompactionRows />
      <SetGroup label="Model Providers (Muse2API / OpenAI / Ollama / Custom)">
        <ClaudeProviders />
      </SetGroup>
      <SetGroup label={t('settings.tab.tools')}>
        <ClaudeTools project={project} />
      </SetGroup>
    </>
  )
}
