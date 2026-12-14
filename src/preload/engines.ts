// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, EngineApi } from '@shared/protocol'
import { command } from './command'

export const engineCommands: { [K in keyof EngineApi]: BridgeFn<K> } = {
  getEngineAuth: command('getEngineAuth'),
  getClaudeReleaseNotes: command('getClaudeReleaseNotes'),
  getClaudeAuth: command('getClaudeAuth'),
  getClaudeSignIn: command('getClaudeSignIn'),
  startClaudeConsoleSignIn: command('startClaudeConsoleSignIn'),
  claudeSignInLink: command('claudeSignInLink'),
  submitClaudeSignInCode: command('submitClaudeSignInCode'),
  cancelClaudeSignIn: command('cancelClaudeSignIn'),
  startClaudeSignInTerminal: command('startClaudeSignInTerminal'),
  signOutClaude: command('signOutClaude'),
  signOutCodex: command('signOutCodex'),
  signInTerminalLink: command('signInTerminalLink'),
  claudeCodeFound: command('claudeCodeFound'),
  startCodexSignIn: command('startCodexSignIn'),
  codexSignInEnd: command('codexSignInEnd'),
  cancelCodexSignIn: command('cancelCodexSignIn'),
  chooseEngineBinary: command('chooseEngineBinary'),
  clearEngineBinary: command('clearEngineBinary'),
  downloadEngine: command('downloadEngine'),
  cancelEngineDownload: command('cancelEngineDownload'),
  startAgySignInTerminal: command('startAgySignInTerminal'),
  startEngineSignInTerminal: command('startEngineSignInTerminal'),
  getEngineLimits: command('getEngineLimits'),
  getEngineLimitHistory: command('getEngineLimitHistory'),
  approveAutoDenial: command('approveAutoDenial')
}
