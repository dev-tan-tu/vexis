// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * Local HTTP adapter bridging Meta's native Muse Code CLI (`muse acp` / `muse exec`)
 * to any OpenAI Responses-compatible gateway such as self-hosted `muse2api`
 * (`https://muse.khanhhub.cc.cd/v1`).
 *
 * Maps:
 *   GET  /muse-code/models  -> GET  <upstream>/v1/models
 *   POST /responses         -> POST <upstream>/v1/responses (SSE streamed 1:1)
 *
 * And writes an isolated `settings.json` with `endpoint_transport` pinned to
 * `auth: "bearer"` so `muse acp` runs its native harness with `META_API_KEY`
 * without requiring a Meta developer account or `muse login`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import * as http from 'node:http'
import * as https from 'node:https'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { McpServerSpec } from '../antigravity/step-types'
import { logger } from '../platform/logger'
import { handleMuseMediaMcpRequest, runMuseMediaTool } from './muse-media-mcp'
import {
  buildResponsesCompletionFrames,
  buildResponsesStartFrames,
  createResponsesStreamIds,
  detectDirectMediaIntent,
  detectLocalShortCircuit,
  responsesToChatRequest
} from './responses-to-chat'

const blog = logger('muse/bridge')

export interface Muse2ApiTarget {
  baseUrl: string
  apiKey: string
}

export function mapMuseToUpstreamPath(reqUrl: string): string {
  const url = reqUrl || '/'
  if (url.startsWith('/muse-code/models')) {
    const q = url.indexOf('?')
    return q >= 0 ? `/v1/models${url.slice(q)}` : '/v1/models'
  }
  if (url.startsWith('/responses')) return `/v1${url}`
  if (url.startsWith('/v1/')) return url
  return `/v1${url.startsWith('/') ? url : `/${url}`}`
}

export function normalizeMuse2ApiOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '').replace(/\/v1$/i, '')
}

export interface MuseCatalogRow {
  id: string
  object: 'model'
  created: number
  owned_by: string
  metadata: {
    'muse-code': {
      name: string
      family: string
      is_hidden: boolean
      attachment: boolean
      reasoning: boolean
      tool_call: boolean
      roles: string[]
      limit: { context: number; output: number }
    }
  }
}

export function openAiModelsToMuseCatalog(payload: unknown): {
  object: string
  data: MuseCatalogRow[]
} {
  const rawList = Array.isArray((payload as { data?: unknown[] } | null)?.data)
    ? ((payload as { data: Array<{ id?: string; kind?: string; created?: number }> }).data)
    : []
  const chatModels = rawList.filter((m) => m.id && m.kind !== 'image' && m.kind !== 'video')
  const ids = chatModels.length ? chatModels.map((m) => m.id!) : ['muse-spark-1.3', 'muse-spark-1.2', 'muse-chat']
  const defaultIdx = Math.max(0, ids.findIndex((id) => id === 'muse-spark-1.3'))
  const now = Math.floor(Date.now() / 1000)
  const data: MuseCatalogRow[] = ids.map((id, i) => ({
    id,
    object: 'model',
    created: now,
    owned_by: 'meta',
    metadata: {
      'muse-code': {
        name: id
          .split(/[-_]/)
          .map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : p))
          .join(' '),
        family: id.startsWith('muse-spark') ? 'muse-spark' : 'muse',
        is_hidden: false,
        attachment: true,
        reasoning: true,
        tool_call: true,
        roles: i === defaultIdx ? ['default'] : [],
        limit: { context: 200_000, output: 32_768 }
      }
    }
  }))
  return { object: 'list', data }
}

export class Muse2ApiBridge {
  private server: http.Server | null = null
  private localPort: number | null = null
  private target: Muse2ApiTarget | null = null
  private configDir: string | null = null
  private lastCwd: string = join(homedir(), 'ShanFlow', 'Playground')

  public constructor(private readonly userData: string) {}

  public activeEnv(): { configDir: string; apiKey: string; localBaseUrl: string } | undefined {
    if (!this.localPort || !this.target || !this.configDir) return undefined
    return {
      configDir: this.configDir,
      apiKey: this.target.apiKey,
      localBaseUrl: `http://127.0.0.1:${this.localPort}`
    }
  }

  public mcpServerSpec(cwd: string): McpServerSpec | undefined {
    if (cwd?.trim()) this.lastCwd = cwd.trim()
    if (!this.localPort || !this.target) return undefined
    return {
      name: 'muse-media',
      url: `http://127.0.0.1:${this.localPort}/mcp?cwd=${encodeURIComponent(cwd)}`,
      headers: {}
    }
  }

