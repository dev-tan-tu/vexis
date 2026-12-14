// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CheckpointStore } from '../../src/main/session/checkpoint-store'
import { buildExecInvocation, ExecutionTargetStore } from '../../src/main/platform/remote-exec'
import { extractPreviewUrls, LivePreviewRegistry } from '../../src/main/browser/live-preview'
import { formatPickedElementPrompt, VISUAL_PICKER_SCRIPT } from '../../src/main/browser/visual-picker'
import { WebCompanionServer } from '../../src/main/platform/web-companion'
import { inspectProjectRules, syncProjectRules } from '../../src/main/platform/rules-sync'
import { buildEngineCostDashboard } from '../../src/main/analytics/engine-cost-dashboard'
import { checkLiveQuotas, resetMusePoolCooldowns } from '../../src/main/analytics/quota-checker'

const tempDirs: string[] = []
function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop()!
    try {
      rmSync(d, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
  }
})

describe('ShanFlow Workspace Power-Ups (#2, #3, #5, #6, #7)', () => {
  it('#2 captures shadow git checkpoints, diffs changes, and restores exact workspace files with safety backup', () => {
    const dataDir = makeTemp('sf-cp-data-')
    const workspace = makeTemp('sf-cp-ws-')
    writeFileSync(join(workspace, 'app.ts'), 'export const v = 1\n', 'utf8')
    mkdirSync(join(workspace, 'src'), { recursive: true })
    writeFileSync(join(workspace, 'src', 'util.ts'), 'export const ok = true\n', 'utf8')

    const store = new CheckpointStore(dataDir)
    const cp1 = store.capture('sess-1', workspace, 'Before edit')
    expect(cp1.fileCount).toBe(2)
    expect(existsSync(join(workspace, '.git'))).toBe(false)

    // Mutate existing file & add a stray file
    writeFileSync(join(workspace, 'app.ts'), 'export const v = 999 // broken\n', 'utf8')
    writeFileSync(join(workspace, 'stray.tmp'), 'oops\n', 'utf8')

    const diff = store.diff(cp1.id)
    expect(diff.changedFiles).toEqual(expect.arrayContaining(['app.ts', 'stray.tmp']))

    const dry = store.restore(cp1.id, { dryRun: true })
    expect(dry.ok).toBe(true)
    expect(dry.restoredFiles).toContain('app.ts')
    expect(dry.removedFiles).toContain('stray.tmp')
    expect(readFileSync(join(workspace, 'app.ts'), 'utf8')).toContain('999')

    const restored = store.restore(cp1.id, { dryRun: false })
    expect(restored.ok).toBe(true)
    expect(restored.safetyCheckpointId).toBeTruthy()
    expect(readFileSync(join(workspace, 'app.ts'), 'utf8')).toBe('export const v = 1\n')
    expect(existsSync(join(workspace, 'stray.tmp'))).toBe(false)
    expect(store.list('sess-1').length).toBe(2)
  })

  it('#3 builds Docker/SSH invocations safely and executes commands on local target', async () => {
    const dataDir = makeTemp('sf-exec-')
    const store = new ExecutionTargetStore(dataDir)

    const dockerTgt = store.upsert({
      name: 'dev-container',
      kind: 'docker',
      dockerTarget: 'my-app-dev',
      dockerMode: 'exec',
      workdir: '/app'
    })
    const dockerInv = buildExecInvocation(dockerTgt, 'npm test')
    expect(dockerInv.command).toBe('docker')
    expect(dockerInv.args).toEqual(['exec', '-i', '-w', '/app', 'my-app-dev', '/bin/sh', '-lc', 'npm test'])

    const sshTgt = store.upsert({
      name: 'prod-box',
      kind: 'ssh',
      sshHost: '192.168.10.175',
      sshUser: 'root',
      sshPort: 2222,
      workdir: '/opt/my app'
    })
    const sshInv = buildExecInvocation(sshTgt, 'git status')
    expect(sshInv.command).toBe('ssh')
    expect(sshInv.args).toContain('-p')
    expect(sshInv.args).toContain('2222')
    expect(sshInv.args).toContain('root@192.168.10.175')
    expect(sshInv.args[sshInv.args.length - 1]).toContain("cd '/opt/my app' && git status")

    const localTgt = store.upsert({ name: 'local-mac', kind: 'local', workdir: dataDir })
    const probe = await store.probe(localTgt.id)
    expect(probe.ok).toBe(true)
    const run = await store.runCommand(localTgt.id, 'echo shanflow-remote-ok')
    expect(run.exitCode).toBe(0)
    expect(run.stdout.trim()).toBe('shanflow-remote-ok')
  })

  it('#5 detects localhost dev-server URLs from ANSI terminal logs and formats picked UI elements', () => {
    const urls = extractPreviewUrls(
      '\x1B[32m  ➜  Local:   http://127.0.0.1:5173/\x1B[0m\nINFO: Uvicorn running on http://0.0.0.0:8000/api'
    )
    expect(urls.map((u) => u.url)).toEqual(['http://localhost:5173', 'http://localhost:8000/api'])

    const registry = new LivePreviewRegistry()
    const added = registry.ingestTerminalChunk('Ready on http://localhost:3000', { sessionId: 's1', source: 'vite' })
    expect(added).toHaveLength(1)
    expect(registry.list('s1')[0]?.port).toBe(3000)

    expect(VISUAL_PICKER_SCRIPT).toContain('__shanflow_picker_overlay__')
    const formatted = formatPickedElementPrompt(
      {
        tag: 'button',
        id: 'submit-btn',
        classes: ['btn', 'primary'],
        selector: '#submit-btn',
        text: 'Save',
        rect: { x: 100, y: 200, width: 88, height: 36 },
        computedStyles: { backgroundColor: 'rgb(56, 189, 248)', color: 'rgb(255, 255, 255)' },
        htmlSnippet: '<button id="submit-btn" class="btn primary">Save</button>',
        pageUrl: 'http://localhost:5173/settings',
        consoleErrors: ['TypeError: cannot read properties of undefined']
      },
      'Make this button rounded-full'
    )
    expect(formatted).toContain('Make this button rounded-full')
    expect(formatted).toContain('Selector: #submit-btn')
    expect(formatted).toContain('TypeError: cannot read properties of undefined')
  })

  it('#6 serves authenticated Mobile/Web Companion API with permission approval and session reply', async () => {
    const dataDir = makeTemp('sf-comp-')
    const approved: Array<{ id: string; allow: boolean }> = []
    const sent: Array<{ sid: string; text: string }> = []

    const srv = new WebCompanionServer(dataDir, {
      listSessions: () => [
        { id: 's-muse', title: 'Video Demo', engine: 'muse', cwd: '/tmp', running: false, updatedAt: Date.now() }
      ],
      listInbox: () => [
        { id: 'i1', kind: 'permission', sessionId: 's-muse', title: 'Run bash', detail: 'npm test', requestId: 'req-42' }
      ],
      resolvePermission: (requestId, allow) => {
        approved.push({ id: requestId, allow })
        return true
      },
      sendMessage: (sessionId, text) => {
        sent.push({ sid: sessionId, text })
        return true
      }
    })

    const st = await srv.start({ host: '127.0.0.1', port: 0 })
    try {
      expect(st.running).toBe(true)
      expect(st.port).toBeGreaterThan(0)

      // Unauthorized rejected
      const unauth = await fetch(`http://127.0.0.1:${st.port}/api/status`)
      expect(unauth.status).toBe(401)

      // Authorized status + HTML + PWA assets
      const htmlRes = await fetch(st.localUrl)
      expect(htmlRes.status).toBe(200)
      const html = await htmlRes.text()
      expect(html).toContain('Remote')
      expect(html).toContain('manifest.webmanifest')

      const manifestRes = await fetch(`http://127.0.0.1:${st.port}/manifest.webmanifest?token=${st.token}`)
      expect(manifestRes.status).toBe(200)
      const manifest = (await manifestRes.json()) as { display: string; icons: unknown[]; start_url: string }
      expect(manifest.display).toBe('standalone')
      expect(manifest.icons.length).toBeGreaterThanOrEqual(2)
      expect(manifest.start_url).toContain('token=')

      const swRes = await fetch(`http://127.0.0.1:${st.port}/sw.js`)
      expect(swRes.status).toBe(200)
      expect(await swRes.text()).toContain("addEventListener('fetch'")

      const iconRes = await fetch(`http://127.0.0.1:${st.port}/icon-192.png`)
      expect(iconRes.status).toBe(200)
      const iconBytes = new Uint8Array(await iconRes.arrayBuffer())
      expect(iconBytes[0]).toBe(0x89)
      expect(iconBytes[1]).toBe(0x50) // PNG magic header

      const statusRes = await fetch(`http://127.0.0.1:${st.port}/api/status`, {
        headers: { authorization: `Bearer ${st.token}` }
      })
      const statusJson = (await statusRes.json()) as { sessions: unknown[]; inbox: unknown[] }
      expect(statusJson.sessions).toHaveLength(1)
      expect(statusJson.inbox).toHaveLength(1)

      // Approve permission + send message remotely
      const permRes = await fetch(`http://127.0.0.1:${st.port}/api/permissions/req-42`, {
        method: 'POST',
        headers: { authorization: `Bearer ${st.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ allow: true })
      })
      expect(permRes.status).toBe(200)
      expect(approved).toEqual([{ id: 'req-42', allow: true }])

      const msgRes = await fetch(`http://127.0.0.1:${st.port}/api/sessions/s-muse/send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${st.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'ship it' })
      })
      expect(msgRes.status).toBe(200)
      expect(sent).toEqual([{ sid: 's-muse', text: 'ship it' }])
    } finally {
      await srv.stop()
    }
  })

  it('#7 syncs rules across Claude/Codex/Muse/Antigravity/Cursor and builds real engine cost dashboard', () => {
    const repo = makeTemp('sf-rules-')
    writeFileSync(join(repo, 'CLAUDE.md'), '# Project Rules\nAlways run npm test before committing.\n', 'utf8')

    const before = inspectProjectRules(repo)
    expect(before.inSync).toBe(false)
    expect(before.recommendedSource).toBe('CLAUDE.md')

    const synced = syncProjectRules(repo, 'CLAUDE.md')
    expect(synced.synced).toEqual(['AGENTS.md', '.muse/rules.md', '.antigravity/rules.md', '.cursorrules'])

    const after = inspectProjectRules(repo)
    expect(after.inSync).toBe(true)

    const dash = buildEngineCostDashboard([
      {
        engine: 'claude',
        sessionId: 'c1',
        turns: 4,
        reportedInputTokens: 20_000,
        reportedOutputTokens: 5_000,
        approxChars: 0,
        verifyPassed: 3,
        verifyFailed: 1
      },
      {
        engine: 'muse',
        sessionId: 'm1',
        turns: 2,
        reportedInputTokens: 0,
        reportedOutputTokens: 0,
        approxChars: 8_000,
        selfHosted: true,
        verifyPassed: 2,
        verifyFailed: 0
      }
    ])
    expect(dash.totalSessions).toBe(2)
    const museRow = dash.engines.find((e) => e.engine === 'muse')!
    expect(museRow.estimatedTokens).toBe(2000)
    expect(museRow.estimatedCostUsd).toBe(0)
    expect(museRow.verifyPassRate).toBe(100)
    const claudeRow = dash.engines.find((e) => e.engine === 'claude')!
    expect(claudeRow.verifyPassRate).toBe(75)
    expect(claudeRow.estimatedCostUsd).toBeGreaterThan(0)
  })

  it('checks live multi-engine quotas including Muse2API account pool and resets cooldowns', async () => {
    const resets: string[] = []
    const futureSec = Date.now() / 1000 + 300
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url)
      if (u.endsWith('/admin/accounts')) {
        return new Response(
          JSON.stringify([
            { id: 'acc_1', label: 'muse1', enabled: false },
            { id: 'acc_2', label: 'muse2', enabled: true },
            { id: 'acc_3', label: 'muse3', enabled: true, meta: { kind_blocked_until: { video: futureSec } } }
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (init?.method === 'POST' && u.includes('/reset')) {
        resets.push(u)
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const snap = await checkLiveQuotas(
      {
        muse2apiBaseUrl: 'https://muse.example.com',
        muse2apiKey: 'secret',
        claudeSignedIn: true,
        claudeFiveHourPct: 35,
        claudeSevenDayPct: 20,
        codexSignedIn: true,
        antigravitySignedIn: true,
        antigravityRemainingPct: 88
      },
      fakeFetch
    )
    const muse = snap.engines.find((e) => e.engine === 'muse')!
    expect(muse.status).toBe('ready')
    expect(muse.musePool?.total).toBe(3)
    expect(muse.musePool?.enabled).toBe(2)
    expect(muse.musePool?.videoReady).toBe(1)
    expect(snap.engines.find((e) => e.engine === 'claude')?.remainingPercent).toBe(65)
    expect(snap.engines.find((e) => e.engine === 'antigravity')?.remainingPercent).toBe(88)

    const rst = await resetMusePoolCooldowns('https://muse.example.com', 'secret', fakeFetch)
    expect(rst.ok).toBe(true)
    expect(rst.resetCount).toBe(2)
    expect(resets).toHaveLength(2)
  })
})
