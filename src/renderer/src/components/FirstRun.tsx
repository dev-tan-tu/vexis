// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect } from 'react'
import { useStore } from '../store'
import { readyEngines } from '../store/engine-ready'
import { onFolderDrop } from './newsession/folder-drop'
import appLogo from '../assets/app-logo.png'
import { EngineRows } from './first-run/EngineRows'
import { useT } from '../i18n'

export function FirstRun() {
  const refreshAccount = useStore((s) => s.refreshAccount)
  const t = useT()
  const supportedModels = useStore((s) => s.supportedModels)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  const openFirstRunForm = useStore((s) => s.openFirstRunForm)
  const readyKey = useStore((s) => readyEngines(s).join(' '))

  useEffect(() => {
    void refreshAccount()
  }, [refreshAccount, supportedModels])
  useEffect(() => {
    void loadEngineAuth()
  }, [loadEngineAuth])
  useLayoutEffect(() => {
    if (readyKey) openFirstRunForm(readyEngines(useStore.getState()))
  }, [readyKey, openFirstRunForm])

  return (
    <div className="landing" onDrop={onFolderDrop}>
      <div className="landing-in narrow">
        <div className="land-logo">
          <img src={appLogo} alt="Vexis" />
        </div>
        <h1>{t('chrome.firstRun.signInToStart')}</h1>
        <EngineRows />
      </div>
    </div>
  )
}
