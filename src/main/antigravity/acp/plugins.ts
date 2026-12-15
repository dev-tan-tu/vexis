// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import type { EngineSkill, PluginCatalog, PluginInstalled, PluginMarketplace, PluginOffer, PluginPart, PluginPartKind, PluginRoster, PluginView } from '@shared/protocol'
import type { EnginePlugins } from '../../ports'
import type { SpawnedAgy } from './process'
import { runAgyCommand } from './usage'

export const AGY_PLUGIN_LIST_ARGV: readonly string[] = ['plugin', 'list', '--json']

const FRESH_MS = 30_000
const MARKETPLACE = 'Installed'

export interface AgyPluginsDeps {
  spawn(argv: string[], cwd: string): SpawnedAgy
  now?: () => number
  timeouts?: Timeouts
}

type Timeouts = { run: number; install: number; quick?: number }

export interface AgyPluginEntry {
  name: string
  enabled: boolean
  version?: string
  source?: string
  title?: string
  description?: string
  iconDataUrl?: string
  suggestedPrompts?: string[]
  skills: Array<{ name: string; description?: string }>
  parts: PluginPart[]
}

const iconDataCache = new Map<string, string | null>()

function readPluginManifestMeta(pluginPath: string): {
  title?: string
  description?: string
  iconDataUrl?: string
  suggestedPrompts?: string[]
} {
  try {
    const manifestFile = join(pluginPath, 'plugin.json')
    if (!existsSync(manifestFile)) return {}
    const parsed = JSON.parse(readFileSync(manifestFile, 'utf8')) as {
      displayName?: unknown
      description?: unknown
      logo?: unknown
      suggestedPrompts?: unknown
    }
    const title = typeof parsed.displayName === 'string' && parsed.displayName.trim() ? parsed.displayName.trim() : undefined
    const description =
      typeof parsed.description === 'string' && parsed.description.trim() ? parsed.description.trim() : undefined
    const suggestedPrompts = Array.isArray(parsed.suggestedPrompts)
      ? parsed.suggestedPrompts.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).slice(0, 4)
      : undefined
    let iconDataUrl: string | undefined
    if (typeof parsed.logo === 'string' && parsed.logo.trim()) {
      const logoPath = join(pluginPath, parsed.logo.trim())
      if (iconDataCache.has(logoPath)) {
        iconDataUrl = iconDataCache.get(logoPath) ?? undefined
      } else if (existsSync(logoPath)) {
        try {
          const st = statSync(logoPath)
          if (st.size > 0 && st.size <= 256 * 1024) {
            const ext = extname(logoPath).toLowerCase()
            const mime =
              ext === '.svg'
                ? 'image/svg+xml'
                : ext === '.jpg' || ext === '.jpeg'
                  ? 'image/jpeg'
                  : ext === '.webp'
                    ? 'image/webp'
                    : 'image/png'
            iconDataUrl = `data:${mime};base64,${readFileSync(logoPath).toString('base64')}`
            iconDataCache.set(logoPath, iconDataUrl)
          } else {
            iconDataCache.set(logoPath, null)
          }
        } catch {
          iconDataCache.set(logoPath, null)
        }
      }
    }
    return {
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(iconDataUrl ? { iconDataUrl } : {}),
      ...(suggestedPrompts?.length ? { suggestedPrompts } : {})
    }
  } catch {
    return {}
  }
}

type Named = { name: string; description?: string }

const leafOf = (p: string): string | undefined =>
  p
    .replace(/[\\/]SKILL\.md$/i, '')
    .split(/[\\/]/)
    .filter(Boolean)
    .pop()

function namesOf(v: unknown): Named[] {
  if (Array.isArray(v)) {
    return v.flatMap((x): Named[] => {
      const o = (typeof x === 'string' ? { path: x } : x) as { name?: unknown; path?: unknown; description?: unknown } | null
      const name = typeof o?.name === 'string' ? o.name : typeof o?.path === 'string' ? leafOf(o.path) : undefined
      if (!name) return []
      return [{ name, ...(typeof o?.description === 'string' ? { description: o.description } : {}) }]
    })
  }
  return v && typeof v === 'object' ? Object.keys(v).map((name) => ({ name })) : []
}

