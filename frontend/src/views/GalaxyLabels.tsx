import { memo } from 'react'
import type { Planet, PlayerCommand, VisibleWorldResponse } from '../apis/client'
import { placeLabel, project, type Box, type Camera, type Viewport } from './galaxyViewport'
import { edgeVisibility, type Reveals } from './fogReveal'
import { planetColor, systemColor } from './atlasStyle'
import type { Pt } from './systemBoundary'

export function nodeRadius(planet: Planet, scale: number) {
  const base = planet.isHomeworld ? 12 : planet.state === 'active_civ' ? 9 : 7
  return base * Math.min(1.55, Math.max(.5, Math.sqrt(scale / 2)))
}

type Label = Box & { key: string; text: string; color: string; accent?: string; font: number; planet?: Planet; opacity?: number }
type Props = {
  reveals: Reveals
  world: VisibleWorldResponse
  selected: Planet | null
  hoveredId: number | null
  commands: Record<number, PlayerCommand>
  camera: Camera
  size: Viewport
  onInspect?: (id:number)=>void
  onSelect: (id: number) => void
  onEnterSystem: (id: number) => void
}

function around(p: Pt, w: number, r: number) {
  const dx = w / 2 + r
  const dy = 13 + r
  return [[0,dy],[0,-dy],[dx,0],[-dx,0],[dx,dy],[-dx,dy],[dx,-dy],[-dx,-dy]]
    .map(([x,y]) => ({ x: p.x + x, y: p.y + y }))
}

function textWidth(value: string, font: number) {
  return Math.ceil([...value].reduce((n, ch) => n + (ch.charCodeAt(0) > 127 ? 1 : .63), 0) * font) + 18
}

