// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { SessionStatus, SlashCommand, TerminalInfo } from '@shared/protocol'
import { Mail, AgentDiamond, FileText, Folder, Folders, SkillGlyph } from '../icons'
import { folderName } from './folder-name'
import { PersonGlyph, CommandGlyph } from '../agents/bgGlyphs'
import { TerminalMenu } from './TerminalMenu'
import { Facts } from '../lib/FactDot'
import type { MessageKey } from '@shared/i18n'
import type { AppCommand } from './app-commands'
import { useT } from '../../i18n'

export interface SessionOption {
  id: string
  title: string
  project?: string | undefined
  status?: SessionStatus
  disabled?: boolean
}

export type AtItem =
  | { type: 'agent'; name: string; description: string; scope?: 'project' | 'global'; model?: string }
  | { type: 'file'; path: string; ignored?: boolean; root?: string }
  | { type: 'folder'; path: string; ignored?: boolean; root?: string }

export type AtAgent = Extract<AtItem, { type: 'agent' }>

export type SlashRow =
  | ({ kind: 'command'; itemKind?: 'command' | 'skill' | undefined; app?: AppCommand | undefined } & SlashCommand)
  | ({ kind: 'agent' } & AtAgent)

export type Menu =
  | { kind: 'slash'; query: string; items: SlashRow[] }
  | { kind: 'at'; query: string; items: AtItem[]; capped?: boolean | undefined }
  | { kind: 'session'; query: string; items: SessionOption[] }
  | { kind: 'terminal'; query: string; items: TerminalInfo[] }
  | null

export function menuLen(menu: Menu): number {
  return menu ? menu.items.length : 0
}

const AT_GROUPS: { kinds: AtItem['type'][]; label: MessageKey; bounded: boolean }[] = [
  { kinds: ['file', 'folder'], label: 'composer.at.files', bounded: false }
]

const SCOPE_TAG = { project: 'composer.slash.scope.project', global: 'composer.slash.scope.global' } as const
const SCOPE_AGENT = { project: 'composer.slash.agent.project', global: 'composer.slash.agent.global' } as const
const SOURCE_TAG = { builtin: 'composer.slash.source.builtin', project: 'composer.slash.scope.project', user: 'composer.slash.source.user' } as const

const AT_GLYPH: Record<AtItem['type'], { Glyph: typeof AgentDiamond; cls: string }> = {
  agent: { Glyph: AgentDiamond, cls: 'gi-agent' },
  file: { Glyph: FileText, cls: 'gi-file' },
  folder: { Glyph: Folder, cls: 'gi-folder' }
}

const AT_FS_CAP = 50

function atName(it: AtItem): string {
  if (it.type === 'agent') return it.name
  const base = it.path.replace(/\/$/, '').split('/').pop() ?? it.path
  return it.type === 'folder' ? base + '/' : base
}

function atDetail(it: Extract<AtItem, { path: string }>): string {
  const parts = it.path.replace(/\/$/, '').split('/')
  parts.pop()
  return parts.length ? parts.join('/') + '/' : ''
}

function AtPreview({ item }: { item: AtItem }) {
  const t = useT()
  if (item.type === 'agent') {
    return (
      <div className="at-preview">
        <div className="ap-title">{item.name}</div>
        <div className="ap-tag lbl">
          {item.scope ? t(SCOPE_AGENT[item.scope]) : item.model ? t('composer.slash.agent.runs', { model: item.model }) : t('composer.slash.agent.any')}
        </div>
        <div className="ap-desc">{item.description || t('composer.cap.noDescription')}</div>
      </div>
    )
  }
  return null
}

type CommandRow = Extract<SlashRow, { kind: 'command' }>

function AppMeta({ item }: { item: CommandRow }) {
  const t = useT()
  return item.app ? <span className="ci-desc">{item.app.description}</span> : null
}

