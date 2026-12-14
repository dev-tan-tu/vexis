// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { useT } from '../../i18n'
import type { SettingsTab } from '../../store/types'
import { ENGINE_MARK } from '../icons/engine'
import { TAB_TITLE } from './options'
import { useEngineStatus } from './EngineStatus'
import { TEST_IDS } from '../../testids'

const ENGINE_TAB: Partial<Record<SettingsTab, AgentEngine>> = { claude: 'claude', codex: 'codex', antigravity: 'antigravity', muse: 'muse' }

function NavWarn({ engine }: { engine: AgentEngine }) {
  const t = useT()
  const { warn } = useEngineStatus(engine)
  const what = t('settings.nav.signedOut', { engine: ENGINE_NAME[engine] })
  return warn ? <span className="nav-warn" role="img" aria-label={what} data-tip={what} /> : null
}

export function SettingsNav({
  tabs,
  activeTab,
  onTab,
  archivedCount
}: {
  tabs: SettingsTab[]
  activeTab: SettingsTab
  onTab: (t: SettingsTab) => void
  archivedCount: number
}) {
  return (
    <>
      {tabs.map((t) => {
        const engine = ENGINE_TAB[t]
        const Mark = engine && ENGINE_MARK[engine]
        return (
          <button
            key={t}
            className={`nav-row${engine ? ' nav-sub' : ''}${activeTab === t ? ' here' : ''}`}
            data-testid={TEST_IDS.settingsNavRow}
            aria-current={activeTab === t ? 'true' : undefined}
            onClick={() => onTab(t)}
          >
            {Mark && <Mark aria-hidden />}
            {TAB_TITLE[t]}
            {engine && <NavWarn engine={engine} />}
            {t === 'archivedproj' && archivedCount > 0 && <span className="nav-count">{archivedCount}</span>}
          </button>
        )
      })}
    </>
  )
}
