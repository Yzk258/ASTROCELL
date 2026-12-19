import type { Planet, TurnEvent, VisibleWorldResponse } from '../apis/client'
import { visibleEvents } from './turnStatus.ts'

export type TurnResult = {world:VisibleWorldResponse; turnEvents:TurnEvent[]}
export type TurnPlaybackControls = {skip:()=>void; setPlaybackRate:(rate:number)=>void}

export const effects = {
  develop: ['静养民生','#67d4fc'], military: ['整军备战','#ffac67'], eco: ['生态修复','#77d899'],
  colonize: ['拓荒殖民','#9cde85'], transfer: ['物资运送','#ffc260'], diplomacy: ['文明外交','#84baff'],
  contact: ['首次接触','#96dfff'], war: ['战事','#ff7561'], crisis: ['母星危机','#ff755c'],
  ruins: ['文明崩溃','#f58266'], scan: ['观测','#91accb'], discovery: ['进入视野','#8adfe9'],
} as const
type Effect = keyof typeof effects
type Cue = {kind:Effect; summary:string; from?:Planet; to?:Planet}
export type Shot = Cue & {
  planet:Planet
  position:number
  duration:number
  travel:number
}

function visitOrder(planets:Planet[], selected:number) {
  const remaining = new Map<number,Set<Planet>>()
  for (const p of planets) {
    if(!remaining.has(p.systemId)) remaining.set(p.systemId,new Set())
    remaining.get(p.systemId)!.add(p)
  }
  const order:Planet[] = []
  let pivot = planets.find(p=>p.id===selected) ?? planets[0]
  while(remaining.size) {
    // Finish one system before moving to the nearest visible star in another.
    const group = remaining.get(pivot.systemId)
    let best = Infinity
    let next = pivot
    for(const candidates of group ? [group] : remaining.values()) {
      for(const p of candidates) {
        const d = (pivot.x-p.x)**2+(pivot.y-p.y)**2
        if(d<best || (d===best && p.id<next.id)) {best=d;next=p}
      }
    }
    order.push(next)
    const rest = remaining.get(next.systemId)!
    rest.delete(next)
    if(!rest.size) remaining.delete(next.systemId)
    pivot=next
  }
  return order
}

// Only the filtered settlement describes executed actions. A submitted order may have failed.
export function planTurn(before:VisibleWorldResponse,result:TurnResult,selected:number):Shot[] {
  const {world,turnEvents} = result
  const stars = new Map(world.visiblePlanets.map(p=>[p.id,p]))
  const previous = new Set(before.visiblePlanets.map(p=>p.id))
  const active = new Map<number,Cue[]>()
  const incoming = new Map<number,Cue>()
  const routes = new Set<string>()
  function add(cue:Cue) {
    const origin = cue.from ?? cue.to
    if(!origin) return
    if(!active.has(origin.id)) active.set(origin.id,[])
    active.get(origin.id)!.push(cue)
    if(cue.from && cue.to) {
      incoming.set(cue.to.id,cue)
      routes.add([cue.kind,cue.from.id,cue.to.id].join('/'))
    }
  }
  for(const e of visibleEvents(world,turnEvents)) {
    if(e.kind==='ending' || e.kind==='system') continue
    add({kind:Object.hasOwn(effects,e.kind)?e.kind as Effect:'scan',summary:e.summary,
      from:e.sourcePlanetId==null?undefined:stars.get(e.sourcePlanetId),
      to:e.targetPlanetId==null?undefined:stars.get(e.targetPlanetId)})
  }
  function ongoing(kind:Effect,a:number,b:number,note:string) {
    const from=stars.get(a),to=stars.get(b)
    if(!from || !to || routes.has([kind,a,b].join('/'))) return
    add({kind,from,to,summary:from.name+' → '+to.name+' · '+note})
  }
  for(const w of world.visibleWars) ongoing('war',w.attackerPlanetId,w.defenderPlanetId,'交战中')
  for(const t of world.visibleTasks) ongoing(t.kind==='colonize'?'colonize':'transfer',t.fromPlanetId,t.toPlanetId,
    '航行中，剩余 '+t.remainingTicks+' 回合')

  const order=visitOrder(world.visiblePlanets,selected)
  const pace=Math.min(1,Math.max(.28,Math.sqrt(8/order.length)))
  const shots:Shot[]=[]
  order.forEach((planet,i)=>{
    const cues=active.get(planet.id)
    const received=incoming.get(planet.id)
    const idle:Cue = {kind:previous.has(planet.id)?'scan':'discovery',summary:''}
    const crossing=i>0 && order[i-1].systemId!==planet.systemId
    const travel=Math.round((crossing?410:250)*pace)
    const local=cues ?? [received ?? idle]
    local.forEach((cue,j)=>{
      const move=j===0?travel:0
      const hold=cues ? (planet.ownerCivId===world.playerCivId || cue.to?.ownerCivId===world.playerCivId ? 1550 : 1150)
        : received ? 750 : Math.round(290*pace)
      shots.push({...cue,planet,position:i+1,travel:move,duration:move+hold})
    })
  })
  return shots
}

// Playback time is independent of the simulation tick and display refresh rate.
export class TurnClock implements TurnPlaybackControls {
  index=0
  elapsed=0
  private rate=1
  readonly shots:Shot[]
  constructor(shots:Shot[]) {this.shots=shots}
  get current():Shot|undefined { return this.shots[this.index] }
  skip() {this.index=this.shots.length}
  setPlaybackRate(rate:number) {
    if(Number.isFinite(rate) && rate>0) this.rate=rate
  }
  advance(ms:number) {
    this.elapsed+=ms*this.rate
    while(this.current && this.elapsed>=this.current.duration) {
      this.elapsed-=this.current.duration
      this.index++
    }
  }
}
