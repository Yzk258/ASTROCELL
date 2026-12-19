import type { Planet } from '../apis/client'
import type { Pt } from './systemBoundary'

export type Viewport = { width: number; height: number }
export type Camera = Pt & { scale: number }
export type Cam2D = { mode: 'overview' } | { mode: 'system'; id: number } | ({ mode: 'manual' } & Camera)

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

// Grow line work more slowly than distances, without scaling the label layer.
export function routeStyle(zoom: number) {
  const weight = clamp(Math.sqrt(zoom), 1, 4)
  const spacing = Math.sqrt(weight)
  return { weight, spacing, trackGap: 4.5 + (weight - 1) * 1.25 }
}

export function bounds(points: Pt[]) {
  const xs = points.map(p => p.x)
  const ys = points.map(p => p.y)
  return {
    left: Math.min(...xs), right: Math.max(...xs),
    top: Math.min(...ys), bottom: Math.max(...ys),
  }
}

// Coordinates stay in world units. Scale is CSS pixels per world unit.
export function fit(points: Pt[], size: Viewport, overview: boolean): Camera {
  const { left, right, top, bottom } = bounds(points.length ? points : [{x: 0, y: 0}])
  const padding = overview ? 40 : 18
  const width = Math.max(1, size.width - Math.min(120, size.width * .24))
  const height = Math.max(1, size.height - Math.min(104, size.height * .22))
  const scale = Math.min(8, width / (right - left + padding * 2), height / (bottom - top + padding * 2))
  return { x: (left + right) / 2, y: (top + bottom) / 2, scale }
}

export function resolveView(cam: Cam2D, planets: Planet[], size: Viewport) {
  const overview = fit(planets, size, true)
  const min = overview.scale
  const max = Math.max(12, min * 2)
  if (cam.mode === 'overview' || !planets.length) return { camera: overview, min, max }
  if (cam.mode === 'system') {
    const local = planets.filter(p => p.systemId === cam.id)
    return { camera: local.length ? fit(local, size, false) : overview, min, max }
  }
  return { camera: constrain(cam, planets, size, min, max), min, max }
}

// Keep a real revealed planet on screen even when panning into the gap between clusters.
export function constrain(cam: Camera, planets: Pt[], size: Viewport, min: number, max: number): Camera {
  const scale = clamp(cam.scale, min, max)
  const overview = fit(planets, size, true)
  // Only allow travel through the area cropped by zooming in from the overview.
  const travel = Math.max(0, 1 / min - 1 / scale) / 2
  const centerX = overview.x + clamp(cam.x - overview.x, -size.width * travel, size.width * travel)
  const centerY = overview.y + clamp(cam.y - overview.y, -size.height * travel, size.height * travel)
  const dx = size.width * .38 / scale
  const dy = size.height * .38 / scale
  let nearest = Infinity
  let result = { x: centerX, y: centerY, scale }
  if (scale === min) return result
  for (const p of planets) {
    const x = clamp(centerX, p.x - dx, p.x + dx)
    const y = clamp(centerY, p.y - dy, p.y + dy)
    const dist = (x - centerX) ** 2 + (y - centerY) ** 2
    if (dist < nearest) {
      nearest = dist
      result = { x, y, scale }
      if (!dist) break
    }
  }
  return result
}

export function project(p: Pt, cam: Camera, size: Viewport): Pt {
  return {
    x: (p.x - cam.x) * cam.scale + size.width / 2,
    y: (p.y - cam.y) * cam.scale + size.height / 2,
  }
}

export function zoomAt(cam: Camera, scale: number, anchor: Pt, size: Viewport): Camera {
  return {
    x: cam.x + (anchor.x - size.width / 2) * (1 / cam.scale - 1 / scale),
    y: cam.y + (anchor.y - size.height / 2) * (1 / cam.scale - 1 / scale),
    scale,
  }
}

export type Box = Pt & { w: number; h: number }
export function overlaps(a: Box, b: Box) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + 6 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 6
}

export function placeLabel(size: Viewport, taken: Box[], w: number, h: number, candidates: Pt[]) {
  for (const point of candidates) {
    const box = { ...point, w, h }
    if (box.x - w/2 < 3 || box.x + w/2 > size.width - 3 ||
        box.y - h/2 < 3 || box.y + h/2 > size.height - 3) continue
    if (taken.some(other => overlaps(box, other))) continue
    taken.push(box)
    return box
  }
}
