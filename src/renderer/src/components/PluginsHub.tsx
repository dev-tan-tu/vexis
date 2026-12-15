// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AgentEngine, PluginCatalog, PluginOffer, PluginPartKind, PluginRoster, PluginView } from '@shared/protocol'
import { useStore } from '../store'
import { Button, Switch } from './controls'

const PLUGIN_ENGINES: Array<{ id: AgentEngine; label: string; accent: string; bg: string }> = [
  { id: 'antigravity', label: 'Antigravity', accent: '#93c5fd', bg: 'rgba(59,130,246,0.16)' },
  { id: 'claude', label: 'Claude', accent: '#fdba74', bg: 'rgba(251,146,60,0.16)' },
  { id: 'codex', label: 'Codex', accent: '#6ee7b7', bg: 'rgba(52,211,153,0.16)' }
]

interface UnifiedPlugin {
  engine: AgentEngine
  marketplace: string
  plugin: PluginView
}

interface UnifiedOffer {
  engine: AgentEngine
  marketplace: string
  offer: PluginOffer
}

const PART_LABELS: Record<PluginPartKind, string> = {
  skills: 'Skills',
  mcpServers: 'MCP',
  agents: 'Agents',
  hooks: 'Hooks',
  apps: 'Apps',
  scheduledTasks: 'Schedules',
  appTemplates: 'Templates',
  lspServers: 'LSP',
  outputStyles: 'Styles'
}

function engineMeta(engine: AgentEngine) {
  return PLUGIN_ENGINES.find((e) => e.id === engine) ?? PLUGIN_ENGINES[0]!
}

function countParts(plugin: PluginView): Array<{ kind: PluginPartKind; count: number; names: string[] }> {
  const map = new Map<PluginPartKind, string[]>()
  for (const p of plugin.parts) {
    const arr = map.get(p.kind) ?? []
    arr.push(p.name)
    map.set(p.kind, arr)
  }
  return Array.from(map.entries()).map(([kind, names]) => ({ kind, count: names.length, names }))
}

