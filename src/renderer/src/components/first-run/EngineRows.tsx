// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, EngineAuth } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import { claudeNeedsSetUp, claudeSignedOut } from '../../store/sign-in-state'
import { ENGINE_MARK } from '../icons'
import { ENGINE_NEEDS, STATUS_WORD, canDownload } from '../engines/engine-copy'
import { codexStateWord } from '../settings/EngineStatus'
import { engineStateWord } from '../engines/engine-words'
import { getT, useT } from '../../i18n'
import { Button } from '../controls'

interface RowState {
  dot?: 'warn'
  word?: string | undefined
  action?: { label: string; run: () => void } | undefined
}

const signedOut = (run: () => void): RowState => ({
  dot: 'warn',
  word: getT()('chrome.engine.status.signedOut'),
  action: { label: getT()('chrome.profile.signIn'), run }
})
const notInstalled = (run: () => void): RowState => ({ word: STATUS_WORD.missing, action: { label: getT()('chrome.firstRun.setUp'), run } })

function EngineRow({ engine, row }: { engine: AgentEngine; row: RowState }) {
  const Mark = ENGINE_MARK[engine]
  return (
    <div className="fr-eng" data-engine={engine}>
      <Mark aria-hidden />
      <span className="fr-n">
        <b>{ENGINE_NAME[engine]}</b>
        <small>{ENGINE_NEEDS[engine]}</small>
      </span>
      <span className="fr-r">
        {row.dot && <span className={`fr-dot ${row.dot}`} />}
        {row.word}
        {row.action && (
          <Button small onClick={row.action.run}>
            {row.action.label}
          </Button>
        )}
      </span>
    </div>
  )
}

function codexRow(auth: EngineAuth | undefined, open: () => void, settings: () => void): RowState {
  if (!auth) return {}
  switch (auth.state) {
    case 'signed-out':
    case 'rejected':
      return signedOut(open)
    case 'missing':
    case 'unsupported':
      return { word: STATUS_WORD[auth.state], action: { label: getT()('chrome.firstRun.setUp'), run: canDownload(auth) ? open : settings } }
    default:
      return { word: codexStateWord(auth.state) }
  }
}

function agyRow(auth: EngineAuth, open: () => void): RowState {
  switch (auth.state) {
    case 'ready':
      return {}
    case 'signed-out':
    case 'rejected':
      return signedOut(open)
    case 'missing':
      return notInstalled(open)
    default:
      return { word: engineStateWord('antigravity', auth.state) }
  }
}

export function EngineRows() {
  const claudeOut = useStore(claudeSignedOut)
  const claudeSetUp = useStore(claudeNeedsSetUp)
  const codex = useStore((s) => s.engineAuth.codex)
  const agy = useStore((s) => s.engineAuth.antigravity)
  const muse = useStore((s) => s.engineAuth.muse)
  const openSignIn = useStore((s) => s.openSignIn)
  const openSettings = useStore((s) => s.openSettings)
  const t = useT()

  return (
    <>
      <div className="fr-engs">
        <EngineRow engine="codex" row={codexRow(codex, () => openSignIn('first-run', { engine: 'codex' }), () => openSettings('codex'))} />
        <EngineRow
          engine="claude"
          row={claudeSetUp ? notInstalled(() => openSignIn('first-run')) : claudeOut ? signedOut(() => openSignIn('first-run')) : {}}
        />
        {agy && <EngineRow engine="antigravity" row={agyRow(agy, () => openSignIn('first-run', { engine: 'antigravity' }))} />}
        {muse && <EngineRow engine="muse" row={agyRow(muse, () => openSettings('muse'))} />}
      </div>
      <div className="fr-either">{t(agy || muse ? 'chrome.firstRun.anyOne' : 'chrome.firstRun.eitherOne')}</div>
    </>
  )
}
