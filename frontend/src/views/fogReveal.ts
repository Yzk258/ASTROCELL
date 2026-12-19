import type { StarSystem, VisibleWorldResponse } from '../apis/client'
import type { Pt } from './systemBoundary'

export const revealDuration = 2500
export type Reveal = {
  lane: number
  clearing: number
  stars: number
  labels: number
}
export type Reveals = ReadonlyMap<number, Reveal>

// Only differences between successive turns in the same save are discoveries.
// While in a close-up view, keep the union of discoveries that are still visible.
export function queueDiscoveries(pending: number[], prev: VisibleWorldResponse, next: VisibleWorldResponse) {
  if (next.saveId !== prev.saveId || next.tick <= prev.tick || next.ending) return []
  const seen = new Set(prev.visibleSystems.map(s => s.id))
  const waiting = new Set(pending)
  return next.visibleSystems.filter(s => waiting.has(s.id) || !seen.has(s.id)).map(s => s.id)
}

export function scheduleReveals(current: Map<number, number>, ids: number[], systems: StarSystem[], now: number) {
  const visible = new Set(systems.map(s => s.id))
  const starts = new Map([...current].filter(([id,start]) => visible.has(id) && now < start + revealDuration))
  const batch = new Set(ids)
  const origins = systems.filter(s => !batch.has(s.id) && !starts.has(s.id))
  const distance = (s: StarSystem) => origins.length ?
    Math.min(...origins.map(o => Math.hypot(o.x-s.x, o.y-s.y))) : 0
  const ordered = systems.filter(s => batch.has(s.id)).sort((a,b) => distance(a)-distance(b))
  const gap = Math.min(210, 800 / Math.max(1, ordered.length-1))
  ordered.forEach((s,i) => starts.set(s.id, now + i*gap))
  return starts
}

function smooth(t: number, a: number, b: number) {
  const x = Math.max(0,Math.min(1,(t-a)/(b-a)))
  return x*x*(3-2*x)
}

export function revealAt(elapsed: number): Reveal {
  return {
    lane: smooth(elapsed, 0, 1090),
    clearing: smooth(elapsed, 620, 2140),
    stars: smooth(elapsed, 1090, 2180),
    labels: smooth(elapsed, 1880, revealDuration),
  }
}

export function edgeVisibility(reveals: Reveals, a: number, b: number, phase: 'stars' | 'labels' = 'stars') {
  return Math.min(reveals.get(a)?.[phase] ?? 1, reveals.get(b)?.[phase] ?? 1)
}

type Endpoint = Pt & {systemId: number}

// Sweep from the already charted end, even if the edge is stored in reverse.
export function sweep(a: Endpoint, b: Endpoint, reveals: Reveals) {
  const pa = reveals.get(a.systemId)?.lane ?? 1
  const pb = reveals.get(b.systemId)?.lane ?? 1
  const [from,to] = pa >= pb ? [a,b] : [b,a]
  const t = Math.min(pa,pb)
  return {x1:from.x, y1:from.y, x2:from.x+(to.x-from.x)*t, y2:from.y+(to.y-from.y)*t, t}
}

// The fog needs continuous gaps between explored systems even without hyperlanes.
export function spanningBridges(systems: StarSystem[]) {
  const edges: {a:Endpoint; b:Endpoint; key:string}[] = []
  if (!systems.length) return edges
  const points = systems.map(s => ({x:s.x, y:s.y, systemId:s.id}))
  const connected = [points[0]]
  const rest = new Set(points.slice(1))
  while (rest.size) {
    let best = Infinity, a = points[0], b = points[0]
    for (const from of connected) {
      for (const to of rest) {
        const d = Math.hypot(from.x-to.x, from.y-to.y)
        if (d < best) { best=d; a=from; b=to }
      }
    }
    edges.push({a,b,key:[a.systemId,b.systemId].sort((x,y)=>x-y).join('-')})
    connected.push(b)
    rest.delete(b)
  }
  return edges
}
