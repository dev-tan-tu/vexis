// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Chord, KeyPlatform } from './chord'

export type ShortcutGroup =
  | 'app'
  | 'navigation'
  | 'thread'
  | 'composer'
  | 'panels'
  | 'lists'
  | 'viewers'
  | 'terminal'
  | 'browser'
  | 'window'

export type MenuName = 'app' | 'file' | 'edit' | 'view' | 'session' | 'go' | 'window' | 'help'

export interface ShortcutDef {
  id: string
  label: string
  group: ShortcutGroup
  mac: Chord[]
  win?: Chord[]
  router?: boolean
  gesture?: { mac: string; win: string }
  menu?: { name: MenuName; accessKey?: string }
  forcedFromPage?: boolean
  synonyms?: string[]
  unlisted?: boolean
}

const A = { accel: true } as const
const AS = { accel: true, shift: true } as const
const UP = { key: 'ArrowUp' } as const
const DOWN = { key: 'ArrowDown' } as const
const ENTER = { key: 'Enter' } as const
const ESC = { key: 'Escape' } as const
const SPACE = { key: ' ' } as const

export const SHORTCUTS: readonly ShortcutDef[] = [
  { id: 'palette', label: 'Command Palette…', group: 'app', mac: [{ ...A, key: 'k' }, { ...AS, key: 'p' }], router: true, menu: { name: 'view', accessKey: 'C' }, synonyms: ['commands', 'kbar'] },
  { id: 'findAction', label: 'Find Action…', group: 'app', mac: [{ ...AS, key: 'a' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'I' }, synonyms: ['commands', 'actions'] },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', group: 'app', mac: [{ ...A, code: 'Slash' }], win: [{ ...A, code: 'Slash' }, { key: 'F1' }], router: true, forcedFromPage: true, menu: { name: 'help', accessKey: 'K' }, synonyms: ['keys', 'help', 'hotkeys'] },
  { id: 'settings', label: 'Settings…', group: 'app', mac: [{ ...A, key: ',' }], router: true, forcedFromPage: true, menu: { name: 'app', accessKey: 'S' }, synonyms: ['preferences'] },
  { id: 'searchAll', label: 'Search All Sessions…', group: 'app', mac: [{ ...AS, key: 'f' }], router: true, menu: { name: 'edit', accessKey: 'A' }, synonyms: ['history'] },
  { id: 'zoomIn', label: 'Bigger', group: 'app', mac: [{ ...A, key: '+', shift: 'any' }, { ...A, key: '=', shift: 'any' }, { ...A, code: 'NumpadAdd' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'B' }, synonyms: ['text size', 'zoom in'] },
  { id: 'zoomOut', label: 'Smaller', group: 'app', mac: [{ ...A, key: '-' }, { ...A, code: 'NumpadSubtract' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'M' }, synonyms: ['text size', 'zoom out'] },
  { id: 'zoomReset', label: 'Actual Size', group: 'app', mac: [{ ...A, code: 'Digit0' }, { ...A, code: 'Numpad0' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'U' }, synonyms: ['text size', 'reset zoom'] },
  { id: 'close', label: 'Close', group: 'app', mac: [{ ...A, key: 'w' }], win: [{ ...A, key: 'w' }, { ctrl: true, key: 'F4' }], router: true, forcedFromPage: true, menu: { name: 'file', accessKey: 'C' }, synonyms: ['close panel'] },
  { id: 'clearNotices', label: 'Clear Notifications', group: 'app', mac: [], gesture: { mac: 'esc', win: 'Esc' }, synonyms: ['notifications', 'notices', 'dismiss'] },
  { id: 'stop', label: 'Stop', group: 'app', mac: [], gesture: { mac: 'esc esc', win: 'Esc Esc' }, menu: { name: 'session', accessKey: 'T' }, synonyms: ['interrupt', 'cancel turn'] },
  { id: 'dismiss', label: 'Dismiss, or Back to the Composer', group: 'app', mac: [ESC], synonyms: ['close', 'escape', 'cancel'] },
  { id: 'newSession', label: 'New Session', group: 'navigation', mac: [{ ...A, key: 'n' }], router: true, forcedFromPage: true, menu: { name: 'file', accessKey: 'N' } },
  { id: 'addProject', label: 'Add Project…', group: 'navigation', mac: [{ ...AS, key: 'o' }], router: true, menu: { name: 'file', accessKey: 'P' }, synonyms: ['open folder'] },
  { id: 'archive', label: 'Archive', group: 'navigation', mac: [], router: true, menu: { name: 'session', accessKey: 'A' }, synonyms: ['hide session'] },
  { id: 'goToSession', label: 'Go to Session…', group: 'navigation', mac: [{ ...A, key: 'o' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'G' }, synonyms: ['find session', 'switch'] },
  { id: 'quickOpen', label: 'Go to File…', group: 'navigation', mac: [{ ...A, key: 'p' }], router: true, menu: { name: 'go', accessKey: 'F' }, synonyms: ['open file', 'quick open'] },
  { id: 'recent', label: 'Recent Sessions…', group: 'navigation', mac: [{ ctrl: true, key: 'Tab' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'R' }, synonyms: ['switch', 'mru'] },
  { id: 'session.last', label: 'Last Session', group: 'navigation', mac: [{ ctrl: true, shift: true, key: 'Tab' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'L' }, synonyms: ['previous', 'back', 'switch', 'toggle'] },
  { id: 'waiting', label: 'Waiting on You', group: 'navigation', mac: [{ ...A, alt: true, key: 'a' }], win: [{ ...AS, key: 'w' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'W' }, synonyms: ['permission', 'question', 'card'] },
  { id: 'sidebar', label: 'Sidebar', group: 'navigation', mac: [{ ...A, key: 'b' }], router: true, menu: { name: 'view', accessKey: 'S' } },
  { id: 'scheduled', label: 'Scheduled', group: 'navigation', mac: [{ ...AS, key: 's' }], router: true, menu: { name: 'go', accessKey: 'D' } },
  { id: 'browserBack', label: 'Back', group: 'navigation', mac: [{ ...AS, code: 'BracketLeft' }], win: [{ ...AS, code: 'BracketLeft' }, { alt: true, key: 'ArrowLeft' }], forcedFromPage: true, menu: { name: 'go', accessKey: 'B' } },
  { id: 'browserForward', label: 'Forward', group: 'navigation', mac: [{ ...AS, code: 'BracketRight' }], win: [{ ...AS, code: 'BracketRight' }, { alt: true, key: 'ArrowRight' }], forcedFromPage: true, menu: { name: 'go', accessKey: 'O' } },
  { id: 'session.prev', label: 'Previous Session', group: 'navigation', mac: [{ ...A, code: 'BracketLeft' }], win: [{ ...A, code: 'BracketLeft' }, { ctrl: true, key: 'PageUp' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'P' } },
  { id: 'session.next', label: 'Next Session', group: 'navigation', mac: [{ ...A, code: 'BracketRight' }], win: [{ ...A, code: 'BracketRight' }, { ctrl: true, key: 'PageDown' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'N' } },
  { id: 'workspace.prev', label: 'Previous Workspace', group: 'navigation', mac: [{ ...A, ctrl: true, code: 'BracketLeft' }], win: [{ alt: true, code: 'BracketLeft' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'P' } },
  { id: 'workspace.next', label: 'Next Workspace', group: 'navigation', mac: [{ ...A, ctrl: true, code: 'BracketRight' }], win: [{ alt: true, code: 'BracketRight' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'N' } },
  { id: 'revealSession', label: 'Reveal Session in Sidebar', group: 'navigation', mac: [{ alt: true, key: 'F1' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'S' }, synonyms: ['locate', 'select in', 'find in sidebar'] },
  { id: 'rename', label: 'Rename…', group: 'navigation', mac: [{ key: 'F2' }], router: true, menu: { name: 'session', accessKey: 'R' }, synonyms: ['title'] },
  { id: 'sidebarTree', label: 'Sidebar: Move · Open · Expand / Collapse', group: 'navigation', mac: [], gesture: { mac: '↑↓ ⏎ → ←', win: 'Up Down Enter Right Left' } },
  { id: 'sidebarJump', label: 'Sidebar: Jump to a Row by Name', group: 'navigation', mac: [], gesture: { mac: 'letters', win: 'letters' }, synonyms: ['type-ahead'] },
  { id: 'sidebarFilter', label: 'Filter the Sidebar (Sidebar Focused)', group: 'navigation', mac: [{ ...A, key: 'f' }], synonyms: ['search sessions'] },
  { id: 'rowMenu', label: 'Row Menu', group: 'navigation', mac: [{ key: 'F10', shift: true }], win: [{ key: 'F10', shift: true }, { key: 'ContextMenu' }], synonyms: ['context menu', 'more actions'] },
  { id: 'region.next', label: 'Next Region', group: 'navigation', mac: [{ key: 'F6' }], router: true, forcedFromPage: true, menu: { name: 'go', accessKey: 'E' }, synonyms: ['focus', 'pane'] },
  { id: 'region.prev', label: 'Previous Region', group: 'navigation', mac: [{ key: 'F6', shift: true }], router: true, forcedFromPage: true, synonyms: ['focus', 'pane'] },
  { id: 'insights', label: 'Insights', group: 'navigation', mac: [], router: true, menu: { name: 'go', accessKey: 'I' }, synonyms: ['usage', 'dashboard'] },
  { id: 'messages', label: 'Messages', group: 'navigation', mac: [{ ...AS, code: 'Semicolon' }], router: true, menu: { name: 'go', accessKey: 'M' }, synonyms: ['cross-session'] },
  { id: 'jumpPrompt', label: 'Jump to Prompt', group: 'thread', mac: [{ ...A, key: 'j' }], router: true, menu: { name: 'go', accessKey: 'J' } },
  { id: 'find', label: 'Find…', group: 'thread', mac: [{ ...A, key: 'f' }], router: true, forcedFromPage: true, menu: { name: 'edit', accessKey: 'F' } },
  { id: 'findNext', label: 'Find Next', group: 'thread', mac: [{ ...A, key: 'g' }], win: [{ ...A, key: 'g' }, { key: 'F3' }], router: true, forcedFromPage: true, menu: { name: 'edit', accessKey: 'N' } },
  { id: 'findPrev', label: 'Find Previous', group: 'thread', mac: [{ ...AS, key: 'g' }], win: [{ ...AS, key: 'g' }, { key: 'F3', shift: true }], router: true, forcedFromPage: true, menu: { name: 'edit', accessKey: 'V' } },
  { id: 'findBarStep', label: 'In a Find Bar: Next / Previous Match', group: 'thread', mac: [ENTER, { ...ENTER, shift: true }], synonyms: ['find next'] },
  { id: 'messageStep', label: 'Previous / Next Message', group: 'thread', mac: [{ alt: true, ...UP }, { alt: true, ...DOWN }], synonyms: ['answer', 'prompt'] },
  { id: 'threadEnds', label: 'First / Latest Message', group: 'thread', mac: [{ key: 'Home' }, { key: 'End' }], synonyms: ['top', 'bottom'] },
  { id: 'linkOpen', label: 'Open a File Link, Image or Diagram: Glance · Window', group: 'thread', mac: [ENTER, { ...A, ...ENTER }], synonyms: ['quick view', 'picture', 'mermaid'] },
  { id: 'magnify', label: 'Magnify the Focused Message', group: 'thread', mac: [SPACE] },
  { id: 'magnifyStep', label: 'In Magnify: Previous / Next Message', group: 'thread', mac: [], gesture: { mac: '⌥↑ ⌥↓ (↑↓ scroll)', win: 'Alt+Up Alt+Down (Up Down scroll)' } },
  { id: 'magnifySize', label: 'In Magnify: Text Size', group: 'thread', mac: [{ key: '+' }, { key: '-' }] },
  { id: 'cardPick', label: 'Pick a Card Option', group: 'thread', mac: [], gesture: { mac: '1–9', win: '1–9' } },
  { id: 'cardMove', label: 'Move Between Options', group: 'thread', mac: [UP, DOWN], synonyms: ['card'] },
  { id: 'cardChoose', label: 'Choose the Focused Option', group: 'thread', mac: [ENTER], synonyms: ['card'] },
  { id: 'cardLasting', label: 'Press a Lasting Choice (Always Allow, Delete)', group: 'thread', mac: [SPACE], synonyms: ['card'] },
  { id: 'cardLeave', label: 'Leave the Card Waiting', group: 'thread', mac: [ESC], synonyms: ['card'] },
  { id: 'send', label: 'Send, or Queue While Running', group: 'composer', mac: [{ key: 'Enter' }] },
  { id: 'steer', label: 'Steer the Running Turn', group: 'composer', mac: [{ ...A, key: 'Enter' }] },
  { id: 'newline', label: 'New Line', group: 'composer', mac: [{ key: 'Enter', shift: true }, { key: 'Enter', alt: true }] },
  { id: 'composerScroll', label: 'Scroll the Thread', group: 'composer', mac: [{ key: 'PageUp' }, { key: 'PageDown' }] },
  { id: 'history', label: 'Previous / Next Prompt', group: 'composer', mac: [], gesture: { mac: '↑ ↓', win: 'Up Down' } },
  { id: 'picker', label: 'Open a Picker', group: 'composer', mac: [], gesture: { mac: '/ @ # $', win: '/ @ # $' }, synonyms: ['slash', 'mention', 'command'] },
  { id: 'pickerInsert', label: 'Insert the Picked Item', group: 'composer', mac: [ENTER, { key: 'Tab' }] },
  { id: 'undoRestore', label: 'Take Back a Restored Draft', group: 'composer', mac: [{ ...A, key: 'z' }], synonyms: ['undo'] },
  { id: 'attach', label: 'Attach Files…', group: 'composer', mac: [{ ...A, key: 'u' }], router: true, menu: { name: 'file', accessKey: 'A' } },
  { id: 'mode', label: 'Permission Mode…', group: 'composer', mac: [{ ...AS, key: 'm' }], router: true, menu: { name: 'session', accessKey: 'M' }, synonyms: ['ask', 'accept edits', 'plan', 'bypass'] },
  { id: 'model', label: 'Model…', group: 'composer', mac: [{ ...AS, key: 'i' }], router: true, menu: { name: 'session', accessKey: 'O' } },
  { id: 'effort', label: 'Effort…', group: 'composer', mac: [{ ...AS, key: 'e' }], router: true, menu: { name: 'session', accessKey: 'E' }, synonyms: ['thinking'] },
  { id: 'pillMenu', label: 'In a Mode, Model or Effort Menu', group: 'composer', mac: [], gesture: { mac: '↑↓ (effort ←→) · ⏎ or 1–9 · esc', win: 'Up Down (effort Left Right) · Enter or 1–9 · Esc' } },
  { id: 'asides', label: 'Side Chats', group: 'composer', mac: [{ ...A, code: 'Semicolon' }], router: true, menu: { name: 'view', accessKey: 'A' }, synonyms: ['btw', 'aside'] },
  { id: 'sidePanel', label: 'Side Panel', group: 'panels', mac: [{ ...A, alt: true, key: 'b' }], win: [{ ...AS, key: 'b' }], router: true, menu: { name: 'view', accessKey: 'P' }, synonyms: ['rail', 'dock'] },
  { id: 'rail.details', label: 'Details', group: 'panels', mac: [{ ...A, key: 'i' }], router: true, menu: { name: 'view', accessKey: 'D' } },
  { id: 'rail.browser', label: 'Browser', group: 'panels', mac: [{ ...A, key: 'l' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'R' }, synonyms: ['address', 'web'] },
  { id: 'rail.files', label: 'Files', group: 'panels', mac: [{ ...A, key: 'e' }], router: true, menu: { name: 'view', accessKey: 'F' } },
  { id: 'rail.changes', label: 'Changes', group: 'panels', mac: [{ ...A, key: 'd' }], router: true, menu: { name: 'view', accessKey: 'G' }, synonyms: ['diff', 'review'] },
  { id: 'rail.terminal', label: 'Terminal', group: 'panels', mac: [{ ctrl: true, code: 'Backquote' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'T' }, synonyms: ['shell'] },
  { id: 'rail.tasks', label: 'Background Tasks', group: 'panels', mac: [{ ...AS, key: 'j' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'K' } },
  { id: 'newInPanel', label: 'New in Panel', group: 'panels', mac: [{ ...A, key: 't' }], router: true, forcedFromPage: true, synonyms: ['new terminal', 'new page', 'new side chat'] },
  { id: 'workflow', label: 'Current Workflow', group: 'panels', mac: [{ ...AS, key: 't' }], router: true, forcedFromPage: true, menu: { name: 'view', accessKey: 'W' }, synonyms: ['workflow', 'workflows'] },
  ...[1, 2, 3, 4, 5].map(
    (n): ShortcutDef => ({ id: `rail.slot${n}`, label: `Side Panel Slot ${n}`, group: 'panels', mac: [{ ...A, code: `Digit${n}` }], router: true, forcedFromPage: true, unlisted: true })
  ),
  { id: 'rail.peek', label: 'Peek at the Side Panel', group: 'panels', mac: [], gesture: { mac: 'hold ⌘ 1 s', win: 'hold Ctrl 1 s' } },
  { id: 'rail.tiles', label: 'Side Panel Tiles: Move · Open', group: 'panels', mac: [UP, DOWN, ENTER, SPACE], synonyms: ['rail', 'toolbar'] },
  { id: 'rail.slots', label: 'Side Panel Slot 1–5, Top to Bottom', group: 'panels', mac: [], gesture: { mac: '⌘1–5', win: 'Ctrl+1–5' }, synonyms: ['rail', 'number'] },
  { id: 'reviewWindow', label: 'Changes in a Window', group: 'panels', mac: [], router: true },
  { id: 'listMove', label: 'Move · First · Last', group: 'lists', mac: [UP, DOWN, { key: 'Home' }, { key: 'End' }] },
  { id: 'activate', label: 'Activate · Toggle', group: 'lists', mac: [ENTER, SPACE] },
  { id: 'formSubmit', label: 'Save a Schedule Form', group: 'lists', mac: [{ ...A, ...ENTER }] },
  { id: 'deleteSchedule', label: 'Delete a Schedule', group: 'lists', mac: [{ ...A, key: 'Backspace' }, { key: 'Delete' }], win: [{ key: 'Delete' }] },
  { id: 'nextChange', label: 'Next / Previous Change', group: 'viewers', mac: [{ alt: true, ...DOWN }, { alt: true, ...UP }] },
  { id: 'nextFile', label: 'Next / Previous Changed File', group: 'viewers', mac: [], gesture: { mac: '↑↓ in the list', win: 'Up Down in the list' } },
  { id: 'openAtChange', label: 'Open in the File Viewer at This Change', group: 'viewers', mac: [{ ...A, ...ENTER }] },
  { id: 'keepFile', label: 'Keep or Leave Out a File', group: 'viewers', mac: [SPACE], synonyms: ['stage', 'commit'] },
  { id: 'commit', label: 'Commit the Kept Files', group: 'viewers', mac: [{ ...A, ...ENTER }] },
  { id: 'tab.prev', label: 'Show Previous Tab', group: 'viewers', mac: [{ ...AS, code: 'BracketLeft' }, { ctrl: true, shift: true, key: 'Tab' }], win: [{ ...AS, code: 'BracketLeft' }, { ctrl: true, shift: true, key: 'Tab' }, { ctrl: true, key: 'PageUp' }], menu: { name: 'window', accessKey: 'P' } },
  { id: 'tab.next', label: 'Show Next Tab', group: 'viewers', mac: [{ ...AS, code: 'BracketRight' }, { ctrl: true, key: 'Tab' }], win: [{ ...AS, code: 'BracketRight' }, { ctrl: true, key: 'Tab' }, { ctrl: true, key: 'PageDown' }], menu: { name: 'window', accessKey: 'N' } },
  { id: 'branchDiff', label: 'Read the Branch Diff', group: 'viewers', mac: [] },
  { id: 'push', label: 'Push…', group: 'viewers', mac: [{ ...AS, key: 'k' }], router: true, menu: { name: 'session', accessKey: 'P' }, synonyms: ['upload', 'remote'] },
  { id: 'timeMachine', label: 'Time Machine: Step · Play', group: 'viewers', mac: [{ key: 'ArrowLeft' }, { key: 'ArrowRight' }, SPACE], synonyms: ['history'] },
  { id: 'terminalEsc', label: "Esc's Job From the Shell", group: 'terminal', mac: [{ ...ESC, shift: true }] },
  { id: 'terminalClear', label: 'Clear the Terminal', group: 'terminal', mac: [{ ...A, key: 'k' }], win: [] },
  { id: 'terminalSelectAll', label: 'Select All in the Terminal', group: 'terminal', mac: [{ ...A, key: 'a' }], win: [] },
  { id: 'terminalLine', label: 'Line Start · End · Delete to Start', group: 'terminal', mac: [{ ...A, key: 'ArrowLeft' }, { ...A, key: 'ArrowRight' }, { ...A, key: 'Backspace' }], win: [] },
  { id: 'terminalCopy', label: 'Copy · Paste', group: 'terminal', mac: [{ ...A, key: 'c' }, { ...A, key: 'v' }], win: [{ ...AS, key: 'c' }, { ...AS, key: 'v' }] },
  { id: 'terminalFind', label: 'Find in the Terminal', group: 'terminal', mac: [{ ...A, key: 'f' }], win: [] },
  { id: 'browserReload', label: 'Reload the Page', group: 'browser', mac: [{ ...A, key: 'r' }], win: [{ ...A, key: 'r' }, { key: 'F5' }], forcedFromPage: true },
  { id: 'browserHardReload', label: 'Hard Reload the Page', group: 'browser', mac: [{ ...AS, key: 'r' }], win: [{ ...AS, key: 'r' }, { ctrl: true, key: 'F5' }], forcedFromPage: true, synonyms: ['ignore cache'] },
  { id: 'pageEsc', label: "Esc's Job From the Page", group: 'browser', mac: [{ ...ESC, shift: true }] },
  { id: 'quit', label: 'Quit', group: 'window', mac: [{ ...A, key: 'q' }], win: [{ ...A, key: 'q' }, { alt: true, key: 'F4' }], menu: { name: 'app', accessKey: 'X' }, synonyms: ['exit'] },
  { id: 'minimize', label: 'Minimize', group: 'window', mac: [{ ...A, key: 'm' }], win: [] },
  { id: 'closeWindow', label: 'Close Window', group: 'window', mac: [{ ...AS, key: 'w' }], win: [], menu: { name: 'file', accessKey: 'W' } },
  { id: 'fullScreen', label: 'Enter Full Screen', group: 'window', mac: [{ ...A, ctrl: true, key: 'f' }], win: [{ key: 'F11' }], menu: { name: 'view', accessKey: 'L' } },
  { id: 'appMenu', label: 'Open the App Menu', group: 'window', mac: [], win: [{ key: 'F10' }], router: true, forcedFromPage: true, synonyms: ['menu bar'] },
  { id: 'devTools', label: 'Developer Tools (Dev Builds)', group: 'window', mac: [{ ...A, alt: true, key: 'i' }], win: [{ key: 'F12' }], unlisted: true },
  { id: 'hide', label: 'Hide Vexis', group: 'window', mac: [{ ...A, key: 'h' }], win: [] },
  { id: 'hideOthers', label: 'Hide Others', group: 'window', mac: [{ ...A, alt: true, key: 'h' }], win: [] }
]

export function shortcut(id: string): ShortcutDef | undefined {
  return SHORTCUTS.find((s) => s.id === id)
}

export function chordsFor(def: ShortcutDef, p: KeyPlatform): Chord[] {
  return p === 'win' ? (def.win ?? def.mac) : def.mac
}
