// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * Local HTTP CONNECT -> Remote WebSocket (ws:// or wss://) proxy bridge.
 *
 * Allows `muse acp` and `muse login` (which speak standard HTTPS_PROXY) to
 * tunnel through a remote WebSocket relay hosted behind Cloudflare Tunnel or
 * any HTTPS reverse proxy — no LAN or local VPN required.
 */
import { createHash, randomBytes } from 'node:crypto'
import * as http from 'node:http'
import * as net from 'node:net'
import * as tls from 'node:tls'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

export function isWsProxyUrl(url: string | undefined): boolean {
  const s = url?.trim().toLowerCase() ?? ''
  return s.startsWith('ws://') || s.startsWith('wss://')
}

function encodeClientWsFrame(opcode: number, payload: Buffer): Buffer {
  const mask = randomBytes(4)
  const len = payload.length
  let header: Buffer
  if (len < 126) {
    header = Buffer.allocUnsafe(6)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 0x80 | len
    mask.copy(header, 2)
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(8)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 0x80 | 126
    header.writeUInt16BE(len, 2)
    mask.copy(header, 4)
  } else {
    header = Buffer.allocUnsafe(14)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 0x80 | 127
    header.writeBigUInt64BE(BigInt(len), 2)
    mask.copy(header, 10)
  }
  const masked = Buffer.allocUnsafe(len)
  for (let i = 0; i < len; i++) {
    masked[i] = payload[i]! ^ mask[i & 3]!
  }
  return Buffer.concat([header, masked])
}

class WsFrameDecoder {
  private buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Array<{ opcode: number; payload: Buffer }> {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk
    const frames: Array<{ opcode: number; payload: Buffer }> = []
    while (this.buf.length >= 2) {
      const b0 = this.buf[0]!
      const b1 = this.buf[1]!
      const opcode = b0 & 0x0f
      const masked = (b1 & 0x80) !== 0
      let len = b1 & 0x7f
      let offset = 2
      if (len === 126) {
        if (this.buf.length < 4) break
        len = this.buf.readUInt16BE(2)
        offset = 4
      } else if (len === 127) {
        if (this.buf.length < 10) break
        const big = this.buf.readBigUInt64BE(2)
        if (big > BigInt(16 * 1024 * 1024)) throw new Error('ws frame too large')
        len = Number(big)
        offset = 10
      }
      const maskLen = masked ? 4 : 0
      if (this.buf.length < offset + maskLen + len) break
      const mask = masked ? this.buf.subarray(offset, offset + 4) : null
      const start = offset + maskLen
      const raw = this.buf.subarray(start, start + len)
      this.buf = this.buf.subarray(start + len)
      let payload: Buffer
      if (mask) {
        payload = Buffer.allocUnsafe(len)
        for (let i = 0; i < len; i++) payload[i] = raw[i]! ^ mask[i & 3]!
      } else {
        payload = Buffer.from(raw)
      }
      frames.push({ opcode, payload })
    }
    return frames
  }
}

export interface WsRelayTarget {
  relayUrl: string
  token?: string | undefined
}