const PART_KEYS: Array<[string, PluginPartKind]> = [
  ['skills', 'skills'],
  ['agents', 'agents'],
  ['mcpServers', 'mcpServers'],
  ['hooks', 'hooks']
]

export function parseAgyPlugins(stdout: string): AgyPluginEntry[] {
  let raw: unknown
  try {
    raw = JSON.parse(stdout)
  } catch {
    throw new Error('agy plugin list gave no list')
  }
  const list = Array.isArray(raw) ? raw : (raw as { plugins?: unknown } | null)?.plugins
  if (!Array.isArray(list)) throw new Error('agy plugin list gave no list')
  return list.flatMap((item): AgyPluginEntry[] => {
    const e = (item ?? {}) as Record<string, unknown>
    if (typeof e.name !== 'string') return []
    const parts = PART_KEYS.flatMap(([key, kind]) => namesOf(e[key]).map((n): PluginPart => ({ kind, ...n })))
    const meta = typeof e.path === 'string' && e.path.trim() ? readPluginManifestMeta(e.path.trim()) : {}
    const source = typeof e.source === 'string' && e.source.trim() ? e.source.trim() : undefined
    return [
      {
        name: e.name,
        enabled: e.enabled !== false,
        ...(typeof e.version === 'string' ? { version: e.version } : {}),
        ...(source ? { source } : {}),
        ...meta,
        skills: namesOf(e.skills),
        parts
      }
    ]
  })
}

const viewOf = (e: AgyPluginEntry): PluginView => ({
  id: e.name,
  name: e.name,
  marketplace: e.source || MARKETPLACE,
  ...(e.title ? { title: e.title } : {}),
  ...(e.description ? { description: e.description } : {}),
  ...(e.version ? { version: e.version } : {}),
  ...(e.source ? { source: e.source } : {}),
  ...(e.iconDataUrl ? { iconDataUrl: e.iconDataUrl } : {}),
  ...(e.suggestedPrompts?.length ? { suggestedPrompts: e.suggestedPrompts } : {}),
  enabled: e.enabled,
  parts: e.parts
})

const lastLine = (text: string): string | undefined =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .pop()

export class AgyPlugins implements EnginePlugins {
  private readonly read = new Map<string, { at: number; list: AgyPluginEntry[] }>()
  private readonly inFlight = new Map<string, Promise<AgyPluginEntry[]>>()
  private gen = 0

  public constructor(private readonly deps: AgyPluginsDeps) {}

  public async roster(cwd: string): Promise<PluginRoster> {
    const list = await this.list(cwd)
    return {
      engine: 'antigravity',
      marketplaces: list.length ? [{ name: MARKETPLACE, plugins: list.map(viewOf) }] : [],
      capabilities: { hookTrust: false }
    }
  }

  public async catalog(cwd: string): Promise<PluginCatalog> {
    const installed = await this.list(cwd).catch((): AgyPluginEntry[] => [])
    const installedNames = new Set(installed.map((p) => p.name))
    const mpRoot = join(homedir(), '.gemini', 'antigravity', 'cache', 'marketplaces')
    const marketplaces: Array<PluginMarketplace<PluginOffer>> = []
    if (existsSync(mpRoot)) {
      try {
        for (const dir of readdirSync(mpRoot, { withFileTypes: true })) {
          if (!dir.isDirectory()) continue
          const file = join(mpRoot, dir.name, 'marketplace.json')
          if (!existsSync(file)) continue
          try {
            const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
              name?: string
              plugins?: Array<{
                name?: string
                displayName?: string
                version?: string
                description?: string
                logo?: string
              }>
            }
            const mpName = parsed.name?.trim() || dir.name
            const offers: PluginOffer[] = (parsed.plugins ?? [])
              .filter((p): p is { name: string; displayName?: string; version?: string; description?: string; logo?: string } =>
                typeof p?.name === 'string' && p.name.trim().length > 0
              )
              .map((p) => ({
                id: `${p.name}@${mpName}`,
                name: p.name,
                marketplace: mpName,
                ...(p.displayName ? { title: p.displayName } : {}),
                ...(p.description ? { description: p.description } : {}),
                ...(p.version ? { version: p.version } : {}),
                ...(p.logo && /^https?:\/\//i.test(p.logo) ? { iconUrl: p.logo } : {}),
                installed: installedNames.has(p.name)
              }))
            if (offers.length) {
              const title =
                mpName === 'antigravity-plugins-official'
                  ? 'Antigravity Official'
                  : mpName === 'antigravity-plugins-partners'
                    ? 'Antigravity Partners'
                    : mpName
              marketplaces.push({ name: mpName, title, plugins: offers })
            }
          } catch {
            /* skip malformed marketplace.json */
          }
        }
      } catch {
        /* ignore */
      }
    }
    return { engine: 'antigravity', marketplaces }
  }

