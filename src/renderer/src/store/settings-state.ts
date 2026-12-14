// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AppSettings } from '@shared/protocol'
import { CODEX_DEFAULT_MODEL, CODEX_DEFAULT_THINKING } from '@shared/codex'
import type { State } from './types'

export function settingsState(settings: AppSettings): Partial<State> {
  return {
    themePref: settings.themePref,
    density: settings.density,
    appFontScale: settings.appFontScale,
    uiFontSize: settings.uiFontSize,
    contentFontSize: settings.contentFontSize,
    codeFontSize: settings.codeFontSize,
    mutedTextContrast: settings.mutedTextContrast,
    model: settings.model,
    permissionMode: settings.permissionMode,
    thinking: settings.thinking,
    codexModel: settings.codexModel ?? CODEX_DEFAULT_MODEL,
    codexThinking: settings.codexThinking ?? CODEX_DEFAULT_THINKING,
    antigravityModel: settings.antigravityModel,
    antigravityThinking: settings.antigravityThinking,
    museModel: settings.museModel,
    museThinking: settings.museThinking,
    museProxyUrl: settings.museProxyUrl ?? '',
    museProxyToken: settings.museProxyToken ?? '',
    museProfile: settings.museProfile ?? 'default',
    museProfiles: settings.museProfiles ?? [],
    codexCompactAt: settings.codexCompactAt ?? 0,
    antigravityCompactAt: settings.antigravityCompactAt ?? 0,
    museCompactAt: settings.museCompactAt ?? 0,
    verificationGateEnabled: settings.verificationGateEnabled ?? false,
    verificationGateMaxRetries: settings.verificationGateMaxRetries ?? 2,
    verificationGateCommand: settings.verificationGateCommand ?? '',
    worktreeSandboxEnabled: settings.worktreeSandboxEnabled ?? false,
    sessionHibernateAfterMin: settings.sessionHibernateAfterMin ?? 15,
    outputStyle: settings.outputStyle ?? '',
    newSessionEngine: settings.newSessionEngine ?? 'claude',
    autoCompactIdle: settings.autoCompactIdle,
    autoCompactCeiling: settings.autoCompactCeiling,
    suggestNextSteps: settings.suggestNextSteps ?? true,
    thinkingDisplay: settings.thinkingDisplay,
    notifyOnNeedsYou: settings.notifyOnNeedsYou,
    notifyOnTurnEnd: settings.notifyOnTurnEnd,
    workedSections: settings.workedSections,
    statusMark: settings.statusMark ?? 'animated',
    sessionEngineIcons: settings.sessionEngineIcons ?? 'hover',
    revealOpenedSession: settings.revealOpenedSession ?? true,
    showOutsideWorktrees: settings.showOutsideWorktrees ?? false,
    helperModel: settings.helperModel,
    sessionSort: settings.sessionSort
  }
}
