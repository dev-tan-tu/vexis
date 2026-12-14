// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * Streamable HTTP MCP server exposing `muse_generate_video` and `muse_generate_image`
 * backed by a self-hosted `muse2api` gateway (`/v1/videos` & `/v1/images/generations`).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import type * as http from 'node:http'
import { dirname, isAbsolute, join } from 'node:path'
import { logger } from '../platform/logger'

const mlog = logger('muse/media-mcp')

export interface MuseMediaUpstream {
  baseUrl: string
  apiKey: string
}

const TOOLS = [
  {
    name: 'muse_generate_video',
    description:
      'Generate an AI video using Meta Muse (via muse2api /v1/videos), poll until completion, and return the public share/stream video URL (without downloading to disk unless save_to_disk is true).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Detailed description of the video to generate.' },
        duration: { type: 'number', description: 'Duration in seconds (default 5).' },
        size: { type: 'string', description: 'Aspect ratio or size, e.g. "16:9", "9:16", "1:1" (default "16:9").' },
        save_to_disk: {
          type: 'boolean',
          description: 'Optional. Set true only if the user explicitly wants to save the .mp4 file to disk.'
        },
        output_path: {
          type: 'string',
          description: 'Optional relative or absolute .mp4 path (only used when save_to_disk is true).'
        },
        task_id: {
          type: 'string',
          description: 'Optional existing muse2api video task_id to resume polling instead of creating a new video.'
        }
      },
      required: ['prompt']
    }
  },
  {
    name: 'muse_generate_image',
    description:
      'Generate an AI image using Meta Muse (via muse2api /v1/images/generations), poll until completion, and return the public share URL (without downloading to disk unless save_to_disk is true).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Detailed description of the image to generate.' },
        size: { type: 'string', description: 'Aspect ratio or size, e.g. "16:9", "1:1", "9:16" (default "16:9").' },
        background: {
          type: 'string',
          enum: ['opaque', 'transparent'],
          description: 'Optional background mode ("transparent" outputs RGBA PNG).'
        },
        save_to_disk: {
          type: 'boolean',
          description: 'Optional. Set true only if the user explicitly wants to save the .png file to disk.'
        },
        output_path: {
          type: 'string',
          description: 'Optional relative or absolute .png path (only used when save_to_disk is true).'
        }
      },
      required: ['prompt']
    }
  }
]

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function resolveOutPath(cwd: string, requested: unknown, fallbackPrefix: string, ext: string): string {
  const raw = typeof requested === 'string' && requested.trim() ? requested.trim() : `${fallbackPrefix}-${Date.now()}.${ext}`
  const target = isAbsolute(raw) ? raw : join(cwd, raw)
  mkdirSync(dirname(target), { recursive: true })
  return target
}

function extractMediaUrl(task: Record<string, unknown>): {
  url?: string | undefined
  b64?: string | undefined
  mime?: string | undefined
  width?: number | undefined
  height?: number | undefined
} {
  const result = (task.result ?? task) as Record<string, unknown>
  const mime = typeof result.mime === 'string' ? result.mime : undefined
  const width = typeof result.width === 'number' ? result.width : undefined
  const height = typeof result.height === 'number' ? result.height : undefined
  if (typeof result.url === 'string' && result.url) return { url: result.url, mime, width, height }
  if (typeof result.video_url === 'string' && result.video_url) return { url: result.video_url, mime, width, height }
  if (typeof result.b64_json === 'string' && result.b64_json) return { b64: result.b64_json, mime, width, height }
  const data = Array.isArray(result.data) ? (result.data as Array<Record<string, unknown>>) : []
  const first = data[0]
  if (first) {
    if (typeof first.url === 'string' && first.url) return { url: first.url, mime, width, height }
    if (typeof first.b64_json === 'string' && first.b64_json) return { b64: first.b64_json, mime, width, height }
  }
  return {}
}

function normalizeShareUrl(upstreamBaseUrl: string, rawUrl: string): string {
  const resolved = new URL(rawUrl, upstreamBaseUrl)
  const upstream = new URL(upstreamBaseUrl)
  if (resolved.hostname === upstream.hostname && upstream.protocol === 'https:') {
    resolved.protocol = 'https:'
  }
  return resolved.toString()
}

async function downloadToFile(
  upstream: MuseMediaUpstream,
  media: { url?: string | undefined; b64?: string | undefined },
  destPath: string
): Promise<{ bytes: number; sourceUrl?: string }> {
  if (media.b64) {
    const buf = Buffer.from(media.b64, 'base64')
    writeFileSync(destPath, buf)
    return { bytes: buf.length }
  }
  if (!media.url) throw new Error('muse2api task succeeded but returned no media URL or base64 data')
  const fullUrl = new URL(media.url, upstream.baseUrl).toString()
  const res = await fetch(fullUrl, {
    headers: { authorization: `Bearer ${upstream.apiKey}` }
  })
  if (!res.ok) throw new Error(`Failed to download generated media (${res.status}): ${fullUrl}`)
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(destPath, buf)
  return { bytes: buf.length, sourceUrl: fullUrl }
}

