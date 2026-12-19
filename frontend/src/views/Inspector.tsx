import type { ReactNode, RefObject } from 'react'
import type { Civilization, Planet, StarSystem, TurnEvent, VisibleWorldResponse } from '../apis/client'
import { deriveMorphology } from '../planet3d/morphogenesis'
import { planetColor, systemColor, RELATION_LABELS, STATE_LABELS, STAT_ROWS } from './atlasStyle'
import { colors, tickName } from './chronicle'
import { morphologyName } from './systemName'
import { Icon } from './Hud'

function Facts({rows}:{rows:[string,string|number][]}) {
  return <dl className="space-y-2">{rows.map(([label,value])=>
    <div key={label} className="flex justify-between gap-3"><dt className="shrink-0 text-[#98a6b9]">{label}</dt>
      <dd className="text-right">{value}</dd></div>)}</dl>
}

export function Terrain({planet,civ}:{planet:Planet;civ?:Civilization}) {
  const m = deriveMorphology(planet,civ)
  return <details className="hud-fold">
    <summary>地貌详情<span>{m.archetypeLabel.split(' ')[0]}</span></summary>
    <div><Facts rows={[
      ['顶点起伏','±'+(m.displacementAmp*100).toFixed(1)+'% R'],
      ['海平面',m.seaLevel>0?Math.round(m.seaLevel*100)+'%':'无海洋'],
      ['陨坑',m.craterCount],['地表建筑',m.archStyleLabel+' × '+m.surfaceStructureCount],
      ['行星环 / 卫星',(m.hasPlanetaryRing?'有环':'无环')+' / '+m.moonCount+' 颗'],
      ['轨道设施',m.orbitalTierLabel],
    ]}/></div>
  </details>
}

const fmt = (v:number)=> Math.round(v*10)/10
const tendency = {player:'玩家文明',expansionist:'扩张型',diplomatic:'外交型',isolationist:'孤立型'}

function Metrics({planet}:{planet:Planet}) {
  return <div className="space-y-3 p-4">
    {STAT_ROWS.map(([key,label,tint])=><div key={key} className="grid grid-cols-[32px_1fr_30px] items-center gap-3" title={label+' '+fmt(planet[key])}>
      <span className="text-[#b1bac7]">{label.split(' ')[0]}</span>
      <div className="h-1.5 bg-[#262d38]"><div className="h-full" style={{background:tint,width:Math.min(100,Math.max(0,planet[key]))+'%'}}/></div>
      <span className="text-right font-mono">{Math.round(planet[key])}</span>
    </div>)}
  </div>
}

function CivilizationInfo({civ,members}:{civ:Civilization;members:Planet[]}) {
  return <Facts rows={[['类型',tendency[civ.tendency]],['观测到的领星',members.length],['总能量',fmt(civ.totalEnergy)],
    ['科技等级','T'+civ.techTier],['观测半径',fmt(civ.visionRadius)],['影响半径',fmt(civ.influenceRadius)],
    ['文化',fmt(civ.culturePower)],['可见领星战力',fmt(members.reduce((s,p)=>s+p.militaryPower,0))]]}/>
}

function SystemInfo({system,members,civs}:{system:StarSystem;members:Planet[];civs:Map<number,Civilization>}) {
  const dominant = system.dominantCivId==null ? undefined : civs.get(system.dominantCivId)
  return <Facts rows={[['主导文明',system.isContested?'争夺中':dominant?.name??'无'],['危险度',fmt(system.systemHazard)],
    ['星球数',members.length],['矿产总量',fmt(members.reduce((s,p)=>s+p.mineral,0))],
    ['平均环境',fmt(members.reduce((s,p)=>s+p.environment,0)/Math.max(1,members.length))]]}/>
}

