// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * Stdio MCP Apps host for plugin settings panels (e.g., Gemini App Bridge).
 * Discovers installed plugins with `mcp_config.json`, spawns their stdio MCP
 * server on demand, reads `ui://` HTML resources, and proxies `tools/call`.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import * as http from 'node:http'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'

export interface PluginUiAppSummary {
  pluginId: string
  title: string
  description?: string | undefined
  iconDataUrl?: string | undefined
  serverName: string
}

interface PluginServerSpec extends PluginUiAppSummary {
  command: string
  args: string[]
  env?: Record<string, string> | undefined
}

export interface PluginUiAppPayload {
  pluginId: string
  title: string
  resourceUri: string
  url: string
  html: string
  initialTool?: string | undefined
}

interface PendingRpc {
  resolve: (value: unknown) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

class StdioMcpClient {
  private proc: ChildProcess | null = null
  private buf = ''
  private nextId = 1
  private readonly pending = new Map<number, PendingRpc>()
  private ready: Promise<void> | null = null

  public constructor(private readonly spec: PluginServerSpec) {}

  public async ensureStarted(): Promise<void> {
    if (this.proc && !this.proc.killed && this.ready) return this.ready
    this.ready = this.startInternal()
    return this.ready
  }

  private async startInternal(): Promise<void> {
    const child = spawn(this.spec.command, this.spec.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...(this.spec.env ?? {}) }
    })
    this.proc = child
    this.buf = ''

    child.stdout?.on('data', (chunk: Buffer) => {
      this.buf += chunk.toString('utf8')
      let nl = this.buf.indexOf('\n')
      while (nl >= 0) {
        const line = this.buf.slice(0, nl).trim()
        this.buf = this.buf.slice(nl + 1)
        if (line) this.handleLine(line)
        nl = this.buf.indexOf('\n')
      }
    })