async function pollTask(
  upstream: MuseMediaUpstream,
  pollPath: string,
  intervalMs: number,
  maxWaitMs: number
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + maxWaitMs
  while (Date.now() < deadline) {
    const pollRes = await fetch(new URL(pollPath, upstream.baseUrl), {
      headers: { authorization: `Bearer ${upstream.apiKey}` }
    })
    if (!pollRes.ok) {
      const text = await pollRes.text().catch(() => '')
      throw new Error(`Poll ${pollPath} failed (${pollRes.status}): ${text.slice(0, 200)}`)
    }
    const json = (await pollRes.json()) as Record<string, unknown>
    const status = String(json.status ?? '').toLowerCase()
    if (status === 'completed' || status === 'succeeded' || status === 'done') return json
    if (status === 'failed' || status === 'error' || status === 'interrupted' || status === 'cancelled') {
      const errMsg =
        typeof json.error === 'string'
          ? json.error
          : JSON.stringify(json.error ?? json)
      throw new Error(`Muse media generation failed (${status}): ${errMsg}`)
    }
    // If the response already contains a direct url/data without status field, return it
    const direct = extractMediaUrl(json)
    if (!status && (direct.url || direct.b64)) return json
    await sleep(intervalMs)
  }
  throw new Error(`Timed out waiting for Muse media task at ${pollPath}`)
}

export async function runMuseMediaTool(
  upstream: MuseMediaUpstream,
  cwd: string,
  name: string,
  args: Record<string, unknown>,
  opts?: { pollIntervalMs?: number; maxWaitMs?: number }
): Promise<{ text: string; isError?: boolean }> {
  const pollIntervalMs = opts?.pollIntervalMs ?? 3000
  const maxWaitMs = opts?.maxWaitMs ?? 210_000

  try {
    if (name === 'muse_generate_video') {
      const existingTaskId = typeof args.task_id === 'string' && args.task_id.trim() ? args.task_id.trim() : ''
      let taskId = existingTaskId
      let created: Record<string, unknown> = {}
      if (!taskId) {
        const prompt = String(args.prompt ?? '').trim()
        if (!prompt) return { text: 'Error: prompt is required', isError: true }
        const duration = typeof args.duration === 'number' && args.duration > 0 ? args.duration : 5
        const size = typeof args.size === 'string' && args.size.trim() ? args.size.trim() : '16:9'
        const createRes = await fetch(new URL('/v1/videos', upstream.baseUrl), {
          method: 'POST',
          headers: {
            authorization: `Bearer ${upstream.apiKey}`,
            'content-type': 'application/json'
          },
          body: JSON.stringify({ prompt, duration, size })
        })
        if (!createRes.ok) {
          const body = await createRes.text().catch(() => '')
          return { text: `muse2api /v1/videos failed (${createRes.status}): ${body.slice(0, 300)}`, isError: true }
        }
        created = (await createRes.json()) as Record<string, unknown>
        taskId = typeof created.id === 'string' ? created.id : ''
      }
      let finalTask: Record<string, unknown>
      if (
        taskId &&
        String(created.status ?? '').toLowerCase() !== 'completed' &&
        String(created.status ?? '').toLowerCase() !== 'succeeded'
      ) {
        try {
          finalTask = await pollTask(upstream, `/v1/videos/${encodeURIComponent(taskId)}`, pollIntervalMs, maxWaitMs)
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('Timed out waiting for Muse media task')) {
            return {
              text: JSON.stringify(
                {
                  ok: true,
                  pending: true,
                  type: 'video',
                  taskId,
                  message: 'Video is still rendering on muse2api; call muse_generate_video with this task_id to continue waiting.'
                },
                null,
                2
              )
            }
          }
          throw err
        }
      } else {
        finalTask = created
      }
      const media = extractMediaUrl(finalTask)
      const shareUrl = media.url ? normalizeShareUrl(upstream.baseUrl, media.url) : undefined
      const saveToDisk = args.save_to_disk === true
      if (!saveToDisk && shareUrl) {
        return {
          text: JSON.stringify(
            {
              ok: true,
              type: 'video',
              url: shareUrl,
              mime: media.mime ?? 'video/mp4',
              width: media.width,
              height: media.height,
              taskId: taskId || undefined
            },
            null,
            2
          )
        }
      }
      const dest = resolveOutPath(cwd, args.output_path, 'muse-video', 'mp4')
      const saved = await downloadToFile(upstream, media, dest)
      return {
        text: JSON.stringify(
          {
            ok: true,
            type: 'video',
            file: dest,
            bytes: saved.bytes,
            url: shareUrl ?? saved.sourceUrl,
            mime: media.mime ?? 'video/mp4',
            width: media.width,
            height: media.height,
            taskId: taskId || undefined
          },
          null,
          2
        )
      }
    }

    if (name === 'muse_generate_image') {
      const prompt = String(args.prompt ?? '').trim()
      if (!prompt) return { text: 'Error: prompt is required', isError: true }
      const size = typeof args.size === 'string' && args.size.trim() ? args.size.trim() : '16:9'
      const body: Record<string, unknown> = { prompt, size, response_format: 'url', async: true }
      if (args.background === 'transparent' || args.background === 'opaque') {
        body.background = args.background
      }
      const createRes = await fetch(new URL('/v1/images/generations', upstream.baseUrl), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${upstream.apiKey}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify(body)
      })
      if (!createRes.ok) {
        const errText = await createRes.text().catch(() => '')
        return { text: `muse2api /v1/images/generations failed (${createRes.status}): ${errText.slice(0, 300)}`, isError: true }
      }
      const created = (await createRes.json()) as Record<string, unknown>
      const taskId = typeof created.id === 'string' ? created.id : ''
      const direct = extractMediaUrl(created)
      const finalTask =
        taskId && !direct.url && !direct.b64
          ? await pollTask(upstream, `/v1/images/generations/${encodeURIComponent(taskId)}`, Math.min(pollIntervalMs, 2000), maxWaitMs)
          : created
      const media = extractMediaUrl(finalTask)
      const shareUrl = media.url ? normalizeShareUrl(upstream.baseUrl, media.url) : undefined
      const saveToDisk = args.save_to_disk === true
      if (!saveToDisk && shareUrl) {
        return {
          text: JSON.stringify(
            {
              ok: true,
              type: 'image',
              url: shareUrl,
              mime: media.mime ?? 'image/png',
              width: media.width,
              height: media.height,
              taskId: taskId || undefined
            },
            null,
            2
          )
        }
      }
      const dest = resolveOutPath(cwd, args.output_path, 'muse-image', 'png')
      const saved = await downloadToFile(upstream, media, dest)
      return {
        text: JSON.stringify(
          {
            ok: true,
            type: 'image',
            file: dest,
            bytes: saved.bytes,
            url: shareUrl ?? saved.sourceUrl,
            mime: media.mime ?? 'image/png',
            width: media.width,
            height: media.height,
            taskId: taskId || undefined
          },
          null,
          2
        )
      }
    }

    return { text: `Unknown tool: ${name}`, isError: true }
  } catch (err) {
    return { text: err instanceof Error ? err.message : String(err), isError: true }
  }
}