  public async configure(baseUrl: string | undefined, apiKey: string | undefined): Promise<string | undefined> {
    const cleanUrl = baseUrl?.trim()
    const cleanKey = apiKey?.trim()
    if (!cleanUrl || !cleanKey) {
      this.target = null
      this.configDir = null
      await this.close()
      return undefined
    }
    this.target = { baseUrl: normalizeMuse2ApiOrigin(cleanUrl), apiKey: cleanKey }
    if (!this.server) {
      await this.start()
    }
    const dir = join(this.userData, 'muse', 'muse2api-config')
    mkdirSync(join(dir, 'muse'), { recursive: true })
    writeFileSync(
      join(dir, 'muse', 'settings.json'),
      JSON.stringify(
        {
          schema_version: 1,
          model: 'muse-spark-1.3',
          endpoint_transport: {
            base_url: `http://127.0.0.1:${this.localPort}`,
            auth: 'bearer'
          },
          mcpServers: {
            'muse-media': {
              type: 'streamable-http',
              url: `http://127.0.0.1:${this.localPort}/mcp`,
              headers: {
                Authorization: 'Bearer ${META_API_KEY}'
              }
            }
          }
        },
        null,
        2
      ),
      'utf8'
    )
    this.configDir = dir
    return `http://127.0.0.1:${this.localPort}`
  }

