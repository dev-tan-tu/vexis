// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'node:crypto'
import * as http from 'node:http'
import * as net from 'node:net'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { asAgentSessionId, asProjectId, asSessionId, type Session } from '@shared/protocol'
import { ENGINES, ENGINE_IDS, EXTERNAL_ENGINES, modelEngine } from '@shared/engines'
import { MUSE_DEFAULT_MODEL, isMuseModel, museAgentSessionId, museConversationId, museModelId, museWireModel } from '@shared/muse'
import { PROVIDERS } from '@shared/providers'
import { MUSE_CODEC, locateAcpBinary, makeAcpCodec } from '../../src/main/acp/codec'
import { buildMuseEnv } from '../../src/main/muse/env'
import { Muse2ApiBridge, mapMuseToUpstreamPath, normalizeMuse2ApiOrigin } from '../../src/main/muse/muse2api-bridge'
import { WsProxyBridge, isWsProxyUrl } from '../../src/main/muse/ws-proxy-bridge'
import { BUILTIN_PACK_TEMPLATES, EnginePackStore } from '../../src/main/acp/engine-packs'
import { CarryRouter } from '../../src/main/engine/carry-router'
import { EngineRegistry } from '../../src/main/engine/registry'
import { AcpEngineMcpRoster, toMcpServerSpecs } from '../../src/main/mcp/acp-mcp-roster'
import { aggregateSubtreeMetrics, parsePsMetricOutput } from '../../src/main/platform/process-telemetry'
import { buildSeatbeltProfile, detectSandboxAvailability, wrapWithWorktreeSandbox } from '../../src/main/platform/worktree-sandbox'
import { ActionInbox } from '../../src/main/session/action-inbox'
import { evaluateUnifiedPolicies } from '../../src/main/session/gates/unified-policy'
import { PipelineRunner } from '../../src/main/session/pipeline-runner'
import { VerificationGate, detectVerificationCommand } from '../../src/main/session/verification-gate'
import { SqlitePersistence, sqliteAvailable } from '../../src/main/store/sqlite-store'
import type { StoreShape } from '../../src/main/store/store'

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('1. Generic ACP Runtime, Muse Code, and Engine Registry', () => {
  it('registers Muse as a first-class engine with ACP codec and Meta/Ollama/Custom providers', () => {
    expect(ENGINE_IDS).toContain('muse')
    expect(EXTERNAL_ENGINES).toContain('muse')
    expect(ENGINES.muse.prefix).toBe('muse:')
    expect(ENGINES.muse.capabilities.mcp).toBe('engine')
    expect(ENGINES.antigravity.capabilities.mcp).toBe('engine')
    expect(ENGINES.claude.capabilities.carryTo).toContain('muse')

    expect(isMuseModel(MUSE_DEFAULT_MODEL)).toBe(true)
    expect(modelEngine(museModelId('muse-spark-1.3'))).toBe('muse')
    expect(museWireModel(museModelId('muse-spark-1.3'))).toBe('muse-spark-1.3')
    expect(museWireModel(MUSE_DEFAULT_MODEL)).toBeUndefined()
    expect(museConversationId(museAgentSessionId('acp_123'))).toBe('acp_123')
    expect(MUSE_CODEC.acpArgv).toEqual(['acp', '--trust-workspace'])

    expect(PROVIDERS.meta.defaultModels).toContain('muse-spark-1.3')
    expect(PROVIDERS.ollama.keyRequired).toBe(false)
    expect(PROVIDERS.custom.wire).toBe('openai')
  })

  it('locates ACP binaries across setting, env override, PATH, and usual dirs', () => {
    const files = new Set(['/custom/muse', '/usr/local/bin/muse', '/Users/dev/.muse/bin/muse'])
    const exists = (p: string) => files.has(p)

    const bySetting = locateAcpBinary(
      { binaryName: 'muse', envVar: 'SHANFLOW_MUSE_BIN' },
      { setting: '/custom/muse', env: {}, devOverrides: false, platform: 'darwin', home: '/Users/dev' },
      exists
    )
    expect(bySetting).toEqual({ kind: 'found', path: '/custom/muse', source: 'setting' })

    const byExtra = locateAcpBinary(
      { binaryName: 'muse', extraUsualDirs: ({ home }) => [`${home}/.muse/bin`] },
      { setting: undefined, env: { PATH: '' }, devOverrides: false, platform: 'darwin', home: '/Users/dev' },
      (p) => p === '/Users/dev/.muse/bin/muse'
    )
    expect(byExtra).toEqual({ kind: 'found', path: '/Users/dev/.muse/bin/muse', source: 'usual' })

    const customCodec = makeAcpCodec({ engine: 'muse', displayName: 'Muse', prefix: 'muse:', acpArgv: ['acp'], binaryName: 'muse' })
    expect(customCodec.conversationId(customCodec.agentSessionId('cid-1'))).toBe('cid-1')
  })

  it('performs direct 1-hop carry from Muse/Antigravity to Codex without scratch Claude session', async () => {
    const seedClaude = vi.fn()
    const seedCodex = vi.fn(async (frame, cwd) => ({
      agentSessionId: asAgentSessionId(`codex:seeded-${cwd}`),
      turns: frame.turns,
      summary: false,
      omitted: frame.omitted
    }))

    const router = new CarryRouter({
      history: {
        getHistory: async () => ({
          items: [
            { kind: 'user', text: 'Refactor the ACP layer' },
            { kind: 'assistant', text: 'Extracted src/main/acp/codec.ts' }
          ]
        })
      },
      claude: { forkBefore: vi.fn(), deleteTranscript: vi.fn() },
      codex: { importClaude: vi.fn() },
      seedClaude,
      external: (e) => (e === 'codex' ? ({ seedCarry: seedCodex } as never) : undefined)
    })

    const res = await router.into('codex', {
      source: { engine: 'muse', agentSessionId: museAgentSessionId('acp_abc'), cwd: '/repo', anchor: undefined },
      seed: { agentSessionId: '', model: 'codex:gpt-5', cwd: '/repo' }
    })

    expect(seedClaude).not.toHaveBeenCalled()
    expect(seedCodex).toHaveBeenCalledTimes(1)
    expect(res?.agentSessionId).toBe('codex:seeded-/repo')
  })

  it('registers external engines cleanly in EngineRegistry', () => {
    const reg = new EngineRegistry()
    const fakePort = { engine: 'muse' } as never
    reg.register({
      engine: 'muse',
      port: fakePort,
      startTurn: vi.fn() as never,
      transcripts: {} as never,
      sessionPid: () => 4242
    })
    expect(reg.portsMap().muse).toBe(fakePort)
    expect(reg.sessionPid('muse', 's1')).toBe(4242)
  })

  it('builds Muse env with VPN proxy relay and isolated multi-account profile dirs', () => {
    const userData = makeTempDir('shanflow-muse-prof-')
    const base = { PATH: '/usr/bin' }

    const defaultEnv = buildMuseEnv(base, userData, 'http://192.168.10.175:8899', 'default')
    expect(defaultEnv.HTTPS_PROXY).toBe('http://192.168.10.175:8899')
    expect(defaultEnv.HTTP_PROXY).toBe('http://192.168.10.175:8899')
    expect(defaultEnv.XDG_CONFIG_HOME).toBeUndefined()
    expect(defaultEnv.MUSE_HOME).toBeUndefined()

    const acc2Env = buildMuseEnv(base, userData, 'http://192.168.10.175:8899', 'acc2')
    expect(acc2Env.HTTPS_PROXY).toBe('http://192.168.10.175:8899')
    expect(acc2Env.XDG_CONFIG_HOME).toBe(join(userData, 'muse', 'profiles', 'acc2'))
    expect(acc2Env.MUSE_HOME).toBe(join(userData, 'muse', 'profiles', 'acc2'))
    expect(acc2Env.MUSE_AUTH_PATH).toBe(join(userData, 'muse', 'profiles', 'acc2', 'muse', 'auth.json'))
  })

  it('tunnels HTTP CONNECT traffic through WsProxyBridge over RFC6455 WebSocket with Bearer auth', async () => {
    expect(isWsProxyUrl('wss://muse-proxy.khanhhub.cc.cd/ws')).toBe(true)
    expect(isWsProxyUrl('http://192.168.10.175:8899')).toBe(false)

    // Minimal mock RFC6455 WS relay that echoes unmasked client binary frames back as server binary frames
    let seenAuth = ''
    let seenHost = ''
    const upgradedSockets = new Set<net.Socket>()
    const relayServer = http.createServer()
    relayServer.on('upgrade', (req, socket) => {
      upgradedSockets.add(socket as net.Socket)
      seenAuth = String(req.headers.authorization ?? '')
      const u = new URL(req.url ?? '/', 'http://127.0.0.1')
      seenHost = `${u.searchParams.get('host')}:${u.searchParams.get('port')}`
      const key = String(req.headers['sec-websocket-key'] ?? '')
      const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
      )
      socket.on('data', (chunk: Buffer) => {
        if (chunk.length < 6) return
        const len = chunk[1]! & 0x7f
        const mask = chunk.subarray(2, 6)
        const payload = Buffer.alloc(len)
        for (let i = 0; i < len; i++) payload[i] = chunk[6 + i]! ^ mask[i & 3]!
        const out = Buffer.concat([Buffer.from([0x82, payload.length]), payload])
        socket.write(out)
      })
    })
    await new Promise<void>((r) => relayServer.listen(0, '127.0.0.1', () => r()))
    const relayPort = (relayServer.address() as net.AddressInfo).port

    const bridge = new WsProxyBridge()
    try {
      const localUrl = await bridge.configure(`ws://127.0.0.1:${relayPort}/ws`, 'secret-tok')
      expect(localUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      const localPort = Number(new URL(localUrl!).port)

      const echoed = await new Promise<string>((resolve, reject) => {
        const client = net.connect(localPort, '127.0.0.1', () => {
          client.write('CONNECT api.meta.ai:443 HTTP/1.1\r\nHost: api.meta.ai:443\r\n\r\n')
        })
        let established = false
        let buf = ''
        client.on('data', (d) => {
          buf += d.toString('utf8')
          if (!established && buf.includes('\r\n\r\n')) {
            established = true
            buf = buf.slice(buf.indexOf('\r\n\r\n') + 4)
            client.write('ping-muse')
          } else if (established && buf.includes('ping-muse')) {
            client.destroy()
            resolve(buf)
          }
        })
        client.on('error', reject)
      })

      expect(echoed).toBe('ping-muse')
      expect(seenAuth).toBe('Bearer secret-tok')
      expect(seenHost).toBe('api.meta.ai:443')
    } finally {
      for (const s of upgradedSockets) s.destroy()
      await bridge.close()
      relayServer.closeAllConnections()
      await new Promise<void>((r) => relayServer.close(() => r()))
    }
  })

  it('bridges native Muse CLI /muse-code/models and /responses to Muse2API with endpoint_transport', async () => {
    expect(mapMuseToUpstreamPath('/muse-code/models')).toBe('/v1/models')
    expect(mapMuseToUpstreamPath('/responses')).toBe('/v1/responses')
    expect(normalizeMuse2ApiOrigin('https://muse.khanhhub.cc.cd/v1/')).toBe('https://muse.khanhhub.cc.cd')

    let gotPath = ''
    let gotAuth = ''
    const upstream = http.createServer((req, res) => {
      gotPath = req.url ?? ''
      gotAuth = String(req.headers.authorization ?? '')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'muse-spark-1.3' }] }))
    })
    await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()))
    const upPort = (upstream.address() as net.AddressInfo).port

    const userData = makeTempDir('shanflow-m2a-')
    const bridge = new Muse2ApiBridge(userData)
    try {
      const localBase = await bridge.configure(`http://127.0.0.1:${upPort}/v1`, 'm2a-test-key')
      expect(localBase).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      const env = bridge.activeEnv()
      expect(env?.apiKey).toBe('m2a-test-key')

      const res = await fetch(`${localBase}/muse-code/models`)
      expect(res.status).toBe(200)
      const json = (await res.json()) as {
        data: Array<{ id: string; metadata: { 'muse-code': { name: string; is_hidden: boolean } } }>
      }
      expect(json.data[0]?.id).toBe('muse-spark-1.3')
      expect(json.data[0]?.metadata['muse-code'].is_hidden).toBe(false)
      expect(gotPath).toBe('/v1/models')
      expect(gotAuth).toBe('Bearer m2a-test-key')
    } finally {
      await bridge.close()
      upstream.closeAllConnections()
      await new Promise<void>((r) => upstream.close(() => r()))
    }
  })

  it('serves muse_generate_video and muse_generate_image over Streamable HTTP MCP and saves media to workspace', async () => {
    let pollCount = 0
    const upstream = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/v1/videos') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ id: 'task_vid_1', status: 'queued' }))
        return
      }
      if (req.method === 'GET' && req.url === '/v1/videos/task_vid_1') {
        pollCount++
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify(
            pollCount >= 1
              ? { id: 'task_vid_1', status: 'completed', result: { url: '/v1/media/beach.mp4' } }
              : { id: 'task_vid_1', status: 'running' }
          )
        )
        return
      }
      if (req.method === 'GET' && req.url === '/v1/media/beach.mp4') {
        res.writeHead(200, { 'Content-Type': 'video/mp4' })
        res.end(Buffer.from('FAKE_MP4_BYTES'))
        return
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()))
    const upPort = (upstream.address() as net.AddressInfo).port

    const userData = makeTempDir('shanflow-m2a-mcp-')
    const workspace = makeTempDir('shanflow-m2a-ws-')
    const bridge = new Muse2ApiBridge(userData)
    try {
      await bridge.configure(`http://127.0.0.1:${upPort}/v1`, 'm2a-key')
      const spec = bridge.mcpServerSpec(workspace)
      expect(spec && 'url' in spec ? spec.url : '').toContain('/mcp?cwd=')
      const mcpUrl = (spec as { url: string }).url

      const listRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      })
      const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } }
      expect(listJson.result.tools.map((t) => t.name)).toEqual(['muse_generate_video', 'muse_generate_image'])

      const callRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'muse_generate_video', arguments: { prompt: 'ocean waves' } }
        })
      })
      const callJson = (await callRes.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } }
      expect(callJson.result.isError).toBeUndefined()
      const payload = JSON.parse(callJson.result.content[0]!.text) as { ok: boolean; url?: string; file?: string }
      expect(payload.ok).toBe(true)
      expect(payload.url).toContain('/v1/media/beach.mp4')
      expect(payload.file).toBeUndefined()

      const saveRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'muse_generate_video',
            arguments: { prompt: 'ocean waves', save_to_disk: true, output_path: 'beach.mp4' }
          }
        })
      })
      const saveJson = (await saveRes.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } }
      expect(saveJson.result.isError).toBeUndefined()
      const saved = JSON.parse(saveJson.result.content[0]!.text) as { ok: boolean; file: string; bytes: number }
      expect(saved.ok).toBe(true)
      expect(existsSync(saved.file)).toBe(true)
      expect(readFileSync(saved.file, 'utf8')).toBe('FAKE_MP4_BYTES')
    } finally {
      await bridge.close()
      upstream.closeAllConnections()
      await new Promise<void>((r) => upstream.close(() => r()))
    }
  })

  it('translates POST /responses with tools to /v1/chat/completions and streams function_call SSE frames', async () => {
    let seenTools = 0
    const upstream = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/v1/chat/completions') {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { tools?: unknown[] }
          seenTools = body.tools?.length ?? 0
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              id: 'chatcmpl-1',
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_vid_1',
                        type: 'function',
                        function: {
                          name: 'mcp__muse_media__muse_generate_video',
                          arguments: '{"prompt":"ocean waves","output_path":"beach.mp4"}'
                        }
                      }
                    ]
                  },
                  finish_reason: 'tool_calls'
                }
              ]
            })
          )
          return
        }
        res.writeHead(404)
        res.end()
      })
    })
    await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()))
    const upPort = (upstream.address() as net.AddressInfo).port
    const userData = makeTempDir('shanflow-r2c-')
    const bridge = new Muse2ApiBridge(userData)
    try {
      const localBase = await bridge.configure(`http://127.0.0.1:${upPort}/v1`, 'm2a-key')
      const res = await fetch(`${localBase}/responses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'muse-spark-1.3',
          input: [{ type: 'message', role: 'user', content: 'make a beach video' }],
          tools: [
            {
              type: 'function',
              name: 'mcp__muse_media__muse_generate_video',
              description: 'Generate video',
              parameters: { type: 'object', properties: { prompt: { type: 'string' } } }
            }
          ]
        })
      })
      expect(res.status).toBe(200)
      const sse = await res.text()
      expect(seenTools).toBe(1)
      expect(sse).toContain('"type":"response.created"')
      expect(sse).toContain('"type":"function_call"')
      expect(sse).toContain('mcp__muse_media__muse_generate_video')
      expect(sse).toContain('"type":"response.completed"')
    } finally {
      await bridge.close()
      upstream.closeAllConnections()
      await new Promise<void>((r) => upstream.close(() => r()))
    }
  })
})

describe('2. Declarative ACP Engine Packs', () => {
  it('saves, lists, validates, and removes JSON packs cleanly', () => {
    const dir = makeTempDir('shanflow-packs-')
    const store = new EnginePackStore(dir)
    expect(BUILTIN_PACK_TEMPLATES.some((p) => p.id === 'muse-code')).toBe(true)

    const saved = store.save({
      id: 'goose',
      name: 'Goose ACP',
      binary: 'goose',
      acpArgs: ['acp'],
      enabled: true
    })
    expect(saved.valid).toBe(true)

    writeFileSync(join(dir, 'broken.json'), '{"id": "INVALID ID!!"}', 'utf8')
    const listed = store.list()
    expect(listed.find((p) => p.pack.id === 'goose')?.valid).toBe(true)
    expect(listed.find((p) => p.pack.id === 'broken')?.valid).toBe(false)

    expect(store.remove('goose')).toBe(true)
    expect(store.list().find((p) => p.pack.id === 'goose')).toBeUndefined()
  })
})

describe('3. Unified MCP Projection & Permission Policy Matcher', () => {
  it('projects enabled MCP configs to ACP specs and respects per-cwd toggles', async () => {
    const specs = toMcpServerSpecs(
      [
        { name: 'fs', scope: 'user', projectDisabled: false, config: { type: 'stdio', command: 'npx', args: ['-y', 'mcp-fs'] } },
        { name: 'off', scope: 'project', projectDisabled: true, config: { type: 'http', url: 'http://localhost:9000' } }
      ],
      new Set()
    )
    expect(specs).toHaveLength(1)
    expect(specs[0]?.name).toBe('fs')

    const roster = new AcpEngineMcpRoster({
      engine: 'muse',
      projectConfig: {
        listMcpServerConfigs: () => [
          { name: 'docs', scope: 'user', projectDisabled: false, config: { type: 'http', url: 'https://mcp.example.com' } }
        ]
      }
    })
    expect(roster.specsFor('/repo')).toHaveLength(1)
    await roster.setEnabled('/repo', 'docs', false)
    expect(roster.specsFor('/repo')).toHaveLength(0)
    const view = await roster.roster('/repo')
    expect(view.engine).toBe('muse')
    expect(view.servers[0]?.state).toBe('disabled')
  })

  it('matches cross-engine tool aliases and globs with deny-first precedence', () => {
    const policies = [
      { projectPath: '*', toolName: 'Bash(npm test*)', decision: 'allow' as const },
      { projectPath: '*', toolName: 'Bash(rm -rf*)', decision: 'deny' as const },
      { projectPath: '/repo', toolName: 'Read(.env*)', decision: 'deny' as const },
      { projectPath: '/repo', toolName: 'Read', decision: 'allow' as const }
    ]

    expect(
      evaluateUnifiedPolicies(policies, {
        projectPath: '/repo',
        toolName: 'execute',
        input: { command: 'npm test -- --watch=false' },
        engine: 'muse'
      })?.decision
    ).toBe('allow')

    expect(
      evaluateUnifiedPolicies(policies, {
        projectPath: '/repo',
        toolName: 'run_command',
        input: { command: 'rm -rf /tmp/foo' },
        engine: 'antigravity'
      })?.decision
    ).toBe('deny')

    expect(
      evaluateUnifiedPolicies(policies, {
        projectPath: '/repo',
        toolName: 'read_file',
        input: { file_path: '.env.local' },
        engine: 'codex'
      })?.decision
    ).toBe('deny')
  })
})

describe('4. SQLite WAL + FTS5 Persistence & Search', () => {
  const emptyStore: StoreShape = {
    projects: [],
    sessions: [],
    groups: [],
    workspaces: [],
    workspaceTabs: { openIds: [], activeId: '' as never },
    projectLinks: [],
    permissionPolicies: [],
    browserSiteGrants: [],
    hiddenAgentSessionIds: [],
    settings: {},
    worktrees: []
  }

  it.skipIf(!sqliteAvailable())('migrates legacy JSON, persists sections via WAL, and runs FTS5 full-text search', () => {
    const dir = makeTempDir('shanflow-sqlite-')
    const legacy = join(dir, 'app.json')
    const dbPath = join(dir, 'shanflow.sqlite')
    writeFileSync(legacy, JSON.stringify({ ...emptyStore, settings: { newSessionEngine: 'muse' } }), 'utf8')

    const db = new SqlitePersistence(dbPath, emptyStore, legacy)
    expect(db.data.settings.newSessionEngine).toBe('muse')

    db.withBatch(() => {
      db.data.settings.verificationGateEnabled = true
      db.flush()
    })

    db.upsertSession('sess-1', 'muse:acp_1', 'muse', 'v1', [
      { kind: 'user', text: 'Implement SQLite WAL FTS5 indexing for Muse Code' },
      { kind: 'assistant', text: 'Created SqlitePersistence with unicode61 FTS5 virtual table.' }
    ])
    expect(db.needsIndex('sess-1', 'v1')).toBe(false)
    expect(db.needsIndex('sess-1', 'v2')).toBe(true)

    const hits = db.search('FTS5 Muse', new Set(['sess-1']))
    expect(hits).toHaveLength(1)
    expect(hits[0]?.sessionId).toBe('sess-1')
    expect(hits[0]?.matches).toBeGreaterThanOrEqual(1)
    db.close()

    const reopened = new SqlitePersistence(dbPath, emptyStore)
    expect(reopened.data.settings.verificationGateEnabled).toBe(true)
    reopened.close()
  })
})

describe('5. Verification Gate, Action Inbox, and Multi-Engine Pipelines', () => {
  const makeSession = (id: string, overrides: Partial<Session> = {}): Session => ({
    id: asSessionId(id),
    projectId: asProjectId('proj-1'),
    projectPath: '/repo',
    title: `Session ${id}`,
    engine: 'muse',
    status: 'idle',
    createdAt: 1000,
    lastActiveAt: 2000,
    archived: false,
    ...overrides
  })

  it('detects project verification commands and auto-retries on failure', async () => {
    const dir = makeTempDir('shanflow-vgate-')
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { typecheck: 'tsc', test: 'vitest' } }), 'utf8')
    expect(detectVerificationCommand(dir)).toBe('npm run typecheck && npm test')

    const sentPrompts: string[] = []
    const gate = new VerificationGate({
      getSession: () => makeSession('s1', { projectPath: dir }),
      isEnabled: () => true,
      configuredCommand: () => 'npm test',
      maxRetries: () => 2,
      resolveEnv: async () => ({}),
      changedFileCount: async () => 2,
      sendFixPrompt: async (_sid, p) => { sentPrompts.push(p) },
      emit: vi.fn(),
      runner: async () => ({ exitCode: 1, tail: 'FAIL expected 2 got 1', command: 'npm test' })
    })

    const summary = await gate.onTurnCompleted('s1')
    expect(summary?.state).toBe('failed')
    expect(summary?.attempt).toBe(1)
    expect(sentPrompts).toHaveLength(1)
    expect(sentPrompts[0]).toContain('FAIL expected 2 got 1')
  })

  it('prioritizes open permissions over verification failures and review-ready diffs in ActionInbox', async () => {
    const inbox = new ActionInbox({
      listSessions: () => [
        makeSession('s-review', { status: 'idle' }),
        makeSession('s-perm', { status: 'awaiting-permission' })
      ],
      openPermissions: () => [
        {
          sessionId: 's-perm',
          requestId: 'req-1',
          request: { id: 'req-1', toolName: 'Bash', summary: 'Run npm test', input: {}, danger: 'safe' }
        }
      ],
      hasOpenGate: (id) => id === 's-perm',
      verificationOf: () => null,
      changedFileCount: async () => 3,
      emit: vi.fn()
    })
    const snap = await inbox.snapshot()
    expect(snap.pendingGateCount).toBe(1)
    expect(snap.reviewReadyCount).toBe(1)
    expect(snap.items[0]?.kind).toBe('permission')
    expect(snap.items[1]?.kind).toBe('review-ready')
  })

  it('executes implement-review-fix multi-engine pipeline end-to-end', async () => {
    const events: string[] = []
    const runner = new PipelineRunner({
      createSession: async (_pid, engine) => {
        events.push(`create:${engine}`)
        return makeSession(`s-${engine}`, { engine })
      },
      forkToEngine: async (_sid, target) => {
        events.push(`fork:${target}`)
        return makeSession(`s-${target}`, { engine: target })
      },
      sendPromptAndWait: async (sid) => {
        events.push(`prompt:${sid}`)
        return { ok: true }
      },
      runVerification: async (sid) => ({
        sessionId: asSessionId(sid),
        state: 'passed',
        attempt: 1,
        maxRetries: 2,
        command: 'npm test',
        updatedAt: Date.now()
      }),
      emit: vi.fn()
    })

    const run = runner.start({
      presetId: 'implement-review-fix',
      projectId: asProjectId('proj-1'),
      prompt: 'Add feature X',
      primaryEngine: 'muse',
      reviewerEngine: 'claude',
      useWorktree: true
    })

    await vi.waitFor(() => {
      const latest = runner.listRuns().find((r) => r.id === run.id)
      expect(latest?.status).toBe('completed')
    })

    expect(events).toEqual(['create:muse', 'prompt:s-muse', 'fork:claude', 'prompt:s-claude', 'prompt:s-muse'])
  })
})

describe('6. OS-Level Worktree Sandbox & Process Tree Telemetry', () => {
  it('builds Seatbelt and bubblewrap worktree write sandboxes accurately', () => {
    const profile = buildSeatbeltProfile('/worktrees/feat-1', ['/Users/dev/.muse'])
    expect(profile).toContain('(deny file-write*)')
    expect(profile).toContain('(subpath "/worktrees/feat-1")')
    expect(profile).toContain('(subpath "/Users/dev/.muse")')

    const dir = makeTempDir('shanflow-sb-')
    const macWrapped = wrapWithWorktreeSandbox('muse', ['acp'], {
      worktreePath: '/worktrees/feat-1',
      platform: 'darwin',
      exists: (p) => p === '/usr/bin/sandbox-exec',
      profileDir: dir
    })
    expect(macWrapped.sandboxed).toBe(true)
    expect(macWrapped.backend).toBe('seatbelt')
    expect(macWrapped.command).toBe('/usr/bin/sandbox-exec')
    macWrapped.cleanup?.()

    const linuxWrapped = wrapWithWorktreeSandbox('muse', ['acp'], {
      worktreePath: '/worktrees/feat-1',
      extraWritablePaths: [],
      platform: 'linux',
      exists: (p) => p === '/usr/bin/bwrap' || p === '/worktrees/feat-1'
    })
    expect(linuxWrapped.sandboxed).toBe(true)
    expect(linuxWrapped.backend).toBe('bwrap')
    expect(linuxWrapped.args).toContain('--ro-bind')
    expect(linuxWrapped.args).toContain('/worktrees/feat-1')
    expect(detectSandboxAvailability('win32').supported).toBe(false)
  })

  it('aggregates child process tree RSS and CPU accurately', () => {
    const rows = parsePsMetricOutput([
      '  100    1  100  2.5  20480',
      '  101  100  100  1.5  10240',
      '  102  101  100  0.5   5120',
      '  200    1  200  9.0  99999'
    ].join('\n'))
    const agg = aggregateSubtreeMetrics(100, rows)
    expect(agg.processCount).toBe(3)
    expect(agg.rssMb).toBe(35)
    expect(agg.cpuPercent).toBe(4.5)
  })
})
