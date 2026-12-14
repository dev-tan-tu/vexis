// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ANTIGRAVITY_CODEC, type AcpCodec } from '../../acp/codec'
import type { SupportedModel } from '@shared/protocol'
import { atomicWriteSync } from '../../platform/atomic-write'
import { logger } from '../../platform/logger'
import type { SessionConfigOption } from './wire/types'

export interface AcpModel {
  value: string
  name: string
  description?: string | undefined
  current?: true | undefined
}

const log = logger('antigravity/acp-models')

const EFFORT: Pick<SupportedModel, 'supportsEffort' | 'supportedEffortLevels'> = { supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh'] }

export function modelsOf(options: readonly SessionConfigOption[] | null | undefined): AcpModel[] {
  const option = options?.find((o) => o.category === 'model')
  return (option?.options ?? []).map((o) => ({
    value: o.value,
    name: o.name,
    ...(o.description ? { description: o.description } : {}),
    ...(o.value === option?.currentValue ? { current: true as const } : {})
  }))
}

export function toSupportedModels(models: readonly AcpModel[], codec: AcpCodec = ANTIGRAVITY_CODEC): SupportedModel[] {
  const defaultEntry: SupportedModel = {
    value: codec.defaultModel,
    displayName: 'Default',
    description: codec.defaultModelDescription,
    ...EFFORT
  }
  const listed = models.filter((m) => codec.modelId(m.value) !== codec.defaultModel)
  const target = listed.find((m) => m.current) ?? listed[0]
  const entry = target ? { ...defaultEntry, resolvedModel: codec.modelId(target.value) } : defaultEntry
  return [entry, ...listed.map((m) => ({ value: codec.modelId(m.value), displayName: m.name, description: m.description ?? '', ...EFFORT }))]
}

export function readModels(file: string): AcpModel[] {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown
    return Array.isArray(raw) ? raw.filter((m): m is AcpModel => typeof (m as AcpModel)?.value === 'string' && typeof (m as AcpModel).name === 'string') : []
  } catch {
    return []
  }
}

export function writeModels(file: string, models: readonly AcpModel[]): void {
  try {
    mkdirSync(dirname(file), { recursive: true })
    atomicWriteSync(file, JSON.stringify(models))
  } catch (err) {
    log.warn(`models not cached: ${err instanceof Error ? err.message : String(err)}`)
  }
}

export const FALLBACK_WINDOW = 1_048_576
