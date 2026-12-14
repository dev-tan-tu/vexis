// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AUTO_COMPACT_CEILING_FLOOR, isCompactStop } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { HandlerContext, HandlersFor } from '../handler-context'

const slog = logger('ipc/settings')

function withoutIllegalCeiling<T extends { autoCompactCeiling?: number | null }>(patch: T, scope: string): T {
  const n = patch.autoCompactCeiling
  if (typeof n !== 'number' || n === 0 || n >= AUTO_COMPACT_CEILING_FLOOR) return patch
  slog.warn(`${scope}: rejected autoCompactCeiling=${n} (below the ${AUTO_COMPACT_CEILING_FLOOR} floor)`)
  const { autoCompactCeiling: _rejected, ...rest } = patch
  return rest as T
}

const STOP_KEYS = { compactAt: undefined, codexCompactAt: 'codex', antigravityCompactAt: 'antigravity', museCompactAt: 'muse' } as const
type StopKey = keyof typeof STOP_KEYS
type StopPatch = { [K in StopKey]?: number | null | undefined }

function withoutIllegalStop<T extends StopPatch>(patch: T, scope: string): T {
  const bad = (Object.keys(STOP_KEYS) as StopKey[]).filter((k) => patch[k] != null && !isCompactStop(patch[k], STOP_KEYS[k]))
  if (!bad.length) return patch
  slog.warn(`${scope}: rejected ${bad.map((k) => `${k}=${patch[k]}`).join(', ')} (not a compaction stop)`)
  return Object.fromEntries(Object.entries(patch).filter(([k]) => !bad.includes(k as StopKey))) as T
}

const legal = <T extends StopPatch & { autoCompactCeiling?: number | null }>(patch: T, scope: string): T =>
  withoutIllegalStop(withoutIllegalCeiling(patch, scope), scope)

export function settingsHandlers(
  ctx: HandlerContext
): HandlersFor<'getSettings' | 'getLocale' | 'saveSettings' | 'saveProjectSettings' | 'saveSessionOptions' | 'saveSessionOrder'> {
  return {
    getSettings: () => ctx.settingsStore.getSettings(),
    getLocale: () => ctx.locales.locale(),
    saveSettings: (raw) => {
      const { codexBinaryPath: dropped, museBinaryPath: droppedMuse, ...patch } = raw
      if (dropped !== undefined || droppedMuse !== undefined) slog.warn('app: dropped binaryPath (only the Engines dialog sets it)')
      const settings = legal(patch, 'app')
      const next = ctx.settingsStore.saveSettings(settings)
      if ('worktreeSandboxEnabled' in settings) {
        process.env.SHANFLOW_WORKTREE_SANDBOX = next.worktreeSandboxEnabled ? '1' : '0'
      }
      if ('museProxyUrl' in settings || 'museProxyToken' in settings || 'museProfile' in settings) {
        ctx.museEngine?.binaryChanged?.()
      }
      if ('autoCompactCeiling' in settings) ctx.manager.engine.autoCompactCeilingChanged()
      if ('autoCompactIdle' in settings) ctx.manager.engine.reArmAllAutoCompact()
      if ('language' in settings) ctx.locales.languageSaved()
      ctx.reconcileLocalHistory()
      return next
    },
    saveProjectSettings: (projectId: string, raw) => {
      const patch = legal(raw, `project ${projectId}`)
      ctx.settingsStore.saveProjectSettings(projectId, patch)
      if ('autoCompactCeiling' in patch) ctx.manager.engine.autoCompactCeilingChanged({ projectId })
      if ('autoCompactIdle' in patch) ctx.manager.engine.reArmAllAutoCompact()
      ctx.reconcileLocalHistory()
    },
    saveSessionOptions: (sessionId: string, raw) => {
      const patch = legal(raw, `session ${sessionId}`)
      ctx.settingsStore.saveSessionOptions(sessionId, patch)
      if ('autoCompactCeiling' in patch) ctx.manager.engine.autoCompactCeilingChanged({ sessionId })
      if ('autoCompactIdle' in patch) ctx.manager.engine.reArmAutoCompact(sessionId)
    },
    saveSessionOrder: (projectId: string, orderedIds: string[]) => {
      ctx.sessionStore.saveSessionOrder(projectId, orderedIds)
    }
  }
}
