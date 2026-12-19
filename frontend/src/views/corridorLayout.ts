import { center, type Corridor, type Node } from './corridorGraph.ts'
import { overlaps, type Box, type Viewport } from './galaxyViewport.ts'
import type { Pt } from './systemBoundary'

type Plate = Box & { scale: number; anchor: Pt; displaced: boolean }

// The projection of the common SVG plane preserves separation. Reserve a margin
// for the maximum camera tilt instead of rearranging cards on every mouse move.
function visibleArea(size: Viewport, zoom: number) {
  // Above 100% the entire plane is pannable. Keep outer cards by their
  // routes instead of forcing them back into the central camera window.
  const px = Math.min(size.width / 1000, size.height / 680) * Math.min(zoom, 1)
  const upper = (size.height / 2 - 12) / px
  const lower = (size.height / 2 - 14) / px
  return {
    halfWidth: (size.width / 2 - 12) / px,
    upper, lower, px,
  }
}

function fits(box: Box, area: ReturnType<typeof visibleArea>) {
  const x = Math.abs(box.x - center.x) + box.w / 2
  const top = box.y - center.y - box.h / 2
  const bottom = top + box.h
  // Perspective distance 1200, maximum X and Y tilts 22.5 and 2.5 degrees.
  const depth = 1 - area.px * (.383 * Math.max(0, bottom) + .044 * x) / 1200
  return x <= area.halfWidth * depth && -top + .018 * x <= area.upper * depth &&
    bottom + .018 * x <= area.lower * depth
}

// Slab intersection for a finite line segment and a padded rectangle.
function crosses(a: Pt, b: Pt, box: Box, pad: number) {
  let start = 0, end = 1
  for (const axis of ['x', 'y'] as const) {
    const distance = b[axis] - a[axis]
    const half = (axis === 'x' ? box.w : box.h) / 2 + pad
    const delta = box[axis] - a[axis]
    if (Math.abs(distance) < 1e-6) {
      if (Math.abs(delta) > half) return false
      continue
    }
    const lo = (delta - half) / distance, hi = (delta + half) / distance
    start = Math.max(start, Math.min(lo, hi))
    end = Math.min(end, Math.max(lo, hi))
    if (start > end) return false
  }
  return true
}

function reservePlanets(nodes: Node[]) {
  const reserved: Box[] = [
    { ...center, w: 96, h: 96 },
    { x: center.x, y: center.y + 60, w: 130, h: 30 },
  ]
  for (const {x, y, nb} of nodes) {
    const r = nb.state === 'active_civ' ? 18 : 14
    reserved.push({x, y, w: (r+6)*2, h: (r+6)*2})
  }
  const captions = new Map<number, Box>()
  for (const {x, y, nb} of nodes) {
    const r = nb.state === 'active_civ' ? 18 : 14
    const w = Math.max(88, nb.name.length*12+4)
    const below = {x, y:y+r+25, w, h:30}
    const side = x < center.x ? -1 : 1
    const options = [
      ...(y > center.y + 205 ? [{...below, y:y-r-25}, below] : [below, {...below, y:y-r-25}]),
      ...[side, -side].map(dir => ({...below, x:x+dir*(r+16+w/2), y})),
      ...[side, -side].map(dir => ({...below, x:x+dir*(w/2+4)})),
      {...below, y:y+r+59},
    ]
    const label = options.find(box => !reserved.some(other => overlaps(box, other))) ?? below
    captions.set(nb.id, label)
    reserved.push(label)
  }
  return {reserved, captions}
}

export function layoutCorridors(links: Corridor[], nodes: Node[], size: Viewport, zoom: number) {
  const area = visibleArea(size, zoom)
  const {reserved, captions} = reservePlanets(nodes)
  const cards = new Map<number, Plate>()
  const priority = (link: Corridor) => link.activities.some(a => a.kind === 'war') ? 2 : link.activities.length ? 1 : 0
  const order = [...links].sort((a,b) => priority(b) - priority(a))
  for (const link of order) {
    const {start} = link
    const dx = link.x - start.x, dy = link.y - start.y
    const mid = {x:start.x+dx/2, y:start.y+dy/2}
    // At high zoom keep enough room to show the plate and its two endpoints.
    const base = Math.min(1, 1.38 / (area.px * Math.max(zoom, 1)))
    let best: Plate | undefined
    for (const scale of [base, base * .85, base * .72]) {
      let score = Infinity
      for (let radius = 0; radius <= 320 && radius < score; radius += 10) {
        const steps = radius ? Math.ceil(2 * Math.PI * radius / 12) : 1
        for (let i = 0; i < steps; i++) {
          const angle = i * 2 * Math.PI / steps
          const x = mid.x + radius * Math.cos(angle), y = mid.y + radius * Math.sin(angle)
          const box = {x, y, w:132*scale, h:40*scale}
          if (!fits(box, area) || reserved.some(other => overlaps(box, other))) continue
          const t = Math.max(.32, Math.min(.8, ((x-start.x)*dx + (y-start.y)*dy) / Math.max(1, dx*dx+dy*dy)))
          const anchor = {x:start.x+t*dx, y:start.y+t*dy}
          const displaced = !crosses(start, link, box, -8*scale)
          let cost = radius + (displaced ? 12 : 0)
          for (const card of cards.values()) {
            if (card.displaced && crosses(card.anchor, card, box, 2)) cost += 125
          }
          for (const other of links) {
            if (link !== other && crosses(other.start, other, box, 10)) cost += 95
          }
          if (displaced) {
            cost += .35 * Math.hypot(x-anchor.x, y-anchor.y)
            if (reserved.some(other => crosses(anchor, box, other, 1))) cost += 80
          }
          if (cost >= score) continue
          score = cost
          best = {...box, scale, anchor, displaced}
        }
      }
      if (best) break
    }
    if (best) {
      cards.set(link.id, best)
      reserved.push(best)
    }
  }
  return {cards, captions}
}
