#!/usr/bin/env python3
"""Vexis Remote Relay Server — lightweight HTTP + SSE reverse tunnel over WebSocket.

Runs on Android LinuxBox (127.0.0.1:18650) behind Cloudflare Tunnel so any Vexis
desktop user can click Remote -> Enable and get an instant public HTTPS + QR URL
without installing cloudflared or opening any ports.
"""
from __future__ import annotations

import asyncio
import base64
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from typing import Any

from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, StreamingResponse

HOST_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{6,48}$")
MAX_BODY_BYTES = 4 * 1024 * 1024
MAX_PENDING_PER_HOST = 64
HEAD_TIMEOUT_SEC = 25.0
CHUNK_IDLE_TIMEOUT_SEC = 300.0
PING_INTERVAL_SEC = 25.0

HOP_BY_HOP_HEADERS = {
    "host",
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "content-length",
    "accept-encoding",
}


@dataclass
class PendingRequest:
    head_future: asyncio.Future[dict[str, Any]]
    queue: asyncio.Queue[bytes | None] = field(default_factory=lambda: asyncio.Queue(maxsize=256))
    done: bool = False


@dataclass
class HostSession:
    host_id: str
    secret: str
    ws: WebSocket
    connected_at: float = field(default_factory=time.time)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    pending: dict[str, PendingRequest] = field(default_factory=dict)

    async def send_json(self, payload: dict[str, Any]) -> None:
        async with self.send_lock:
            await self.ws.send_text(json.dumps(payload, separators=(",", ":")))

    def abort_all(self, reason: str = "host disconnected") -> None:
        for req in list(self.pending.values()):
            req.done = True
            if not req.head_future.done():
                req.head_future.set_exception(ConnectionError(reason))
            try:
                req.queue.put_nowait(None)
            except asyncio.QueueFull:
                pass
        self.pending.clear()


app = FastAPI(title="Vexis Remote Relay", docs_url=None, redoc_url=None, openapi_url=None)
hosts: dict[str, HostSession] = {}


@app.get("/vexis-relay/health")
@app.get("/healthz")
async def health() -> JSONResponse:
    return JSONResponse(
        {
            "ok": True,
            "service": "vexis-relay",
            "hosts": len(hosts),
            "ts": int(time.time()),
        }
    )


@app.websocket("/vexis-relay/host/{host_id}")
async def host_ws(ws: WebSocket, host_id: str) -> None:
    secret = (ws.query_params.get("secret") or "").strip()
    if not HOST_ID_RE.match(host_id) or len(secret) < 12:
        await ws.close(code=4400, reason="invalid hostId or secret")
        return

    existing = hosts.get(host_id)
    if existing and existing.secret != secret:
        await ws.close(code=4403, reason="hostId already owned")
        return

    await ws.accept()
    if existing:
        existing.abort_all("replaced by reconnect")
        try:
            await existing.ws.close(code=4001, reason="reconnected")
        except Exception:
            pass

    session = HostSession(host_id=host_id, secret=secret, ws=ws)
    hosts[host_id] = session

    async def pinger() -> None:
        try:
            while hosts.get(host_id) is session:
                await asyncio.sleep(PING_INTERVAL_SEC)
                await session.send_json({"type": "ping", "ts": int(time.time())})
        except Exception:
            pass

    ping_task = asyncio.create_task(pinger())
    try:
        await session.send_json({"type": "ready", "hostId": host_id})
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue
            mtype = msg.get("type")
            if mtype == "ping":
                await session.send_json({"type": "pong"})
                continue
            if mtype == "pong":
                continue

            req_id = msg.get("id")
            if not isinstance(req_id, str):
                continue
            pending = session.pending.get(req_id)
            if not pending:
                continue

            if mtype == "res_head":
                if not pending.head_future.done():
                    pending.head_future.set_result(
                        {
                            "status": int(msg.get("status", 200)),
                            "headers": msg.get("headers") or {},
                        }
                    )
            elif mtype == "res_chunk":
                b64 = msg.get("dataB64") or ""
                if b64:
                    try:
                        chunk = base64.b64decode(b64)
                    except Exception:
                        chunk = b""
                    if chunk:
                        await pending.queue.put(chunk)
            elif mtype == "res_end":
                pending.done = True
                if not pending.head_future.done():
                    pending.head_future.set_result({"status": 204, "headers": {}})
                await pending.queue.put(None)
            elif mtype == "res_err":
                err = str(msg.get("error") or "upstream error")
                pending.done = True
                if not pending.head_future.done():
                    pending.head_future.set_exception(RuntimeError(err))
                await pending.queue.put(None)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        ping_task.cancel()
        if hosts.get(host_id) is session:
            hosts.pop(host_id, None)
        session.abort_all("host disconnected")


