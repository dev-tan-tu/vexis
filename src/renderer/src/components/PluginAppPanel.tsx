// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import { Button } from './controls'

interface LoadedApp {
  pluginId: string
  title: string
  resourceUri: string
  url: string
  html: string
  initialTool?: string | undefined
}

export function PluginAppPanel({ pluginId }: { pluginId: string }): React.JSX.Element {
  const [app, setApp] = useState<LoadedApp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await window.api.openPluginUiApp(pluginId)
      setApp(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [pluginId])

  useEffect(() => {
    if (!app) return
    const onMessage = (event: MessageEvent) => {
      const win = iframeRef.current?.contentWindow
      if (!win || event.source !== win) return
      const msg = event.data as {
        jsonrpc?: string
        id?: string | number
        method?: string
        params?: Record<string, unknown>
      } | null
      if (!msg || msg.jsonrpc !== '2.0' || !msg.method) return

      const reply = (result: unknown) => {
        if (msg.id !== undefined) win.postMessage({ jsonrpc: '2.0', id: msg.id, result }, '*')
      }
      const fail = (message: string) => {
        if (msg.id !== undefined) win.postMessage({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message } }, '*')
      }

      if (msg.method === 'ui/initialize') {
        reply({
          protocolVersion: '2026-01-26',
          hostInfo: { name: 'Vexis', version: '1.0.2' },
          hostCapabilities: { openLinks: {}, serverTools: {} },
          hostContext: { theme: 'dark', displayMode: 'fullscreen' }
        })
        // Automatically push initial tool result if the MCP App has a bound initial tool
        if (app.initialTool) {
          void window.api
            .callPluginUiTool(app.pluginId, app.initialTool, {})
            .then((toolResult) => {
              win.postMessage(
                { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: toolResult },
                '*'
              )
            })
            .catch(() => {
              /* app may call tool itself */
            })
        }
        return
      }

      if (msg.method === 'tools/call') {
        const name = typeof msg.params?.name === 'string' ? msg.params.name : ''
        const args = (msg.params?.arguments && typeof msg.params.arguments === 'object'
          ? msg.params.arguments
          : {}) as Record<string, unknown>
        if (!name) {
          fail('Missing tool name')
          return
        }
        void window.api
          .callPluginUiTool(app.pluginId, name, args)
          .then((res) => reply(res))
          .catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)))
        return
      }

      if (msg.method === 'ui/open-link') {
        const url = typeof msg.params?.url === 'string' ? msg.params.url : ''
        if (url && /^https?:\/\//i.test(url)) {
          window.open(url, '_blank', 'noopener')
        }
        reply({})
        return
      }

      if (msg.method === 'ui/notifications/initialized' || msg.method === 'ui/notifications/size-changed') {
        return
      }

      reply({})
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [app])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', background: 'var(--bg, #050507)' }}>
      <div
        style={{
          height: 40,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          background: 'var(--panel, #121216)',
          borderBottom: '1px solid var(--border, rgba(255,255,255,0.08))'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13.5, fontWeight: 550 }}>{app?.title ?? pluginId}</strong>
          <span style={{ fontSize: 11, color: 'var(--text-2-base, #8e9bb0)' }}>Plugin Settings Panel (MCP App)</span>
        </div>
        <Button small onClick={() => void load()} disabled={loading}>
          {loading ? 'Loading…' : 'Reload'}
        </Button>
      </div>

      {error ? (
        <div style={{ padding: 28, color: '#fca5a5', fontSize: 13 }}>
          Could not load plugin panel: {error}
        </div>
      ) : loading || !app ? (
        <div style={{ padding: 28, color: 'var(--text-2-base, #9a9aa4)', fontSize: 13 }}>
          Starting MCP App server for {pluginId}…
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          title={app.title}
          sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
          src={app.url}
          style={{ flex: 1, width: '100%', border: 'none', background: '#050507' }}
        />
      )}
    </div>
  )
}
