// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #5a: Smart Live Preview — Auto-Port Detector
 *
 * Scans terminal / dev-server stdout chunks (ANSI-stripped) for local HTTP
 * server URLs (Vite, Next.js, Uvicorn, Flask, Cargo, Go, etc.) and maintains
 * a live registry of detected preview endpoints per session/project.
 */

export interface LivePreviewEntry {
  url: string
  port: number
  source: string
  sessionId?: string | undefined
  detectedAt: number
}

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g
const LOCAL_URL_RE = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{2,5})(?:\/[^\s"'<>)\]]*)?/gi

export function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, '')
}

export function extractPreviewUrls(chunk: string): Array<{ url: string; port: number }> {
  const clean = stripAnsi(chunk)
  const seen = new Map<string, { url: string; port: number }>()
  for (const match of clean.matchAll(LOCAL_URL_RE)) {
    const raw = match[0]
    const port = Number(match[1])
    if (!Number.isInteger(port) || port < 80 || port > 65535) continue
    try {
      const parsed = new URL(raw)
      if (parsed.hostname === '0.0.0.0' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') {
        parsed.hostname = 'localhost'
      }
      const normalized = parsed.toString().replace(/\/$/, '')
      if (!seen.has(normalized)) {
        seen.set(normalized, { url: normalized, port })
      }
    } catch {
      /* ignore malformed url */
    }
  }
  return [...seen.values()]
}

export class LivePreviewRegistry {
  private readonly entries = new Map<string, LivePreviewEntry>()

  public ingestTerminalChunk(chunk: string, meta: { sessionId?: string | undefined; source?: string | undefined }): LivePreviewEntry[] {
    const found = extractPreviewUrls(chunk)
    const added: LivePreviewEntry[] = []
    for (const item of found) {
      const entry: LivePreviewEntry = {
        url: item.url,
        port: item.port,
        source: meta.source ?? 'terminal',
        sessionId: meta.sessionId,
        detectedAt: Date.now()
      }
      const existed = this.entries.has(item.url)
      this.entries.set(item.url, entry)
      if (!existed) added.push(entry)
    }
    return added
  }

  public list(sessionId?: string): LivePreviewEntry[] {
    const all = [...this.entries.values()].sort((a, b) => b.detectedAt - a.detectedAt)
    return sessionId ? all.filter((e) => !e.sessionId || e.sessionId === sessionId) : all
  }

  public remove(url: string): boolean {
    return this.entries.delete(url)
  }

  public clear(sessionId?: string): void {
    if (!sessionId) {
      this.entries.clear()
      return
    }
    for (const [k, v] of this.entries.entries()) {
      if (v.sessionId === sessionId) this.entries.delete(k)
    }
  }
}
