// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine, ClaudeAccount, EngineAuth, ExternalEngine } from '@shared/protocol'
import { ENGINE_NAME, isExternalEngine } from '@shared/engines'
import { useStore } from '../../store'
import { missingEngines, tileEngines } from '../../store/engine-ready'
import { AddEngine } from './AddEngine'
import { Check, ENGINE_MARK } from '../icons'
import { newViewEngine } from '../composer/engine-models'
import { signedOutShort, payLong, payShort } from '../engines/pay-line'
import { claudeSignedOut } from '../../store/sign-in-state'
import { claudePlanShort, useClaudeAccount } from '../settings/EngineStatus'
import { trace } from '../lib/trace'
import './engine-tiles.css'
import { useT } from '../../i18n'

const log = trace('app')

const TITLE: Record<AgentEngine, string> = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', muse: 'Muse Code' }

const STEP: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }

type Auths = Partial<Record<ExternalEngine, EngineAuth>>

function PayLine({ engine, auths, claude }: { engine: AgentEngine; auths: Auths; claude: ClaudeAccount | undefined }) {
  const claudeOut = useStore(claudeSignedOut)
  const pay = isExternalEngine(engine) ? payShort(auths[engine]) : claudeOut ? signedOutShort() : claudePlanShort(claude)
  return pay ? <span className="pay">{pay}</span> : null
}

const tileTitle = (engine: AgentEngine, auths: Auths): string => {
  const long = isExternalEngine(engine) ? payLong(auths[engine]) : undefined
  return [TITLE[engine], long].filter(Boolean).join('\n')
}

export function EngineTiles() {
  const shown = useStore(useShallow(tileEngines))
  const missing = useStore(useShallow(missingEngines))
  const engine = useStore(newViewEngine)
  const tr = useT()
  const auths = useStore((s) => s.engineAuth)
  const claude = useStore((s) => s.account.claude)
  useClaudeAccount(true)
  const setNewSessionEngine = useStore((s) => s.setNewSessionEngine)
  const openSignIn = useStore((s) => s.openSignIn)
  const loadEngineAuth = useStore((s) => s.loadEngineAuth)
  const [adding, setAdding] = useState<AgentEngine | null>(null)
  useEffect(() => {
    if (!adding || !shown.includes(adding)) return
    setNewSessionEngine(adding)
    setAdding(null)
  }, [adding, shown, setNewSessionEngine])
  const tiles = useRef<(HTMLButtonElement | null)[]>([])

  const pick = (next: AgentEngine): void => {
    if (next === engine) return
    log('engine', { value: next })
    setNewSessionEngine(next)
    if (isExternalEngine(next)) void loadEngineAuth(undefined, next)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const step = STEP[e.key]
    if (!step) return
    e.preventDefault()
    const at = shown.indexOf(engine)
    const next = (at + step + shown.length) % shown.length
    pick(shown[next]!)
    tiles.current[next]?.focus()
  }
  const onAdd = (next: AgentEngine): void => {
    log('engine-add', { engine: next })
    setAdding(next)
    openSignIn('new-session', { engine: next })
  }

  if (shown.length < 2 && !missing.length) return null
  return (
    <div className="eng-strip">
      <div className="eng-tiles" role="radiogroup" aria-label={tr('chrome.tiles.label')} onKeyDown={onKey}>
        {shown.map((t, i) => {
          const on = t === engine
          const Mark = ENGINE_MARK[t]
          return (
            <button
              key={t}
              ref={(el) => {
                tiles.current[i] = el
              }}
              type="button"
              className="eng"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-tip={tileTitle(t, auths)}
              onClick={() => pick(t)}
            >
              <Check className="ck" aria-hidden="true" />
              <Mark className="em" aria-hidden="true" />
              <span className="en">{ENGINE_NAME[t]}</span>
              <PayLine engine={t} auths={auths} claude={claude} />
            </button>
          )
        })}
      </div>
      {missing.length > 0 && <AddEngine missing={missing} onAdd={onAdd} />}
    </div>
  )
}