function SlashPreview({ item }: { item: CommandRow }) {
  const t = useT()
  const tag = item.app ? 'Vexis' : item.source && t(SOURCE_TAG[item.source])
  return (
    <div className="at-preview">
      <div className="ap-title">
        /{item.name}
        {item.argumentHint && <span className="ap-arg"> {item.argumentHint}</span>}
      </div>
      {tag && <div className="ap-tag lbl">{tag}</div>}
      <div className="ap-desc">{item.description || t('composer.cap.noDescription')}</div>
      {item.app?.example && <div className="ap-ex">{item.app.example}</div>}
      {item.aliases && item.aliases.length > 0 && (
        <div className="ap-src">
          {t('composer.slash.also')} <Facts text={item.aliases.map((a) => `/${a}`).join(' · ')} />
        </div>
      )}
    </div>
  )
}

function AtRow({
  item,
  index,
  active,
  setHi,
  onPick
}: {
  item: AtItem
  index: number
  active: boolean
  setHi: (i: number) => void
  onPick: (i: number) => void
}) {
  const t = useT()
  const glyph = AT_GLYPH[item.type]
  const ignored = (item.type === 'file' || item.type === 'folder') && item.ignored
  return (
    <div
      id={`mention-opt-${index}`}
      role="option"
      aria-selected={active}
      className={`cp-opt${active ? ' sel' : ''}${ignored ? ' gi-ignored' : ''}`}
      onMouseEnter={() => setHi(index)}
      onMouseDown={(e) => {
        e.preventDefault()
        onPick(index)
      }}
    >
      <span className={`gi ${glyph.cls}`}>
        <glyph.Glyph />
      </span>
      <span className="ot">{atName(item)}</span>
      {ignored && <span className="gi-tag lbl">{t('composer.at.gitignored')}</span>}
      <AtRowMeta item={item} />
    </div>
  )
}

function AtRowMeta({ item }: { item: AtItem }) {
  const t = useT()
  if (item.type === 'agent') {
    if (item.scope) {
      return (
        <span className={`scope scope-${item.scope}`}>
          {t(SCOPE_TAG[item.scope])}
        </span>
      )
    }
    return item.model ? <span className="op">{item.model}</span> : null
  }
  return (
    <>
      <span className="op">{atDetail(item)}</span>
      {}
      {item.root && (
        <span className="root" data-tip={item.root}>
          <Folders />
          {folderName(item.root)}
        </span>
      )}
    </>
  )
}

