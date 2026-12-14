// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useCallback, useEffect, useState } from 'react'
import type { AgentEngine, InstructionFileKey, MemoryInfo, Project } from '@shared/protocol'
import { trace } from '../lib/trace'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../store'
import { useT, type T } from '../../i18n'
import type { MessageKey } from '@shared/i18n'
import { offeredExternal } from '../composer/engine-models'
import { EngLbl } from './engine-controls'
import { FactDot } from '../lib/FactDot'
import { Button } from '../controls'

const api = window.api
const log = trace('settings')

const fmtBytes = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n} B`)

const fmtEdited = (t: T, ms: number): string => {
  const days = Math.floor((Date.now() - ms) / 86_400_000)
  if (days < 1) return t('settings.instructions.editedToday')
  if (days < 7) return t('settings.instructions.editedDaysAgo', { days })
  return t('settings.instructions.editedOn', { date: t.date(ms, { month: 'short', day: 'numeric' }) })
}

type FileRow = { key: InstructionFileKey; scope: MessageKey; open: MessageKey; file: string }
const here = (key: InstructionFileKey, file: string): FileRow => ({ key, scope: 'settings.instructions.thisProject', open: 'settings.instructions.open', file })
const everywhere = (key: InstructionFileKey, file: string): FileRow => ({ key, scope: 'settings.instructions.everyProject', open: 'settings.instructions.openGlobal', file })

const FILES: Record<AgentEngine, FileRow[]> = {
  claude: [here('project', 'CLAUDE.md'), everywhere('global', 'CLAUDE.md')],
  codex: [here('codexProject', 'AGENTS.md'), everywhere('codexGlobal', 'AGENTS.md')],
  antigravity: [here('agyProject', 'GEMINI.md'), here('codexProject', 'AGENTS.md')],
  muse: [here('codexProject', 'AGENTS.md'), here('project', 'CLAUDE.md')]
}

export function InstructionsPanel({ project }: { project: Project }) {
  const engines = useStore(useShallow(offeredExternal))
  const showEngines = engines.length > 0
  const [info, setInfo] = useState<MemoryInfo | null>(null)
  const t = useT()

  const read = useCallback((): (() => void) => {
    let cancelled = false
    api.getMemoryInfo(project.id).then((i) => {
      if (!cancelled) setInfo(i)
    })
    return () => {
      cancelled = true
    }
  }, [project.id])

  useEffect(read, [read])

  const open = (path: string): void => {
    log('openConfigFile', { projectId: project.id, path })
    void api.openConfigFile(project.id, path)
  }

  const create = (key: InstructionFileKey): void => {
    log('createInstructionFile', { projectId: project.id, key })
    api.createInstructionFile(project.id, key).then((path) => {
      open(path)
      read()
    })
  }

  const group = (engine: AgentEngine): React.JSX.Element => (
    <>
      {showEngines && <EngLbl engine={engine} />}
      {info &&
        FILES[engine].map(({ key, scope, open: title, file }) => {
          const f = info[key]
          if (!f) return null
          return (
            <div className="set-row cfg-row" key={key}>
              <div className="info">
                <b>{f.label}</b>
                <span>
                  {t(scope)}
                  <FactDot />
                  {f.exists ? (
                    <>
                      {fmtBytes(f.bytes)}
                      <FactDot />
                      {fmtEdited(t, f.modifiedAt)}
                    </>
                  ) : (
                    t('settings.instructions.noneYet')
                  )}
                </span>
              </div>
              <div className="ctl">
                {f.exists ? (
                  <Button small data-tip={t(title, { file })} onClick={() => open(f.path)}>
                    {t('settings.openOut')}
                  </Button>
                ) : (
                  <Button small data-tip={t('settings.instructions.createTip')} onClick={() => create(key)}>
                    {t('settings.instructions.create')}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
    </>
  )

  return (
    <>
      {group('claude')}
      {engines.map((e) => (
        <Fragment key={e}>{group(e)}</Fragment>
      ))}
    </>
  )
}
