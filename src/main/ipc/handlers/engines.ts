// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { dialog } from 'electron'
import { codexThreadId, isCodexSession } from '@shared/codex'
import { existsSync, mkdirSync } from 'fs'
import { homedir } from 'os'
import { playgroundPath, shanflowHomePath } from '@shared/playground'
import {
  AGY_SIGN_IN_TERMINAL,
  CLAUDE_SIGN_IN_TERMINAL,
  MUSE_SIGN_IN_TERMINAL,
  type EngineAuth,
  type EngineTerminalRun,
  type ExternalEngine,
  type OpenTerminalResult
} from '@shared/protocol'
import { limitFeed, requireExternalEngine } from '../../ports'
import { fetchClaudeChangelog } from '../../engine/claude-changelog'
import { logger } from '../../platform/logger'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { pluginHandlers, type PluginCommand } from './plugins'
import { mainT } from '../../i18n/main-translator'

type EngineCommand =
  | 'getEngineAuth'
  | 'getClaudeAuth'
  | 'getClaudeSignIn'
  | 'signOutClaude'
  | 'startClaudeConsoleSignIn'
  | 'claudeSignInLink'
  | 'submitClaudeSignInCode'
  | 'cancelClaudeSignIn'
  | 'startClaudeSignInTerminal'
  | 'signInTerminalLink'
  | 'claudeCodeFound'
  | 'startCodexSignIn'
  | 'codexSignInEnd'
  | 'cancelCodexSignIn'
  | 'signOutCodex'
  | 'cancelEngineDownload'
  | 'chooseEngineBinary'
  | 'clearEngineBinary'
  | 'downloadEngine'
  | 'startAgySignInTerminal'
  | 'startEngineSignInTerminal'
  | 'getEngineLimits'
  | 'getEngineLimitHistory'
  | 'approveAutoDenial'
  | 'getClaudeReleaseNotes'

const elog = logger('ipc/engines')
const SIGN_IN_TERMINAL = new RegExp(`^(${CLAUDE_SIGN_IN_TERMINAL}|${AGY_SIGN_IN_TERMINAL}|${MUSE_SIGN_IN_TERMINAL})-`)

function rootThreadId(ctx: HandlerContext, sessionId: string): string | undefined {
  const session = ctx.sessionStore.getSession(sessionId)
  if (!session?.agentSessionId || !isCodexSession(session)) return undefined
  return codexThreadId(session.agentSessionId)
}

function setBinary(ctx: HandlerContext, engine: ExternalEngine, binaryPath: string | undefined): Promise<EngineAuth> {
  if (engine === 'muse') {
    ctx.settingsStore.saveSettings({ museBinaryPath: binaryPath })
    elog.info(binaryPath === undefined ? 'muse binary: automatic' : 'muse binary: chosen in Settings')
    const port = requireExternalEngine(ctx, 'muse')
    return port.binaryChanged ? port.binaryChanged() : port.auth('restart')
  }
  ctx.settingsStore.saveSettings({ codexBinaryPath: binaryPath })
  elog.info(binaryPath === undefined ? 'codex binary: automatic' : 'codex binary: chosen in Settings')
  return ctx.codexEngine.binaryChanged()
}

function sheetFolder(ctx: HandlerContext, projectId: string | undefined): string {
  const project = projectId === undefined ? undefined : ctx.projectStore.getProject(projectId)?.path
  if (project && existsSync(project)) return project
  const playground = playgroundPath(homedir(), process.platform)
  if (existsSync(playground)) return playground
  const own = shanflowHomePath(homedir(), process.platform)
  mkdirSync(own, { recursive: true })
  return own
}

function engineSignInTerminal(
  ctx: HandlerContext,
  engineId: ExternalEngine,
  grid: { cols: number; rows: number },
  run: EngineTerminalRun = 'login',
  projectId?: string
): OpenTerminalResult {
  const engine = requireExternalEngine(ctx, engineId)
  const command = engine.signInCommand?.(run)
  if (!command) return { unavailable: true, reason: 'spawn-failed' }
  const bucket = engineId === 'muse' ? MUSE_SIGN_IN_TERMINAL : AGY_SIGN_IN_TERMINAL
  const terms = ctx.terminalManager
  const res = terms.runCommand(bucket, command.cwd ?? sheetFolder(ctx, projectId), grid, { command })
  if ('terminalId' in res) {
    const { terminalId } = res
    const shown = (): string | null => terms.entry(bucket, terminalId)?.screen.read(grid.rows).text ?? null
    engine.driveSignInTerminal?.(run, { shown, type: (data) => terms.input({ terminalId, kind: 'data', data }) })
  }
  return res
}