export function MenuPopover({
  menu,
  hi,
  onPick,
  setHi,
  refreshing
}: {
  menu: NonNullable<Menu>
  hi: number
  onPick: (i: number) => void
  setHi: (i: number) => void
  refreshing?: boolean
}) {
  const t = useT()
  useEffect(() => {
    document.getElementById(`mention-opt-${hi}`)?.scrollIntoView({ block: 'nearest' })
  }, [hi])

  const item = (i: number, name: React.ReactNode, detail: React.ReactNode, cls?: string) => (
    <div
      key={`i${i}`}
      id={`mention-opt-${i}`}
      role="option"
      aria-selected={i === hi}
      className={`cmenu-item${cls ? ` ${cls}` : ''}${i === hi ? ' active' : ''}`}
      onMouseEnter={() => setHi(i)}
      onMouseDown={(e) => {
        e.preventDefault()
        onPick(i)
      }}
    >
      {name}
      {detail}
    </div>
  )

  if (menu.kind === 'slash') {
    const sel = menu.items[hi]
    const firstCommand = menu.items.findIndex((r) => r.kind === 'command' && r.itemKind !== 'skill')
    const firstSkill = menu.items.findIndex((r) => r.kind === 'command' && r.itemKind === 'skill')
    const firstAgent = menu.items.findIndex((r) => r.kind === 'agent')
    const agentCount = menu.items.reduce((n, r) => (r.kind === 'agent' ? n + 1 : n), 0)
    return (
      <div className="cmenu has-prev">
        <div className="pk-scroll" id="composer-menu" role="listbox" aria-label={t('composer.slash.label')}>
          {menu.items.length === 0 && <div className="cmenu-empty">{t('composer.slash.none')}</div>}
          {menu.items.map((r, i) => {
            const head =
              i === firstCommand ? (
                <div className="cmenu-head" role="presentation" key="cmd-head">
                  {t('composer.slash.commands')}
                </div>
              ) : i === firstSkill ? (
                <div className="cmenu-head" role="presentation" key="sk-head">
                  {t('composer.skills.title')}
                </div>
              ) : i === firstAgent ? (
                <div className="cmenu-head" role="presentation" key="sa-head">
                  {t('composer.slash.subAgents')} <span className="n">{agentCount}</span>
                </div>
              ) : null
            const row =
              r.kind === 'agent'
                ? item(
                    i,
                    <span className="ci-name">
                      <span className="gi gi-agent">
                        <PersonGlyph />
                      </span>
                      {r.name}
                    </span>,
                    null,
                    'agent'
                  )
                : item(
                    i,
                    <span className="ci-name">
                      <span className="gi gi-cmd">
                        {r.itemKind === 'skill' ? <SkillGlyph /> : <CommandGlyph />}
                      </span>
                      {r.name}
                    </span>,
                    <AppMeta item={r} />
                  )
            return head ? [head, row] : row
          })}
          {refreshing && <div className="cp-refresh lbl">{t('composer.menu.refreshing')}</div>}
        </div>
        {sel && (
          <div className="mp-detach">
            {sel.kind === 'agent' ? <AtPreview item={sel} /> : <SlashPreview item={sel} />}
          </div>
        )}
      </div>
    )
  }

  if (menu.kind === 'session') {
    return (
      <div className="mention-pop hash-pop">
        <div className="mp-h">
          <Mail />
          <span>{t('composer.hash.title')}</span>
          <span className="q">#{menu.query}</span>
        </div>
        {menu.items.length === 0 ? (
          <div className="mp-empty">{t('composer.hash.none')}</div>
        ) : (
          <div className="cp-list pk-scroll" id="composer-menu" role="listbox">
            {menu.items.map((s, i) => (
              <div
                key={s.id}
                id={`mention-opt-${i}`}
                role="option"
                aria-selected={i === hi}
                aria-disabled={s.disabled}
                className={`cp-opt${i === hi ? ' sel' : ''}${s.disabled ? ' disabled' : ''}`}
                onMouseEnter={() => !s.disabled && setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  if (!s.disabled) onPick(i)
                }}
              >
                <span className="ot">{s.title}</span>
                {s.project && <span className="op-proj">{s.project}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (menu.kind === 'terminal') return <TerminalMenu items={menu.items} hi={hi} setHi={setHi} onPick={onPick} />

  const atSel = menu.items[hi]
  const atHasPrev = !!atSel && atSel.type === 'agent'
  return (
    <div className="mention-pop at-pop">
      {menu.items.length === 0 ? (
        <div className="mp-empty">{t('composer.at.none')}</div>
      ) : (
        <div className="cp-list" id="composer-menu" role="listbox">
          {AT_GROUPS.map((g) => {
            const rows = menu.items
              .map((it, i) => ({ it, i }))
              .filter(({ it }) => g.kinds.includes(it.type))
            if (rows.length === 0) return null
            const count = !g.bounded && menu.capped && rows.length >= AT_FS_CAP ? `${AT_FS_CAP}+` : `${rows.length}`
            return (
              <div className="cp-group" key={g.label}>
                <div className="cp-gh">
                  {t(g.label)} <span className="n">{count}</span>
                </div>
                <div className="cp-rows">
                  {rows.map(({ it, i }) => (
                    <AtRow
                      key={i}
                      item={it}
                      index={i}
                      active={i === hi}
                      setHi={setHi}
                      onPick={onPick}
                    />
                  ))}
                </div>
              </div>
            )
          })}
          {refreshing && <div className="cp-refresh lbl">{t('composer.menu.refreshing')}</div>}
        </div>
      )}
      {atHasPrev && (
        <div className="mp-detach">
          <AtPreview item={atSel} />
        </div>
      )}
    </div>
  )
}