export function PluginsHub(): React.JSX.Element {
  const projects = useStore((s) => s.projects)
  const selectedProjectId = useStore((s) => s.selectedProjectId)
  const startSession = useStore((s) => s.startSession)
  const pluginUiApps = useStore((s) => s.pluginUiApps)
  const openPluginApp = useStore((s) => s.openPluginApp)
  const projectId = selectedProjectId || projects[0]?.id || ''
  const uiAppIds = useMemo(() => new Set(pluginUiApps.map((a) => a.pluginId)), [pluginUiApps])

  const [rosters, setRosters] = useState<Partial<Record<AgentEngine, PluginRoster>>>({})
  const [catalogs, setCatalogs] = useState<Partial<Record<AgentEngine, PluginCatalog>>>({})
  const [mode, setMode] = useState<'installed' | 'marketplace'>('installed')
  const [offerLimit, setOfferLimit] = useState(60)
  const [loading, setLoading] = useState(false)
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [filterEngine, setFilterEngine] = useState<'all' | AgentEngine>('all')
  const [query, setQuery] = useState('')
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [showInstall, setShowInstall] = useState(false)
  const [installEngine, setInstallEngine] = useState<AgentEngine>('antigravity')
  const [installId, setInstallId] = useState('')
  const [installing, setInstalling] = useState(false)

  const loadAll = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const results = await Promise.all(
        PLUGIN_ENGINES.map(async ({ id }) => {
          try {
            const roster = await window.api.pluginRoster(id, projectId)
            return [id, roster] as const
          } catch {
            return [id, undefined] as const
          }
        })
      )
      const next: Partial<Record<AgentEngine, PluginRoster>> = {}
      for (const [id, roster] of results) {
        if (roster) next[id] = roster
      }
      setRosters(next)
    } finally {
      setLoading(false)
    }
  }, [projectId])

  const loadCatalogs = useCallback(async () => {
    if (!projectId) return
    setLoadingCatalog(true)
    try {
      const results = await Promise.all(
        PLUGIN_ENGINES.map(async ({ id }) => {
          try {
            const cat = await window.api.pluginCatalog(id, projectId)
            return [id, cat] as const
          } catch {
            return [id, undefined] as const
          }
        })
      )
      const next: Partial<Record<AgentEngine, PluginCatalog>> = {}
      for (const [id, cat] of results) {
        if (cat) next[id] = cat
      }
      setCatalogs(next)
    } finally {
      setLoadingCatalog(false)
    }
  }, [projectId])

  useEffect(() => {
    void loadAll()
    void loadCatalogs()
  }, [loadAll, loadCatalogs])

  const allPlugins = useMemo<UnifiedPlugin[]>(() => {
    const out: UnifiedPlugin[] = []
    for (const { id: eng } of PLUGIN_ENGINES) {
      const r = rosters[eng]
      if (!r) continue
      for (const m of r.marketplaces) {
        for (const plugin of m.plugins) {
          out.push({ engine: eng, marketplace: m.title || m.name, plugin })
        }
      }
    }
    return out
  }, [rosters])

  const allOffers = useMemo<UnifiedOffer[]>(() => {
    const out: UnifiedOffer[] = []
    for (const { id: eng } of PLUGIN_ENGINES) {
      const c = catalogs[eng]
      if (!c) continue
      for (const m of c.marketplaces) {
        for (const offer of m.plugins) {
          out.push({ engine: eng, marketplace: m.title || m.name, offer })
        }
      }
    }
    return out
  }, [catalogs])

  const countsByEngine = useMemo(() => {
    const source = mode === 'installed' ? allPlugins : allOffers
    const counts: Record<'all' | AgentEngine, number> = {
      all: source.length,
      antigravity: 0,
      claude: 0,
      codex: 0,
      muse: 0
    }
    for (const item of source) counts[item.engine] = (counts[item.engine] ?? 0) + 1
    return counts
  }, [allPlugins, allOffers, mode])

  const visibleOffers = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allOffers.filter((item) => {
      if (filterEngine !== 'all' && item.engine !== filterEngine) return false
      if (!q) return true
      const o = item.offer
      return (
        o.name.toLowerCase().includes(q) ||
        (o.title ?? '').toLowerCase().includes(q) ||
        (o.description ?? '').toLowerCase().includes(q) ||
        item.marketplace.toLowerCase().includes(q)
      )
    })
  }, [allOffers, filterEngine, query])

  const installOffer = async (item: UnifiedOffer) => {
    if (!projectId) return
    const key = `offer:${item.engine}:${item.offer.id}`
    setBusyKey(key)
    setErrorMsg(null)
    try {
      await window.api.installPlugin(item.engine, projectId, item.offer.id)
      await Promise.all([loadAll(), loadCatalogs()])
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyKey(null)
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allPlugins.filter((item) => {
      if (filterEngine !== 'all' && item.engine !== filterEngine) return false
      if (!q) return true
      const p = item.plugin
      return (
        p.name.toLowerCase().includes(q) ||
        (p.title ?? '').toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        item.marketplace.toLowerCase().includes(q) ||
        p.parts.some((part) => part.name.toLowerCase().includes(q))
      )
    })
  }, [allPlugins, filterEngine, query])

  const togglePlugin = async (item: UnifiedPlugin, nextEnabled: boolean) => {
    if (!projectId) return
    const key = `${item.engine}:${item.plugin.id}`
    setBusyKey(key)
    setErrorMsg(null)
    try {
      await window.api.setPluginEnabled(item.engine, projectId, item.plugin.id, nextEnabled)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyKey(null)
    }
  }

  const uninstallPlugin = async (item: UnifiedPlugin) => {
    if (!projectId) return
    const key = `${item.engine}:${item.plugin.id}`
    setBusyKey(key)
    setErrorMsg(null)
    try {
      await window.api.uninstallPlugin(item.engine, projectId, item.plugin.id)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyKey(null)
    }
  }

  const handleInstall = async () => {
    const target = installId.trim()
    if (!target || !projectId) return
    setInstalling(true)
    setErrorMsg(null)
    try {
      await window.api.installPlugin(installEngine, projectId, target)
      setInstallId('')
      setShowInstall(false)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setInstalling(false)
    }
  }

  const launchPrompt = (engine: AgentEngine, prompt: string) => {
    if (!projectId) return
    void startSession(projectId, prompt, { engine })
  }

  return (
    <div
      style={{
        height: '100%',
        overflowY: 'auto',
        padding: '24px 28px 64px',
        maxWidth: 1020,
        margin: '0 auto',
        width: '100%'
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, margin: '0 0 6px', letterSpacing: '-0.02em' }}>Plugins</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted, #8e9bb0)', lineHeight: 1.45 }}>
            Unified plugin manager across Antigravity, Claude Code, and Codex — toggle installed plugins, inspect skills &amp; MCP
            servers, or launch plugin prompts directly.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <Button
            small
            onClick={() => {
              void loadAll()
              void loadCatalogs()
            }}
            disabled={loading || loadingCatalog}
          >
            {loading || loadingCatalog ? 'Refreshing…' : 'Refresh'}
          </Button>
          <Button small onClick={() => setShowInstall((v) => !v)}>
            {showInstall ? 'Close' : '+ Install Custom'}
          </Button>
        </div>
      </div>

      {/* Mode Switcher: Installed vs Marketplace */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, borderBottom: '1px solid var(--border, rgba(255,255,255,0.09))', paddingBottom: 10 }}>
        <button
          type="button"
          onClick={() => setMode('installed')}
          style={{
            height: 34,
            padding: '0 14px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            border: mode === 'installed' ? '1px solid rgba(91,141,239,0.6)' : '1px solid transparent',
            background: mode === 'installed' ? 'rgba(91,141,239,0.16)' : 'transparent',
            color: mode === 'installed' ? '#eef4ff' : 'var(--text-muted, #8e9bb0)'
          }}
        >
          Installed <span style={{ opacity: 0.7 }}>({allPlugins.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('marketplace')}
          style={{
            height: 34,
            padding: '0 14px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            border: mode === 'marketplace' ? '1px solid rgba(91,141,239,0.6)' : '1px solid transparent',
            background: mode === 'marketplace' ? 'rgba(91,141,239,0.16)' : 'transparent',
            color: mode === 'marketplace' ? '#eef4ff' : 'var(--text-muted, #8e9bb0)'
          }}
        >
          Marketplace <span style={{ opacity: 0.7 }}>({allOffers.length})</span>
        </button>
      </div>

      {/* Inline Install Drawer */}
      {showInstall && (
        <div
          style={{
            marginBottom: 18,
            padding: 14,
            borderRadius: 12,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.14))',
            background: 'var(--surface-2, rgba(255,255,255,0.03))',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap'
          }}
        >
          <select
            value={installEngine}
            onChange={(e) => setInstallEngine(e.target.value as AgentEngine)}
            style={{
              width: 150,
              height: 34,
              padding: '0 10px',
              borderRadius: 9,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.14))',
              background: 'var(--surface, #11151e)',
              color: 'var(--text, #eef2fa)',
              fontSize: 13
            }}
          >
            {PLUGIN_ENGINES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            style={{
              flex: 1,
              minWidth: 240,
              height: 34,
              padding: '0 12px',
              borderRadius: 9,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.14))',
              background: 'var(--surface, #11151e)',
              color: 'var(--text, #eef2fa)',
              fontSize: 13,
              outline: 'none'
            }}
            placeholder="Plugin ID, marketplace slug, or local path (e.g. antigravity-plugins-official/plugin/gmail)"
            value={installId}
            onChange={(e) => setInstallId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleInstall()
            }}
          />
          <Button small disabled={!installId.trim() || installing} onClick={() => void handleInstall()}>
            {installing ? 'Installing…' : 'Install'}
          </Button>
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(248,113,113,0.12)',
            border: '1px solid rgba(248,113,113,0.35)',
            color: '#fca5a5',
            fontSize: 12
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Search + Provider Filter Tabs */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 18 }}>
        <input
          type="text"
          style={{
            flex: 1,
            minWidth: 220,
            height: 34,
            padding: '0 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.14))',
            background: 'var(--surface, #11151e)',
            color: 'var(--text, #eef2fa)',
            fontSize: 13,
            outline: 'none'
          }}
          placeholder="Search installed plugins, skills, MCP servers, agents…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOfferLimit(60)
          }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['all', ...PLUGIN_ENGINES.map((e) => e.id)] as const).map((tab) => {
            const active = filterEngine === tab
            const label = tab === 'all' ? 'All' : engineMeta(tab).label
            const count = countsByEngine[tab] ?? 0
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setFilterEngine(tab)
                  setOfferLimit(60)
                }}
                style={{
                  height: 32,
                  padding: '0 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  border: active ? '1px solid rgba(91,141,239,0.65)' : '1px solid var(--border, rgba(255,255,255,0.1))',
                  background: active ? 'rgba(91,141,239,0.18)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#dbe8ff' : 'var(--text-muted, #9aa6bc)'
                }}
              >
                {label} <span style={{ opacity: 0.7 }}>({count})</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Marketplace Grid */}
      {mode === 'marketplace' ? (
        visibleOffers.length === 0 ? (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              borderRadius: 14,
              border: '1px dashed var(--border, rgba(255,255,255,0.12))',
              color: 'var(--text-muted, #8e9bb0)',
              fontSize: 13
            }}
          >
            {loadingCatalog
              ? 'Loading marketplaces from Antigravity, Claude Code, and Codex…'
              : 'No matching marketplace plugins found.'}
          </div>
        ) : (
          <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(430px, 1fr))',
              gap: 14
            }}
          >
            {visibleOffers.slice(0, offerLimit).map((item) => {
              const { offer, engine } = item
              const key = `offer:${engine}:${offer.id}`
              const busy = busyKey === key
              const meta = engineMeta(engine)
              const displayTitle = offer.title || offer.name
              const initial = displayTitle.slice(0, 1).toUpperCase()
              return (
                <div
                  key={key}
                  style={{
                    borderRadius: 14,
                    border: '1px solid var(--border, rgba(255,255,255,0.09))',
                    background: 'var(--surface, #11151e)',
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        background: offer.iconUrl ? 'rgba(255,255,255,0.04)' : meta.bg,
                        border: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        overflow: 'hidden',
                        fontSize: 16,
                        fontWeight: 700,
                        color: meta.accent
                      }}
                    >
                      {offer.iconUrl ? (
                        <img
                          src={offer.iconUrl}
                          alt={displayTitle}
                          style={{ width: 28, height: 28, objectFit: 'contain' }}
                          onError={(e) => {
                            const img = e.currentTarget
                            img.style.display = 'none'
                            if (img.parentElement) img.parentElement.textContent = initial
                          }}
                        />
                      ) : (
                        initial
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14, fontWeight: 600, color: 'var(--text, #eef2fa)' }}>{displayTitle}</strong>
                        {offer.version && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted, #8e9bb0)', fontFamily: 'var(--font-mono, monospace)' }}>
                            v{offer.version}
                          </span>
                        )}
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: meta.bg,
                            color: meta.accent,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em'
                          }}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted, #8e9bb0)', marginTop: 2 }}>
                        {offer.name} · {item.marketplace}
                      </div>
                    </div>

                    <div style={{ flexShrink: 0 }}>
                      {offer.installed ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            height: 28,
                            padding: '0 10px',
                            borderRadius: 8,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: 'rgba(52,211,153,0.14)',
                            border: '1px solid rgba(52,211,153,0.35)',
                            color: '#6ee7b7'
                          }}
                        >
                          Installed ✓
                        </span>
                      ) : (
                        <Button small disabled={busy} onClick={() => void installOffer(item)}>
                          {busy ? 'Installing…' : 'Install'}
                        </Button>
                      )}
                    </div>
                  </div>

                  {offer.description && (
                    <p
                      style={{
                        margin: 0,
                        fontSize: 12.5,
                        lineHeight: 1.48,
                        color: 'var(--text-muted, #9aa6bc)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden'
                      }}
                    >
                      {offer.description}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          {visibleOffers.length > offerLimit && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
              <Button small onClick={() => setOfferLimit((n) => n + 60)}>
                Show more ({visibleOffers.length - offerLimit} remaining)
              </Button>
            </div>
          )}
          </>
        )
      ) : visible.length === 0 ? (
        <div
          style={{
            padding: '48px 24px',
            textAlign: 'center',
            borderRadius: 14,
            border: '1px dashed var(--border, rgba(255,255,255,0.12))',
            color: 'var(--text-muted, #8e9bb0)',
            fontSize: 13
          }}
        >
          {loading
            ? 'Loading installed plugins across providers…'
            : 'No matching plugins found. Install plugins in Antigravity, Claude Code, or Codex and click Refresh.'}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(430px, 1fr))',
            gap: 14
          }}
        >
          {visible.map((item) => {
            const { plugin, engine } = item
            const key = `${engine}:${plugin.id}`
            const expanded = expandedKey === key
            const busy = busyKey === key
            const meta = engineMeta(engine)
            const grouped = countParts(plugin)
            const displayTitle = plugin.title || plugin.name
            const initial = displayTitle.slice(0, 1).toUpperCase()

            return (
              <div
                key={key}
                style={{
                  borderRadius: 14,
                  border: expanded
                    ? '1px solid rgba(91,141,239,0.5)'
                    : '1px solid var(--border, rgba(255,255,255,0.09))',
                  background: 'var(--surface, #11151e)',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  opacity: plugin.enabled ? 1 : 0.68,
                  transition: 'border-color 140ms ease, opacity 140ms ease'
                }}
              >
                {/* Top row: Icon + Title + Switch */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: plugin.iconDataUrl ? 'rgba(255,255,255,0.04)' : meta.bg,
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      overflow: 'hidden',
                      fontSize: 16,
                      fontWeight: 700,
                      color: meta.accent
                    }}
                  >
                    {plugin.iconDataUrl ? (
                      <img src={plugin.iconDataUrl} alt={displayTitle} style={{ width: 32, height: 32, objectFit: 'contain' }} />
                    ) : (
                      initial
                    )}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14, fontWeight: 600, color: 'var(--text, #eef2fa)' }}>{displayTitle}</strong>
                      {plugin.version && (
                        <span style={{ fontSize: 11, color: 'var(--text-muted, #8e9bb0)', fontFamily: 'var(--font-mono, monospace)' }}>
                          v{plugin.version}
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: meta.bg,
                          color: meta.accent,
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em'
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted, #8e9bb0)', marginTop: 2 }}>
                      {plugin.name} · {item.marketplace}
                    </div>
                  </div>

                  <div style={{ flexShrink: 0, paddingTop: 2 }}>
                    <Switch
                      on={plugin.enabled}
                      disabled={busy}
                      ariaLabel={`Toggle ${displayTitle}`}
                      onChange={(v) => void togglePlugin(item, v)}
                    />
                  </div>
                </div>

                {/* Description */}
                {plugin.description && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      lineHeight: 1.48,
                      color: 'var(--text-muted, #9aa6bc)',
                      display: '-webkit-box',
                      WebkitLineClamp: expanded ? 10 : 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden'
                    }}
                  >
                    {plugin.description}
                  </p>
                )}

                {/* Component pills + Inspect toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {grouped.map((g) => (
                      <span
                        key={g.kind}
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.05)',
                          border: '1px solid rgba(255,255,255,0.08)',
                          color: 'var(--text, #d6dfef)'
                        }}
                      >
                        {g.count} {PART_LABELS[g.kind]}
                      </span>
                    ))}
                    {grouped.length === 0 && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted, #8e9bb0)' }}>Installed extension</span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {uiAppIds.has(plugin.name) && (
                      <button
                        type="button"
                        onClick={() => openPluginApp(plugin.name)}
                        style={{
                          background: 'rgba(59,130,246,0.14)',
                          border: '1px solid rgba(59,130,246,0.38)',
                          color: '#93c5fd',
                          fontSize: 11.5,
                          fontWeight: 500,
                          cursor: 'pointer',
                          padding: '3px 9px',
                          borderRadius: 7
                        }}
                      >
                        ⚙ Settings
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedKey(expanded ? null : key)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#7aa7ff',
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: 'pointer',
                        padding: '2px 4px'
                      }}
                    >
                      {expanded ? 'Hide details ▴' : 'Details & Prompts ▾'}
                    </button>
                  </div>
                </div>

                {/* Expanded Details + Suggested Prompts + Uninstall */}
                {expanded && (
                  <div
                    style={{
                      marginTop: 4,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border, rgba(255,255,255,0.08))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10
                    }}
                  >
                    {grouped.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {grouped.map((g) => (
                          <div key={g.kind} style={{ fontSize: 11.5 }}>
                            <span style={{ color: 'var(--text-muted, #8e9bb0)', fontWeight: 600 }}>
                              {PART_LABELS[g.kind]}:{' '}
                            </span>
                            <span style={{ color: 'var(--text, #dce4f5)', fontFamily: 'var(--font-mono, monospace)' }}>
                              {g.names.join(', ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {plugin.suggestedPrompts && plugin.suggestedPrompts.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted, #8e9bb0)', textTransform: 'uppercase' }}>
                          Quick Actions (Run in {meta.label})
                        </div>
                        {plugin.suggestedPrompts.map((prompt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => launchPrompt(engine, prompt)}
                            style={{
                              textAlign: 'left',
                              padding: '8px 10px',
                              borderRadius: 9,
                              border: '1px solid rgba(91,141,239,0.28)',
                              background: 'rgba(91,141,239,0.08)',
                              color: '#dbe8ff',
                              fontSize: 12,
                              cursor: 'pointer',
                              lineHeight: 1.4
                            }}
                          >
                            ↗ {prompt}
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <Button small disabled={busy} onClick={() => void uninstallPlugin(item)}>
                        Uninstall
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
