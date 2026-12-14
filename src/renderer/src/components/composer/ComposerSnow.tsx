// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'

interface Flake {
  x: number
  y: number
  r: number
  vy: number
  vx: number
  phase: number
  sway: number
  alpha: number
  cool: boolean
}

interface Puff {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  phase: number
  alpha: number
  life: number
  maxLife: number
  cool: boolean
}

const SKY_H = 108
const RIDGE_BASE_Y = SKY_H - 2
const CORNER_INSET = 18
const MAX_SLOPE = 0.35
const MAX_PUFFS = 28
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape'])

function edgeWeight(i: number, bins: number): number {
  const t = i / (bins - 1)
  return Math.min(1, Math.min(t * 16, (1 - t) * 16))
}

function ridgeCap(i: number, bins: number): number {
  const t = i / (bins - 1)
  const organic =
    3.1 +
    0.85 * Math.sin(t * Math.PI * 9.3 + 0.5) +
    0.55 * Math.cos(t * Math.PI * 23.7 + 1.2) +
    0.35 * Math.sin(t * Math.PI * 51.0 + 2.4)
  return Math.max(1.2, organic) * edgeWeight(i, bins)
}

function makeFlake(width: number, randomY: boolean): Flake {
  const r = 0.45 + Math.random() * 0.7
  return {
    x: CORNER_INSET * 0.4 + Math.random() * Math.max(40, width - CORNER_INSET * 0.8),
    y: randomY ? Math.random() * (RIDGE_BASE_Y - 6) : -3 - Math.random() * 28,
    r,
    vy: 7 + r * 9 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 4,
    phase: Math.random() * Math.PI * 2,
    sway: 3.5 + Math.random() * 4.5,
    alpha: 0.16 + Math.random() * 0.58,
    cool: Math.random() > 0.55
  }
}

function caretOffsetX(canvas: HTMLCanvasElement, fallbackWidth: number): number | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  const rect = range.getBoundingClientRect()
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.left === 0)) return null
  const cRect = canvas.getBoundingClientRect()
  if (cRect.width <= 0) return null
  const rel = rect.left - cRect.left
  if (rel < CORNER_INSET || rel > fallbackWidth - CORNER_INSET) return null
  return rel
}