    child.once('exit', () => {
      for (const p of this.pending.values()) {
        clearTimeout(p.timer)
        p.reject(new Error(`MCP server ${this.spec.pluginId} exited`))
      }
      this.pending.clear()
      if (this.proc === child) {
        this.proc = null
        this.ready = null
      }
    })

    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {
        extensions: {
          'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] }
        }
      },
      clientInfo: { name: 'Vexis', version: '1.0.2' }
    })
    this.notify('notifications/initialized', {})
  }

  private handleLine(line: string): void {
    try {
      const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: { message?: string } }
      if (typeof msg.id === 'number') {
        const p = this.pending.get(msg.id)
        if (p) {
          this.pending.delete(msg.id)
          clearTimeout(p.timer)
          if (msg.error) p.reject(new Error(msg.error.message || 'MCP error'))
          else p.resolve(msg.result)
        }
      }
    } catch {
      /* ignore non-JSON stdout lines */
    }
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (!this.proc?.stdin?.writable) return
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }

  public request(method: string, params: Record<string, unknown>, timeoutMs = 20_000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.proc?.stdin?.writable) {
        reject(new Error(`MCP server ${this.spec.pluginId} is not running`))
        return
      }
      const id = this.nextId++
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP request ${method} timed out`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }

  public dispose(): void {
    const child = this.proc
    this.proc = null
    this.ready = null
    if (child) {
      try {
        child.kill('SIGTERM')
      } catch {
        /* ignore */
      }
    }
  }
}

function readIconDataUrl(pluginDir: string, relLogo: unknown): string | undefined {
  if (typeof relLogo !== 'string' || !relLogo.trim()) return undefined
  const p = join(pluginDir, relLogo.trim())
  if (!existsSync(p)) return undefined
  try {
    const st = statSync(p)
    if (st.size <= 0 || st.size > 256 * 1024) return undefined
    const ext = extname(p).toLowerCase()
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : 'image/png'
    return `data:${mime};base64,${readFileSync(p).toString('base64')}`
  } catch {
    return undefined
  }
}

export class PluginAppHost {
  private readonly clients = new Map<string, StdioMcpClient>()
  private readonly htmlByPlugin = new Map<string, string>()
  private httpServer: http.Server | null = null
  private httpPort = 0

  private async ensureHttpServer(): Promise<number> {
    if (this.httpServer && this.httpPort > 0) return this.httpPort
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1')
      const m = /^\/app\/([^/]+)$/.exec(u.pathname)
      if (!m) {
        res.writeHead(404)
        res.end('not found')
        return
      }
      const html = this.htmlByPlugin.get(decodeURIComponent(m[1]!))
      if (!html) {
        res.writeHead(404)
        res.end('plugin app not loaded')
        return
      }
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(html)
    })
    await new Promise<void>((resolve, reject) => {
      srv.once('error', reject)
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address()
        if (addr && typeof addr === 'object') this.httpPort = addr.port
        this.httpServer = srv
        resolve()
      })
    })
    return this.httpPort
  }

  public discoverSpecs(): PluginServerSpec[] {
    const root = join(homedir(), '.gemini', 'config', 'plugins')
    if (!existsSync(root)) return []
    const out: PluginServerSpec[] = []
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const dir = join(root, entry.name)
        const mcpFile = join(dir, 'mcp_config.json')
        const manifestFile = join(dir, 'plugin.json')
        if (!existsSync(mcpFile) || !existsSync(manifestFile)) continue
        try {
          const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as {
            name?: string
            displayName?: string
            description?: string
            logo?: string
            keywords?: string[]
          }
          const mcpCfg = JSON.parse(readFileSync(mcpFile, 'utf8')) as {
            mcpServers?: Record<string, { command?: string; args?: string[]; env?: Record<string, string> }>
          }
          const servers = mcpCfg.mcpServers ?? {}
          // Only advertise plugins declaring mcp-app or stdio MCP servers with UI panels
          const hasUiHint =
            (Array.isArray(manifest.keywords) && manifest.keywords.includes('mcp-app')) ||
            entry.name.includes('gemini-app')
          if (!hasUiHint) continue
          const firstEntry = Object.entries(servers).find(([, s]) => typeof s?.command === 'string' && s.command.trim())
          if (!firstEntry) continue
          const [serverName, srv] = firstEntry
          out.push({
            pluginId: manifest.name?.trim() || entry.name,
            title: manifest.displayName?.trim() || entry.name,
            description: manifest.description?.trim(),
            iconDataUrl: readIconDataUrl(dir, manifest.logo),
            serverName,
            command: srv.command!,
            args: Array.isArray(srv.args) ? srv.args : [],
            env: srv.env
          })
        } catch {
          /* skip malformed plugin */
        }
      }
    } catch {
      /* ignore */
    }
    return out
  }

  public listApps(): PluginUiAppSummary[] {
    return this.discoverSpecs().map(({ pluginId, title, description, iconDataUrl, serverName }) => ({
      pluginId,
      title,
      ...(description ? { description } : {}),
      ...(iconDataUrl ? { iconDataUrl } : {}),
      serverName
    }))
  }

  private async getClient(pluginId: string): Promise<{ client: StdioMcpClient; spec: PluginServerSpec }> {
    const spec = this.discoverSpecs().find((s) => s.pluginId === pluginId)
    if (!spec) throw new Error(`Plugin UI app not found: ${pluginId}`)
    let client = this.clients.get(pluginId)
    if (!client) {
      client = new StdioMcpClient(spec)
      this.clients.set(pluginId, client)
    }
    await client.ensureStarted()
    return { client, spec }
  }

  public async openApp(pluginId: string): Promise<PluginUiAppPayload> {
    const { client, spec } = await this.getClient(pluginId)
    const listed = (await client.request('resources/list', {})) as {
      resources?: Array<{ uri?: string; mimeType?: string }>
    }
    const uiRes = (listed.resources ?? []).find(
      (r) => typeof r.uri === 'string' && (r.uri.startsWith('ui://') || (r.mimeType ?? '').includes('html'))
    )
    if (!uiRes?.uri) {
      throw new Error(`Plugin ${pluginId} exposes no ui:// MCP App resource`)
    }
    const read = (await client.request('resources/read', { uri: uiRes.uri })) as {
      contents?: Array<{ text?: string; blob?: string }>
    }
    const first = read.contents?.[0]
    const html = first?.text ?? (first?.blob ? Buffer.from(first.blob, 'base64').toString('utf8') : '')
    if (!html) throw new Error(`Plugin ${pluginId} returned empty UI HTML`)

    // Find initial tool bound to this UI resource (if any)
    let initialTool: string | undefined
    try {
      const toolsRes = (await client.request('tools/list', {})) as {
        tools?: Array<{ name?: string; _meta?: { ui?: { resourceUri?: string } } }>
      }
      initialTool = (toolsRes.tools ?? []).find((t) => t._meta?.ui?.resourceUri === uiRes.uri)?.name
    } catch {
      /* optional */
    }

    const port = await this.ensureHttpServer()
    this.htmlByPlugin.set(pluginId, html)
    const url = `http://127.0.0.1:${port}/app/${encodeURIComponent(pluginId)}?t=${Date.now()}`

    return {
      pluginId,
      title: spec.title,
      resourceUri: uiRes.uri,
      url,
      html,
      ...(initialTool ? { initialTool } : {})
    }
  }

  public async callTool(pluginId: string, name: string, args: Record<string, unknown>): Promise<unknown> {
    const { client } = await this.getClient(pluginId)
    return client.request('tools/call', { name, arguments: args ?? {} }, 30_000)
  }

  public disposeAll(): void {
    for (const c of this.clients.values()) c.dispose()
    this.clients.clear()
    if (this.httpServer) {
      try {
        this.httpServer.close()
      } catch {
        /* ignore */
      }
      this.httpServer = null
      this.httpPort = 0
    }
  }
}