export function handleMuseMediaMcpRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  upstream: MuseMediaUpstream,
  fallbackCwd: string
): void {
  if (req.method === 'DELETE' || req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, server: 'muse-media' }))
    return
  }

  const parsedUrl = new URL(req.url ?? '/mcp', 'http://127.0.0.1')
  const cwd = parsedUrl.searchParams.get('cwd')?.trim() || fallbackCwd

  const chunks: Buffer[] = []
  req.on('data', (c: Buffer) => chunks.push(c))
  req.on('end', () => {
    void (async () => {
      let msg: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
      try {
        msg = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }))
        return
      }

      const method = msg.method ?? ''
      mlog.info(`mcp <- ${method}${method === 'tools/call' ? ` (${String(msg.params?.name ?? '')})` : ''} cwd=${cwd}`)
      if (msg.id === undefined || method.startsWith('notifications/')) {
        res.writeHead(202, { 'mcp-session-id': 'muse-media-1' })
        res.end()
        return
      }

      const sendResult = (result: unknown) => {
        const body = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })
        res.writeHead(200, {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          'mcp-session-id': 'muse-media-1'
        })
        res.end(body)
      }

      if (method === 'initialize') {
        sendResult({
          protocolVersion: String(msg.params?.protocolVersion ?? '2025-03-26'),
          capabilities: { tools: {} },
          serverInfo: { name: 'muse-media', version: '1.0.0' }
        })
        return
      }

      if (method === 'ping') {
        sendResult({})
        return
      }

      if (method === 'tools/list') {
        sendResult({ tools: TOOLS })
        return
      }

      if (method === 'tools/call') {
        const toolName = String(msg.params?.name ?? '')
        const toolArgs = (msg.params?.arguments ?? {}) as Record<string, unknown>
        const out = await runMuseMediaTool(upstream, cwd, toolName, toolArgs)
        sendResult({
          content: [{ type: 'text', text: out.text }],
          ...(out.isError ? { isError: true } : {})
        })
        return
      }

      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: `Method not found: ${method}` }
      })
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
      res.end(body)
    })()
  })
}
