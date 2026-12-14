// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MenuItemConstructorOptions } from 'electron'
import { toAccelerator, type Chord, type KeyPlatform } from '@shared/shortcuts/chord'
import { chordsFor, shortcut } from '@shared/shortcuts/registry'
import type { MessageKey } from '@shared/i18n'
import { mainT } from '../i18n/main-translator'

export type WindowKind = 'main' | 'viewer' | 'review'

export interface DevActions {
  reload(): void
  forceReload(): void
  toggleDevTools(): void
}

export interface AppMenuSpec {
  platform: KeyPlatform
  focus: WindowKind
  run(id: string): void
  dev?: DevActions | undefined
  workspaces?: ReadonlyArray<{ id: string; name: string }> | undefined
  openWorkspace?(id: string): void
  checkForUpdates?: (() => void) | undefined
}

type Item = MenuItemConstructorOptions
const SEP: Item = { type: 'separator' }

export const MENU_LAYOUT = {
  file: ['newSession', 'addProject', 'attach', '-', 'close', 'closeWindow'],
  find: ['find', 'findNext', 'findPrev', '-', 'searchAll'],
  view: [
    'palette',
    'findAction',
    '-',
    'sidebar',
    'sidePanel',
    '-',
    'rail.details',
    'rail.browser',
    'rail.files',
    'rail.changes',
    'rail.terminal',
    'rail.tasks',
    'workflow',
    'asides',
    '-',
    'zoomIn',
    'zoomOut',
    'zoomReset',
    '-',
    'fullScreen'
  ],
  session: ['stop', 'push', '-', 'mode', 'model', 'effort', '-', 'rename', 'archive'],
  go: [
    'browserBack',
    'browserForward',
    '-',
    'session.prev',
    'session.next',
    'recent',
    'session.last',
    'waiting',
    '-',
    'goToSession',
    'quickOpen',
    'jumpPrompt',
    'revealSession',
    'region.next',
    '-',
    'messages',
    'scheduled',
    'insights'
  ],
  window: ['tab.prev', 'tab.next'],
  help: ['shortcuts']
} as const

type LayoutId = Exclude<(typeof MENU_LAYOUT)[keyof typeof MENU_LAYOUT][number], '-'>
type MenuItemId = LayoutId | 'settings' | 'workspace.prev' | 'workspace.next'

const ROLE: Readonly<Record<string, Item['role']>> = { quit: 'quit', fullScreen: 'togglefullscreen', closeWindow: 'close' }
const MAC_ONLY = new Set(['closeWindow'])
const TAB_ITEMS = new Set<string>(MENU_LAYOUT.window)
const TAB_CHORDS = new Set(['browserBack', 'browserForward', 'recent', 'session.last'])

export function withAccessKey(label: string, key: string | undefined): string {
  if (!key) return label
  const at = label.indexOf(key.toUpperCase())
  const i = at >= 0 ? at : label.toLowerCase().indexOf(key.toLowerCase())
  return i < 0 ? label : `${label.slice(0, i)}&${label.slice(i)}`
}

function hasAccelerator(id: string, s: AppMenuSpec): boolean {
  if (TAB_ITEMS.has(id)) return s.focus === 'viewer'
  return !(s.focus === 'viewer' && TAB_CHORDS.has(id))
}

const t = (key: MessageKey): string => mainT().t(key)

const winKey = (s: AppMenuSpec, text: string, key: string | undefined): string =>
  s.platform === 'win' ? withAccessKey(text, key) : text

function registryItem(id: MenuItemId | 'quit', s: AppMenuSpec): Item {
  const def = shortcut(id)!
  const chord = hasAccelerator(id, s) ? chordsFor(def, s.platform)[0] : undefined
  const role = ROLE[id]
  return {
    id,
    label: winKey(s, t(id === 'quit' ? 'main.menu.exit' : `main.menuItem.${id}`), def.menu?.accessKey),
    ...(chord ? { accelerator: toAccelerator(chord, s.platform) } : {}),
    ...(role ? { role } : { click: () => s.run(id) })
  }
}

function shown(id: string, s: AppMenuSpec): boolean {
  if (TAB_ITEMS.has(id)) return s.focus === 'viewer'
  return s.platform === 'mac' || !MAC_ONLY.has(id)
}

function items(ids: readonly (MenuItemId | '-')[], s: AppMenuSpec): Item[] {
  const out = ids.filter((id) => id === '-' || shown(id, s)).map((id) => (id === '-' ? SEP : registryItem(id, s)))
  return out.filter((it, i) => it !== SEP || (i > 0 && i < out.length - 1 && out[i - 1] !== SEP))
}

const menu = (name: MessageKey, s: AppMenuSpec, submenu: Item[]): Item => ({
  label: s.platform === 'win' ? `&${t(name)}` : t(name),
  submenu
})

function updatesItem(s: AppMenuSpec): Item[] {
  const check = s.checkForUpdates
  return check ? [{ id: 'checkForUpdates', label: winKey(s, t('main.menu.checkForUpdates'), 'U'), click: () => check() }] : []
}