function connectWsTunnel(
  relay: WsRelayTarget,
  targetHost: string,
  targetPort: number
): Promise<{ socket: net.Socket; leftover: Buffer }> {
  return new Promise((resolve, reject) => {
    let parsed: URL
    try {
      parsed = new URL(relay.relayUrl)
    } catch (err) {
      reject(err)
      return
    }
    const isSecure = parsed.protocol === 'wss:'
    const host = parsed.hostname
    const port = parsed.port ? Number(parsed.port) : isSecure ? 443 : 80
    const basePath = parsed.pathname === '/' || !parsed.pathname ? '/ws' : parsed.pathname
    const qs = new URLSearchParams(parsed.search)
    qs.set('host', targetHost)
    qs.set('port', String(targetPort))
    const token = relay.token?.trim() || qs.get('token')?.trim() || ''
    if (token && !qs.has('token')) {
      // Send via Authorization header (and keep URL clean unless user embedded ?token=)
    }
    const pathAndQuery = `${basePath}?${qs.toString()}`
    const wsKey = randomBytes(16).toString('base64')
    const expectedAccept = createHash('sha1').update(wsKey + WS_GUID).digest('base64')

    const sock: net.Socket = isSecure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port })

    let settled = false
    let headerBuf = Buffer.alloc(0)

    const fail = (err: Error) => {
      if (settled) return
      settled = true
      sock.destroy()
      reject(err)
    }

    sock.setTimeout(15000, () => fail(new Error('ws relay handshake timeout')))
    sock.once('error', fail)
    sock.once('close', () => fail(new Error('ws relay closed before handshake')))

    const onConnect = () => {
      const hostHeader = parsed.port ? `${host}:${parsed.port}` : host
      const headers = [
        `GET ${pathAndQuery} HTTP/1.1`,
        `Host: ${hostHeader}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${wsKey}`,
        'Sec-WebSocket-Version: 13'
      ]
      if (token) headers.push(`Authorization: Bearer ${token}`)
      sock.write(headers.join('\r\n') + '\r\n\r\n')
    }

    sock.once(isSecure ? 'secureConnect' : 'connect', onConnect)

    const onData = (chunk: Buffer) => {
      headerBuf = Buffer.concat([headerBuf, chunk])
      const idx = headerBuf.indexOf('\r\n\r\n')
      if (idx === -1) {
        if (headerBuf.length > 16384) fail(new Error('ws handshake response too large'))
        return
      }
      sock.off('data', onData)
      sock.setTimeout(0)
      const headText = headerBuf.subarray(0, idx).toString('latin1')
      const leftover = headerBuf.subarray(idx + 4)
      const lines = headText.split('\r\n')
      const statusLine = lines[0] ?? ''
      if (!statusLine.includes(' 101 ')) {
        fail(new Error(`ws relay rejected: ${statusLine}`))
        return
      }
      const acceptLine = lines.find((l) => l.toLowerCase().startsWith('sec-websocket-accept:'))
      const gotAccept = acceptLine?.split(':').slice(1).join(':').trim()
      if (gotAccept !== expectedAccept) {
        fail(new Error('ws relay invalid Sec-WebSocket-Accept'))
        return
      }
      settled = true
      resolve({ socket: sock, leftover })
    }

    sock.on('data', onData)
  })
}

export class WsProxyBridge {
  private server: http.Server | null = null
  private localPort: number | null = null
  private relay: WsRelayTarget | null = null

  public localProxyUrl(): string | undefined {
    return this.localPort ? `http://127.0.0.1:${this.localPort}` : undefined
  }

  public async configure(url: string | undefined, token?: string): Promise<string | undefined> {
    if (!isWsProxyUrl(url)) {
      this.relay = null
      await this.close()
      return undefined
    }
    this.relay = { relayUrl: url!.trim(), token: token?.trim() || undefined }
    if (!this.server) {
      await this.start()
    }
    return this.localProxyUrl()
  }

  private async start(): Promise<void> {
    const server = http.createServer((req, res) => {
      res.writeHead(405, { 'Content-Type': 'text/plain' })
      res.end('Use HTTP CONNECT')
    })

    server.on('connect', (req, clientSocket, head) => {
      const relay = this.relay
      if (!relay) {
        clientSocket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n')
        clientSocket.destroy()
        return
      }
      const rawTarget = req.url ?? ''
      const lastColon = rawTarget.lastIndexOf(':')
      const targetHost = lastColon > 0 ? rawTarget.slice(0, lastColon).replace(/^\[|\]$/g, '') : rawTarget
      const targetPort = lastColon > 0 ? Number(rawTarget.slice(lastColon + 1)) || 443 : 443

      void connectWsTunnel(relay, targetHost, targetPort)
        .then(({ socket: wsSock, leftover }) => {
          clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
          const decoder = new WsFrameDecoder()
          let closed = false
          const shutdown = () => {
            if (closed) return
            closed = true
            try {
              wsSock.destroy()
            } catch {
              /* ignore */
            }
            try {
              clientSocket.destroy()
            } catch {
              /* ignore */
            }
          }

          const handleWsBytes = (data: Buffer) => {
            try {
              for (const frame of decoder.push(data)) {
                if (frame.opcode === 0x8) {
                  shutdown()
                  return
                }
                if (frame.opcode === 0x9) {
                  wsSock.write(encodeClientWsFrame(0x0a, frame.payload))
                  continue
                }
                if ((frame.opcode === 0x2 || frame.opcode === 0x1 || frame.opcode === 0x0) && frame.payload.length) {
                  clientSocket.write(frame.payload)
                }
              }
            } catch {
              shutdown()
            }
          }

          if (leftover.length) handleWsBytes(leftover)
          if (head.length) wsSock.write(encodeClientWsFrame(0x02, head))

          wsSock.on('data', handleWsBytes)
          clientSocket.on('data', (chunk: Buffer) => {
            if (!closed && chunk.length) {
              wsSock.write(encodeClientWsFrame(0x02, chunk))
            }
          })

          wsSock.once('close', shutdown)
          wsSock.once('error', shutdown)
          clientSocket.once('close', shutdown)
          clientSocket.once('error', shutdown)
        })
        .catch(() => {
          try {
            clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
            clientSocket.destroy()
          } catch {
            /* ignore */
          }
        })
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
