// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type ComputerToolName =
  | 'request_access'
  | 'list_apps'
  | 'open_app'
  | 'screenshot'
  | 'click'
  | 'move'
  | 'drag'
  | 'scroll'
  | 'type'
  | 'key'

const WHEN =
  "Computer use is for desktop apps nothing else reaches, such as a native app you just built, the iOS Simulator, or a tool with no command line; MCP servers, your shell and the app's own browser tools are usually faster and safer."

const POINTS = 'Coordinates are in the pixels of the last screenshot.'

const RETURNS = 'Returns a fresh screenshot.'

const ALLOWED_AT = 'The app at the point must be allowed in this conversation.'

const ALLOWED_FRONT = 'The app in front must be allowed in this conversation.'

export const DESCRIPTION: Record<ComputerToolName, string> = {
  request_access: `Ask the user to allow apps for this conversation, by name or id, before you use them. ${WHEN} The user sees one card naming them and may decline; approval lasts while Vexis runs. Vexis itself can never be allowed.`,
  list_apps: 'List the running apps with a window: each one\'s name and id, and whether it is allowed in this conversation.',
  open_app: `Open an allowed app, or bring it to the front. ${RETURNS}`,
  screenshot: `See the main screen as it is now, with the app in front. Vexis's own windows are left out. ${POINTS}`,
  click: `Click at a point: left by default, right or middle with button, a double or triple click with count. ${ALLOWED_AT} ${POINTS} ${RETURNS}`,
  move: `Move the mouse to a point, for hover effects. ${ALLOWED_AT} ${POINTS} ${RETURNS}`,
  drag: `Press at one point, move to another and let go. The apps at both points must be allowed in this conversation. ${POINTS} ${RETURNS}`,
  scroll: `Scroll at a point: dy positive scrolls down, dx positive scrolls right, in lines. ${ALLOWED_AT} ${POINTS} ${RETURNS}`,
  type: `Type text into the app in front, as the keyboard would. ${ALLOWED_FRONT} ${RETURNS}`,
  key: `Press a key, with modifiers joined by +: enter, escape, tab, cmd+shift+t, ctrl+a. ${ALLOWED_FRONT} ${RETURNS}`
}

export const TITLE: Record<ComputerToolName, string> = {
  request_access: 'Request app access',
  list_apps: 'List apps',
  open_app: 'Open app',
  screenshot: 'Screenshot',
  click: 'Click',
  move: 'Move mouse',
  drag: 'Drag',
  scroll: 'Scroll',
  type: 'Type text',
  key: 'Press key'
}

export const PARAM = {
  apps: 'App names or ids, such as Safari, Simulator or com.apple.Notes',
  app: 'An app name or id',
  x: 'Pixels from the left of the last screenshot',
  y: 'Pixels from the top of the last screenshot',
  button: 'Which button (default left)',
  count: 'How many clicks (default 1)',
  dx: 'Lines to scroll right (negative: left)',
  dy: 'Lines to scroll down (negative: up)',
  text: 'Text to type as is',
  combo: 'A key with modifiers joined by +, such as enter or cmd+shift+t'
} as const
