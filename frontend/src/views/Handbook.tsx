import { Icon } from './Hud'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type FieldGuide, type Planet, type VisibleWorldResponse } from '../apis/client'
import { planetColor, systemColor, STATE_LABELS, RELATION_LABELS, STAT_ROWS } from './atlasStyle'
import { localGuide } from './fieldGuide'
import { tickName } from './chronicle'
import { morphologyName } from './systemName'

type Props = {
  world: VisibleWorldResponse
  userToken: string
  offline?: boolean
  frames?: VisibleWorldResponse[]
  disabled?: boolean
  onOpen?: () => void
  onLocate: (planet: Planet) => void
  onRecall: (tick: number, target?: Planet) => void
}

const kinds = ['civilizations','systems','planets'] as const
type Kind = typeof kinds[number]
const names = {civilizations:'文明', systems:'星系', planets:'星球'}
const tendency = {player:'玩家文明', expansionist:'扩张型', diplomatic:'外交型', isolationist:'孤立型'}
const number = (v: number) => String(Math.round(v*100)/100)
const coordinate = (v: {x:number; y:number}) => number(v.x)+' / '+number(v.y)
const action = 'shrink-0 border border-signal px-3 py-2 text-signal hover:bg-signal hover:text-ink'
const chip = 'inline-flex items-center gap-2 border border-rule-strong bg-panel px-2.5 py-1.5 hover:border-amber'

export function Handbook(props: Props) {
  const {world,userToken,offline,frames} = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [open,setOpen] = useState(false)
  const [result,setResult] = useState<{source:VisibleWorldResponse; guide:FieldGuide; failed?:boolean}>()
  const current = result?.source === world ? result : undefined
  useEffect(() => {
    if (!open) return
    if (!dialog.current?.open) dialog.current?.showModal()
    if (current) return
    if (offline) {
      setResult({source:world,guide:localGuide(world,frames)})
      return
    }
    const controller = new AbortController()
    api.fieldGuide(userToken,world.saveId,world.tick,controller.signal).then(guide => {
      if (!controller.signal.aborted) setResult({source:world,guide})
    }).catch(() => {
      if (!controller.signal.aborted) setResult({source:world,guide:localGuide(world),failed:true})
    })
    return () => controller.abort()
  },[open,current,world,userToken,offline,frames])

  return <>
    <button disabled={props.disabled} onClick={()=>{props.onOpen?.();setOpen(true)}}
      className="hud-button" title="记录手册" aria-label="记录手册">
      <Icon name="book"/>
    </button>
    {open && <dialog ref={dialog} onCancel={()=>setOpen(false)} aria-label="记录手册"
      className="fixed inset-0 m-auto h-[min(86dvh,650px)] w-[min(94vw,920px)] overflow-hidden border border-rule-strong bg-panel font-sans text-xs text-bone shadow-2xl backdrop:bg-black/75">
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-4 border-b border-rule-strong px-5 py-3">
          <span className="shrink-0 border-l-3 border-signal pl-3 text-base font-semibold tracking-widest">记录手册</span>
          <span className="truncate text-stone">{world.saveName}</span>
          <span className="ml-auto shrink-0 font-mono text-amber">{current && tickName(current.guide.startTick)+' — '}{tickName(world.tick)}</span>
          <button className="size-7 text-xl text-stone hover:text-bone" aria-label="关闭记录手册" onClick={()=>setOpen(false)}>×</button>
        </div>
        {current?.failed && <div role="alert" className="bg-amber/10 px-5 py-2 text-amber">
          星史读取失败，暂时只显示本回合可见资料。<button className="underline" onClick={()=>setResult(undefined)}>重试</button>
        </div>}
        {current ? <Entries guide={current.guide} world={world}
          onLocate={p=>{setOpen(false);props.onLocate(p)}} onRecall={(t,p)=>{setOpen(false);props.onRecall(t,p)}}/>
          : <p role="status" className="m-auto text-stone">正在整理观测记录…</p>}
      </div>
    </dialog>}
  </>
}

