// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { ProviderStatus } from '@shared/protocol'
import { PROVIDERS } from '@shared/providers'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { trace } from '../lib/trace'
import { InfoDot, ResetLink } from './controls'
import { Button, Switch } from '../controls'
import { isComposing } from '../lib/keyboard'
import { FactDot } from '../lib/FactDot'
import { textRecord } from '../../i18n/lazy'

const log = trace('settings')

const TIER_HINT: Record<ProviderStatus['tier'], string> = textRecord({
  passthrough: 'settings.providers.tier.passthrough',
  translate: 'settings.providers.tier.translate',
  router: 'settings.providers.tier.router'
})

export function ClaudeProviders() {
  const providers = useStore((s) => s.providers)
  const keyStoreAvailable = providers.every((p) => p.keyStoreAvailable)
  const t = useT()

  return (
    <>
      {!keyStoreAvailable && (
        <div className="set-row">
          <div className="info">
            <span className="lbl-row">
              <b>{t('settings.providers.noKeys')}</b>
            </span>
            <span className="consq">{t('settings.providers.noKeysWhy')}</span>
          </div>
          <div className="ctl" />
        </div>
      )}

      {providers.map((p) => (
        <ProviderRow key={p.id} p={p} disabled={!keyStoreAvailable} />
      ))}
    </>
  )
}

function ProviderRow({ p, disabled }: { p: ProviderStatus; disabled: boolean }) {
  const setProviderKey = useStore((s) => s.setProviderKey)
  const clearProviderKey = useStore((s) => s.clearProviderKey)
  const saveProviderSettings = useStore((s) => s.saveProviderSettings)
  const [keyDraft, setKeyDraft] = useState('')
  const t = useT()

  const saveKey = async () => {
    const key = keyDraft.trim()
    if (!key) return
    log('write', { scope: 'app', key: `providers.${p.id}.key` })
    await setProviderKey(p.id, key)
    setKeyDraft('')
  }

  const save = <K extends string, V>(key: K, value: V, patch: object): void => {
    log('write', { scope: 'app', key: `providers.${p.id}.${key}`, value })
    void saveProviderSettings(p.id, patch)
  }

  return (
    <>
      <div className="set-row" data-teach={p.note}>
        <div className="info">
          <span className="lbl-row">
            <b>{p.label}</b>
            <InfoDot teach={t('settings.providers.teach', { tier: TIER_HINT[p.tier], note: p.note })} />
          </span>
        </div>
        <div className={`ctl${p.hasKey ? ' overridden' : ''}`}>
          {p.hasKey && (
            <span className="prov-state num">
              {t('settings.providers.key')}
              <FactDot />
              {t('settings.browser.sites.saved')}
            </span>
          )}
          {p.hasKey && p.enabled && (
            <ResetLink
              label={t('settings.providers.removeKey')}
              onClick={() => {
                log('write', { scope: 'app', key: `providers.${p.id}.key`, value: 'cleared' })
                void clearProviderKey(p.id)
              }}
            />
          )}
          <Switch
            ariaLabel={t('settings.providers.enable', { name: p.label })}
            on={p.enabled}
            onChange={(on) => !disabled && save('enabled', on, { enabled: on })}
          />
        </div>
      </div>

      {p.enabled && (
        <div className="prov-config">
          <input
            className="field set-input"
            type="password"
            placeholder={p.hasKey ? t('settings.providers.keySaved') : t('settings.providers.pasteKey')}
            value={keyDraft}
            disabled={disabled}
            onChange={(e) => setKeyDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isComposing(e)) void saveKey()
            }}
            aria-label={t('settings.providers.keyAria', { name: p.label })}
          />
          <Button disabled={disabled || !keyDraft.trim()} onClick={() => void saveKey()}>
            {t('settings.providers.saveKey')}
          </Button>
          <input
            key={p.baseUrl}
            className={`field set-input${p.insecureHost ? ' invalid' : ''}`}
            type="text"
            placeholder={t('settings.providers.host', { url: PROVIDERS[p.id].baseUrl })}
            defaultValue={p.baseUrl}
            aria-label={t('settings.providers.hostAria', { name: p.label })}
            onBlur={(e) => {
              const baseUrl = e.target.value.trim()
              if (baseUrl !== p.baseUrl) save('baseUrl', baseUrl, { baseUrl })
            }}
          />
          {p.id === 'meta' && p.baseUrl !== 'https://muse.khanhhub.cc.cd/v1' && (
            <Button
              small
              onClick={() => save('baseUrl', 'https://muse.khanhhub.cc.cd/v1', { baseUrl: 'https://muse.khanhhub.cc.cd/v1' })}
            >
              Use Muse2API Public (muse.khanhhub.cc.cd)
            </Button>
          )}
          <input
            className="field set-input"
            type="text"
            placeholder={t('settings.providers.models')}
            defaultValue={p.models.join(', ')}
            aria-label={t('settings.providers.modelsAria', { name: p.label })}
            onBlur={(e) => {
              const models = e.target.value.split(',').map((m) => m.trim()).filter(Boolean)
              if (models.join(',') !== p.models.join(',')) save('models', models, { models })
            }}
          />
          {p.insecureHost && (
            <div className="prov-insecure">
              <Switch
                ariaLabel={t('settings.providers.insecureAria', {
                  name: p.label
                })}
                risk
                on={p.allowInsecureHost}
                onChange={(on) => save('allowInsecureHost', on, { allowInsecureHost: on })}
              />
              <span className="consq" role="alert">
                {t('settings.providers.insecure')}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  )
}
