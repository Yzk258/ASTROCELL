import type { Planet, PlayerCommand, VisibleWorldResponse } from '../apis/client'
import type { Pt } from './systemBoundary'

export const center = { x: 500, y: 340 }
export const outer = { rx: 408, ry: 257 }
export const statusNames = {
  alliance: '建交', transfer: '运送', colonize: '殖民', war: '交战', culture: '文化',
}
export const statusColors = {
  alliance: '#67c2eb', transfer: '#efbb61', colonize: '#8bc783', war: '#f27777', culture: '#c9a3ee',
}
export type Status = keyof typeof statusNames
export type Ring = 'inner' | 'outer'
export type RingFilter = Ring | 'all'
export type StatusFilter = Status | 'all'
export type Node = Pt & { nb: Planet; outer: boolean; systemName: string }
type Activity = { kind: Status; label: string; from?: number; detail?: string; moving?: boolean }
type Route = { id: number; a: Planet; b: Planet; weight?: number; activities: Activity[] }
export type Corridor = Pt & Route & { start: Pt; ring: Ring }

export function matches(link: Corridor, ring: RingFilter, status: StatusFilter) {
  return (ring === 'all' || link.ring === ring) &&
    (status === 'all' || link.activities.some(item => item.kind === status))
}

const queued: Partial<Record<PlayerCommand['action'],Status>> = {
  propose_alliance:'alliance', transfer_internal:'transfer', transfer_external:'transfer',
  colonize:'colonize', declare_war:'war', cultural_outreach:'culture',
}

export function getCorridors(world: VisibleWorldResponse, selectedId: number, commands: Record<number, PlayerCommand> = {}) {
  const planets = new Map(world.visiblePlanets.map(p => [p.id, p]))
  const focus = planets.get(selectedId) ?? world.visiblePlanets[0]
  const nodes = new Map<number, Node>()
  const links: Corridor[] = []
  if (!focus) return {links, nodes}
  const local = (p: Planet) => p.systemId === focus.systemId
  const routes = new Map<string, Route>()
  const key = (a: number, b: number) => a < b ? a + ':' + b : b + ':' + a

  // The inner network is still centered on the selected planet. Outer routes
  // start at their actual local endpoint, including non-neighbor gateways.
  function route(from: number, to: number, edge?: {id:number;weight:number}) {
    const id = key(from,to)
    const known = routes.get(id)
    if (known) return known
    const p = planets.get(from), q = planets.get(to)
    if (!p || !q || from === to || (!local(p) && !local(q))) return
    if (edge && local(p) && local(q) && p !== focus && q !== focus) return
    const [a,b] = !local(p) || q === focus ? [q,p] : [p,q]
    const entry: Route = {id:edge?.id ?? -1-routes.size, a, b, weight:edge?.weight, activities:[]}
    routes.set(id, entry)
    return entry
  }
  for (const edge of world.visibleEdges) route(edge.fromPlanetId,edge.toPlanetId,edge)
  function add(from: number, to: number, item: Activity) {
    const entry = route(from,to)
    if (!entry) return
    if (entry.weight === undefined) {
      const physical = world.visibleEdges.find(e => key(e.fromPlanetId,e.toPlanetId) === key(from,to))
      if (physical) { entry.id = physical.id; entry.weight = physical.weight }
    }
    entry.activities.push({...item, from})
  }
  for (const w of world.visibleWars) {
    const label = w.wasAlliedBefore ? '背刺交战' : '交战中'
    add(w.attackerPlanetId,w.defenderPlanetId,{kind:'war',label,detail:label+' · 始于 T'+w.startedTick,moving:true})
  }
  for (const t of world.visibleTasks) {
    const colony = t.kind === 'colonize'
    add(t.fromPlanetId,t.toPlanetId,{
      kind:colony?'colonize':'transfer', moving:true,
      label:(colony?'殖民':'运送')+' '+t.remainingTicks+'T',
      detail:(colony?'拓荒':t.kind==='transfer_internal'?'文明内运送':'文明间运送')+
        ' · 矿 '+Math.round(t.mineralPayload)+' · 战 '+Math.round(t.militaryPayload)+' · 剩余 '+t.remainingTicks+' 回合',
    })
  }
  for (const req of [...world.incomingRequests, ...world.outgoingRequests ?? []]) {
    const alliance = req.kind === 'alliance'
    add(req.fromPlanetId, req.toPlanetId, {
      kind:alliance?'alliance':'transfer',
      label:(alliance?'建交':'互助')+(req.fromCivId === world.playerCivId?'待对方':'待我方'),
      detail:(alliance?'建交请求':'运送请求')+(req.fromCivId === world.playerCivId?' · 等待对方答复':' · 等待我方答复'),
    })
  }
  for (const command of Object.values(commands)) {
    const kind = queued[command.action]
    if (kind && command.targetPlanetId != null) {
      add(command.planetId, command.targetPlanetId, {kind, label:statusNames[kind]+'拟定', detail:'本回合指令 · 尚未结算'})
    }
  }

  const original = world.visibleEdges.filter(e =>
    (e.fromPlanetId === focus.id || e.toPlanetId === focus.id) &&
    planets.has(e.fromPlanetId) && planets.has(e.toPlanetId))
  function place(nb: Planet) {
    if (nb === focus) return center
    const known = nodes.get(nb.id)
    if (known) return known
    const outside = !local(nb)
    let angle = Math.atan2(nb.y-focus.y, nb.x-focus.x)
    const index = original.findIndex(e => e.fromPlanetId === nb.id || e.toPlanetId === nb.id)
    const radius = index < 0 ? 233 : 195 + (index%2)*38
    if (outside) {
      // Separate near-collinear outer endpoints without altering any inner bearings.
      for (let i=0; i<72; i++) {
        const candidate = angle + Math.ceil(i/2)*(i%2 ? 1 : -1)*Math.PI/36
        const x = center.x + outer.rx*Math.cos(candidate), y = center.y + outer.ry*Math.sin(candidate)
        if ([...nodes.values()].every(p => !p.outer || Math.hypot(x-p.x,y-p.y) > 86)) {
          angle = candidate
          break
        }
      }
    }
    const node: Node = {
      nb, outer:outside,
      systemName:world.visibleSystems.find(s => s.id === nb.systemId)?.name ?? '',
      x:center.x+Math.cos(angle)*(outside?outer.rx:radius),
      y:center.y+Math.sin(angle)*(outside?outer.ry:radius*.86),
    }
    nodes.set(nb.id,node)
    return node
  }

  for (const entry of routes.values()) {
    const {a,b,activities} = entry
    if (a.ownerCivId !== null && b.ownerCivId !== null && a.ownerCivId !== b.ownerCivId) {
      const relation = world.relations.find(r => key(r.civA,r.civB) === key(a.ownerCivId!,b.ownerCivId!))
      if (relation?.relation === 'allied') activities.push({kind:'alliance',label:'已建交'})
      if (relation?.relation === 'war' && !activities.some(s => s.kind === 'war')) activities.push({kind:'war',label:'文明交战'})
      if (relation?.relation === 'subjugated') activities.push({kind:'culture',label:'已臣服'})
    }
    const start = place(a), end = place(b)
    links.push({...entry,start,x:end.x,y:end.y,ring:local(b)?'inner':'outer'})
  }
  return {nodes, links}
}