function Entries({guide,world,onLocate,onRecall}: Pick<Props,'world'|'onLocate'|'onRecall'> & {guide:FieldGuide}) {
  const [kind,setKind] = useState<Kind>('civilizations')
  const [id,setId] = useState<number>(world.playerCivId)
  const [term,setTerm] = useState('')
  const [onlyVisible,setOnlyVisible] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const index = useMemo(()=>{
    const civs = new Map(guide.civilizations.map(r=>[r.data.id,r.data]))
    const systems = new Map(guide.systems.map(r=>[r.data.id,r.data]))
    const planets = new Map(guide.planets.map(r=>[r.data.id,r.data]))
    const owner = (id:number|null)=>id===null ? undefined : civs.get(id)
    return {civs,systems,planets,
      rows:{
        civilizations:guide.civilizations.map(r=>({...r,color:r.data.color,info:tendency[r.data.tendency]+' · T'+r.data.techTier})),
        systems:guide.systems.map(r=>({...r,color:systemColor(r.data,civs),
          info:r.data.isContested?'争夺中':owner(r.data.dominantCivId)?.name ?? '无主导文明'})),
        planets:guide.planets.map(r=>({...r,color:planetColor(r.data,civs),
          info:systems.get(r.data.systemId)?.name+' · '+(owner(r.data.ownerCivId)?.name ?? STATE_LABELS[r.data.state])}))
      }}
  },[guide])
  const {civs,systems,planets,rows} = index
  const entries = rows[kind].filter(r=>(!onlyVisible || r.lastTick===guide.tick) &&
    (r.data.name+' '+r.info+' '+r.color).toLowerCase().includes(term.trim().toLowerCase()))
  const entry = entries.find(r=>r.data.id===id) ?? entries[0]
  const activeId = entry?.data.id
  useEffect(()=>{
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest'})
  },[kind,activeId,term,onlyVisible])
  function select(next:Kind, target=-1) {
    setTerm('')
    if(target>=0) setOnlyVisible(false)
    setKind(next)
    setId(target)
  }

  function detail() {
    if (!entry) return <p className="m-auto text-stone">没有符合条件的记录</p>
    const {data,firstTick,lastTick,color} = entry
    const visible = lastTick===guide.tick
    const civ = 'techTier' in data ? data : undefined
    const sys = 'morphology' in data ? data : undefined
    const planet = 'mineral' in data ? data : undefined
    const ownerId = planet ? planet.ownerCivId : sys?.dominantCivId
    const owner = ownerId == null ? undefined : civs.get(ownerId)
    const parent = planet && systems.get(planet.systemId)
    const members = (civ?.ownedPlanets ?? sys?.planetIds ?? []).flatMap(i=>planets.get(i) ?? [])
    const home = civ && planets.get(civ.homePlanetId)
    const target = planet ?? members.find(p=>p.id===home?.id) ?? members[0]
    const relation = civ && civ.id!==world.playerCivId && guide.relations.find(r=>r.civA===civ.id || r.civB===civ.id)
    const stats = civ ? [
      ['科技等级','T'+civ.techTier],['总能量',number(civ.totalEnergy)],['文化',number(civ.culturePower)],
      ['观测半径',number(civ.visionRadius)],['影响半径',number(civ.influenceRadius)],['观测到的领星',members.length],
    ] : sys ? [
      ['星球',members.length],['有主星球',members.filter(p=>p.ownerCivId!==null).length],['危险度',number(sys.systemHazard)],
      ['平均矿产',number(members.reduce((n,p)=>n+p.mineral,0)/(members.length||1))],
      ['平均环境',number(members.reduce((n,p)=>n+p.environment,0)/(members.length||1))],
      ['文明数量',new Set(members.flatMap(p=>p.ownerCivId??[])).size],
    ] : []
    return <div key={kind+data.id} className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-[11px] text-[#b8b9bd]">
            <span className="size-3 border border-white/25" style={{background:color}}/>
            {civ?'文明色':sys?'边界色':'星球色'} {color.toUpperCase()}
          </div>
          <h2 className="text-xl font-semibold">{data.name}</h2>
        </div>
        {!visible ? <button className={action} onClick={()=>onRecall(lastTick,target)}>回看 {tickName(lastTick)} →</button> :
          target && <button className={action} onClick={()=>onLocate(target)}>星图定位 ↗</button>}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-b border-rule pb-4 font-mono text-[#acaead]">
        <span className={visible?'text-[#8dc98a]':'text-amber'}>{visible?'当前可见':'已失去视野 · 保留末次数据'}</span>
        <span>首次记录 {tickName(firstTick)}</span><span>最后观测 {tickName(lastTick)}</span>
      </div>
      <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[#c3c7cc]">
        {civ && <>
          <span>{tendency[civ.tendency]} · {civ.isAlive?'存续':'消亡'}</span>
          {civ.growthRate!=null && <span>增长系数 {number(civ.growthRate)}</span>}
          {relation && <span>{RELATION_LABELS[relation.relation]} · 好感 {number(relation.favorability)}</span>}
          {home && <button className={chip} onClick={()=>select('planets',home.id)}>母星 · {home.name} ↗</button>}
        </>}
        {sys && <><span>{morphologyName[sys.morphology]}{sys.isContested?' · 争夺中':!owner?' · 无主导文明':''}</span><span>坐标 {coordinate(sys)}</span></>}
        {planet && <>
          <span>{STATE_LABELS[planet.state]}{planet.isHomeworld?' · 母星':''}{planet.isAutoManaged?' · 托管':''}</span>
          <span>坐标 {coordinate(planet)}</span>
          {parent && <button className={chip} onClick={()=>select('systems',parent.id)}>{parent.name} ↗</button>}
          {!owner && <span>无所属文明</span>}
        </>}
        {owner && <button className={chip} onClick={()=>select('civilizations',owner.id)}>
          <span className="size-2" style={{background:owner.color}}/>{sys?'主导 · ':''}{owner.name} ↗</button>}
      </div>
      {planet ? <div className="space-y-4 border border-rule bg-ink p-4">
        {([...STAT_ROWS,['development','发展 DEV','#a18acc']] as const).map(([key,label,tint])=>
          <div key={key} className="flex items-center gap-3 font-mono">
            <span className="w-16">{label}</span>
            <span className="h-1.5 flex-1 bg-rule"><span className="block h-full" style={{width:Math.min(100,Math.max(0,planet[key]))+'%',background:tint}}/></span>
            <span className="w-14 text-right">{number(planet[key])}</span>
          </div>)}
      </div> : <>
        <dl className="grid grid-cols-2 gap-px border border-rule bg-rule sm:grid-cols-3">
          {stats.map(([label,value])=><div key={label} className="bg-ink px-3 py-2.5">
            <dt className="text-stone">{label}</dt><dd className="mt-1 font-mono text-base">{value}</dd></div>)}
        </dl>
        <h3 className="mt-5 mb-3 tracking-wider text-stone">{civ?'观测到的领星':'星系成员'} · {members.length}</h3>
        <div className="flex flex-wrap gap-2">{members.map(p=><button className={chip} key={p.id} onClick={()=>select('planets',p.id)}>
          <span className="size-2 rounded-full" style={{background:planetColor(p,civs)}}/>{p.name} ↗</button>)}</div>
      </>}
    </div>
  }

  return <>
    <div className="flex flex-wrap items-center gap-3 border-b border-rule bg-panel-alt px-4 py-2.5">
      <div className="flex border border-rule-strong">
        {kinds.map(k=><button key={k} aria-pressed={kind===k} onClick={()=>select(k)}
          className={'px-3 py-1.5 '+(kind===k?'bg-bone font-semibold text-ink':'hover:bg-rule')}>
          {names[k]} <span className="font-mono">{rows[k].length}</span></button>)}
      </div>
      <label className="ml-auto flex items-center gap-2"><input type="checkbox" className="accent-signal"
        checked={onlyVisible} onChange={e=>setOnlyVisible(e.target.checked)}/>仅当前可见</label>
      <input type="search" aria-label="搜索记录" placeholder="搜索名称或色值" className="w-40 border border-rule-strong bg-ink px-3 py-1.5"
        value={term} onChange={e=>setTerm(e.target.value)}/>
    </div>
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <div ref={list} className="max-h-32 shrink-0 overflow-auto border-r border-rule bg-ink sm:max-h-none sm:w-[31%]">
        {entries.map(r=><button key={r.data.id} onClick={()=>setId(r.data.id)} aria-pressed={r===entry}
          className={'flex w-full items-center gap-3 border-b border-rule px-4 py-3 text-left hover:bg-panel-alt '+(r===entry?'bg-panel-alt shadow-[inset_3px_0_0_#df6b35]':'')}>
          <span className="size-2.5 shrink-0 border border-white/20" style={{background:r.color}}/>
          <span className="min-w-0 flex-1"><strong className="block truncate text-[13px]">{r.data.name}</strong>
            <span className="mt-1 block truncate text-[11px] text-[#a3a7ad]">{r.info}</span></span>
          {r.lastTick!==guide.tick && <span className="font-mono text-amber">{tickName(r.lastTick)}</span>}
        </button>)}
      </div>
      {detail()}
    </div>
  </>
}