function appMenu(s: AppMenuSpec): Item {
  return {
    label: 'Vexis',
    submenu: [
      { role: 'about', label: t('main.menu.about') },
      SEP,
      registryItem('settings', s),
      ...updatesItem(s),
      SEP,
      { role: 'services', label: t('main.menu.services') },
      SEP,
      { role: 'hide', label: t('main.menu.hide') },
      { role: 'hideOthers', label: t('main.menu.hideOthers') },
      { role: 'unhide', label: t('main.menu.showAll') },
      SEP,
      { id: 'quit', role: 'quit', label: t('main.menu.quit') }
    ]
  }
}

function fileMenu(s: AppMenuSpec): Item {
  const own = items(MENU_LAYOUT.file, s)
  const win = s.platform === 'win' ? [SEP, registryItem('settings', s), SEP, registryItem('quit', s)] : []
  return menu('main.menuBar.file', s, [...own, ...win])
}

function editMenu(s: AppMenuSpec): Item {
  const l = (key: MessageKey, accessKey: string): string => winKey(s, t(key), accessKey)
  return menu('main.menuBar.edit', s, [
    { role: 'undo', label: l('main.menu.undo', 'U') },
    { role: 'redo', label: l('main.menu.redo', 'R') },
    SEP,
    { role: 'cut', label: l('main.menu.cut', 't') },
    { role: 'copy', label: l('main.menu.copy', 'C') },
    { role: 'paste', label: l('main.menu.paste', 'P') },
    ...(s.platform === 'mac' ? [{ role: 'pasteAndMatchStyle', label: t('main.menu.pasteAndMatchStyle') } as Item] : []),
    { role: 'selectAll', label: l('main.menu.selectAll', 'A') },
    SEP,
    { label: l('main.menu.find', 'F'), submenu: items(MENU_LAYOUT.find, s) }
  ])
}

function windowMenu(s: AppMenuSpec): Item {
  const tabs = items(MENU_LAYOUT.window, s)
  const tabGroup = tabs.length ? [SEP, ...tabs] : []
  if (s.platform === 'win') {
    return menu('main.menuBar.window', s, [{ label: winKey(s, t('main.menu.minimize'), 'M'), click: (_i, w) => w?.minimize() }, ...tabGroup])
  }
  const minimize = toAccelerator(chordsFor(shortcut('minimize')!, 'mac')[0]!, 'mac')
  return menu('main.menuBar.window', s, [
    { role: 'minimize', label: t('main.menu.minimize'), accelerator: minimize },
    { role: 'zoom', label: t('main.menu.zoom') },
    ...tabGroup,
    SEP,
    { role: 'front', label: t('main.menu.front') }
  ])
}

function developerMenu(s: AppMenuSpec, dev: DevActions): Item {
  const devTools = chordsFor(shortcut('devTools')!, s.platform)[0]!
  return menu('main.menuBar.developer', s, [
    { label: winKey(s, t('main.menu.reload'), 'R'), click: () => dev.reload() },
    { label: winKey(s, t('main.menu.forceReload'), 'F'), click: () => dev.forceReload() },
    SEP,
    {
      label: winKey(s, t('main.menu.toggleDevTools'), 'D'),
      accelerator: toAccelerator(devTools, s.platform),
      click: () => dev.toggleDevTools()
    }
  ])
}

function workspaceLabel(name: string, i: number, s: AppMenuSpec): string {
  if (s.platform === 'mac') return name
  const own = name.replace(/&/g, '&&')
  return i < 9 ? `&${i + 1} ${own}` : own
}

function workspaceMenu(s: AppMenuSpec): Item {
  const list = s.workspaces ?? []
  const each: Item[] =
    list.length < 2 ? [] : [SEP, ...list.map((w, i) => ({ label: workspaceLabel(w.name, i, s), click: () => s.openWorkspace?.(w.id) }))]
  return { label: winKey(s, t('main.menu.workspace'), 'k'), submenu: [...items(['workspace.prev', 'workspace.next'], s), ...each] }
}

export function appMenuTemplate(s: AppMenuSpec): Item[] {
  return [
    ...(s.platform === 'mac' ? [appMenu(s)] : []),
    fileMenu(s),
    editMenu(s),
    menu('main.menuBar.view', s, items(MENU_LAYOUT.view, s)),
    menu('main.menuBar.session', s, items(MENU_LAYOUT.session, s)),
    menu('main.menuBar.go', s, [...items(MENU_LAYOUT.go, s), SEP, workspaceMenu(s)]),
    windowMenu(s),
    ...(s.dev ? [developerMenu(s, s.dev)] : []),
    menu('main.menuBar.help', s, [...items(MENU_LAYOUT.help, s), ...(s.platform === 'win' && s.checkForUpdates ? [SEP, ...updatesItem(s)] : [])])
  ]
}
