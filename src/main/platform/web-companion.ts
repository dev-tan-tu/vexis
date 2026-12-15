// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #6: Mobile / Web Companion Remote Control Server (Claude Code Remote / Codex Mobile style)
 *
 * - Authenticated HTTP + SSE server inside ShanFlow (`127.0.0.1` or `0.0.0.0`)
 * - Optional 1-click Cloudflare Quick Tunnel (`cloudflared tunnel --url ...`)
 *   that produces a real public HTTPS URL + scannable QR code working over 4G/5G
 * - Full mobile chat UI: session switcher, create new session (Muse/Claude/Codex/AGY),
 *   full live conversation history (including Muse inline video/image), 1-tap Approve/Deny
 *   for pending permissions, and live reply composer.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import * as http from 'node:http'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'

export interface CompanionSessionSummary {
  id: string
  title: string
  engine: string
  cwd: string
  running: boolean
  updatedAt: number
}

export interface CompanionMessageView {
  id: string
  role: 'user' | 'assistant' | 'system'
  text: string
  ts?: number | undefined
}

export interface CompanionProjectView {
  id: string
  name: string
  path: string
}

export interface CompanionActionItem {
  id: string
  kind: string
  sessionId: string
  title: string
  detail: string
  requestId?: string | undefined
}

export interface CompanionSkillItem {
  name: string
  description: string
  kind: 'skill' | 'command'
}

export interface CompanionAttachment {
  id: string
  kind: 'image' | 'file'
  name: string
  mediaType: string
  size: number
  path?: string | undefined
  dataBase64?: string | undefined
}

export interface CompanionSendAttachments {
  images?: Array<{ mediaType: string; data: string }> | undefined
  files?: Array<{ id: string; name: string; mediaType: string; size: number; path?: string | undefined }> | undefined
}

export interface CompanionModelItem {
  id: string
  label: string
  description?: string | undefined
}

export interface CompanionQuotaItem {
  engine: string
  label: string
  status: string
  headline: string
  detail: string
  percent?: number | undefined
  windows?: Array<{ label: string; remainingPercent: number; resetsAt?: string | undefined }> | undefined
  accounts?: Array<{ label: string; status: string; videoReady?: boolean | undefined }> | undefined
}

export interface CompanionBridge {
  listSessions: () => CompanionSessionSummary[]
  listProjects?: () => CompanionProjectView[]
  createProject?: (nameOrPath: string) => Promise<CompanionProjectView | null> | CompanionProjectView | null
  getMessages?: (sessionId: string) => Promise<CompanionMessageView[]> | CompanionMessageView[]
  createSession?: (projectId: string, engine: string) => Promise<CompanionSessionSummary | null>
  listSkills?: (sessionId: string) => Promise<CompanionSkillItem[]> | CompanionSkillItem[]
  listModels?: (
    sessionId: string
  ) => Promise<{
    currentModel?: string | undefined
    currentEffort?: string | undefined
    currentPermissionMode?: string | undefined
    models: CompanionModelItem[]
  }>
  setSessionOptions?: (
    sessionId: string,
    opts: { model?: string | undefined; effort?: string | undefined; permissionMode?: string | undefined }
  ) => Promise<boolean> | boolean
  getQuota?: () => Promise<CompanionQuotaItem[]>
  uploadFile?: (
    sessionId: string,
    name: string,
    mediaType: string,
    dataBase64: string
  ) => Promise<CompanionAttachment> | CompanionAttachment
  stopSession?: (sessionId: string) => Promise<boolean> | boolean
  listInbox: () => Promise<CompanionActionItem[]> | CompanionActionItem[]
  resolvePermission: (requestId: string, allow: boolean) => Promise<boolean> | boolean
  sendMessage: (
    sessionId: string,
    text: string,
    attachments?: CompanionSendAttachments
  ) => Promise<boolean> | boolean
}

export interface WebCompanionStatus {
  running: boolean
  host: string
  port: number
  token: string
  localUrl: string
  lanUrls: string[]
  publicUrl?: string | undefined
  tunnelState: 'off' | 'starting' | 'connected' | 'error'
  tunnelError?: string | undefined
}

function getLanIpv4s(): string[] {
  const out: string[] = []
  const nets = networkInterfaces()
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address)
    }
  }
  return out
}

function safeTokenEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

function findCloudflaredBinary(): string | null {
  const candidates = ['/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared', '/usr/bin/cloudflared']
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return 'cloudflared'
}

const iconCache = new Map<number, Buffer>()