export function ComposerSnow({ text }: { text: string }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const kickRef = useRef<(() => void) | null>(null)
  const prevTextRef = useRef(text)

  useEffect(() => {
    if (prevTextRef.current !== text) {
      prevTextRef.current = text
      kickRef.current?.()
    }
  }, [text])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let width = Math.max(240, canvas.clientWidth || 640)
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let ridge = new Float32Array(160)
    let microGrain = new Float32Array(160)
    let flakes: Flake[] = []
    let puffs: Puff[] = []
    let lastKickAt = 0

    const initRidge = (w: number, prefill: boolean) => {
      const bins = Math.max(80, Math.ceil(w / 3))
      const next = new Float32Array(bins)
      const grain = new Float32Array(bins)
      for (let i = 0; i < bins; i++) {
        grain[i] = (Math.random() - 0.5) * 0.55
        if (prefill) {
          next[i] = ridgeCap(i, bins) * 0.72
        }
      }
      microGrain = grain
      return next
    }

    const syncSize = () => {
      const nextW = Math.max(240, Math.round(canvas.clientWidth))
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2)
      width = nextW
      dpr = nextDpr
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(SKY_H * dpr)
      ridge = initRidge(width, reducedMotion)
      const count = Math.min(40, Math.max(20, Math.round(width / 20)))
      flakes = Array.from({ length: count }, () => makeFlake(width, true))
      puffs = []
    }

    const depositSnow = (normX: number, radius: number) => {
      const bins = ridge.length
      const center = Math.min(bins - 1, Math.max(0, Math.round(normX * (bins - 1))))
      const amount = 0.14 + radius * 0.16
      const kernel = [0.2, 0.6, 1.0, 0.6, 0.2]
      for (let k = -2; k <= 2; k++) {
        const idx = center + k
        if (idx < 0 || idx >= bins) continue
        const cap = ridgeCap(idx, bins)
        ridge[idx] = Math.min(cap, ridge[idx]! + amount * kernel[k + 2]!)
      }
    }

    const kickSnowOnType = () => {
      if (reducedMotion) return
      const now = performance.now()
      if (now - lastKickAt < 50) return
      lastKickAt = now

      const left = CORNER_INSET
      const right = Math.max(left + 16, width - CORNER_INSET)
      const span = right - left
      const bins = ridge.length
      const caretX = caretOffsetX(canvas, width)

      const burstCount = 2 + (Math.random() < 0.45 ? 1 : 0)
      for (let i = 0; i < burstCount; i++) {
        const spawnX =
          caretX !== null && Math.random() < 0.78
            ? Math.min(right - 2, Math.max(left + 2, caretX + (Math.random() - 0.5) * 64))
            : left + Math.random() * span
        const norm = (spawnX - left) / span
        const bin = Math.min(bins - 1, Math.max(0, Math.round(norm * (bins - 1))))
        const snowH = ridge[bin]!

        if (snowH > 0.2) {
          ridge[bin] = Math.max(0, snowH - (0.06 + Math.random() * 0.08))
        }

        if (puffs.length >= MAX_PUFFS) {
          puffs.shift()
        }
        puffs.push({
          x: spawnX,
          y: RIDGE_BASE_Y - Math.max(0.8, snowH) - Math.random() * 1.2,
          r: 0.55 + Math.random() * 0.65,
          vx: (Math.random() - 0.5) * 26,
          vy: -(42 + Math.random() * 28),
          phase: Math.random() * Math.PI * 2,
          alpha: 0.55 + Math.random() * 0.35,
          life: 0,
          maxLife: 0.95 + Math.random() * 0.55,
          cool: Math.random() > 0.48
        })
      }
    }
    kickRef.current = kickSnowOnType

    const relaxRidge = () => {
      const bins = ridge.length
      for (let i = 1; i < bins - 1; i++) {
        const cur = ridge[i]!
        const leftDiff = cur - ridge[i - 1]!
        if (leftDiff > MAX_SLOPE) {
          const move = (leftDiff - MAX_SLOPE) * 0.25
          ridge[i] = cur - move
          ridge[i - 1] = ridge[i - 1]! + move
        }
        const rightDiff = ridge[i]! - ridge[i + 1]!
        if (rightDiff > MAX_SLOPE) {
          const move = (rightDiff - MAX_SLOPE) * 0.25
          ridge[i] = ridge[i]! - move
          ridge[i + 1] = ridge[i + 1]! + move
        }
      }
      ridge[0] = ridge[0]! * 0.75
      ridge[bins - 1] = ridge[bins - 1]! * 0.75
    }

    const drawRidge = () => {
      const left = CORNER_INSET
      const right = Math.max(left + 16, width - CORNER_INSET)
      const span = right - left
      const bins = ridge.length

      let peak = 0
      for (let i = 0; i < bins; i++) {
        if (ridge[i]! > peak) peak = ridge[i]!
      }
      if (peak < 0.08) return

      ctx.save()
      ctx.beginPath()
      ctx.moveTo(left, RIDGE_BASE_Y + 1.5)
      for (let i = 0; i < bins; i++) {
        const x = left + (i / (bins - 1)) * span
        const h = ridge[i]!
        const grain = h > 0.4 ? microGrain[i]! * Math.min(1, h / 2.2) : 0
        const y = RIDGE_BASE_Y - Math.max(0, h + grain)
        ctx.lineTo(x, y)
      }
      ctx.lineTo(right, RIDGE_BASE_Y + 1.5)
      ctx.closePath()

      const grad = ctx.createLinearGradient(0, RIDGE_BASE_Y - Math.max(2.5, peak + 0.5), 0, RIDGE_BASE_Y + 1.5)
      grad.addColorStop(0, 'rgba(244, 249, 255, 0.94)')
      grad.addColorStop(0.6, 'rgba(210, 226, 245, 0.72)')
      grad.addColorStop(1, 'rgba(175, 200, 232, 0.06)')

      ctx.shadowColor = 'rgba(200, 226, 255, 0.32)'
      ctx.shadowBlur = 4
      ctx.fillStyle = grad
      ctx.fill()
      ctx.restore()
    }

    const drawFrame = (dt: number, nowSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, SKY_H)

      const left = CORNER_INSET
      const right = Math.max(left + 16, width - CORNER_INSET)
      const span = right - left

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i]!
        if (!reducedMotion) {
          f.y += f.vy * dt
          f.x += (f.vx + Math.sin(nowSec * 0.85 + f.phase) * f.sway) * dt
          if (f.x < 4) f.x = width - 4
          if (f.x > width - 4) f.x = 4

          const norm = (f.x - left) / span
          const bin = Math.min(ridge.length - 1, Math.max(0, Math.round(norm * (ridge.length - 1))))
          const surfaceY = norm >= 0 && norm <= 1 ? RIDGE_BASE_Y - ridge[bin]! : RIDGE_BASE_Y

          if (f.y >= surfaceY) {
            if (norm >= 0 && norm <= 1) {
              depositSnow(norm, f.r)
            }
            flakes[i] = makeFlake(width, false)
            continue
          }
        }

        const topFade = Math.min(1, Math.max(0, (f.y + 4) / 34))
        const a = f.alpha * topFade
        if (a <= 0.01) continue

        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = f.cool ? `rgba(216, 232, 252, ${a.toFixed(3)})` : `rgba(248, 250, 255, ${a.toFixed(3)})`
        ctx.fill()
      }

      if (!reducedMotion && puffs.length > 0) {
        const nextPuffs: Puff[] = []
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i]!
          p.life += dt
          if (p.life >= p.maxLife) continue

          // Airy powder snow physics: upward impulse damped smoothly by air drag, then gentle float down
          p.vy += (-p.vy * 2.4 + 28) * dt
          p.vx *= Math.max(0.86, 1 - 2.2 * dt)
          p.x += (p.vx + Math.sin(nowSec * 2.6 + p.phase) * 4) * dt
          p.y += p.vy * dt

          const norm = (p.x - left) / span
          const bin = Math.min(ridge.length - 1, Math.max(0, Math.round(norm * (ridge.length - 1))))
          const surfaceY = norm >= 0 && norm <= 1 ? RIDGE_BASE_Y - ridge[bin]! : RIDGE_BASE_Y
          if (p.vy > 0 && p.y >= surfaceY) {
            if (norm >= 0 && norm <= 1) {
              depositSnow(norm, p.r * 0.35)
            }
            continue
          }

          const fade = Math.max(0, 1 - Math.pow(p.life / p.maxLife, 1.4))
          const a = p.alpha * fade
          if (a > 0.01) {
            ctx.beginPath()
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
            ctx.fillStyle = p.cool ? `rgba(222, 238, 255, ${a.toFixed(3)})` : `rgba(255, 255, 255, ${a.toFixed(3)})`
            ctx.fill()
          }
          nextPuffs.push(p)
        }
        puffs = nextPuffs
      }

      if (!reducedMotion) {
        relaxRidge()
      }
      drawRidge()
    }

    syncSize()
    const ro = new ResizeObserver(syncSize)
    ro.observe(canvas)

    const cbox = canvas.closest('.cbox')
    const onKeyDown = (e: Event) => {
      const ke = e as KeyboardEvent
      if (MODIFIER_KEYS.has(ke.key) || ke.metaKey || ke.ctrlKey) return
      kickSnowOnType()
    }
    const onInput = () => {
      kickSnowOnType()
    }
    cbox?.addEventListener('keydown', onKeyDown, true)
    cbox?.addEventListener('input', onInput, true)

    if (reducedMotion) {
      drawFrame(0, 0)
      return () => {
        kickRef.current = null
        cbox?.removeEventListener('keydown', onKeyDown, true)
        cbox?.removeEventListener('input', onInput, true)
        ro.disconnect()
      }
    }

    let rafId = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      drawFrame(dt, now / 1000)
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)

    return () => {
      kickRef.current = null
      window.cancelAnimationFrame(rafId)
      cbox?.removeEventListener('keydown', onKeyDown, true)
      cbox?.removeEventListener('input', onInput, true)
      ro.disconnect()
    }
  }, [])

  return (
    <>
      <canvas ref={canvasRef} className="ag-snow-canvas" aria-hidden="true" />
      <div className="ag-snow-frost" aria-hidden="true">
        <svg className="ag-snow-frost-svg" width="100%" height="100%" preserveAspectRatio="none">
          <defs>
            <filter id="ag-frost-noise" x="0%" y="0%" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="4" seed="14" result="noise" />
              <feColorMatrix
                type="matrix"
                values="0 0 0 0 0.88
                        0 0 0 0 0.94
                        0 0 0 0 1
                        0 0 0 0.62 -0.26"
              />
            </filter>
          </defs>
          <rect width="100%" height="100%" filter="url(#ag-frost-noise)" />
        </svg>
      </div>
    </>
  )
}