export function engineHandlers(ctx: HandlerContext): HandlersFor<EngineCommand | PluginCommand> {
  return {
    ...pluginHandlers(ctx),
    getEngineAuth: (engine, recheck) => requireExternalEngine(ctx, engine).auth(recheck),
    getClaudeAuth: () => ctx.claudeAuth(),
    getClaudeSignIn: (recheck) => ctx.claudeSignIn.status(recheck),
    signOutClaude: () => ctx.claudeSignIn.signOut(),
    startClaudeConsoleSignIn: async () => {
      const outcome = await ctx.claudeSignIn.startConsole()
      if ('reason' in outcome) ctx.analytics.count('signIn.consoleFailed', { why: outcome.reason })
      return outcome
    },
    claudeSignInLink: async () => ctx.claudeSignIn.link(),
    submitClaudeSignInCode: async (code) => ctx.claudeSignIn.submitCode(code),
    cancelClaudeSignIn: async () => ctx.claudeSignIn.cancel(),
    startClaudeSignInTerminal: async (grid, projectId) =>
      ctx.terminalManager.runCommand(CLAUDE_SIGN_IN_TERMINAL, sheetFolder(ctx, projectId), grid, {
        command: ctx.claudeSignIn.terminalCommand(),
        onEnd: (end) => {
          const why = ctx.claudeSignIn.terminalEnded(end)
          if (why) ctx.analytics.count('signIn.claudeCodeFailed', { why })
        }
      }),
    signInTerminalLink: async (terminalId) => (SIGN_IN_TERMINAL.test(terminalId) ? ctx.terminalManager.lastLink(terminalId) : null),
    claudeCodeFound: async () => ctx.claudeSignIn.claudeCodeFound(),
    startCodexSignIn: (start) => ctx.codexEngine.signIn.start(start),
    codexSignInEnd: () => ctx.codexEngine.signIn.ended(),
    cancelCodexSignIn: () => ctx.codexEngine.signIn.cancel(),
    signOutCodex: () => ctx.codexEngine.signIn.signOut(),
    getClaudeReleaseNotes: fetchClaudeChangelog,
    chooseEngineBinary: async (engine) => {
      const picked = await dialog.showOpenDialog(ctx.getMainWindow()!, {
        properties: ['openFile', 'showHiddenFiles'],
        title: engine === 'muse' ? 'Choose Muse CLI binary' : mainT().t('main.dialog.chooseCodexCli.title')
      })
      const path = picked.filePaths[0]
      return picked.canceled || !path ? requireExternalEngine(ctx, engine).auth() : setBinary(ctx, engine, path)
    },
    clearEngineBinary: (engine) => setBinary(ctx, engine, undefined),
    downloadEngine: (engine) => {
      const port = requireExternalEngine(ctx, engine)
      return port.install ? port.install() : port.auth()
    },
    cancelEngineDownload: async (engine) => requireExternalEngine(ctx, engine).cancelInstall?.(),
    startAgySignInTerminal: async (grid, run, projectId) => engineSignInTerminal(ctx, 'antigravity', grid, run, projectId),
    startEngineSignInTerminal: async (engine, grid, run, projectId) => engineSignInTerminal(ctx, engine, grid, run, projectId),
    getEngineLimits: async (engine) => (await limitFeed(ctx, engine)?.limits()) ?? null,
    getEngineLimitHistory: (engine) => (engine === 'codex' ? ctx.codexEngine.limitHistory() : []),
    approveAutoDenial: async (sessionId, denialId) => {
      const threadId = rootThreadId(ctx, sessionId)
      return threadId === undefined ? 'unavailable' : ctx.codexEngine.approveDeniedAction(denialId, threadId)
    }
  }
}