function findAppIconPngPath(): string | null {
  const candidates = [
    join(process.cwd(), 'build', 'icon.png'),
    join(__dirname, '../../build/icon.png'),
    join(__dirname, '../../../build/icon.png'),
    ...(process.resourcesPath
      ? [join(process.resourcesPath, 'icon.png'), join(process.resourcesPath, 'build', 'icon.png')]
      : [])
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

function loadAppIconPng(size: number): Buffer {
  const cached = iconCache.get(size)
  if (cached) return cached
  const iconPath = findAppIconPngPath()
  if (iconPath) {
    const raw = readFileSync(iconPath)
    if (size !== 512 && process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { nativeImage } = require('electron') as typeof import('electron')
        const img = nativeImage.createFromBuffer(raw)
        if (!img.isEmpty()) {
          const resized = img.resize({ width: size, height: size, quality: 'best' }).toPNG()
          iconCache.set(size, resized)
          return resized
        }
      } catch {
        /* fall back to original 512x512 app icon */
      }
    }
    iconCache.set(size, raw)
    return raw
  }
  // Minimal 1x1 transparent PNG fallback only if build/icon.png is absent
  const fallback = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
  iconCache.set(size, fallback)
  return fallback
}

const SERVICE_WORKER_JS = `const CACHE_NAME = 'vexis-remote-v3';
const STATIC_ASSETS = ['./app-icon-192.png', './app-icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.includes('/api/')) return;
  if (url.pathname.endsWith('/app-icon-192.png') || url.pathname.endsWith('/app-icon-512.png')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }))
    );
    return;
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req).then((hit) => hit || new Response('Offline — reconnect to Vexis Desktop', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } })))
  );
});
`

const MOBILE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover" />
<meta name="theme-color" content="#090b10" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="Vexis Remote" />
<link rel="manifest" id="manifestLink" href="./manifest.webmanifest" />
<link rel="apple-touch-icon" sizes="192x192" href="./app-icon-192.png" />
<link rel="icon" type="image/png" sizes="192x192" href="./app-icon-192.png" />
<title>Vexis Remote</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #090b10;
    --panel: rgba(15, 19, 28, 0.92);
    --card: #131823;
    --card-2: #192030;
    --line: rgba(255, 255, 255, 0.08);
    --line-strong: rgba(255, 255, 255, 0.14);
    --fg: #eef2fa;
    --muted: #8a95aa;
    --accent: #5b8def;
    --accent-soft: rgba(91, 141, 239, 0.16);
    --ok: #34d399;
    --warn: #fbbf24;
    --bad: #f87171;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; height: 100%; background: var(--bg); color: var(--fg);
    font: 15px/1.55 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
    overscroll-behavior: none;
  }
  .app { display: flex; flex-direction: column; height: 100dvh; max-width: 720px; margin: 0 auto; position: relative; }

  /* Top Glass Header */
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: calc(10px + env(safe-area-inset-top)) 14px 10px;
    background: var(--panel); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 20;
  }
  .brand-btn {
    display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;
    background: transparent; border: none; padding: 2px 4px 2px 0; color: inherit; text-align: left; cursor: pointer;
  }
  .logo-wrap { position: relative; width: 32px; height: 32px; flex: 0 0 32px; }
  .logo-wrap img { width: 32px; height: 32px; border-radius: 9px; display: block; object-fit: cover; box-shadow: 0 2px 10px rgba(0,0,0,0.45); }
  .status-dot {
    position: absolute; right: -2px; bottom: -2px; width: 10px; height: 10px;
    border-radius: 50%; background: var(--ok); border: 2px solid #0f131c;
  }
  .session-meta { min-width: 0; flex: 1; }
  .session-name {
    font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 5px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .session-sub { font-size: 11px; color: var(--muted); display: flex; align-items: center; gap: 6px; }
  .eng-pill {
    display: inline-flex; align-items: center; gap: 4px; padding: 1px 6px; border-radius: 999px;
    font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em;
    background: rgba(255,255,255,0.06); color: #b9c5dc;
  }
  .eng-muse { background: rgba(168, 85, 247, 0.16); color: #d8b4fe; }
  .eng-antigravity { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }
  .eng-claude { background: rgba(251, 146, 60, 0.18); color: #fdba74; }
  .eng-codex { background: rgba(52, 211, 153, 0.16); color: #6ee7b7; }

  .hdr-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
  .icon-btn {
    height: 34px; min-width: 34px; padding: 0 10px; border-radius: 10px;
    border: 1px solid var(--line); background: var(--card); color: var(--fg);
    font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; justify-content: center; gap: 5px; cursor: pointer;
  }
  .icon-btn:active { transform: scale(0.96); background: var(--card-2); }
  .icon-btn.accent { background: var(--accent-soft); border-color: rgba(91,141,239,0.4); color: #b7d2ff; }

  /* Thread */
  .thread {
    flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch;
    padding: 16px 14px 20px; display: flex; flex-direction: column; gap: 14px;
  }
  .empty-state {
    margin: auto; text-align: center; padding: 28px 20px; max-width: 300px;
    display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--muted);
  }
  .empty-state img { width: 52px; height: 52px; border-radius: 14px; opacity: 0.92; }
  .msg { max-width: 92%; word-break: break-word; }
  .msg.user {
    align-self: flex-end; padding: 10px 14px; border-radius: 18px 18px 4px 18px;
    background: linear-gradient(135deg, rgba(91,141,239,0.28), rgba(79,115,220,0.2));
    border: 1px solid rgba(91,141,239,0.38); color: #f3f7ff; white-space: pre-wrap;
  }
  .msg.assistant {
    align-self: flex-start; width: 100%; max-width: 100%;
    padding: 12px 14px; border-radius: 16px;
    background: var(--card); border: 1px solid var(--line);
  }
  .msg.system { align-self: center; font-size: 12px; color: var(--muted); text-align: center; }
  .msg-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; font-size: 11px; color: var(--muted); }
  .msg-body { white-space: pre-wrap; }
  .msg-body p { margin: 0 0 8px; }
  .msg-body p:last-child { margin-bottom: 0; }
  .msg-body strong { color: #fff; font-weight: 600; }
  .msg-body code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px;
    background: rgba(255,255,255,0.07); padding: 1px 5px; border-radius: 5px; color: #c7dcff;
  }
  .code-wrap {
    margin: 8px 0; border-radius: 10px; overflow: hidden; border: 1px solid var(--line); background: #07090e;
  }
  .code-bar {
    display: flex; justify-content: space-between; align-items: center; padding: 5px 10px;
    background: rgba(255,255,255,0.03); border-bottom: 1px solid var(--line); font-size: 11px; color: var(--muted);
  }
  .code-bar button { padding: 2px 8px; font-size: 11px; border-radius: 6px; }
  .code-wrap pre {
    margin: 0; padding: 10px 12px; overflow-x: auto; font-size: 12.5px; line-height: 1.45;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #dbe7ff; white-space: pre;
  }
  .msg video { width: 100%; max-height: 380px; border-radius: 12px; background: #000; margin: 8px 0; display: block; }
  .msg img.media-img { width: 100%; max-height: 420px; object-fit: cover; border-radius: 12px; margin: 8px 0; display: block; cursor: zoom-in; }
  .msg a { color: #7aa7ff; text-decoration: none; }
  .msg a:hover { text-decoration: underline; }

  .jump-btn {
    position: absolute; right: 16px; bottom: 86px; width: 38px; height: 38px; border-radius: 50%;
    background: var(--card-2); border: 1px solid var(--line-strong); color: var(--fg);
    box-shadow: 0 6px 20px rgba(0,0,0,0.5); display: none; align-items: center; justify-content: center; z-index: 15; cursor: pointer;
  }
  .jump-btn.show { display: flex; }

  /* Thumb-zone Action Inbox */
  .inbox { padding: 0 12px; display: flex; flex-direction: column; gap: 8px; max-height: 36vh; overflow-y: auto; flex-shrink: 0; }
  .inbox:empty { display: none; }
  .perm {
    background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.35);
    border-radius: 14px; padding: 11px 13px; margin-bottom: 6px;
  }
  .perm .row { display: flex; gap: 8px; margin-top: 9px; }
  .perm .row button { flex: 1; height: 38px; border-radius: 10px; font-weight: 600; }

  /* Attachments & Slash Suggestions */
  .attach-bar {
    display: flex; gap: 8px; overflow-x: auto; padding: 0 12px 8px;
  }
  .attach-bar:empty { display: none; }
  .attach-chip {
    position: relative; flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px;
    background: var(--card-2); border: 1px solid var(--line-strong); border-radius: 12px;
    padding: 5px 8px; font-size: 12px; max-width: 190px;
  }
  .attach-chip img { width: 28px; height: 28px; border-radius: 6px; object-fit: cover; flex: 0 0 28px; }
  .attach-chip .aname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .attach-chip .arm {
    background: transparent; border: none; color: var(--muted); padding: 0 2px; font-size: 15px; line-height: 1; cursor: pointer;
  }
  .slash-bar {
    display: none; gap: 6px; overflow-x: auto; padding: 0 12px 8px;
  }
  .slash-bar.open { display: flex; }
  .slash-chip {
    flex: 0 0 auto; padding: 6px 10px; border-radius: 999px; background: var(--card-2);
    border: 1px solid rgba(91,141,239,0.35); color: #cde0ff; font-size: 12px; cursor: pointer; white-space: nowrap;
  }

  /* Antigravity-style Two-Row Mobile Composer */
  .composer-wrap {
    padding: 8px 12px calc(10px + env(safe-area-inset-bottom));
    background: var(--panel); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    border-top: 1px solid var(--line);
  }
  .composer {
    display: flex; flex-direction: column; gap: 6px;
    background: var(--card); border: 1px solid var(--line-strong); border-radius: 18px;
    padding: 10px 10px 8px 12px; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  }
  .composer:focus-within { border-color: rgba(91, 141, 239, 0.65); }
  textarea#prompt {
    width: 100%; background: transparent; border: none; outline: none; color: var(--fg);
    font: 16px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
    resize: none; max-height: 120px; padding: 0 2px; min-height: 26px;
  }
  .composer-foot {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
  }
  .composer-left, .composer-right { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .plus-btn {
    width: 30px; height: 30px; border-radius: 9px; border: 1px solid var(--line); flex: 0 0 30px;
    background: var(--card-2); color: var(--fg); font-size: 18px; line-height: 1;
    display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
  }
  .plus-btn:active { transform: scale(0.94); }
  .foot-pill {
    height: 30px; padding: 0 9px; border-radius: 9px; border: 1px solid var(--line);
    background: rgba(255,255,255,0.03); color: #b9c5dc; font-size: 12px; font-weight: 500;
    display: inline-flex; align-items: center; gap: 5px; cursor: pointer; white-space: nowrap;
  }
  .foot-pill:active { background: var(--card-2); }
  .q-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); display: inline-block; }
  .send-btn {
    width: 32px; height: 32px; border-radius: 50%; border: none; flex: 0 0 32px;
    background: var(--accent); color: #050912; font-size: 16px; font-weight: 700;
    display: flex; align-items: center; justify-content: center; cursor: pointer;
  }
  .send-btn.stop { background: rgba(248, 113, 113, 0.22); border: 1px solid var(--bad); color: var(--bad); font-size: 13px; }
  .send-btn:disabled { opacity: 0.4; }
  .send-btn:active { transform: scale(0.94); }
  .tool-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tool-card {
    display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
    padding: 12px; border-radius: 13px; border: 1px solid var(--line); background: var(--card);
    color: var(--fg); text-align: left; cursor: pointer;
  }
  .tool-card:active { background: var(--card-2); }

  button { background: var(--card); color: var(--fg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 13px; font-size: 13px; font-weight: 500; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #060a12; font-weight: 600; }
  button.ok { background: rgba(52,211,153,0.16); border-color: var(--ok); color: var(--ok); }
  button.bad { background: rgba(248,113,113,0.16); border-color: var(--bad); color: var(--bad); }
  .muted { color: var(--muted); font-size: 12px; }

  /* Mobile Bottom Sheets */
  .sheet-bg {
    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.62); backdrop-filter: blur(4px);
    display: none; align-items: flex-end; justify-content: center; z-index: 40;
  }
  .sheet-bg.open { display: flex; }
  .sheet {
    width: 100%; max-width: 540px; max-height: 82dvh;
    background: #111622; border: 1px solid var(--line-strong); border-bottom: none;
    border-radius: 20px 20px 0 0; padding: 12px 16px calc(18px + env(safe-area-inset-bottom));
    display: flex; flex-direction: column; gap: 12px; animation: slideUp 0.18s ease-out;
  }
  @keyframes slideUp { from { transform: translateY(24px); opacity: 0.6; } to { transform: none; opacity: 1; } }
  .sheet-handle { width: 38px; height: 4px; border-radius: 99px; background: rgba(255,255,255,0.18); margin: 0 auto 2px; }
  .sheet-head { display: flex; align-items: center; justify-content: space-between; }
  .sheet-list { overflow-y: auto; display: flex; flex-direction: column; gap: 6px; max-height: 55dvh; }
  .sess-item {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 11px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--card);
    color: var(--fg); text-align: left; cursor: pointer; width: 100%;
  }
  .sess-item.active { border-color: var(--accent); background: var(--accent-soft); }
  .sess-title { font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .eng-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .eng-opt {
    padding: 11px; border-radius: 12px; border: 1px solid var(--line); background: var(--card);
    text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 2px;
  }
  .eng-opt.selected { border-color: var(--accent); background: var(--accent-soft); }
  select, input.field {
    width: 100%; background: var(--bg); color: var(--fg); border: 1px solid var(--line-strong);
    border-radius: 12px; padding: 11px 12px; font-size: 15px;
  }

  .q-card {
    padding: 12px; border-radius: 13px; border: 1px solid var(--line); background: var(--card);
    display: flex; flex-direction: column; gap: 8px;
  }
  .q-bar-track { height: 5px; border-radius: 99px; background: rgba(255,255,255,0.08); overflow: hidden; }
  .q-bar-fill { height: 100%; border-radius: 99px; transition: width 0.25s ease; }
  .q-win { display: flex; flex-direction: column; gap: 3px; }
  .q-win-row { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); }
  .q-accs { display: flex; flex-wrap: wrap; gap: 5px; }
  .q-acc {
    padding: 2px 7px; border-radius: 999px; font-size: 11px; border: 1px solid var(--line);
    background: rgba(255,255,255,0.03); display: inline-flex; align-items: center; gap: 4px;
  }

  /* Lightbox */
  .lightbox {
    position: fixed; inset: 0; background: rgba(0,0,0,0.92); display: none;
    align-items: center; justify-content: center; padding: 16px; z-index: 60;
  }
  .lightbox.open { display: flex; }
  .lightbox img { max-width: 100%; max-height: 92dvh; border-radius: 10px; }
</style>
</head>
<body>
<div class="app">
  <header>
    <button class="brand-btn" onclick="openSessionsSheet()" aria-label="Switch session">
      <div class="logo-wrap">
        <img src="./app-icon-192.png" alt="Vexis" />
        <span class="status-dot" id="dot"></span>
      </div>
      <div class="session-meta">
        <div class="session-name"><span id="activeTitle">Vexis Remote</span><span style="opacity:.55;font-size:11px">▾</span></div>
        <div class="session-sub" id="activeSub">Connecting…</div>
      </div>
    </button>
    <div class="hdr-actions">
      <button class="icon-btn accent" id="installBtn" style="display:none" onclick="installPwa()">Install</button>
      <button class="icon-btn" onclick="openNewModal()">+ New</button>
    </div>
  </header>

  <div class="thread" id="thread">
    <div class="empty-state">
      <img src="./app-icon-192.png" alt="Vexis" />
      <div>Loading sessions…</div>
    </div>
  </div>

  <button class="jump-btn" id="jumpBtn" onclick="scrollToBottom(true)" aria-label="Scroll to latest">↓</button>
  <div class="inbox" id="inbox"></div>
  <div class="slash-bar" id="slashBar"></div>
  <div class="attach-bar" id="attachBar"></div>

  <div class="composer-wrap">
    <div class="composer">
      <textarea id="prompt" rows="1" placeholder="Ask anything, /skill, or attach…" oninput="onPromptInput(this)" onkeydown="onPromptKey(event)"></textarea>
      <div class="composer-foot">
        <div class="composer-left" style="overflow-x:auto;scrollbar-width:none">
          <button class="plus-btn" onclick="openToolsSheet()" aria-label="Attach file or skill">+</button>
          <button class="foot-pill" id="modelPill" onclick="openModelSheet()"><span id="modelText">Model</span><span style="opacity:.6;font-size:10px">▾</span></button>
          <button class="foot-pill" id="modePill" onclick="openModeSheet()"><span id="modeText">Bypass</span><span style="opacity:.6;font-size:10px">▾</span></button>
          <button class="foot-pill" onclick="openSkillsSheet()">✨ Skills</button>
          <button class="foot-pill" id="quotaPill" onclick="openQuotaSheet()"><span class="q-dot" id="qDot"></span><span id="qText">Quota</span></button>
        </div>
        <div class="composer-right">
          <button class="send-btn" id="sendBtn" onclick="onSendOrStop()" aria-label="Send">↑</button>
        </div>
      </div>
    </div>
  </div>
  <input type="file" id="photoPicker" accept="image/*" multiple style="display:none" onchange="handleFiles(this.files);this.value=''" />
  <input type="file" id="filePicker" multiple style="display:none" onchange="handleFiles(this.files);this.value=''" />
</div>

<!-- Permission Mode Sheet -->
<div class="sheet-bg" id="modeSheet" onclick="if(event.target===this)closeSheet('modeSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">Permission Mode</strong></div>
    <div class="sheet-list" id="modeList">
      <button class="sess-item" data-mode="bypass" onclick="pickMode('bypass')"><div><div class="sess-title">Bypass</div><div class="muted">Run tools & edits without asking</div></div></button>
      <button class="sess-item" data-mode="auto" onclick="pickMode('auto')"><div><div class="sess-title">Auto</div><div class="muted">Auto-approve safe actions</div></div></button>
      <button class="sess-item" data-mode="acceptEdits" onclick="pickMode('acceptEdits')"><div><div class="sess-title">Accept Edits</div><div class="muted">Auto-edit files, ask before shell</div></div></button>
      <button class="sess-item" data-mode="plan" onclick="pickMode('plan')"><div><div class="sess-title">Plan</div><div class="muted">Read-only planning mode</div></div></button>
      <button class="sess-item" data-mode="default" onclick="pickMode('default')"><div><div class="sess-title">Ask</div><div class="muted">Ask confirmation for edits & shell</div></div></button>
    </div>
  </div>
</div>

<!-- Model & Effort Sheet -->
<div class="sheet-bg" id="modelSheet" onclick="if(event.target===this)closeSheet('modelSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">Model & Thinking Effort</strong></div>
    <div style="display:flex;gap:6px" id="effortRow">
      <button class="foot-pill" style="flex:1;justify-content:center" data-eff="low" onclick="pickEffort('low')">Low</button>
      <button class="foot-pill" style="flex:1;justify-content:center" data-eff="medium" onclick="pickEffort('medium')">Medium</button>
      <button class="foot-pill" style="flex:1;justify-content:center" data-eff="high" onclick="pickEffort('high')">High</button>
      <button class="foot-pill" style="flex:1;justify-content:center" data-eff="max" onclick="pickEffort('max')">Max</button>
    </div>
    <div class="sheet-list" id="modelsList"><div class="muted">Loading models…</div></div>
  </div>
</div>

<!-- Quota Sheet -->
<div class="sheet-bg" id="quotaSheet" onclick="if(event.target===this)closeSheet('quotaSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <strong style="font-size:16px">Live Engine Quotas</strong>
      <button class="icon-btn" onclick="loadQuota(true)">↻</button>
    </div>
    <div class="sheet-list" id="quotaList"><div class="muted">Checking quotas…</div></div>
  </div>
</div>

<!-- Attach & Skills Sheet -->
<div class="sheet-bg" id="toolsSheet" onclick="if(event.target===this)closeSheet('toolsSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">Attach & Tools</strong></div>
    <div class="tool-grid">
      <button class="tool-card" onclick="closeSheet('toolsSheet');document.getElementById('photoPicker').click()">
        <strong>📷 Photo / Image</strong>
        <span class="muted">Gallery or camera</span>
      </button>
      <button class="tool-card" onclick="closeSheet('toolsSheet');document.getElementById('filePicker').click()">
        <strong>📎 Upload File</strong>
        <span class="muted">PDF, code, text…</span>
      </button>
      <button class="tool-card" onclick="closeSheet('toolsSheet');openSkillsSheet()">
        <strong>✨ Skills & /Cmd</strong>
        <span class="muted" id="skillCountLabel">Browse installed skills</span>
      </button>
      <button class="tool-card" onclick="closeSheet('toolsSheet');stopActiveSession()">
        <strong>⏹ Stop Turn</strong>
        <span class="muted">Interrupt running AI</span>
      </button>
    </div>
  </div>
</div>

<!-- Skills & Commands Sheet -->
<div class="sheet-bg" id="skillsSheet" onclick="if(event.target===this)closeSheet('skillsSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">Skills & Slash Commands</strong></div>
    <input class="field" id="skillSearch" placeholder="Search skills (e.g. ui, plan, compact)…" oninput="renderSkillsList()" />
    <div class="sheet-list" id="skillsList"></div>
  </div>
</div>

<!-- Sessions Switcher Sheet -->
<div class="sheet-bg" id="sessionsSheet" onclick="if(event.target===this)closeSheet('sessionsSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <strong style="font-size:16px">Sessions</strong>
      <div style="display:flex;gap:6px">
        <button class="icon-btn" onclick="refreshAll()">↻</button>
        <button class="icon-btn" onclick="closeSheet('sessionsSheet');openNewProjectSheet()">+ Project</button>
        <button class="icon-btn accent" onclick="closeSheet('sessionsSheet');openNewModal()">+ Session</button>
      </div>
    </div>
    <div class="sheet-list" id="sessionsList"></div>
  </div>
</div>

<!-- New Session Sheet -->
<div class="sheet-bg" id="newModal" onclick="if(event.target===this)closeSheet('newModal')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">New Remote Session</strong></div>
    <div class="eng-grid" id="engGrid">
      <button class="eng-opt selected" data-eng="muse" onclick="pickEngine('muse')"><strong>Muse</strong><span class="muted">Video · Image · Code</span></button>
      <button class="eng-opt" data-eng="antigravity" onclick="pickEngine('antigravity')"><strong>Antigravity</strong><span class="muted">Gemini Agent</span></button>
      <button class="eng-opt" data-eng="claude" onclick="pickEngine('claude')"><strong>Claude</strong><span class="muted">Claude Code</span></button>
      <button class="eng-opt" data-eng="codex" onclick="pickEngine('codex')"><strong>Codex</strong><span class="muted">OpenAI Codex</span></button>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <select id="newProject" style="flex:1"></select>
      <button class="icon-btn accent" style="height:42px;padding:0 12px;flex:0 0 auto" onclick="openNewProjectSheet()">+ Project</button>
    </div>
    <div style="display:flex;gap:8px;margin-top:4px">
      <button style="flex:1;height:42px" onclick="closeSheet('newModal')">Cancel</button>
      <button class="primary" style="flex:1;height:42px" onclick="createNew()">Create Session</button>
    </div>
  </div>
</div>

<!-- New Project Sheet -->
<div class="sheet-bg" id="newProjectSheet" onclick="if(event.target===this)closeSheet('newProjectSheet')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><strong style="font-size:16px">New Project</strong></div>
    <div class="muted">Enter a folder name (created in ~/ShanFlow/&lt;name&gt;) or full path on your Mac:</div>
    <input class="field" id="newProjectInput" placeholder="e.g. my-app or ~/code/demo" onkeydown="if(event.key==='Enter')createNewProject()" />
    <div style="display:flex;gap:8px;margin-top:4px">
      <button style="flex:1;height:42px" onclick="closeSheet('newProjectSheet')">Cancel</button>
      <button class="primary" style="flex:1;height:42px" onclick="createNewProject()">Create Project</button>
    </div>
  </div>
</div>

<!-- iOS Install Sheet -->
<div class="sheet-bg" id="iosModal" onclick="if(event.target===this)closeSheet('iosModal')">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <strong style="font-size:16px">Install Vexis Remote</strong>
    <div class="muted" style="font-size:13px;line-height:1.5">On iPhone / iPad Safari: tap the <strong>Share</strong> icon in the bottom bar, then select <strong>Add to Home Screen</strong>.</div>
    <button class="primary" style="height:42px" onclick="closeSheet('iosModal')">Got it</button>
  </div>
</div>

<!-- Token Connect Sheet -->
<div class="sheet-bg" id="authModal">
  <div class="sheet">
    <div class="sheet-handle"></div>
    <strong style="font-size:16px">Connect Vexis Remote</strong>
    <div class="muted">Re-scan the QR code from Vexis desktop or paste your token:</div>
    <input class="field" id="tokenInput" placeholder="Paste companion token…" />
    <button class="primary" style="height:42px" onclick="saveManualToken()">Connect</button>
  </div>
</div>

<div class="lightbox" id="lightbox" onclick="this.classList.remove('open')">
  <img id="lightboxImg" src="" alt="Preview" />
</div>

<script>
  const qs = new URLSearchParams(location.search);
  let token = qs.get('token') || localStorage.getItem('sf_companion_token') || '';
  if (token) localStorage.setItem('sf_companion_token', token);
  const basePath = location.pathname.endsWith('/') ? location.pathname : location.pathname + '/';
  if (token) {
    const ml = document.getElementById('manifestLink');
    if (ml) ml.setAttribute('href', basePath + 'manifest.webmanifest?token=' + encodeURIComponent(token));
  }
  let activeSid = qs.get('session') || '';
  let selectedEngine = 'muse';
  let sessions = [];
  let projects = [];
  let skills = [];
  let quotas = [];
  let models = [];
  let currentModel = '';
  let currentEffort = 'high';
  let currentPermissionMode = 'bypass';
  let pendingAttachments = [];
  let lastRenderSig = '';
  let deferredInstall = null;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(basePath + 'sw.js', { scope: basePath }).catch(() => {});
  }
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (!isStandalone) document.getElementById('installBtn').style.display = 'inline-flex';
  });
  if (isIos && !isStandalone) {
    document.getElementById('installBtn').style.display = 'inline-flex';
  }
  async function installPwa() {
    if (deferredInstall) {
      deferredInstall.prompt();
      await deferredInstall.userChoice.catch(() => {});
      deferredInstall = null;
      document.getElementById('installBtn').style.display = 'none';
      return;
    }
    if (isIos) document.getElementById('iosModal').classList.add('open');
  }
  function closeSheet(id) { document.getElementById(id).classList.remove('open'); }
  function openSessionsSheet() { renderSessions(); document.getElementById('sessionsSheet').classList.add('open'); }
  function openToolsSheet() {
    document.getElementById('skillCountLabel').textContent = skills.length ? (skills.length + ' skills available') : 'Browse installed skills';
    document.getElementById('toolsSheet').classList.add('open');
  }
  async function openSkillsSheet() {
    if (!skills.length) await loadSkills();
    document.getElementById('skillSearch').value = '';
    renderSkillsList();
    document.getElementById('skillsSheet').classList.add('open');
  }
  const MODE_LABELS = { bypass: 'Bypass', auto: 'Auto', acceptEdits: 'Edits', plan: 'Plan', default: 'Ask' };
  function openModeSheet() {
    document.querySelectorAll('#modeList .sess-item').forEach(b => b.classList.toggle('active', b.dataset.mode === currentPermissionMode));
    document.getElementById('modeSheet').classList.add('open');
  }
  async function pickMode(mode) {
    currentPermissionMode = mode;
    document.getElementById('modeText').textContent = MODE_LABELS[mode] || mode;
    closeSheet('modeSheet');
    if (activeSid) {
      await api('/api/sessions/' + encodeURIComponent(activeSid) + '/options', {
        method: 'POST',
        body: JSON.stringify({ permissionMode: mode })
      }).catch(() => {});
    }
  }
  async function openModelSheet() {
    document.getElementById('modelSheet').classList.add('open');
    await loadModels();
  }
  async function loadModels() {
    if (!activeSid || !token) return;
    try {
      const res = await api('/api/sessions/' + encodeURIComponent(activeSid) + '/models');
      models = res.models || [];
      currentModel = res.currentModel || (models[0]?.id || '');
      currentEffort = res.currentEffort || 'high';
      if (res.currentPermissionMode) {
        currentPermissionMode = res.currentPermissionMode;
        document.getElementById('modeText').textContent = MODE_LABELS[currentPermissionMode] || currentPermissionMode;
      }
      renderModels();
    } catch {}
  }
  function renderModels() {
    const active = models.find(m => m.id === currentModel) || models[0];
    const shortLabel = active ? active.label : (currentModel || 'Model');
    document.getElementById('modelText').textContent = shortLabel.length > 16 ? shortLabel.slice(0, 15) + '…' : shortLabel;
    document.querySelectorAll('#effortRow button').forEach(b => {
      const on = b.dataset.eff === currentEffort;
      b.style.borderColor = on ? 'var(--accent)' : 'var(--line)';
      b.style.background = on ? 'var(--accent-soft)' : 'rgba(255,255,255,0.03)';
      b.style.color = on ? '#dbe8ff' : '#b9c5dc';
    });
    const list = document.getElementById('modelsList');
    if (list) {
      list.innerHTML = models.map(m =>
        '<button class="sess-item ' + (m.id === currentModel ? 'active' : '') + '" onclick="pickModel(\\'' + esc(m.id) + '\\')">' +
        '<div style="min-width:0;flex:1"><div class="sess-title">' + esc(m.label) + '</div>' +
        (m.description ? '<div class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(m.description) + '</div>' : '') +
        '</div>' + (m.id === currentModel ? '<span class="eng-pill" style="color:var(--ok)">Active</span>' : '') + '</button>'
      ).join('') || '<div class="muted" style="padding:12px">No models available for this engine.</div>';
    }
  }
  async function pickModel(id) {
    currentModel = id;
    renderModels();
    closeSheet('modelSheet');
    if (activeSid) {
      await api('/api/sessions/' + encodeURIComponent(activeSid) + '/options', {
        method: 'POST',
        body: JSON.stringify({ model: id })
      }).catch(() => {});
    }
  }
  async function pickEffort(eff) {
    currentEffort = eff;
    renderModels();
    if (activeSid) {
      await api('/api/sessions/' + encodeURIComponent(activeSid) + '/options', {
        method: 'POST',
        body: JSON.stringify({ effort: eff })
      }).catch(() => {});
    }
  }
  async function openQuotaSheet() {
    document.getElementById('quotaSheet').classList.add('open');
    await loadQuota(false);
  }
  async function loadQuota(force) {
    if (!token) return;
    if (force) document.getElementById('quotaList').innerHTML = '<div class="muted">Checking quotas…</div>';
    try {
      const res = await api('/api/quota');
      quotas = res.items || [];
      renderQuota();
    } catch {}
  }
  function barColor(pct) {
    if (pct >= 40) return 'var(--ok)';
    if (pct >= 15) return 'var(--warn)';
    return 'var(--bad)';
  }
  function renderQuota() {
    const cur = sessions.find(s => s.id === activeSid);
    const activeEng = cur?.engine || 'muse';
    const match = quotas.find(q => q.engine === activeEng) || quotas[0];
    if (match) {
      const dot = document.getElementById('qDot');
      dot.style.background = match.status === 'ready' ? 'var(--ok)' : match.status === 'degraded' ? 'var(--warn)' : 'var(--bad)';
      document.getElementById('qText').textContent = (match.headline || match.status).slice(0, 14);
    }
    const list = document.getElementById('quotaList');
    if (list) {
      list.innerHTML = quotas.map(q => {
        const sc = q.status === 'ready' ? 'var(--ok)' : q.status === 'degraded' ? 'var(--warn)' : 'var(--bad)';
        const winsHtml = (q.windows || []).map(w =>
          '<div class="q-win"><div class="q-win-row"><span>' + esc(w.label) + '</span><span style="color:' + barColor(w.remainingPercent) + ';font-weight:600">' + w.remainingPercent + '%</span></div>' +
          '<div class="q-bar-track"><div class="q-bar-fill" style="width:' + w.remainingPercent + '%;background:' + barColor(w.remainingPercent) + '"></div></div></div>'
        ).join('');
        const accsHtml = (q.accounts && q.accounts.length)
          ? '<div class="q-accs">' + q.accounts.map(a => {
              const ac = a.videoReady ? 'var(--ok)' : a.status === 'cooldown' ? 'var(--warn)' : 'var(--muted)';
              return '<span class="q-acc"><span style="width:6px;height:6px;border-radius:50%;background:' + ac + '"></span>' + esc(a.label) + '</span>';
            }).join('') + '</div>'
          : '';
        return '<div class="q-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
          '<div><strong style="font-size:14px">' + esc(q.label) + '</strong><div style="font-size:13px;font-weight:600;margin-top:2px">' + esc(q.headline) + '</div></div>' +
          '<span class="eng-pill" style="color:' + sc + '">' + esc(q.status) + '</span></div>' +
          (q.detail ? '<div class="muted">' + esc(q.detail) + '</div>' : '') +
          winsHtml + accsHtml + '</div>';
      }).join('') || '<div class="muted">No quota data.</div>';
    }
  }
  function openZoom(url) { document.getElementById('lightboxImg').src = url; document.getElementById('lightbox').classList.add('open'); }
  function pickEngine(eng) {
    selectedEngine = eng;
    document.querySelectorAll('#engGrid .eng-opt').forEach(b => b.classList.toggle('selected', b.dataset.eng === eng));
  }
  function autoGrow(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }
  function onPromptInput(el) {
    autoGrow(el);
    updateSendBtn();
    const val = el.value || '';
    const bar = document.getElementById('slashBar');
    if (val.startsWith('/') && !val.includes(' ') && skills.length) {
      const q = val.slice(1).toLowerCase();
      const hits = skills.filter(s => s.name.toLowerCase().includes(q)).slice(0, 12);
      if (hits.length) {
        bar.innerHTML = hits.map(s => '<button class="slash-chip" onclick="insertSkill(\\'' + esc(s.name) + '\\')">/' + esc(s.name) + '</button>').join('');
        bar.classList.add('open');
        return;
      }
    }
    bar.classList.remove('open');
  }
  function insertSkill(name) {
    const inp = document.getElementById('prompt');
    const cur = inp.value || '';
    inp.value = cur.startsWith('/') && !cur.includes(' ') ? ('/' + name + ' ') : (cur ? cur + ' /' + name + ' ' : '/' + name + ' ');
    document.getElementById('slashBar').classList.remove('open');
    closeSheet('skillsSheet');
    autoGrow(inp);
    updateSendBtn();
    inp.focus();
  }
  async function loadSkills() {
    if (!activeSid || !token) return;
    try {
      const res = await api('/api/sessions/' + encodeURIComponent(activeSid) + '/skills');
      skills = res.items || [];
    } catch {}
  }
  function renderSkillsList() {
    const q = (document.getElementById('skillSearch').value || '').trim().toLowerCase();
    const filtered = q ? skills.filter(s => s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)) : skills;
    const list = document.getElementById('skillsList');
    list.innerHTML = filtered.slice(0, 60).map(s =>
      '<button class="sess-item" onclick="insertSkill(\\'' + esc(s.name) + '\\')">' +
      '<div style="min-width:0;flex:1"><div class="sess-title">/' + esc(s.name) + '</div>' +
      '<div class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s.description || '') + '</div></div>' +
      '<span class="eng-pill">' + esc(s.kind || 'skill') + '</span></button>'
    ).join('') || '<div class="muted" style="padding:12px">No matching skills.</div>';
  }
  function renderAttachments() {
    const bar = document.getElementById('attachBar');
    bar.innerHTML = pendingAttachments.map((a, idx) =>
      '<div class="attach-chip">' +
      (a.kind === 'image' && a.preview ? '<img src="' + a.preview + '" alt="" />' : '<span>📎</span>') +
      '<span class="aname">' + esc(a.name) + '</span>' +
      '<button class="arm" onclick="removeAttachment(' + idx + ')">×</button></div>'
    ).join('');
    updateSendBtn();
  }
  function removeAttachment(idx) {
    pendingAttachments.splice(idx, 1);
    renderAttachments();
  }
  async function handleFiles(fileList) {
    if (!fileList || !fileList.length || !activeSid) return;
    for (const file of Array.from(fileList)) {
      if (file.size > 3.5 * 1024 * 1024) {
        alert(file.name + ' is larger than 3.5 MB');
        continue;
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('read failed'));
        r.readAsDataURL(file);
      });
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      const res = await api('/api/sessions/' + encodeURIComponent(activeSid) + '/upload', {
        method: 'POST',
        body: JSON.stringify({ name: file.name, mediaType: file.type || 'application/octet-stream', dataBase64: b64 })
      });
      if (res.attachment) {
        pendingAttachments.push({ ...res.attachment, preview: file.type.startsWith('image/') ? dataUrl : '' });
        renderAttachments();
      }
    }
  }
  function updateSendBtn() {
    const btn = document.getElementById('sendBtn');
    const cur = sessions.find(s => s.id === activeSid);
    const hasInput = Boolean((document.getElementById('prompt').value || '').trim() || pendingAttachments.length);
    if (cur?.running && !hasInput) {
      btn.classList.add('stop');
      btn.textContent = '⏹';
      btn.setAttribute('aria-label', 'Stop');
    } else {
      btn.classList.remove('stop');
      btn.textContent = '↑';
      btn.setAttribute('aria-label', 'Send');
    }
  }
  async function stopActiveSession() {
    if (!activeSid) return;
    await api('/api/sessions/' + encodeURIComponent(activeSid) + '/stop', { method: 'POST', body: '{}' }).catch(() => {});
    await refreshAll();
  }
  function onSendOrStop() {
    const cur = sessions.find(s => s.id === activeSid);
    const hasInput = Boolean((document.getElementById('prompt').value || '').trim() || pendingAttachments.length);
    if (cur?.running && !hasInput) return stopActiveSession();
    return sendPrompt();
  }
  function onPromptKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && !isIos && window.innerWidth > 640) {
      e.preventDefault();
      sendPrompt();
    }
  }
  function saveManualToken() {
    const val = (document.getElementById('tokenInput').value || '').trim();
    if (!val) return;
    token = val;
    localStorage.setItem('sf_companion_token', token);
    closeSheet('authModal');
    refreshAll().catch(() => {});
    connectEvents();
  }

  const esc = (s) => String(s || '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  async function api(path, opts = {}) {
    const url = basePath + String(path || '').replace(/^\\/+/, '');
    const res = await fetch(url, {
      ...opts,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(opts.headers || {}) }
    });
    if (res.status === 401) {
      document.getElementById('authModal').classList.add('open');
      throw new Error('Unauthorized');
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  function copyCode(btn) {
    const pre = btn.closest('.code-wrap')?.querySelector('pre');
    if (!pre) return;
    navigator.clipboard?.writeText(pre.textContent || '').then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = old; }, 1200);
    }).catch(() => {});
  }

  function renderText(raw) {
    let text = String(raw || '');
    const blocks = [];
    text = text.replace(/\`\`\`muse-video\\n([\\s\\S]*?)\`\`\`/g, (_, body) => {
      try {
        const j = JSON.parse(body.trim());
        if (j.url) {
          const i = blocks.push('<video controls playsinline preload="metadata" src="' + esc(j.url) + '"></video>') - 1;
          return '@@BLOCK_' + i + '@@';
        }
      } catch {}
      return '';
    });
    text = text.replace(/\`\`\`([a-zA-Z0-9_-]*)\\n([\\s\\S]*?)\`\`\`/g, (_, lang, code) => {
      const i = blocks.push(
        '<div class="code-wrap"><div class="code-bar"><span>' + esc(lang || 'code') +
        '</span><button onclick="copyCode(this)">Copy</button></div><pre>' + esc(code.replace(/\\n$/, '')) + '</pre></div>'
      ) - 1;
      return '@@BLOCK_' + i + '@@';
    });
    text = text.replace(/!\\[([^\\]]*)\\]\\((https?:\\/\\/[^)]+)\\)/g, (_, alt, url) => {
      const i = blocks.push('<img class="media-img" src="' + esc(url) + '" alt="' + esc(alt) + '" onclick="openZoom(\\'' + esc(url) + '\\')" />') - 1;
      return '@@BLOCK_' + i + '@@';
    });
    let html = esc(text);
    html = html.replace(/\`([^\`\\n]+)\`/g, '<code>$1</code>');
    html = html.replace(/\\*\\*([^*\\n]+)\\*\\*/g, '<strong>$1</strong>');
    html = html.replace(/(https?:\\/\\/[^\\s<]+)/g, '<a href="$1" target="_blank" rel="noreferrer">$1</a>');
    html = html.replace(/@@BLOCK_(\\d+)@@/g, (_, idx) => blocks[Number(idx)] || '');
    return html;
  }

  const threadEl = document.getElementById('thread');
  const jumpBtn = document.getElementById('jumpBtn');
  function isNearBottom() {
    return threadEl.scrollHeight - threadEl.scrollTop - threadEl.clientHeight < 90;
  }
  function scrollToBottom(smooth) {
    threadEl.scrollTo({ top: threadEl.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    jumpBtn.classList.remove('show');
  }
  threadEl.addEventListener('scroll', () => {
    jumpBtn.classList.toggle('show', !isNearBottom());
  }, { passive: true });

  function updateHeader() {
    const cur = sessions.find(s => s.id === activeSid);
    document.getElementById('activeTitle').textContent = cur ? cur.title : 'Vexis Remote';
    const sub = document.getElementById('activeSub');
    if (cur) {
      sub.innerHTML = '<span class="eng-pill eng-' + esc(cur.engine) + '">' + esc(cur.engine) + '</span>' +
        (cur.running ? '<span style="color:var(--ok)">● Running</span>' : '<span>' + sessions.length + ' sessions</span>');
    } else {
      sub.textContent = sessions.length ? (sessions.length + ' sessions · Tap to switch') : 'Tap + New to start';
    }
  }

  function renderSessions() {
    updateHeader();
    const list = document.getElementById('sessionsList');
    if (!list) return;
    list.innerHTML = sessions.map(s =>
      '<button class="sess-item ' + (s.id === activeSid ? 'active' : '') + '" onclick="selectSession(\\'' + s.id + '\\')">' +
      '<div style="min-width:0;flex:1"><div class="sess-title">' + (s.running ? '● ' : '') + esc(s.title) + '</div>' +
      '<div class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s.cwd || '') + '</div></div>' +
      '<span class="eng-pill eng-' + esc(s.engine) + '">' + esc(s.engine) + '</span></button>'
    ).join('') || '<div class="muted" style="padding:12px">No sessions yet.</div>';
  }

  async function selectSession(sid) {
    activeSid = sid;
    lastRenderSig = '';
    pendingAttachments = [];
    renderAttachments();
    closeSheet('sessionsSheet');
    renderSessions();
    loadSkills();
    loadModels();
    await loadMessages(true);
  }

  async function loadMessages(forceScroll = false) {
    if (!activeSid) {
      threadEl.innerHTML = '<div class="empty-state"><img src="./app-icon-192.png" alt="Vexis" /><div>Tap header to pick a session or <strong>+ New</strong> to start.</div></div>';
      return;
    }
    try {
      const data = await api('/api/sessions/' + encodeURIComponent(activeSid) + '/messages');
      const msgs = data.messages || [];
      const sig = activeSid + ':' + msgs.length + ':' + (msgs.length ? msgs[msgs.length - 1].text.length + ':' + msgs[msgs.length - 1].text.slice(-32) : '');
      if (sig === lastRenderSig && !forceScroll) return;
      const shouldStick = forceScroll || isNearBottom();
      lastRenderSig = sig;
      threadEl.innerHTML = msgs.length
        ? msgs.map(m =>
            '<div class="msg ' + esc(m.role) + '">' +
            (m.role === 'assistant' ? '<div class="msg-head"><span>Assistant</span></div>' : '') +
            '<div class="msg-body">' + renderText(m.text) + '</div></div>'
          ).join('')
        : '<div class="empty-state"><img src="./app-icon-192.png" alt="Vexis" /><div>No messages yet. Type below to start.</div></div>';
      if (shouldStick) scrollToBottom(false);
    } catch (e) {
      if (!lastRenderSig) threadEl.innerHTML = '<div class="empty-state"><div>Could not load messages: ' + esc(e.message) + '</div></div>';
    }
  }

  async function decide(reqId, allow) {
    await api('/api/permissions/' + encodeURIComponent(reqId), { method: 'POST', body: JSON.stringify({ allow }) });
    await refreshAll();
  }

  async function sendPrompt() {
    const inp = document.getElementById('prompt');
    const text = (inp.value || '').trim();
    if ((!text && !pendingAttachments.length) || !activeSid) return;
    const atts = pendingAttachments.slice();
    pendingAttachments = [];
    renderAttachments();
    inp.value = '';
    autoGrow(inp);
    document.getElementById('slashBar').classList.remove('open');
    lastRenderSig = '';
    const images = atts.filter(a => a.kind === 'image' && a.dataBase64).map(a => ({ mediaType: a.mediaType, data: a.dataBase64 }));
    const files = atts.filter(a => a.kind === 'file').map(a => ({ id: a.id, name: a.name, mediaType: a.mediaType, size: a.size, path: a.path }));
    const label = text || ('[Attached ' + atts.map(a => a.name).join(', ') + ']');
    threadEl.insertAdjacentHTML('beforeend', '<div class="msg user">' + esc(label) + '</div>');
    scrollToBottom(true);
    await api('/api/sessions/' + encodeURIComponent(activeSid) + '/send', {
      method: 'POST',
      body: JSON.stringify({ text, images, files })
    });
    updateSendBtn();
    setTimeout(() => loadMessages(true), 1200);
  }

  function openNewModal(selectPid) {
    const sel = document.getElementById('newProject');
    sel.innerHTML = projects.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') || '<option value="">Default workspace</option>';
    if (selectPid) sel.value = selectPid;
    document.getElementById('newModal').classList.add('open');
  }
  function openNewProjectSheet() {
    document.getElementById('newProjectInput').value = '';
    document.getElementById('newProjectSheet').classList.add('open');
    setTimeout(() => document.getElementById('newProjectInput').focus(), 100);
  }
  async function createNewProject() {
    const val = (document.getElementById('newProjectInput').value || '').trim();
    if (!val) return;
    const res = await api('/api/projects', { method: 'POST', body: JSON.stringify({ name: val }) });
    closeSheet('newProjectSheet');
    await refreshAll();
    if (res.project?.id) openNewModal(res.project.id);
  }
  async function createNew() {
    const projectId = document.getElementById('newProject').value;
    closeSheet('newModal');
    const res = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ projectId, engine: selectedEngine }) });
    if (res.session?.id) {
      activeSid = res.session.id;
      lastRenderSig = '';
    }
    await refreshAll();
  }

  async function refreshAll() {
    const data = await api('/api/status');
    document.getElementById('dot').style.background = 'var(--ok)';
    sessions = data.sessions || [];
    projects = data.projects || [];
    if (!activeSid && sessions[0]) activeSid = sessions[0].id;
    renderSessions();
    updateSendBtn();
    if (!skills.length && activeSid) loadSkills();
    if (!models.length && activeSid) loadModels();
    if (!quotas.length) loadQuota(false);
    else renderQuota();
    const inboxEl = document.getElementById('inbox');
    const actionableInbox = (data.inbox || []).filter(i => i.kind !== 'review-ready' && (i.requestId || !activeSid || i.sessionId === activeSid));
    inboxEl.innerHTML = actionableInbox.map(i =>
      '<div class="perm"><strong>' + esc(i.title) + '</strong><div class="muted" style="margin-top:2px">' + esc(i.detail) + '</div>' +
      (i.requestId ? '<div class="row"><button class="ok" onclick="decide(\\'' + i.requestId + '\\',true)">Approve</button><button class="bad" onclick="decide(\\'' + i.requestId + '\\',false)">Deny</button></div>' : '') +
      '</div>'
    ).join('');
    await loadMessages(false);
  }

  let es = null;
  function connectEvents() {
    if (es) { try { es.close(); } catch {} }
    if (!token) return;
    es = new EventSource(basePath + 'api/events?token=' + encodeURIComponent(token));
    es.onmessage = () => refreshAll().catch(() => {});
    es.onerror = () => { document.getElementById('dot').style.background = 'var(--warn)'; };
  }
  if (!token) {
    document.getElementById('authModal').classList.add('open');
  } else {
    refreshAll().catch(() => { document.getElementById('dot').style.background = 'var(--bad)'; });
    connectEvents();
  }
  setInterval(() => { if (activeSid && token) loadMessages(false).catch(() => {}); }, 4000);
</script>
</body>
</html>`

const DEFAULT_RELAY_ORIGIN = 'https://muse-proxy.khanhhub.cc.cd'

interface RelayIdentity {
  hostId: string
  secret: string
}

export class WebCompanionServer {
  private readonly tokenPath: string
  private readonly relayIdentityPath: string
  private readonly token: string
  private readonly relayIdentity: RelayIdentity
  private server: http.Server | null = null
  private tunnelProc: ChildProcess | null = null
  private relayWs: WebSocket | null = null
  private relayWanted = false
  private relayReconnectTimer: ReturnType<typeof setTimeout> | null = null
  private readonly activeRelayReqs = new Map<string, http.ClientRequest>()
  private host = '127.0.0.1'
  private port = 0
  private publicOrigin: string | undefined
  private tunnelState: WebCompanionStatus['tunnelState'] = 'off'
  private tunnelError: string | undefined
  private readonly sseClients = new Set<http.ServerResponse>()

  constructor(
    dataDir: string,
    private readonly bridge: CompanionBridge
  ) {
    this.tokenPath = join(dataDir, 'web-companion.token')
    this.relayIdentityPath = join(dataDir, 'web-companion.relay.json')
    this.token = this.loadOrCreateToken()
    this.relayIdentity = this.loadOrCreateRelayIdentity()
  }

  private loadOrCreateRelayIdentity(): RelayIdentity {
    try {
      if (existsSync(this.relayIdentityPath)) {
        const parsed = JSON.parse(readFileSync(this.relayIdentityPath, 'utf8')) as Partial<RelayIdentity>
        if (
          typeof parsed.hostId === 'string' &&
          /^[a-zA-Z0-9_-]{6,48}$/.test(parsed.hostId) &&
          typeof parsed.secret === 'string' &&
          parsed.secret.length >= 16
        ) {
          return { hostId: parsed.hostId, secret: parsed.secret }
        }
      }
    } catch {
      /* regenerate */
    }
    const fresh: RelayIdentity = {
      hostId: `vx_${randomBytes(6).toString('base64url')}`,
      secret: randomBytes(24).toString('base64url')
    }
    mkdirSync(dirname(this.relayIdentityPath), { recursive: true })
    writeFileSync(this.relayIdentityPath, `${JSON.stringify(fresh)}\n`, { encoding: 'utf8', mode: 0o600 })
    return fresh
  }

  private loadOrCreateToken(): string {
    try {
      if (existsSync(this.tokenPath)) {
        const existing = readFileSync(this.tokenPath, 'utf8').trim()
        if (existing.length >= 16) return existing
      }
    } catch {
      /* regenerate */
    }
    const fresh = randomBytes(18).toString('base64url')
    mkdirSync(dirname(this.tokenPath), { recursive: true })
    writeFileSync(this.tokenPath, `${fresh}\n`, { encoding: 'utf8', mode: 0o600 })
    return fresh
  }

  private readCookieToken(req: http.IncomingMessage): string {
    const raw = req.headers.cookie ?? ''
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=')
      if (idx === -1) continue
      const k = part.slice(0, idx).trim()
      if (k === 'vexis_remote_token') {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim())
        } catch {
          return part.slice(idx + 1).trim()
        }
      }
    }
    return ''
  }

  private isAuthorized(req: http.IncomingMessage, url: URL): boolean {
    const auth = req.headers.authorization ?? ''
    const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : ''
    const queryToken = url.searchParams.get('token') ?? ''
    const cookieToken = this.readCookieToken(req)
    const candidate = bearer || queryToken || cookieToken
    return Boolean(candidate) && safeTokenEquals(candidate, this.token)
  }

  public notifyUpdate(kind = 'update'): void {
    const frame = `data: ${JSON.stringify({ kind, ts: Date.now() })}\n\n`
    for (const res of this.sseClients) {
      try {
        res.write(frame)
      } catch {
        this.sseClients.delete(res)
      }
    }
  }

  public status(): WebCompanionStatus {
    const running = this.server !== null && this.port > 0
    const localUrl = running ? `http://127.0.0.1:${this.port}/?token=${this.token}` : ''
    const lanUrls =
      running && this.host === '0.0.0.0'
        ? getLanIpv4s().map((ip) => `http://${ip}:${this.port}/?token=${this.token}`)
        : []
    const publicUrl = running && this.publicOrigin ? `${this.publicOrigin}/?token=${this.token}` : undefined
    return {
      running,
      host: this.host,
      port: this.port,
      token: this.token,
      localUrl,
      lanUrls,
      ...(publicUrl ? { publicUrl } : {}),
      tunnelState: this.tunnelState,
      ...(this.tunnelError ? { tunnelError: this.tunnelError } : {})
    }
  }

  private getRelayOrigin(): string {
    return (process.env.VEXIS_REMOTE_RELAY_URL || DEFAULT_RELAY_ORIGIN).trim().replace(/\/+$/, '')
  }

  private handleRelayRequest(ws: WebSocket, msg: Record<string, unknown>): void {
    const id = typeof msg.id === 'string' ? msg.id : ''
    if (!id || !this.port) return
    const method = typeof msg.method === 'string' ? msg.method : 'GET'
    const path = typeof msg.path === 'string' && msg.path.startsWith('/') ? msg.path : '/'
    const rawHeaders = (msg.headers && typeof msg.headers === 'object' ? msg.headers : {}) as Record<string, string>
    const bodyB64 = typeof msg.bodyB64 === 'string' ? msg.bodyB64 : ''
    const bodyBuf = bodyB64 ? Buffer.from(bodyB64, 'base64') : null

    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (typeof v === 'string') headers[k] = v
    }
    if (bodyBuf && bodyBuf.length > 0) {
      headers['content-length'] = String(bodyBuf.length)
    }

    const sendWs = (payload: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(payload))
        } catch {
          /* ignore */
        }
      }
    }

    const localReq = http.request(
      {
        hostname: '127.0.0.1',
        port: this.port,
        path,
        method,
        headers
      },
      (localRes) => {
        const resHeaders: Record<string, string> = {}
        for (const [k, v] of Object.entries(localRes.headers)) {
          if (typeof v === 'string') resHeaders[k] = v
          else if (Array.isArray(v)) resHeaders[k] = v.join(', ')
        }
        sendWs({
          type: 'res_head',
          id,
          status: localRes.statusCode ?? 200,
          headers: resHeaders
        })
        localRes.on('data', (chunk: Buffer) => {
          sendWs({
            type: 'res_chunk',
            id,
            dataB64: chunk.toString('base64')
          })
        })
        localRes.on('end', () => {
          this.activeRelayReqs.delete(id)
          sendWs({ type: 'res_end', id })
        })
        localRes.on('error', (err) => {
          this.activeRelayReqs.delete(id)
          sendWs({ type: 'res_err', id, error: err.message })
        })
      }
    )

    this.activeRelayReqs.set(id, localReq)
    localReq.on('error', (err) => {
      this.activeRelayReqs.delete(id)
      sendWs({ type: 'res_err', id, error: err.message })
    })
    if (bodyBuf && bodyBuf.length > 0) localReq.write(bodyBuf)
    localReq.end()
  }

  private async startRelayTunnel(): Promise<boolean> {
    this.stopRelayTunnel()
    const relayOrigin = this.getRelayOrigin()
    if (!relayOrigin) return false
    const wsOrigin = relayOrigin.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://')
    const { hostId, secret } = this.relayIdentity
    const wsUrl = `${wsOrigin}/vexis-relay/host/${encodeURIComponent(hostId)}?secret=${encodeURIComponent(secret)}`

    this.relayWanted = true
    this.tunnelState = 'starting'
    this.tunnelError = undefined

    const connectOnce = (): Promise<boolean> =>
      new Promise<boolean>((resolveConnect) => {
        let settled = false
        const finish = (ok: boolean) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolveConnect(ok)
        }
        const timer = setTimeout(() => {
          if (this.tunnelState === 'starting') {
            this.tunnelError = 'Timed out connecting to Vexis Relay'
          }
          finish(false)
        }, 10_000)

        let ws: WebSocket
        try {
          ws = new WebSocket(wsUrl)
        } catch (err) {
          this.tunnelError = err instanceof Error ? err.message : String(err)
          finish(false)
          return
        }
        this.relayWs = ws

        ws.addEventListener('message', (ev) => {
          const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '')
          let msg: Record<string, unknown>
          try {
            msg = JSON.parse(raw) as Record<string, unknown>
          } catch {
            return
          }
          const mtype = msg.type
          if (mtype === 'ready') {
            this.publicOrigin = `${relayOrigin}/r/${hostId}`
            this.tunnelState = 'connected'
            this.tunnelError = undefined
            finish(true)
            return
          }
          if (mtype === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              try {
                ws.send('{"type":"pong"}')
              } catch {
                /* ignore */
              }
            }
            return
          }
          if (mtype === 'req') {
            this.handleRelayRequest(ws, msg)
            return
          }
          if (mtype === 'req_abort' && typeof msg.id === 'string') {
            const active = this.activeRelayReqs.get(msg.id)
            if (active) {
              this.activeRelayReqs.delete(msg.id)
              try {
                active.destroy()
              } catch {
                /* ignore */
              }
            }
          }
        })

        ws.addEventListener('error', () => {
          if (this.tunnelState === 'starting') {
            this.tunnelError = `Could not reach Vexis Relay (${relayOrigin})`
          }
          finish(false)
        })

        ws.addEventListener('close', () => {
          if (this.relayWs === ws) this.relayWs = null
          for (const req of this.activeRelayReqs.values()) {
            try {
              req.destroy()
            } catch {
              /* ignore */
            }
          }
          this.activeRelayReqs.clear()
          finish(false)
          if (this.relayWanted && this.server) {
            this.tunnelState = 'starting'
            this.relayReconnectTimer = setTimeout(() => {
              this.relayReconnectTimer = null
              if (this.relayWanted && this.server) void connectOnce()
            }, 3_000)
          }
        })
      })

    const ok = await connectOnce()
    if (!ok) {
      this.stopRelayTunnel()
    }
    return ok
  }

  private stopRelayTunnel(): void {
    this.relayWanted = false
    if (this.relayReconnectTimer) {
      clearTimeout(this.relayReconnectTimer)
      this.relayReconnectTimer = null
    }
    for (const req of this.activeRelayReqs.values()) {
      try {
        req.destroy()
      } catch {
        /* ignore */
      }
    }
    this.activeRelayReqs.clear()
    const ws = this.relayWs
    this.relayWs = null
    if (ws) {
      try {
        ws.close(1000, 'stopped')
      } catch {
        /* ignore */
      }
    }
  }

  private async startQuickTunnel(port: number): Promise<void> {
    this.stopQuickTunnel()
    const bin = findCloudflaredBinary()
    if (!bin) {
      this.tunnelState = 'error'
      this.tunnelError = 'cloudflared binary not found'
      return
    }
    this.tunnelState = 'starting'
    this.tunnelError = undefined
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env }
    for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
      delete cleanEnv[k]
    }
    const child = spawn(bin, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${port}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: cleanEnv
    })
    this.tunnelProc = child

    await new Promise<void>((resolveWait) => {
      let settled = false
      let errTail = ''
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolveWait()
      }
      const timer = setTimeout(() => {
        if (this.tunnelState === 'starting') {
          this.tunnelState = 'error'
          this.tunnelError = 'Timed out waiting for Cloudflare Quick Tunnel URL'
        }
        done()
      }, 20_000)

      const onData = (buf: Buffer) => {
        const text = buf.toString('utf8')
        errTail = (errTail + text).slice(-400)
        const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
        if (m) {
          this.publicOrigin = m[0].replace(/\/$/, '')
          this.tunnelState = 'connected'
          this.tunnelError = undefined
          done()
        }
      }
      child.stdout?.on('data', onData)
      child.stderr?.on('data', onData)
      child.once('error', (err) => {
        this.tunnelState = 'error'
        this.tunnelError = err.message
        done()
      })
      child.once('exit', (code) => {
        if (this.tunnelProc === child) {
          this.tunnelProc = null
          this.publicOrigin = undefined
          if (this.tunnelState === 'starting') {
            this.tunnelState = 'error'
            this.tunnelError = `cloudflared exited (${code ?? 'unknown'}): ${errTail.trim().split('\n').pop() ?? ''}`
          } else {
            this.tunnelState = 'off'
          }
        }
        done()
      })
    })
  }

  private stopQuickTunnel(): void {
    const child = this.tunnelProc
    this.tunnelProc = null
    this.publicOrigin = undefined
    this.tunnelState = 'off'
    this.tunnelError = undefined
    if (child) {
      try {
        child.kill('SIGTERM')
      } catch {
        /* ignore */
      }
    }
  }

  public async start(opts?: {
    host?: string | undefined
    port?: number | undefined
    tunnel?: boolean | undefined
  }): Promise<WebCompanionStatus> {
    if (!this.server) {
      const bindHost = opts?.host?.trim() || '127.0.0.1'
      const bindPort = typeof opts?.port === 'number' && opts.port >= 0 ? opts.port : 4399

      const srv = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
        if (url.pathname === '/healthz') {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: true, service: 'shanflow-companion' }))
          return
        }
        if (req.method === 'GET' && url.pathname === '/manifest.webmanifest') {
          const authed = this.isAuthorized(req, url)
          const startUrl = authed ? `./?token=${encodeURIComponent(this.token)}` : './'
          res.writeHead(200, {
            'content-type': 'application/manifest+json; charset=utf-8',
            'cache-control': 'no-cache'
          })
          res.end(
            JSON.stringify({
              name: 'Vexis Remote',
              short_name: 'Vexis',
              description: 'Remote control Vexis AI sessions from your phone',
              start_url: startUrl,
              scope: './',
              display: 'standalone',
              orientation: 'portrait-primary',
              background_color: '#0b0e14',
              theme_color: '#0b0e14',
              icons: [
                { src: './app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
                { src: './app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
              ]
            })
          )
          return
        }
        if (req.method === 'GET' && url.pathname === '/sw.js') {
          res.writeHead(200, {
            'content-type': 'application/javascript; charset=utf-8',
            'service-worker-allowed': './',
            'cache-control': 'no-cache'
          })
          res.end(SERVICE_WORKER_JS)
          return
        }
        if (
          req.method === 'GET' &&
          (url.pathname === '/app-icon-192.png' ||
            url.pathname === '/icon-192.png' ||
            url.pathname === '/apple-touch-icon.png')
        ) {
          res.writeHead(200, {
            'content-type': 'image/png',
            'cache-control': 'no-cache'
          })
          res.end(loadAppIconPng(192))
          return
        }
        if (req.method === 'GET' && (url.pathname === '/app-icon-512.png' || url.pathname === '/icon-512.png')) {
          res.writeHead(200, {
            'content-type': 'image/png',
            'cache-control': 'no-cache'
          })
          res.end(loadAppIconPng(512))
          return
        }
        if (req.method === 'GET' && url.pathname === '/') {
          const headers: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' }
          if (this.isAuthorized(req, url)) {
            headers['set-cookie'] =
              `vexis_remote_token=${encodeURIComponent(this.token)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`
          }
          res.writeHead(200, headers)
          res.end(MOBILE_HTML)
          return
        }
        if (!this.isAuthorized(req, url)) {
          res.writeHead(401, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: 'unauthorized' }))
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/status') {
          void (async () => {
            const inbox = await this.bridge.listInbox()
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(
              JSON.stringify({
                ok: true,
                sessions: this.bridge.listSessions(),
                projects: this.bridge.listProjects?.() ?? [],
                inbox
              })
            )
          })()
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/events') {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache',
            connection: 'keep-alive'
          })
          res.write(`data: ${JSON.stringify({ kind: 'connected', ts: Date.now() })}\n\n`)
          this.sseClients.add(res)
          req.on('close', () => this.sseClients.delete(res))
          return
        }

        const msgListMatch = /^\/api\/sessions\/([^/]+)\/messages$/.exec(url.pathname)
        if (req.method === 'GET' && msgListMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(msgListMatch[1]!)
              const messages = (await this.bridge.getMessages?.(sid)) ?? []
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: true, messages }))
            } catch (err) {
              res.writeHead(500, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const readJsonBody = (): Promise<Record<string, unknown>> =>
          new Promise((resolveBody, rejectBody) => {
            const chunks: Buffer[] = []
            req.on('data', (c: Buffer) => chunks.push(c))
            req.on('end', () => {
              try {
                const raw = Buffer.concat(chunks).toString('utf8').trim()
                resolveBody(raw ? (JSON.parse(raw) as Record<string, unknown>) : {})
              } catch (e) {
                rejectBody(e)
              }
            })
            req.on('error', rejectBody)
          })

        if (req.method === 'POST' && url.pathname === '/api/projects') {
          void (async () => {
            try {
              const body = await readJsonBody()
              const rawName = typeof body.name === 'string' ? body.name.trim() : typeof body.path === 'string' ? body.path.trim() : ''
              if (!rawName) {
                res.writeHead(400, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'project name or path is required' }))
                return
              }
              const project = (await this.bridge.createProject?.(rawName)) ?? null
              this.notifyUpdate('project-created')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: Boolean(project), project }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        if (req.method === 'POST' && url.pathname === '/api/sessions') {
          void (async () => {
            try {
              const body = await readJsonBody()
              const projectId = typeof body.projectId === 'string' ? body.projectId : ''
              const engine = typeof body.engine === 'string' ? body.engine : 'muse'
              const created = (await this.bridge.createSession?.(projectId, engine)) ?? null
              this.notifyUpdate('session-created')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: Boolean(created), session: created }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const permMatch = /^\/api\/permissions\/([^/]+)$/.exec(url.pathname)
        if (req.method === 'POST' && permMatch) {
          void (async () => {
            try {
              const body = await readJsonBody()
              const ok = await this.bridge.resolvePermission(decodeURIComponent(permMatch[1]!), Boolean(body.allow))
              this.notifyUpdate('permission')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        if (req.method === 'GET' && url.pathname === '/api/quota') {
          void (async () => {
            try {
              const items = (await this.bridge.getQuota?.()) ?? []
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: true, items }))
            } catch (err) {
              res.writeHead(500, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const modelsMatch = /^\/api\/sessions\/([^/]+)\/models$/.exec(url.pathname)
        if (req.method === 'GET' && modelsMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(modelsMatch[1]!)
              const data = (await this.bridge.listModels?.(sid)) ?? { models: [] }
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: true, ...data }))
            } catch (err) {
              res.writeHead(500, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const optionsMatch = /^\/api\/sessions\/([^/]+)\/options$/.exec(url.pathname)
        if (req.method === 'POST' && optionsMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(optionsMatch[1]!)
              const body = await readJsonBody()
              const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined
              const effort = typeof body.effort === 'string' && body.effort.trim() ? body.effort.trim() : undefined
              const permissionMode =
                typeof body.permissionMode === 'string' && body.permissionMode.trim()
                  ? body.permissionMode.trim()
                  : undefined
              const ok = (await this.bridge.setSessionOptions?.(sid, { model, effort, permissionMode })) ?? false
              this.notifyUpdate('options')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const skillsMatch = /^\/api\/sessions\/([^/]+)\/skills$/.exec(url.pathname)
        if (req.method === 'GET' && skillsMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(skillsMatch[1]!)
              const items = (await this.bridge.listSkills?.(sid)) ?? []
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: true, items }))
            } catch (err) {
              res.writeHead(500, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const uploadMatch = /^\/api\/sessions\/([^/]+)\/upload$/.exec(url.pathname)
        if (req.method === 'POST' && uploadMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(uploadMatch[1]!)
              const body = await readJsonBody()
              const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'file.bin'
              const mediaType =
                typeof body.mediaType === 'string' && body.mediaType.trim()
                  ? body.mediaType.trim()
                  : 'application/octet-stream'
              const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : ''
              if (!dataBase64) {
                res.writeHead(400, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'dataBase64 is required' }))
                return
              }
              const attachment = this.bridge.uploadFile
                ? await this.bridge.uploadFile(sid, name, mediaType, dataBase64)
                : {
                    id: randomBytes(6).toString('hex'),
                    kind: mediaType.startsWith('image/') ? ('image' as const) : ('file' as const),
                    name,
                    mediaType,
                    size: Math.floor((dataBase64.length * 3) / 4),
                    ...(mediaType.startsWith('image/') ? { dataBase64 } : {})
                  }
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok: true, attachment }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const stopMatch = /^\/api\/sessions\/([^/]+)\/stop$/.exec(url.pathname)
        if (req.method === 'POST' && stopMatch) {
          void (async () => {
            try {
              const sid = decodeURIComponent(stopMatch[1]!)
              const ok = (await this.bridge.stopSession?.(sid)) ?? false
              this.notifyUpdate('stopped')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        const sendMatch = /^\/api\/sessions\/([^/]+)\/send$/.exec(url.pathname)
        if (req.method === 'POST' && sendMatch) {
          void (async () => {
            try {
              const body = await readJsonBody()
              const text = typeof body.text === 'string' ? body.text.trim() : ''
              const images = Array.isArray(body.images)
                ? (body.images as Array<{ mediaType: string; data: string }>).filter(
                    (i) => i && typeof i.mediaType === 'string' && typeof i.data === 'string'
                  )
                : []
              const files = Array.isArray(body.files)
                ? (
                    body.files as Array<{
                      id: string
                      name: string
                      mediaType: string
                      size: number
                      path?: string
                    }>
                  ).filter((f) => f && typeof f.name === 'string')
                : []
              if (!text && !images.length && !files.length) {
                res.writeHead(400, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'text or attachment is required' }))
                return
              }
              const ok = await this.bridge.sendMessage(
                decodeURIComponent(sendMatch[1]!),
                text,
                images.length || files.length
                  ? {
                      ...(images.length ? { images } : {}),
                      ...(files.length ? { files } : {})
                    }
                  : undefined
              )
              this.notifyUpdate('message')
              res.writeHead(200, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ ok }))
            } catch (err) {
              res.writeHead(400, { 'content-type': 'application/json' })
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })()
          return
        }

        res.writeHead(404, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'not found' }))
      })

      await new Promise<void>((resolveListen, rejectListen) => {
        srv.once('error', rejectListen)
        srv.listen(bindPort, bindHost, () => {
          const addr = srv.address()
          if (addr && typeof addr === 'object') {
            this.port = addr.port
            this.host = bindHost
          }
          this.server = srv
          resolveListen()
        })
      })
    }

    if (opts?.tunnel && this.tunnelState !== 'connected' && this.port > 0) {
      const relayOk = await this.startRelayTunnel()
      if (!relayOk) {
        await this.startQuickTunnel(this.port)
      }
    }
    return this.status()
  }

  public async stop(): Promise<WebCompanionStatus> {
    this.stopRelayTunnel()
    this.stopQuickTunnel()
    for (const res of this.sseClients) {
      try {
        res.end()
      } catch {
        /* ignore */
      }
    }
    this.sseClients.clear()
    const srv = this.server
    this.server = null
    this.port = 0
    if (srv) {
      srv.closeAllConnections()
      await new Promise<void>((r) => srv.close(() => r()))
    }
    return this.status()
  }
}
