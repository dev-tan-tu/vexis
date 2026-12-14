// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComputerPermission } from '@shared/protocol'
import type { RunningApp } from '../ports'

export type ComputerErrorClass =
  | 'bad_input'
  | 'off'
  | 'plan_mode'
  | 'user_declined'
  | 'busy'
  | 'no_permission'
  | 'not_allowed'
  | 'own_app'
  | 'not_found'
  | 'failed'
  | 'stopped'

export class ComputerToolError extends Error {
  public constructor(
    public readonly errorClass: ComputerErrorClass,
    text: string
  ) {
    super(text)
    this.name = 'ComputerToolError'
  }
}

const fail = (errorClass: ComputerErrorClass, text: string): ComputerToolError => new ComputerToolError(errorClass, text)

const PERMISSION: Record<ComputerPermission, string> = { accessibility: 'Accessibility', screen: 'Screen Recording' }

export const CHILD_REFUSAL = 'Only the main conversation can use the computer. Return what you want done on it.'

const REQUEST_FIRST = 'Call request_access with its name first.'

export const computerError = {
  badInput: (text: string) => fail('bad_input', text),
  off: () => fail('off', 'Computer use is off in Settings. The user can turn it on there.'),
  turnedOff: () => fail('off', 'The user turned computer use off. Carry on without it.'),
  notNow: () => fail('user_declined', "The user didn't turn computer use on this time. Carry on without it."),
  planMode: () => fail('plan_mode', "Computer use isn't available in plan mode."),
  busy: (title: string) =>
    fail('busy', `Another conversation ("${title}") is using the computer. Try again after it finishes, or carry on without it.`),
  noPermission: (missing: readonly ComputerPermission[]) =>
    fail(
      'no_permission',
      `Vexis doesn't have macOS ${missing.map((p) => PERMISSION[p]).join(' and ')} permission yet. The user can grant it in System Settings › Privacy & Security; after Screen Recording macOS may need Vexis reopened.`
    ),
  declinedApps: (names: string) => fail('user_declined', `The user didn't allow ${names}.`),
  ownApp: () => fail('own_app', "That is Vexis, the app you are running in. It can't be used by computer use."),
  noAppAt: (x: number, y: number) => fail('not_found', `There is no app window at (${x}, ${y}). Take a screenshot to see the screen.`),
  notAllowedAt: (app: RunningApp, x: number, y: number) =>
    fail('not_allowed', `${app.name} is at (${x}, ${y}) and isn't allowed in this conversation. ${REQUEST_FIRST}`),
  notAllowedFront: (app: RunningApp | undefined) =>
    fail(
      'not_allowed',
      app
        ? `${app.name} is in front and isn't allowed in this conversation. ${REQUEST_FIRST} Or bring an allowed app to the front with open_app.`
        : 'No app is in front. Bring an allowed app to the front with open_app.'
    ),
  notAllowedName: (name: string) => fail('not_allowed', `${name} isn't allowed in this conversation. ${REQUEST_FIRST}`),
  systemKey: (combo: string) =>
    fail('not_allowed', `${combo} opens a system control, which computer use doesn't press. Use open_app to reach another app.`),
  noEscape: () =>
    fail('failed', "Another app holds the Esc key, so the user couldn't stop computer use with it. Carry on without the computer."),
  noSuchApp: (name: string) => fail('not_found', `There is no app named ${name}. list_apps shows the running ones.`),
  failed: (message: string) => fail('failed', `The computer didn't respond: ${message}`),
  stopped: () => fail('stopped', 'Stopped.')
}