type Props = {
  world:VisibleWorldResponse
  planet:Planet|null
  scope:'planet'|'system'|'empire'
  three:boolean
  select:(p:Planet)=>void
  inspect:(scope:Props['scope'])=>void
  close:()=>void
  children:ReactNode
  requests:ReactNode
  events:TurnEvent[]
  eventRef:RefObject<HTMLDetailsElement|null>
  onHistory?:()=>void
}
export function Inspector({world,planet,scope,three,select,inspect,close,children,requests,events,eventRef,onHistory}:Props) {
  const civs = new Map(world.visibleCivilizations.map(c=>[c.id,c]))
  const empire = scope==='empire'
  const system = world.visibleSystems.find(s=>s.id===planet?.systemId)
  const p = scope==='planet'?planet:null
  const owner = empire ? world.playerCivId : p?.ownerCivId
  const civ = owner==null?undefined:civs.get(owner)
  const relations = world.relations.filter(r=>r.relation!=='uncontacted')
  const relation = civ && civ.id!==world.playerCivId ? world.relations.find(r=>r.civA===civ.id||r.civB===civ.id) : null
  const local = world.visiblePlanets.filter(v=>v.systemId===system?.id)
  const owned = civ ? world.visiblePlanets.filter(v=>v.ownerCivId===civ.id) : []
  const heading = p?.name ?? (empire ? civ?.name : system?.name)
  const members = empire?owned:local
  const color = p ? planetColor(p,civs) : empire ? civ?.color : system && systemColor(system,civs)
  const list = <div className="flex flex-wrap gap-1.5">
    {members.map(v=><button key={v.id} className="inline-flex items-center gap-1.5 border border-rule-strong bg-panel px-2 py-1.5 hover:border-amber"
      onClick={()=>select(v)}><span className="size-2 rounded-full" style={{background:planetColor(v,civs)}}/>{v.name}</button>)}
  </div>
  return <aside aria-label="资料面板" className="z-20 flex w-[clamp(276px,24vw,340px)] shrink-0 flex-col border-l border-rule-strong bg-panel text-xs max-md:absolute max-md:inset-y-0 max-md:right-0">
    <div className="border-b border-rule-strong bg-panel-alt px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold">
          <span className="size-2.5 shrink-0 rounded-full border border-white/25" style={{background:color}}/>{heading}
        </h2>
        <button aria-label="收起资料面板" title="收起资料面板 · Tab" className="hud-button -mr-2" onClick={close}><Icon name="panel"/></button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[#a7b1bf]">
        {!empire && system && (p ? <button className="text-[#94c7e8] hover:underline" onClick={()=>inspect('system')}>{system.name} ↗</button> : null)}
        {!empire && system && <span>{morphologyName[system.morphology]}</span>}
        {p && <span>{p.isHomeworld?'母星 · ':''}{STATE_LABELS[p.state]}</span>}
        {empire && <span>{civ?.isAlive?'己方文明':'文明消亡'} · {owned.length} 颗领星</span>}
      </div>
      {p && <div className="mt-2.5 flex items-center justify-between gap-1">
        <span className="flex items-center gap-1.5"><span className="h-3 w-1" style={{background:civ?.color??'#768396'}}/>{civ?.name??'无主'}</span>
        {relation && <span>{RELATION_LABELS[relation.relation]} · 好感 {Math.round(relation.favorability)}</span>}
        {civ?.id===world.playerCivId && <button className="text-stone hover:text-bone" onClick={()=>inspect('empire')}>文明概览 ↗</button>}
      </div>}
    </div>
    <div className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto">
      {requests}
      {p && <>
        {children}
        {!civ && p.state!=='void' && <p className="bg-ink px-4 py-3 text-[#c4ccda]">
          {p.state==='ruins'?'废墟殖民需 T3，出发星财力 ≥ 30':'殖民需出发星财力 ≥ 20'}<span className="mt-1 block text-stone">从当前未交战的己方星球派出舰队</span>
        </p>}
        <Metrics planet={p}/>
        {three && <Terrain planet={p} civ={civ}/>}
        {system && <details className="hud-fold"><summary>星系详情<span>{local.length} 颗星球</span></summary>
          <div className="space-y-3"><SystemInfo system={system} members={local} civs={civs}/>{list}</div>
        </details>}
        {civ && <details className="hud-fold"><summary>文明详情<span>{tendency[civ.tendency]}</span></summary>
          <div><CivilizationInfo civ={civ} members={owned}/></div>
        </details>}
      </>}
      {!p && <div className="space-y-4 p-4">
        {empire && civ && <CivilizationInfo civ={civ} members={owned}/>}
        {!empire && system && <SystemInfo system={system} members={local} civs={civs}/>}
        {list}
      </div>}
      <details className="hud-fold">
        <summary>外交关系<span>{relations.length}</span></summary>
        <div className="space-y-2">{relations.map(r=>{
          const id=r.civA===world.playerCivId?r.civB:r.civA
          const other=civs.get(id)
          return <div key={id} className="flex justify-between gap-2">
            <span style={{color:other?.color}}>{other?.name??'CIV-'+id}</span>
            <span>{RELATION_LABELS[r.relation]} · 好感 {Math.round(r.favorability)}</span>
          </div>
        })}
        {!relations.length && <p className="text-stone">尚未接触外星文明。科技达到 T2 后可沿跨系航线探测。</p>}</div>
      </details>
      <details ref={eventRef} className="hud-fold">
        <summary>本回合事件<span>{events.length}</span></summary>
        <div className="space-y-2">
          {events.map((ev,i)=><p key={i} className="border-l-2 pl-2 leading-relaxed text-[#cdd3dc]" style={{borderColor:colors[ev.kind]??'#677486'}}>{ev.summary}</p>)}
          {!events.length && <p className="text-stone">暂无可见事件</p>}
          <button disabled={!onHistory} onClick={onHistory} className="text-[#8bc7ed]">查看 {tickName(world.tick)} 星史 →</button>
        </div>
      </details>
    </div>
  </aside>
}