def _offline_html(host_id: str) -> HTMLResponse:
    return HTMLResponse(
        status_code=503,
        content=f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vexis Remote — Offline</title>
<style>body{{margin:0;background:#0d0e11;color:#e6e8ec;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}}
.card{{max-width:360px;background:#16181d;border:1px solid #262933;border-radius:16px;padding:24px}}
h1{{font-size:18px;margin:0 0 8px}}p{{font-size:13px;color:#8e94a4;line-height:1.5;margin:0}}</style></head>
<body><div class="card"><h1>Vexis Desktop Offline</h1>
<p>Host <code>{host_id}</code> is not connected right now. Make sure Vexis is open on your computer and Remote Control is enabled.</p>
</div></body></html>""",
    )


@app.api_route("/r/{host_id}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def redirect_root(host_id: str, request: Request) -> Response:
    qs = request.url.query
    target = f"/r/{host_id}/" + (f"?{qs}" if qs else "")
    return RedirectResponse(url=target, status_code=307)


@app.api_route("/r/{host_id}/{subpath:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy_to_host(host_id: str, subpath: str, request: Request) -> Response:
    session = hosts.get(host_id)
    if not session:
        if subpath.startswith("api/"):
            return JSONResponse({"ok": False, "error": "host offline"}, status_code=503)
        return _offline_html(host_id)

    if len(session.pending) >= MAX_PENDING_PER_HOST:
        return JSONResponse({"ok": False, "error": "too many concurrent requests"}, status_code=429)

    body = await request.body()
    if len(body) > MAX_BODY_BYTES:
        return JSONResponse({"ok": False, "error": "request body too large"}, status_code=413)

    req_id = secrets.token_hex(8)
    loop = asyncio.get_running_loop()
    pending = PendingRequest(head_future=loop.create_future())
    session.pending[req_id] = pending

    req_headers: dict[str, str] = {}
    for k, v in request.headers.items():
        kl = k.lower()
        if kl in HOP_BY_HOP_HEADERS:
            continue
        req_headers[k] = v

    path = "/" + subpath.lstrip("/")
    if request.url.query:
        path += "?" + request.url.query

    try:
        await session.send_json(
            {
                "type": "req",
                "id": req_id,
                "method": request.method,
                "path": path,
                "headers": req_headers,
                "bodyB64": base64.b64encode(body).decode("ascii") if body else "",
            }
        )
        head = await asyncio.wait_for(pending.head_future, timeout=HEAD_TIMEOUT_SEC)
    except asyncio.TimeoutError:
        session.pending.pop(req_id, None)
        try:
            await session.send_json({"type": "req_abort", "id": req_id})
        except Exception:
            pass
        return JSONResponse({"ok": False, "error": "host timeout"}, status_code=504)
    except Exception as exc:
        session.pending.pop(req_id, None)
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=502)

    status_code = int(head.get("status", 200))
    raw_headers = head.get("headers") or {}
    resp_headers: dict[str, str] = {}
    media_type: str | None = None
    for k, v in raw_headers.items():
        kl = str(k).lower()
        if kl in HOP_BY_HOP_HEADERS:
            continue
        if kl == "content-type":
            media_type = str(v)
        else:
            resp_headers[str(k)] = str(v)

    # Ensure Cloudflare & proxies do not buffer SSE streams
    if media_type and "text/event-stream" in media_type.lower():
        resp_headers["Cache-Control"] = "no-cache, no-transform"
        resp_headers["X-Accel-Buffering"] = "no"

    async def body_stream():
        try:
            while True:
                if await request.is_disconnected():
                    break
                try:
                    chunk = await asyncio.wait_for(pending.queue.get(), timeout=CHUNK_IDLE_TIMEOUT_SEC)
                except asyncio.TimeoutError:
                    break
                if chunk is None:
                    break
                yield chunk
        finally:
            was_done = pending.done
            session.pending.pop(req_id, None)
            if not was_done:
                try:
                    await session.send_json({"type": "req_abort", "id": req_id})
                except Exception:
                    pass

    return StreamingResponse(
        body_stream(),
        status_code=status_code,
        headers=resp_headers,
        media_type=media_type,
    )