  public setEnabled(cwd: string, id: string, enabled: boolean): Promise<void> {
    return this.change(cwd, enabled ? 'enable' : 'disable', id, this.timeouts().run).then(() => undefined)
  }

  public install(cwd: string, id: string): Promise<PluginInstalled> {
    return this.change(cwd, 'install', id, this.timeouts().install).then(() => ({ signIns: [] }))
  }

  public uninstall(cwd: string, id: string): Promise<void> {
    return this.change(cwd, 'uninstall', id, this.timeouts().run).then(() => undefined)
  }

  public trustHooks(): Promise<void> {
    return Promise.reject(new Error('Antigravity has no hook trust step'))
  }

  public skills(cwd: string, quick = false): Promise<EngineSkill[]> {
    const kept = this.read.get(cwd)
    const fresh = kept && this.now() - kept.at < FRESH_MS
    const read = fresh ? Promise.resolve(kept.list) : this.list(cwd).catch((): AgyPluginEntry[] => [])
    const shown = !quick || fresh ? read : kept ? Promise.resolve(kept.list) : Promise.race([read, this.quickWait()])
    return shown.then((entries) =>
      entries
        .filter((e) => e.enabled)
        .flatMap((e) =>
          e.skills.map((s): EngineSkill => ({ name: s.name, description: s.description ?? '', scope: 'user', path: `plugin:${e.name}/${s.name}`, enabled: true, plugin: e.name, readOnly: true }))
        )
    )
  }

  private list(cwd: string): Promise<AgyPluginEntry[]> {
    const running = this.inFlight.get(cwd)
    if (running) return running
    const at = this.now()
    const gen = this.gen
    const read = this.run(cwd, [...AGY_PLUGIN_LIST_ARGV], this.timeouts().run)
      .then(parseAgyPlugins)
      .then((list) => {
        if (gen === this.gen) this.read.set(cwd, { at, list })
        return list
      })
      .finally(() => {
        if (this.inFlight.get(cwd) === read) this.inFlight.delete(cwd)
      })
    this.inFlight.set(cwd, read)
    return read
  }

  private change(cwd: string, verb: string, id: string, timeoutMs: number): Promise<string> {
    if (id.startsWith('-')) return Promise.reject(new Error(`“${id}” isn’t a plugin name.`))
    return this.run(cwd, ['plugin', verb, id], timeoutMs).finally(() => {
      this.gen++
      this.read.clear()
      this.inFlight.clear()
    })
  }

  private async run(cwd: string, argv: string[], timeoutMs: number): Promise<string> {
    const agy = this.deps.spawn(argv, cwd)
    let err = ''
    agy.onStderr?.((c) => (err += c))
    const { code, stdout } = await runAgyCommand(agy, timeoutMs)
    if (code === 0) return stdout
    if (code === null) throw new Error('Antigravity took too long to respond.')
    throw new Error(lastLine(err)?.replace(/^Error:\s*/, '') ?? lastLine(stdout) ?? `agy plugin failed (exit ${code}).`)
  }

  private timeouts(): Timeouts {
    return this.deps.timeouts ?? { run: 30_000, install: 180_000 }
  }

  private quickWait(): Promise<AgyPluginEntry[]> {
    return new Promise((r) => setTimeout(() => r([]), this.timeouts().quick ?? 1_500))
  }

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }
}
