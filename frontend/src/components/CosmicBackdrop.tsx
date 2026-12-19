import { useEffect, useRef } from 'react'
import type { GalaxyMorphology } from '../apis/client'

type CosmicBackdropProps = {
  morphology?: GalaxyMorphology
  offsetX?: number
  offsetY?: number
  zoom?: number
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rand: () => number): number {
  const u1 = Math.max(1e-6, rand())
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rand())
}

type Star3D = {
  x: number
  y: number
  z: number // 0.15 (far) .. 1.0 (near)
  r: number
  alpha: number
  color: string
  twinkleSpeed: number
  twinklePhase: number
  hasFlare: boolean
}

const SPECTRAL_COLORS = ['#b8d4ff', '#edf2fa', '#f5efe2', '#ffd89e', '#e8a87c']

/**
 * Multi-layer 3D-parallax volumetric nebula & deep-sky starfield.
 * Uses 3 independent offscreen depth planes (Far Halo, Mid Ionized Clouds, Near Dark Dust & Filaments)
 * with differential rotation, gentle breathing modulation, and 3D z-depth star parallax.
 */
export function CosmicBackdrop({
  morphology = 'spiral',
  offsetX = 0,
  offsetY = 0,
  zoom = 1,
}: CosmicBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const layersRef = useRef<{
    far: HTMLCanvasElement
    mid: HTMLCanvasElement
    near: HTMLCanvasElement
    w: number
    h: number
  } | null>(null)
  const starsRef = useRef<Star3D[]>([])
  const transformRef = useRef({ offsetX, offsetY, zoom })
  transformRef.current = { offsetX, offsetY, zoom }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const buildVolumetricLayers = (w: number, h: number) => {
      const salt = morphology === 'spiral' ? 11 : morphology === 'ring' ? 37 : 73
      const rand = mulberry32(9021042 + salt * 997)
      // Oversize offscreen canvases by 1.35x so slow differential rotation never reveals corners
      const ow = Math.round(w * 1.35)
      const oh = Math.round(h * 1.35)
      const cx = ow * 0.5
      const cy = oh * 0.5

      const makeLayer = () => {
        const c = document.createElement('canvas')
        c.width = ow
        c.height = oh
        return { c, ctx: c.getContext('2d')! }
      }

      const far = makeLayer()
      const mid = makeLayer()
      const near = makeLayer()

      // -----------------------------------------------------------
      // LAYER 1 (FAR): Deep Cosmic Glow & Broad Galactic Spine
      // -----------------------------------------------------------
      far.ctx.save()
      far.ctx.translate(cx, cy)
      far.ctx.rotate(morphology === 'elliptical' ? -0.2 : -0.44)
      const span = Math.hypot(ow, oh) * 0.6
      const spineH = Math.max(200, oh * 0.28)
      const farGrad = far.ctx.createLinearGradient(0, -spineH, 0, spineH)
      farGrad.addColorStop(0, 'rgba(14, 22, 38, 0)')
      farGrad.addColorStop(0.35, 'rgba(28, 46, 76, 0.24)')
      farGrad.addColorStop(0.5, 'rgba(66, 78, 104, 0.34)')
      farGrad.addColorStop(0.65, 'rgba(28, 46, 76, 0.22)')
      farGrad.addColorStop(1, 'rgba(14, 22, 38, 0)')
      far.ctx.fillStyle = farGrad
      far.ctx.fillRect(-span, -spineH, span * 2, spineH * 2)

      // Distant glowing core
      const coreR = Math.min(ow, oh) * 0.32
      const coreG = far.ctx.createRadialGradient(-ow * 0.04, 0, 8, -ow * 0.04, 0, coreR)
      coreG.addColorStop(0, 'rgba(176, 134, 88, 0.28)')
      coreG.addColorStop(0.45, 'rgba(92, 82, 102, 0.14)')
      coreG.addColorStop(1, 'rgba(6, 8, 12, 0)')
      far.ctx.fillStyle = coreG
      far.ctx.beginPath()
      far.ctx.arc(-ow * 0.04, 0, coreR, 0, Math.PI * 2)
      far.ctx.fill()
      far.ctx.restore()

      // -----------------------------------------------------------
      // LAYER 2 (MID): Sculpted Volumetric Ionized Nebula Billows
      // -----------------------------------------------------------
      const drawBillow = (
        target: CanvasRenderingContext2D,
        x: number,
        y: number,
        rx: number,
        ry: number,
        rot: number,
        rgbaInner: string,
        rgbaMid: string,
      ) => {
        target.save()
        target.translate(x, y)
        target.rotate(rot)
        target.scale(1, ry / rx)
        const g = target.createRadialGradient(0, 0, 0, 0, 0, rx)
        g.addColorStop(0, rgbaInner)
        g.addColorStop(0.45, rgbaMid)
        g.addColorStop(1, 'rgba(0, 0, 0, 0)')
        target.fillStyle = g
        target.beginPath()
        target.arc(0, 0, rx, 0, Math.PI * 2)
        target.fill()
        target.restore()
      }

      mid.ctx.globalCompositeOperation = 'screen'
      if (morphology === 'spiral') {
        const rx = ow * 0.36
        const ry = oh * 0.34
        for (let arm = 0; arm < 3; arm++) {
          for (let s = 0; s < 26; s++) {
            const t = (s + 0.5) / 26
            const angle = arm * ((Math.PI * 2) / 3) + t * 2.8 + (rand() - 0.5) * 0.28
            const px = cx + Math.cos(angle) * rx * t
            const py = cy + Math.sin(angle) * ry * t
            const rad = 52 + (1 - t) * 76 + rand() * 34
            const warmKnot = s % 5 === 0
            const roseKnot = s % 7 === 0
            const inner = roseKnot
              ? 'rgba(156, 88, 102, 0.14)'
              : warmKnot
                ? 'rgba(176, 132, 82, 0.15)'
                : 'rgba(72, 118, 174, 0.16)'
            const midTone = roseKnot
              ? 'rgba(110, 62, 78, 0.06)'
              : warmKnot
                ? 'rgba(118, 86, 56, 0.06)'
                : 'rgba(42, 72, 112, 0.07)'
            drawBillow(mid.ctx, px, py, rad, rad * (0.45 + rand() * 0.35), angle + 0.4, inner, midTone)
          }
        }
      } else if (morphology === 'ring') {
        const rx = ow * 0.28
        const ry = oh * 0.26
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2 + (rand() - 0.5) * 0.18
          const rJit = 0.88 + rand() * 0.24
          const px = cx + Math.cos(a) * rx * rJit
          const py = cy + Math.sin(a) * ry * rJit
          const rad = 54 + rand() * 58
          const warm = i % 4 === 0
          drawBillow(
            mid.ctx,
            px,
            py,
            rad,
            rad * 0.52,
            a + Math.PI / 2,
            warm ? 'rgba(182, 140, 88, 0.15)' : 'rgba(76, 134, 162, 0.17)',
            'rgba(38, 68, 92, 0.06)',
          )
        }
      } else {
        for (let i = 0; i < 44; i++) {
          const a = rand() * Math.PI * 2
          const dist = Math.abs(gaussian(rand)) * Math.min(ow, oh) * 0.22
          const px = cx + Math.cos(a) * dist * 1.25
          const py = cy + Math.sin(a) * dist * 0.8
          const rad = 64 + rand() * 88
          drawBillow(
            mid.ctx,
            px,
            py,
            rad,
            rad * 0.65,
            -0.2 + (rand() - 0.5) * 0.6,
            'rgba(186, 140, 86, 0.14)',
            'rgba(112, 86, 62, 0.06)',
          )
        }
      }
      mid.ctx.globalCompositeOperation = 'source-over'

      // -----------------------------------------------------------
      // LAYER 3 (NEAR): Foreground Dark Interstellar Dust Pillars + Bright Rim Filaments
      // Moving faster than Mid layer creates authentic 3D volumetric occlusion!
      // -----------------------------------------------------------
      for (let i = 0; i < 24; i++) {
        const a = rand() * Math.PI * 2
        const dist = (0.1 + rand() * 0.36) * Math.min(ow, oh)
        const px = cx + Math.cos(a) * dist * 1.15
        const py = cy + Math.sin(a) * dist * 0.85
        const rad = 55 + rand() * 95
        drawBillow(
          near.ctx,
          px,
          py,
          rad,
          rad * (0.35 + rand() * 0.3),
          rand() * Math.PI,
          'rgba(5, 7, 11, 0.56)',
          'rgba(6, 8, 12, 0.24)',
        )
      }
      // Faint near-field ionized wisp highlights
      near.ctx.globalCompositeOperation = 'screen'
      for (let i = 0; i < 14; i++) {
        const px = cx + (rand() - 0.5) * ow * 0.72
        const py = cy + (rand() - 0.5) * oh * 0.68
        const rad = 36 + rand() * 68
        drawBillow(
          near.ctx,
          px,
          py,
          rad,
          rad * 0.32,
          rand() * Math.PI,
          'rgba(128, 178, 224, 0.09)',
          'rgba(80, 120, 168, 0.03)',
        )
      }
      near.ctx.globalCompositeOperation = 'source-over'

      layersRef.current = { far: far.c, mid: mid.c, near: near.c, w, h }

      // 3D Depth-Projected Starfield (~1,500 stars)
      const stars: Star3D[] = []
      const bandLen = Math.hypot(w, h) * 1.15
      const cosA = Math.cos(-0.44)
      const sinA = Math.sin(-0.44)
      for (let i = 0; i < 1500; i++) {
        const inBand = i < 980
        let sx = 0
        let sy = 0
        if (inBand) {
          const u = (rand() - 0.5) * bandLen
          const v = gaussian(rand) * Math.max(120, h * 0.2)
          sx = w * 0.5 + u * cosA - v * sinA
          sy = h * 0.5 + u * sinA + v * cosA
        } else {
          sx = rand() * w
          sy = rand() * h
        }
        const z = 0.15 + Math.pow(rand(), 2.2) * 0.85
        stars.push({
          x: ((sx % w) + w) % w,
          y: ((sy % h) + h) % h,
          z,
          r: 0.4 + z * 1.45,
          alpha: 0.2 + z * 0.76,
          color: SPECTRAL_COLORS[Math.floor(rand() * SPECTRAL_COLORS.length)],
          twinkleSpeed: z > 0.55 ? 0.7 + rand() * 1.9 : 0,
          twinklePhase: rand() * Math.PI * 2,
          hasFlare: z > 0.88 && rand() < 0.45,
        })
      }
      starsRef.current = stars
    }

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.max(320, parent.clientWidth)
      const h = Math.max(240, parent.clientHeight)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      buildVolumetricLayers(w, h)
    }

    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const t0 = performance.now()

    const render = (now: number) => {
      raf = requestAnimationFrame(render)
      const L = layersRef.current
      if (!L) return
      const { w, h, far, mid, near } = L
      const t = reducedMotion ? 0 : (now - t0) * 0.001
      const { offsetX: ox, offsetY: oy, zoom: z } = transformRef.current

      ctx.fillStyle = '#06080c'
      ctx.fillRect(0, 0, w, h)

      // 1. Far deep halo (slowest parallax + gentle clockwise drift)
      ctx.save()
      ctx.translate(w * 0.5 + ox * 0.08 + Math.sin(t * 0.14) * 10, h * 0.5 + oy * 0.08 + Math.cos(t * 0.11) * 8)
      ctx.rotate(t * 0.007)
      const sFar = 1 + (z - 1) * 0.09
      ctx.scale(sFar, sFar)
      ctx.drawImage(far, -far.width * 0.5, -far.height * 0.5)
      ctx.restore()

      // 2. Mid volumetric ionized clouds (medium parallax + counter-rotation + breathing glow)
      ctx.save()
      ctx.globalAlpha = 0.88 + 0.12 * Math.sin(t * 0.45)
      ctx.translate(w * 0.5 + ox * 0.22 + Math.cos(t * 0.18) * 14, h * 0.5 + oy * 0.22 + Math.sin(t * 0.15) * 10)
      ctx.rotate(-t * 0.011)
      const sMid = 1 + (z - 1) * 0.2 + Math.sin(t * 0.32) * 0.015
      ctx.scale(sMid, sMid)
      ctx.drawImage(mid, -mid.width * 0.5, -mid.height * 0.5)
      ctx.restore()

      // 3. Near foreground dark dust pillars & filaments (strongest parallax -> real 3D stereoscopic depth!)
      ctx.save()
      ctx.translate(w * 0.5 + ox * 0.38 - Math.sin(t * 0.2) * 16, h * 0.5 + oy * 0.38 + Math.cos(t * 0.17) * 12)
      ctx.rotate(t * 0.009)
      const sNear = 1 + (z - 1) * 0.32
      ctx.scale(sNear, sNear)
      ctx.drawImage(near, -near.width * 0.5, -near.height * 0.5)
      ctx.restore()

      // 4. 3D Depth-Projected Starfield with gentle drift & diffraction spikes on closest giants
      const stars = starsRef.current
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]
        const driftX = t * (1.2 + s.z * 3.4)
        const driftY = t * (0.4 + s.z * 1.1)
        const px = ((s.x + ox * s.z * 0.32 + driftX) % w + w) % w
        const py = ((s.y + oy * s.z * 0.32 + driftY) % h + h) % h
        const twinkle =
          s.twinkleSpeed > 0 ? 0.68 + 0.32 * Math.sin(t * s.twinkleSpeed + s.twinklePhase) : 1
        const a = s.alpha * twinkle
        ctx.globalAlpha = a
        ctx.fillStyle = s.color
        ctx.beginPath()
        ctx.arc(px, py, s.r, 0, Math.PI * 2)
        ctx.fill()

        if (s.hasFlare) {
          const flareLen = s.r * 4.2 * twinkle
          ctx.strokeStyle = s.color
          ctx.globalAlpha = a * 0.42
          ctx.lineWidth = 0.7
          ctx.beginPath()
          ctx.moveTo(px - flareLen, py)
          ctx.lineTo(px + flareLen, py)
          ctx.moveTo(px, py - flareLen)
          ctx.lineTo(px, py + flareLen)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }
    raf = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [morphology])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  )
}
