import { memo, useEffect, useState } from 'react'
import { api, type VisibleWorldResponse } from '../apis/client'
import { localGuide } from './fieldGuide'
import { HudInfo, Icon } from './Hud'
import { taskColor } from './atlasStyle'

const lines = [
  {name:'系内',color:'#acb0b8',note:'同一星系内的普通航线'},
  {name:'跃迁',color:'#5798c4',dash:'5 4',note:'连接不同星系的航线'},
  {name:'选中',color:'#df6b35',paired:true,note:'选中星球的直连航线，蓝点表示邻星有活跃文明'},
  {name:'殖民',color:taskColor('colonize'),dash:'3 3',note:'绿色方块向殖民目标移动'},
  {name:'运送',color:taskColor('transfer_internal'),dash:'3 3',note:'黄色方块沿物资运送方向移动'},
  {name:'交战',color:'#c94c4c',note:'红色实线连接交战双方'},
]

function sample(line: typeof lines[number]) {
  return <svg className="h-3 w-6 shrink-0" viewBox="0 0 24 12" aria-hidden="true">
    <path d={line.paired?'M0 3H24':'M0 6H24'} strokeWidth="2" stroke={line.color} strokeDasharray={line.dash}/>
    {line.paired && <path d="M0 9H24" stroke="#5798c4" strokeWidth="2" strokeDasharray="2 3"/>}
  </svg>
}

export const MapLegend = memo(function MapLegend({world}:{world:VisibleWorldResponse}) {
  const visible = new Set(world.visiblePlanets.map(p=>p.id))
  const tasks = world.visibleTasks.filter(t=>visible.has(t.fromPlanetId)&&visible.has(t.toPlanetId))
  const active = [tasks.some(t=>t.kind==='colonize'),tasks.some(t=>t.kind!=='colonize'),
    world.visibleWars.some(w=>visible.has(w.attackerPlanetId)&&visible.has(w.defenderPlanetId))]
  return <div className="flex items-center gap-2 text-xs text-[#c3c7cf]">
    {active.some(Boolean) && <div className="hud-float hidden! h-[34px] gap-3 px-3 @[670px]:flex!">
      {lines.slice(3).map((l,i)=>active[i] && <span className="flex items-center gap-1" title={l.note} key={l.name}>{sample(l)}{l.name}</span>)}
    </div>}
    <details onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false}}
      onKeyDown={e=>{if(e.key==='Escape') e.currentTarget.open=false}}>
      <summary className="hud-float h-[34px] cursor-pointer list-none px-3 hover:text-amber" title="航线与边界说明">图例</summary>
      <div className="absolute bottom-11 right-0 z-20 max-h-[55dvh] w-[min(390px,98%)] overflow-auto border border-rule-strong bg-panel p-4 shadow-xl">
        {lines.map(l=><div key={l.name} className="flex items-center gap-2 py-1">
          {sample(l)}<b className="shrink-0 text-bone">{l.name}</b>{l.note}
        </div>)}
        <div className="mt-2 space-y-1 border-t border-rule pt-2 leading-relaxed">
          <p>「权」是航线权重，任务后的 T 是剩余回合。蓝色虚线不代表建交。</p>
          <p>星系边界沿用主导文明色，无主导文明时为蓝色，争夺中为红色。外侧虚线是边界的轮廓。</p>
          <p>星球颜色表示所属文明。灰蓝代表无主星，深灰代表废墟。</p>
        </div>
      </div>
    </details>
  </div>
})

export function CameraButtons({focus,overview}:{focus:()=>void;overview:()=>void}) {
  const button = 'hud-button'
  return <div className="hud-float shrink-0 divide-x divide-rule">
    <button className={button} onClick={focus} title="聚焦星系" aria-label="聚焦星系">
      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>
        <path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>
      </svg>
    </button>
    <button className={button} onClick={overview} title="已探索全览" aria-label="已探索全览">
      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M3 9V3h6m6 0h6M21 3v6M3 15v6h6m6 0h6v-6"/>
        <path d="m7 11 6 5 4-8Z" strokeOpacity=".5" strokeWidth="1"/>
        <g fill="currentColor"><circle cx="7" cy="11" r="1"/><circle cx="13" cy="16" r="1"/><circle cx="17" cy="8" r="1"/></g>
      </svg>
    </button>
  </div>
}

export type ExplorationSource = { userToken:string; frames?:VisibleWorldResponse[] }

export function Exploration({world,source}:{world:VisibleWorldResponse;source:ExplorationSource}) {
  const [request,setRequest] = useState<{world:VisibleWorldResponse}>()
  const [result,setResult] = useState<{world:VisibleWorldResponse; systems:number;planets:number;start:number}|null>()
  useEffect(()=>{
    if(request?.world!==world) return
    const ctrl = new AbortController()
    const query = source.frames || !source.userToken
      ? Promise.resolve(localGuide(world,source.frames))
      : api.fieldGuide(source.userToken,world.saveId,world.tick,ctrl.signal)
    query.then(g=>{
      if(!ctrl.signal.aborted) setResult({world,systems:g.systems.length,planets:g.planets.length,start:g.startTick})
    }).catch(()=>{if(!ctrl.signal.aborted)setResult(null)})
    return ()=>ctrl.abort()
  },[request,world,source.frames,source.userToken])
  const systems = world.visibleSystems.length
  const total = systems+world.foggedSystems.length
  const planets = world.revealedPlanetCount
  const known = result?.world===world ? result : undefined
  return <div className="hud-float">
    <HudInfo label="探索进度" hover above onShow={()=>{if(!known){setResult(undefined);setRequest({world})}}} trigger={
      <span className="flex items-center gap-1.5 font-mono">
        <span className="text-[#8ec8ef]"><Icon name="galaxy" size={18}/></span>
        <span className="hidden @[475px]:inline">{systems}/{total}</span>
        <span className="ml-1 hidden text-[#ebaf72] @[475px]:inline"><Icon name="planet"/></span>
        <span className="hidden @[475px]:inline">{planets}/{world.totalPlanetCount}</span>
      </span>}>
      <div className="grid grid-cols-[auto_auto_auto] gap-x-4 gap-y-2 text-right">
        <strong className="text-left text-bone">探索进度</strong><span>星系</span><span>星球</span>
        <span className="text-left">当前可见</span><b>{systems}/{total}</b><b>{planets}/{world.totalPlanetCount}</b>
        <span className="text-left">迷雾中</span><span>{total-systems}</span><span>{world.totalPlanetCount-planets}</span>
        <span className="text-left">累计探索</span><span>{known?.systems??'—'}</span><span>{known?.planets??'—'}</span>
        <span className="text-left">从未观测</span><span>{known?total-known.systems:'—'}</span><span>{known?world.totalPlanetCount-known.planets:'—'}</span>
      </div>
      {known && known.start>0 && <p className="mt-2 text-stone">从第 {known.start} 回合起统计</p>}
      {result===null && <p className="mt-2 text-amber">暂时无法读取历史探索记录</p>}
    </HudInfo>
  </div>
}