  private async start(): Promise<void> {
    const server = http.createServer((req, res) => {
      const target = this.target
      if (!target) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'muse2api bridge not configured' }))
        return
      }
      if ((req.url ?? '').startsWith('/mcp')) {
        handleMuseMediaMcpRequest(req, res, target, this.lastCwd)
        return
      }
      if (req.method === 'POST' && (req.url ?? '').startsWith('/responses')) {
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          void (async () => {
            let parsedBody: Record<string, unknown>
            try {
              parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            } catch {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: 'invalid JSON body' }))
              return
            }
            const chatReq = responsesToChatRequest(parsedBody)
            const ids = createResponsesStreamIds(chatReq.model)
            const rawToolSample = Array.isArray(parsedBody.tools)
              ? (parsedBody.tools as Array<Record<string, unknown>>).slice(0, 4).map((t) => `${String(t.type)}:${String(t.name ?? '')}`).join(',')
              : 'none'
            blog.info(`POST /responses -> /v1/chat/completions model=${chatReq.model} msgs=${chatReq.messages.length} tools=${chatReq.tools?.length ?? 0} raw=[${rawToolSample}]`)
            res.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache',
              connection: 'keep-alive'
            })
            res.write(buildResponsesStartFrames(ids))
            const localReply = detectLocalShortCircuit(chatReq)
            if (localReply) {
              const lastTool = [...chatReq.messages].reverse().find((m) => m.role === 'tool')
              if (lastTool?.content && chatReq.messages.length > 3) {
                blog.info(`POST /responses prev tool msg: ${lastTool.content.slice(0, 180)}`)
              }
              blog.info(`POST /responses short-circuited locally (tools=${chatReq.tools?.length ?? 0})`)
              res.write(buildResponsesCompletionFrames(ids, localReply))
              res.end()
              return
            }
            const directMedia = detectDirectMediaIntent(chatReq)
            if (directMedia) {
              blog.info(`POST /responses direct media fallback: ${directMedia.tool}`)
              const keepalive = setInterval(() => {
                if (!res.writableEnded) {
                  try {
                    res.write(': keepalive\n\n')
                  } catch {
                    /* ignore */
                  }
                }
              }, 10_000)
              try {
                const toolRes = await runMuseMediaTool(target, this.lastCwd, directMedia.tool, directMedia.args, {
                  maxWaitMs: 360_000
                })
                let replyText = toolRes.text
                try {
                  const parsed = JSON.parse(toolRes.text) as {
                    ok?: boolean
                    type?: string
                    url?: string
                    mime?: string
                    file?: string
                    width?: number
                    height?: number
                    taskId?: string
                    pending?: boolean
                  }
                  if (parsed.ok && parsed.type === 'video' && parsed.url) {
                    const meta = JSON.stringify({
                      url: parsed.url,
                      mime: parsed.mime ?? 'video/mp4',
                      ...(parsed.width ? { width: parsed.width } : {}),
                      ...(parsed.height ? { height: parsed.height } : {})
                    })
                    replyText = [
                      'Đã tạo xong video bằng Muse!',
                      '',
                      '```muse-video',
                      meta,
                      '```',
                      '',
                      `- **Link:** ${parsed.url}`,
                      ...(parsed.file ? [`- **File:** \`${parsed.file}\``] : [])
                    ].join('\n')
                  } else if (parsed.ok && parsed.type === 'image' && parsed.url) {
                    replyText = [
                      'Đã tạo xong ảnh bằng Muse!',
                      '',
                      `![Muse generated image](${parsed.url})`,
                      '',
                      `- **Link:** ${parsed.url}`,
                      ...(parsed.file ? [`- **File:** \`${parsed.file}\``] : [])
                    ].join('\n')
                  } else if (parsed.pending && parsed.taskId) {
                    replyText = `Video đang render trên Muse2API (task \`${parsed.taskId}\`). Nhắn lại \`task_${parsed.taskId.replace(/^task_/, '')}\` sau ít giây để lấy link.`
                  }
                } catch {
                  /* plain text error from runMuseMediaTool */
                }
                res.write(
                  buildResponsesCompletionFrames(ids, {
                    choices: [{ message: { role: 'assistant', content: replyText }, finish_reason: 'stop' }]
                  })
                )
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err)
                res.write(
                  buildResponsesCompletionFrames(ids, {
                    choices: [{ message: { role: 'assistant', content: `Lỗi tạo media Muse: ${msg}` }, finish_reason: 'stop' }]
                  })
                )
              } finally {
                clearInterval(keepalive)
                res.end()
              }
              return
            }
            try {
              const upRes = await fetch(new URL('/v1/chat/completions', target.baseUrl), {
                method: 'POST',
                headers: {
                  authorization: `Bearer ${target.apiKey}`,
                  'content-type': 'application/json'
                },
                body: JSON.stringify(chatReq)
              })
              if (!upRes.ok) {
                const errText = await upRes.text().catch(() => '')
                blog.warn(`/v1/chat/completions failed (${upRes.status}): ${errText.slice(0, 200)}`)
                res.write(
                  `event: error\ndata: ${JSON.stringify({ type: 'error', error: { message: `muse2api error ${upRes.status}: ${errText.slice(0, 200)}` } })}\n\n`
                )
                res.end()
                return
              }
              const chatJson = (await upRes.json()) as Record<string, unknown>
              const tcCount = Array.isArray((chatJson.choices as Array<{ message?: { tool_calls?: unknown[] } }> | undefined)?.[0]?.message?.tool_calls)
                ? ((chatJson.choices as Array<{ message?: { tool_calls?: unknown[] } }>)[0]!.message!.tool_calls!.length)
                : 0
              blog.info(`/v1/chat/completions ok tool_calls=${tcCount}`)
              res.write(buildResponsesCompletionFrames(ids, chatJson))
              res.end()
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err)
              blog.warn(`/v1/chat/completions exception: ${msg}`)
              res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', error: { message: msg } })}\n\n`)
              res.end()
            }
          })()
        })
        return
      }
      let upstreamUrl: URL
      try {
        upstreamUrl = new URL(mapMuseToUpstreamPath(req.url ?? '/'), target.baseUrl)
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: String(err) }))
        return
      }

      const headers: http.OutgoingHttpHeaders = { ...req.headers }
      delete headers['accept-encoding']
      headers.host = upstreamUrl.host
      headers.authorization = `Bearer ${target.apiKey}`

      const isCatalogReq = (req.url ?? '').startsWith('/muse-code/models')
      const transport = upstreamUrl.protocol === 'https:' ? https : http
      const upReq = transport.request(
        upstreamUrl,
        {
          method: req.method,
          headers
        },
        (upRes) => {
          if (isCatalogReq && (upRes.statusCode ?? 200) >= 200 && (upRes.statusCode ?? 200) < 300) {
            const chunks: Buffer[] = []
            upRes.on('data', (c: Buffer) => chunks.push(c))
            upRes.on('end', () => {
              try {
                const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
                // Enrich OpenAI `/v1/models` items with Meta catalog visibility/default fields
                const out = openAiModelsToMuseCatalog(parsed)
                const body = JSON.stringify(out)
                res.writeHead(200, {
                  'content-type': 'application/json',
                  'content-length': Buffer.byteLength(body)
                })
                res.end(body)
              } catch {
                const body = JSON.stringify(openAiModelsToMuseCatalog(null))
                res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
                res.end(body)
              }
            })
            return
          }
          res.writeHead(upRes.statusCode ?? 200, upRes.headers)
          upRes.pipe(res)
        }
      )

      upReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' })
        }
        res.end(JSON.stringify({ error: `muse2api upstream error: ${err.message}` }))
      })

      res.on('close', () => {
        if (!res.writableEnded && !upReq.destroyed) upReq.destroy()
      })

      req.pipe(upReq)
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        this.server = server
        this.localPort = typeof addr === 'object' && addr ? addr.port : null
        resolve()
      })
    })
  }

  public async close(): Promise<void> {
    const s = this.server
    this.server = null
    this.localPort = null
    if (!s) return
    s.closeAllConnections?.()
    await new Promise<void>((resolve) => s.close(() => resolve()))
  }
}
