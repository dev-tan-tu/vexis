// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { AgyProfileSchema, type AgyProfile } from '../antigravity/acp/agy-profile'
import { atomicWriteSync } from '../platform/atomic-write'
import { logger } from '../platform/logger'

const log = logger('acp/engine-packs')

export const AcpProfileSchema = AgyProfileSchema
export type AcpProfile = AgyProfile

export const EnginePackModelSchema = z
  .object({
    value: z.string().min(1),
    name: z.string().min(1),
    description: z.string().optional(),
    current: z.literal(true).optional()
  })
  .strict()

export const EnginePackSchema = z
  .object({
    id: z
      .string()
      .min(2)
      .max(32)
      .regex(/^[a-z][a-z0-9-]*$/, 'Pack id must be lowercase alphanumeric/hyphen'),
    name: z.string().min(1).max(64),
    binary: z.string().min(1),
    acpArgs: z.array(z.string()).default(['acp']),
    envVar: z.string().optional(),
    installCmd: z
      .object({
        posix: z.string().optional(),
        windows: z.string().optional()
      })
      .strict()
      .optional(),
    authCommand: z.array(z.string()).optional(),
    description: z.string().optional(),
    enabled: z.boolean().default(true),
    defaultModels: z.array(EnginePackModelSchema).default([]),
    profile: AgyProfileSchema.partial().optional()
  })
  .strict()

export type EnginePack = z.infer<typeof EnginePackSchema>

export interface LoadedEnginePack {
  pack: EnginePack
  sourcePath: string
  origin: 'userData' | 'home' | 'builtin-template'
  valid: boolean
  error?: string | undefined
}

export const BUILTIN_PACK_TEMPLATES: readonly EnginePack[] = [
  {
    id: 'muse-code',
    name: 'Muse Code (Template)',
    binary: 'muse',
    acpArgs: ['acp'],
    envVar: 'SHANFLOW_MUSE_BIN',
    installCmd: {
      posix: 'curl -fsSL https://dev.meta.ai/install.sh | bash',
      windows: 'irm https://dev.meta.ai/install.ps1 | iex'
    },
    authCommand: [],
    description: 'Meta Muse Code ACP pack (Muse Spark & Muse Ember).',
    enabled: true,
    defaultModels: [
      { value: 'muse-spark-1.3', name: 'Muse Spark 1.3', description: 'Meta flagship coding model', current: true },
      { value: 'muse-ember', name: 'Muse Ember', description: 'High-throughput coding model' }
    ]
  },
  {
    id: 'opencode',
    name: 'OpenCode (ACP)',
    binary: 'opencode',
    acpArgs: ['acp'],
    envVar: 'SHANFLOW_OPENCODE_BIN',
    installCmd: {
      posix: 'curl -fsSL https://opencode.ai/install | bash'
    },
    description: 'OpenCode terminal agent over standard ACP.',
    enabled: false,
    defaultModels: []
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI (ACP)',
    binary: 'gemini',
    acpArgs: ['--experimental-acp'],
    envVar: 'SHANFLOW_GEMINI_BIN',
    installCmd: {
      posix: 'npm install -g @google/gemini-cli'
    },
    description: 'Google Gemini CLI over Agent Client Protocol.',
    enabled: false,
    defaultModels: []
  }
]

const PACK_ID_SAFE = /^[a-z][a-z0-9-]*$/

export class EnginePackStore {
  private readonly dirs: Array<{ dir: string; origin: 'userData' | 'home' }>

  public constructor(userDataEnginesDir: string, homeEnginesDir?: string) {
    this.dirs = [
      { dir: userDataEnginesDir, origin: 'userData' },
      ...(homeEnginesDir && homeEnginesDir !== userDataEnginesDir ? [{ dir: homeEnginesDir, origin: 'home' as const }] : [])
    ]
  }

  public primaryDir(): string {
    return this.dirs[0]!.dir
  }

  public list(): LoadedEnginePack[] {
    const out: LoadedEnginePack[] = []
    const seen = new Set<string>()
    for (const { dir, origin } of this.dirs) {
      if (!existsSync(dir)) continue
      let files: string[]
      try {
        files = readdirSync(dir).filter((f) => f.endsWith('.json'))
      } catch {
        continue
      }
      for (const file of files) {
        const sourcePath = join(dir, file)
        try {
          const raw = JSON.parse(readFileSync(sourcePath, 'utf8')) as unknown
          const parsed = EnginePackSchema.safeParse(raw)
          if (!parsed.success) {
            const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
            log.warn(`invalid engine pack ${sourcePath}: ${msg}`)
            out.push({
              pack: {
                id: file.replace(/\.json$/, ''),
                name: file.replace(/\.json$/, ''),
                binary: '',
                acpArgs: ['acp'],
                enabled: false,
                defaultModels: []
              },
              sourcePath,
              origin,
              valid: false,
              error: msg
            })
            continue
          }
          if (seen.has(parsed.data.id)) continue
          seen.add(parsed.data.id)
          out.push({ pack: parsed.data, sourcePath, origin, valid: true })
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          log.warn(`failed reading engine pack ${sourcePath}: ${msg}`)
          out.push({
            pack: {
              id: file.replace(/\.json$/, ''),
              name: file.replace(/\.json$/, ''),
              binary: '',
              acpArgs: ['acp'],
              enabled: false,
              defaultModels: []
            },
            sourcePath,
            origin,
            valid: false,
            error: msg
          })
        }
      }
    }
    return out
  }

  public save(raw: unknown): LoadedEnginePack {
    const pack = EnginePackSchema.parse(raw)
    if (!PACK_ID_SAFE.test(pack.id)) throw new Error(`Invalid engine pack id: ${pack.id}`)
    const dir = this.primaryDir()
    mkdirSync(dir, { recursive: true })
    const sourcePath = join(dir, `${pack.id}.json`)
    atomicWriteSync(sourcePath, `${JSON.stringify(pack, null, 2)}\n`)
    return { pack, sourcePath, origin: 'userData', valid: true }
  }

  public remove(packId: string): boolean {
    if (!PACK_ID_SAFE.test(packId)) return false
    let removed = false
    for (const { dir } of this.dirs) {
      const target = join(dir, `${packId}.json`)
      if (existsSync(target)) {
        rmSync(target, { force: true })
        removed = true
      }
    }
    return removed
  }
}
