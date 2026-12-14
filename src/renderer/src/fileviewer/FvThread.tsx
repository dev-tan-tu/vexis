// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../store'
import type { ThreadItem } from '../store/types'
import { useT } from '../i18n'

const BACKDROP_TURNS = 14

type TextTurn = Extract<ThreadItem, { role: 'user' | 'assistant' }>
const isTextTurn = (it: ThreadItem): it is TextTurn =>
  (it.role === 'user' || it.role === 'assistant') && it.text.trim().length > 0

export function FvThread({ sessionId }: { sessionId: string }): React.JSX.Element {
  const t = useT()
  const items = useStore((s) => s.threads[sessionId]) ?? []
  const turns = items.filter(isTextTurn).slice(-BACKDROP_TURNS)
  return (
    <div className="fv-thread" aria-hidden="true">
      <div className="fvt-scroll">
        <div className="fvt-inner">
          {turns.map((it) => (
            <div key={it.id} className={`fvt-turn ${it.role === 'user' ? 'fvt-user' : 'fvt-asst'}`}>
              <div className="fvt-role">{it.role === 'user' ? t('files.thread.you') : 'Vexis'}</div>
              <div className="fvt-bubble">{it.text}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