// Placed in CSS pixels, independent of the SVG world transform and browser DPR.
export const GalaxyLabels = memo(function GalaxyLabels({ reveals, world, selected, hoveredId, commands, camera, size, onSelect, onInspect, onEnterSystem }: Props) {
  const civs = new Map(world.visibleCivilizations.map(c => [c.id,c]))
  const systems = new Map(world.visiblePlanets.map(p => [p.id,p.systemId]))
  const points = new Map(world.visiblePlanets.map(p => [p.id, project(p, camera, size)]))
  const focus = selected && points.get(selected.id)
  const links = world.visibleEdges.filter(e =>
    (e.fromPlanetId === selected?.id || e.toPlanetId === selected?.id) &&
    points.has(e.fromPlanetId) && points.has(e.toPlanetId))
  const neighbors = new Set(links.flatMap(e => [e.fromPlanetId, e.toPlanetId]))
  const labels: Label[] = []
  // Reserve only the two floating control groups; the space between them remains usable.
  const leftWidth = size.width<500?130:262
  const rightWidth = size.width>=694 && (world.visibleTasks.length || world.visibleWars.length) ? 426:206
  const taken: Box[] = [
    {x:leftWidth/2,y:size.height-24,w:leftWidth,h:48},
    {x:size.width-rightWidth/2,y:size.height-24,w:rightWidth,h:48},
  ]
  const priority = (p: Planet) => p.id === hoveredId ? 0 : p.id === selected?.id ? 1 :
    neighbors.has(p.id) ? 2 : p.systemId === selected?.systemId ? 3 : 4
  const visible = world.visiblePlanets.filter(p => {
    const { x, y } = points.get(p.id)!
    if (x < -10 || x > size.width + 10 || y < -10 || y > size.height + 10) return false
    const r = nodeRadius(p, camera.scale) + (selected?.id === p.id ? 10 : 3)
    taken.push({x, y, w: r * 2, h: r * 2})
    return true
  }).sort((a,b) => priority(a) - priority(b))

  for (const p of visible) {
    const strong = priority(p) <= 1
    if (!strong && camera.scale < (neighbors.has(p.id) ? .8 : 1.2)) continue
    const point = points.get(p.id)!
    const font = strong ? 15 : camera.scale >= 2.7 ? 14 : 13
    const suffix = p.ownerCivId !== world.playerCivId ? '' : p.isAutoManaged ? ' [托]' : commands[p.id] ? ' [令]' : ''
    const text = p.name + suffix
    const w = textWidth(text, font) + 8
    const r = nodeRadius(p, camera.scale) + (strong ? 16 : 9)
    const candidates = around(point, w, r)
    if (strong) candidates.push(...around(point, w, r + 27))
    const box = placeLabel(size, taken, w, 26, candidates)
    if (box) labels.push({ ...box, key: 'p'+p.id, text, font, planet:p, opacity:reveals.get(p.systemId)?.labels,
      color: strong ? '#fff1d9' : '#ebe7df', accent:planetColor(p,civs) })
  }

  if (focus) for (const edge of links) {
    const { fromPlanetId: a, toPlanetId: b } = edge
    const nb = points.get(a === selected?.id ? b : a)!
    const dx = nb.x - focus.x, dy = nb.y - focus.y
    const length = Math.hypot(dx, dy)
    const matches = (x:number, y:number) => (x === a && y === b) || (x === b && y === a)
    const task = world.visibleTasks.find(t => matches(t.fromPlanetId, t.toPlanetId))
    const war = world.visibleWars.some(w => matches(w.attackerPlanetId, w.defenderPlanetId))
    if (length < (war || task ? 65 : 92)) continue
    const text = war ? '交战中' : task ? (task.kind === 'colonize' ? '殖民 ' : '运送 ') + task.remainingTicks + 'T'
      : '权 ' + Math.round(edge.weight)
    const candidates = [.5, .63, .37, .74].map(t => ({x:focus.x + t*dx, y:focus.y + t*dy}))
    const box = placeLabel(size, taken, textWidth(text, 12), 22, candidates)
    if (box) labels.push({ ...box, key:'e'+edge.id, text, font:12,
      opacity:edgeVisibility(reveals, systems.get(a)!, systems.get(b)!, 'labels'),
      color:war ? '#ff8585' : task ? (task.kind === 'colonize' ? '#93d391' : '#f9c36c') : '#b0bfcd' })
  }

  for (const sys of world.visibleSystems) {
    const local = sys.planetIds.flatMap(id => points.has(id) ? [points.get(id)!] : [])
    if (!local.length) continue
    const {x} = project(sys, camera, size)
    const text = sys.name + (sys.isContested ? ' · 争夺中' : '')
    const y = Math.min(...local.map(p => p.y)) - 36 * camera.scale - 21
    const bottom = Math.max(...local.map(p => p.y)) + 36 * camera.scale + 21
    const box = placeLabel(size, taken, textWidth(text, 14) + 12, 24, [{x,y}, {x,y:bottom}])
    if (box) labels.push({...box, key:'s'+sys.id, text, font:14, opacity:reveals.get(sys.id)?.labels,
      color:sys.id === selected?.systemId ? '#ffad78' : '#a6dafa', accent:systemColor(sys,civs)})
  }

  return <svg className="pointer-events-none absolute inset-0 size-full" aria-label="星图标注">
    {labels.map(({ x, y, w, h, key, text, color, font, accent, planet, opacity = 1 }) => {
      const strong = font === 15
      const system = key.startsWith('s')
      const left = -w/2, top = -h/2
      return (
      <g key={key} opacity={opacity} data-label={key} transform={`translate(${Math.round(x)} ${Math.round(y)})`}
        className={(planet || (system && onInspect)) && opacity >= .35 ? 'pointer-events-auto cursor-pointer' : ''}
        onClick={planet ? () => onSelect(planet.id) : system && onInspect ? ()=>onInspect(Number(key.slice(1))) : undefined}
        onDoubleClick={planet && (() => onEnterSystem(planet.id))}
        data-star-node={planet?.id ?? (system && onInspect ? key : undefined)}>
        {planet ? <>
          <path d={`M${left+5} ${top}H${w/2}V${h/2-5}l-5 5H${left}V${top+5}Z`}
            fill={strong?'#291d18':'#0d1520'} fillOpacity=".96"
            stroke={strong?'#fc985d':'#52667e'} strokeOpacity={strong?1:.75}/>
          <path d={`M${left+6} -6v12`} stroke={accent} strokeWidth="3"/>
        </> : system ? <>
          <rect x={left} y={top} width={w} height={h} rx="3" fill="#09121eef" stroke={accent} strokeOpacity=".7"/>
          <path d={`M${left+10} -4l4 4-4 4-4-4Z`} fill={accent}/>
        </> : <rect x={left} y={top} width={w} height={h} rx={h/2} fill="#080e17" stroke={color} strokeOpacity=".35"/>}
        <text x={planet?3:system?6:0} textAnchor="middle" dominantBaseline="central" fill={color}
          fontSize={font} fontWeight={strong || system ? 650 : 500}>{text}</text>
      </g>
    )})}
  </svg>
})
