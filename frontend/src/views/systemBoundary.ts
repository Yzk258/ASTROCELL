/**
 * Exact Constant-Distance (Minkowski Sum) Organic System Boundary Generator.
 * Wraps any planet constellation with a smooth closed envelope whose base distance
 * from the planet convex hull is strictly a constant radius R, then modulates it
 * with a gentle traveling harmonic wave for living, floating motion.
 */

export type Pt = { x: number; y: number }

export type BoundarySample = {
  x: number
  y: number
  nx: number
  ny: number
  theta: number
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

/** Andrew's monotone chain convex hull in CCW order (screen coords: y down -> CW visually) */
export function convexHull(points: Pt[]): Pt[] {
  if (points.length <= 2) return points
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const lower: Pt[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Pt[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

/**
 * Samples the exact constant-distance Minkowski envelope (offset convex hull + circular corner arcs
 * of radius `clearance`) into smooth boundary samples with outward normals.
 */
export function buildIsoDistanceEnvelope(points: Pt[], clearance = 36): BoundarySample[] {
  if (points.length === 0) return []
  const samples: BoundarySample[] = []

  if (points.length === 1) {
    const p = points[0]
    const n = 40
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      samples.push({
        x: p.x + Math.cos(a) * clearance,
        y: p.y + Math.sin(a) * clearance,
        nx: Math.cos(a),
        ny: Math.sin(a),
        theta: a,
      })
    }
    return samples
  }

  const hull = convexHull(points)
  const m = hull.length
  const cx = hull.reduce((s, p) => s + p.x, 0) / m
  const cy = hull.reduce((s, p) => s + p.y, 0) / m

  // For each hull edge (A -> B), compute outward unit normal (pointing away from centroid)
  const edgeNormals: { nx: number; ny: number; angle: number }[] = []
  for (let i = 0; i < m; i++) {
    const a = hull[i]
    const b = hull[(i + 1) % m]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.max(1e-5, Math.hypot(dx, dy))
    let nx = dy / len
    let ny = -dx / len
    // Ensure normal points outward from hull centroid
    const midX = (a.x + b.x) * 0.5
    const midY = (a.y + b.y) * 0.5
    if (nx * (midX - cx) + ny * (midY - cy) < 0) {
      nx = -nx
      ny = -ny
    }
    edgeNormals.push({ nx, ny, angle: Math.atan2(ny, nx) })
  }

  for (let i = 0; i < m; i++) {
    const p = hull[i]
    const nextP = hull[(i + 1) % m]
    const prevNorm = edgeNormals[(i - 1 + m) % m]
    const curNorm = edgeNormals[i]

    // 1. Circular arc of exact radius `clearance` around vertex p from prevNorm.angle to curNorm.angle
    let startA = prevNorm.angle
    let endA = curNorm.angle
    let diff = endA - startA
    while (diff <= -Math.PI) diff += Math.PI * 2
    while (diff > Math.PI) diff -= Math.PI * 2
    // Ensure we sweep outward (if hull is CCW in screen coords, outward sweep is positive or matches cross)
    const arcSteps = Math.max(4, Math.ceil(Math.abs(diff) / 0.24))
    for (let s = 0; s < arcSteps; s++) {
      const a = startA + (diff * s) / arcSteps
      const nx = Math.cos(a)
      const ny = Math.sin(a)
      const x = p.x + nx * clearance
      const y = p.y + ny * clearance
      samples.push({ x, y, nx, ny, theta: Math.atan2(y - cy, x - cx) })
    }

    // 2. Straight offset edge at exact distance `clearance` from segment p -> nextP
    const segLen = Math.hypot(nextP.x - p.x, nextP.y - p.y)
    const edgeSteps = Math.max(2, Math.ceil(segLen / 28))
    for (let s = 0; s < edgeSteps; s++) {
      const t = s / edgeSteps
      const x = p.x + (nextP.x - p.x) * t + curNorm.nx * clearance
      const y = p.y + (nextP.y - p.y) * t + curNorm.ny * clearance
      samples.push({ x, y, nx: curNorm.nx, ny: curNorm.ny, theta: Math.atan2(y - cy, x - cx) })
    }
  }

  return samples
}

/** Builds a smooth closed SVG path modulated by a gentle floating harmonic wave along outward normals */
export function buildFloatingPath(
  samples: BoundarySample[],
  timeSec: number,
  phase: number,
  amp = 3.2,
  extraOffset = 0,
): string {
  const n = samples.length
  if (n < 3) return ''

  const displaced: Pt[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const s = samples[i]
    const wave =
      amp *
      (0.65 * Math.sin(3 * s.theta + timeSec * 1.15 + phase) +
        0.35 * Math.cos(5 * s.theta - timeSec * 0.8 + phase * 1.7))
    const d = extraOffset + wave
    displaced[i] = { x: s.x + s.nx * d, y: s.y + s.ny * d }
  }

  // Smooth closed quadratic midpoint spline (C1 continuous, zero kinks)
  const firstMidX = (displaced[n - 1].x + displaced[0].x) * 0.5
  const firstMidY = (displaced[n - 1].y + displaced[0].y) * 0.5
  let d = `M ${firstMidX.toFixed(1)} ${firstMidY.toFixed(1)}`
  for (let i = 0; i < n; i++) {
    const cur = displaced[i]
    const next = displaced[(i + 1) % n]
    const midX = (cur.x + next.x) * 0.5
    const midY = (cur.y + next.y) * 0.5
    d += ` Q ${cur.x.toFixed(1)} ${cur.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`
  }
  return d + ' Z'
}

/** Deterministic non-circular organic silhouette points for a shrouded Fog-of-War system */
export function buildFogClusterPoints(sysId: number, cx: number, cy: number): Pt[] {
  const count = 5 + (sysId % 3)
  const pts: Pt[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (sysId * 0.7)
    const r = 34 + ((sysId * 17 + i * 29) % 24)
    pts.push({ x: cx + Math.cos(a) * r * 1.12, y: cy + Math.sin(a) * r * 0.84 })
  }
  return pts
}
