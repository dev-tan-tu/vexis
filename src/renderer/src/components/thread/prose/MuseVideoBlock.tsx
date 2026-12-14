// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'

interface MuseVideoMeta {
  url: string
  width?: number
  height?: number
  taskId?: string
}

function parseMeta(raw: string): MuseVideoMeta | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^https?:\/\/\S+$/i.test(trimmed)) return { url: trimmed }
  try {
    const parsed = JSON.parse(trimmed) as Partial<MuseVideoMeta>
    if (typeof parsed.url === 'string' && /^https?:\/\//i.test(parsed.url)) {
      return {
        url: parsed.url,
        ...(typeof parsed.width === 'number' ? { width: parsed.width } : {}),
        ...(typeof parsed.height === 'number' ? { height: parsed.height } : {}),
        ...(typeof parsed.taskId === 'string' ? { taskId: parsed.taskId } : {})
      }
    }
  } catch {
    /* ignore invalid json */
  }
  return null
}

export function MuseVideoBlock({ raw }: { raw: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const meta = parseMeta(raw)
  if (!meta) return null

  const copyLink = () => {
    void navigator.clipboard?.writeText(meta.url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    })
  }

  return (
    <div
      className="muse-video-card"
      style={{
        margin: '10px 0',
        borderRadius: '12px',
        overflow: 'hidden',
        border: '1px solid var(--line, rgba(255,255,255,0.12))',
        background: 'var(--bg-elevated, rgba(0,0,0,0.25))',
        maxWidth: '640px'
      }}
    >
      {!failed ? (
        <video
          src={meta.url}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          style={{
            display: 'block',
            width: '100%',
            maxHeight: '420px',
            background: '#000'
          }}
        />
      ) : (
        <div style={{ padding: '16px', fontSize: '13px', opacity: 0.85 }}>
          Không tải được preview video trực tiếp — mở link bên dưới để xem.
        </div>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '8px 12px',
          fontSize: '12px',
          borderTop: '1px solid var(--line, rgba(255,255,255,0.08))'
        }}
      >
        <a
          href={meta.url}
          target="_blank"
          rel="noreferrer"
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            flex: 1,
            color: 'inherit',
            textDecoration: 'underline',
            opacity: 0.9
          }}
          title={meta.url}
        >
          {meta.url}
        </a>
        {meta.width && meta.height ? (
          <span style={{ opacity: 0.65, whiteSpace: 'nowrap' }}>
            {meta.width}×{meta.height}
          </span>
        ) : null}
        <button
          type="button"
          onClick={copyLink}
          style={{
            padding: '3px 8px',
            borderRadius: '6px',
            border: '1px solid var(--line, rgba(255,255,255,0.18))',
            background: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
            fontSize: '11px',
            whiteSpace: 'nowrap'
          }}
        >
          {copied ? 'Đã copy' : 'Copy link'}
        </button>
      </div>
    </div>
  )
}
