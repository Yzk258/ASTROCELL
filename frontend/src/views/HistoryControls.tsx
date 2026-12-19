import { useMemo, useState } from 'react'
import type { HistoryEntry, Planet } from '../apis/client'
import { chapters, chronicle, colors, era, kinds, metrics, tickName, type Metric, type Moment } from './chronicle'
import type { useHistory } from './useHistory'

type Controls = ReturnType<typeof useHistory>
const button = 'border border-rule-strong bg-ink px-2.5 py-1.5 text-bone enabled:hover:border-signal'
const pct = (i:number,length:number) => 100*i/Math.max(1,length-1)+'%'

export function HistoryBar({state, milestones}: {state:Controls; milestones:Moment[]}) {
  const {rows, index, seek, toggle, playing, speed, setSpeed,ready} = state
  const last = rows.length-1
  const marks = new Map(milestones.map(m=>[m.index,m.event]))
  const step = Math.max(1, Math.ceil(last/8))
  return <footer className="flex shrink-0 items-center gap-5 border-t border-rule-strong bg-panel px-4 py-3 font-mono text-xs">
    <div className="shrink-0">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-base font-bold text-signal">{tickName(rows[index].tick)}</span>
        <span className="text-[11px] text-[#b1bac6]">{!ready?'加载中':playing?'正在回放':'只读回看'} / {tickName(rows[last].tick)}</span>
      </div>
      <div className="flex gap-1">
        <button className={button} disabled={!index} onClick={()=>seek(0)} title="首个回合">|◀</button>
        <button className={button} disabled={!index} onClick={()=>seek(index-1)} title="上一回合">◀</button>
        <button className="w-20 bg-signal font-semibold text-ink" disabled={!last} onClick={toggle}>
          {playing?'Ⅱ 暂停':index===last?'▶ 重播':'▶ 播放'}
        </button>
        <button className={button} disabled={index===last} onClick={()=>seek(index+1)} title="下一回合">▶</button>
        <button className={button} disabled={index===last} onClick={()=>seek(last)} title="最新回合">▶|</button>
        <select aria-label="回放速度" className="border border-rule-strong bg-ink px-1" value={speed}
          onChange={e=>setSpeed(Number(e.target.value))}>
          {[.5,1,2,4].map(s=><option key={s} value={s}>{s}×</option>)}
        </select>
      </div>
    </div>
    <div className="relative mx-5 h-14 min-w-0 flex-1">
      <div className="absolute inset-x-0 top-7 h-0.5 bg-rule-strong">
        <div className="h-full bg-signal" style={{width:pct(index,rows.length)}}/>
      </div>
      {rows.map((r,i)=>{
        const mark = marks.get(i)
        return <div className="absolute top-0" key={r.tick} style={{left:pct(i,rows.length)}}>
          {mark && <button title={tickName(r.tick)+' · '+mark.summary}
            aria-label={'里程碑 '+tickName(r.tick)} onClick={()=>seek(i)}
            className="absolute -top-1 -translate-x-1/2 text-sm hover:scale-125" style={{color:colors[mark.kind]}}>◆</button>}
          <span className="absolute top-[22px] h-3 w-px bg-rule-strong"/>
          {(i===last || (i%step===0 && (i===0 || last-i>=step/2))) &&
            <span className="absolute top-[39px] -translate-x-1/2 text-[11px] text-[#abb4bd]">{tickName(r.tick)}</span>}
        </div>
      })}
      <input className="history-slider absolute top-[19px] h-5" type="range" min={0} max={last} step={1}
        disabled={!last} value={index} aria-label="历史回合" aria-valuetext={tickName(rows[index].tick)}
        onChange={e=>seek(Number(e.target.value))}/>
    </div>
  </footer>
}

function Trend({rows,index,seek}: {rows:HistoryEntry[]; index:number; seek:(n:number)=>void}) {
  const [metric,setMetric] = useState<Metric>('territory')
  const values = rows.map(r=>r[metric])
  const max = Math.max(1,...values), min = Math.min(0,...values)
  const x = (i:number)=>4+292*i/Math.max(1,values.length-1)
  const y = (n:number)=>68-60*(n-min)/(max-min)
  const points = values.map((v,i)=>x(i)+','+y(v)).join(' ')
  const change = Math.round((values[index]-values[Math.max(0,index-1)])*10)/10
  return <div className="border-b border-rule px-4 py-3">
    <div className="flex items-center justify-between">
      <select value={metric} aria-label="趋势指标" onChange={e=>setMetric(e.target.value as Metric)}
        className="border border-rule-strong bg-ink px-2 py-1 text-xs">
        {Object.entries(metrics).map(([k,name])=><option key={k} value={k}>{name}</option>)}
      </select>
      <div className="font-mono text-lg text-[#ffc194]">{Math.round(values[index]*10)/10}
        <span className="ml-3 text-xs text-stone">较上回合 {change>0?'+':''}{change}</span>
      </div>
    </div>
    <svg viewBox="0 0 300 74" className="mt-2 h-[74px] w-full cursor-crosshair" preserveAspectRatio="none"
      onClick={e=>{const box=e.currentTarget.getBoundingClientRect()
        seek(Math.round(((e.clientX-box.left)/box.width*300-4)/292*(values.length-1)))}}>
      {[8,38,68].map(n=><path key={n} d={'M4 '+n+'H296'} stroke="#2d3541" strokeDasharray="3 3"/>)}
      <polygon points={'4,68 '+points+' '+x(values.length-1)+',68'} fill="#df6b35" opacity=".14"/>
      <polyline points={points} fill="none" stroke="#e9824b" strokeWidth="1.7"/>
      <path d={'M'+x(index)+' 1V72'} stroke="#f5c498" strokeDasharray="2 2"/>
      <circle cx={x(index)} cy={y(values[index])} r="3.6" fill="#ffc194"/>
      {values.map((v,i)=><rect key={i} x={x(i)-146/Math.max(1,values.length-1)} y={0}
        width={292/Math.max(1,values.length-1)} height="74" fill="transparent">
        <title>{tickName(rows[i].tick)} · {Math.round(v*10)/10}</title>
      </rect>)}
    </svg>
    <div className="flex justify-between font-mono text-[10px] text-[#9ca8b7]">
      <span>{tickName(rows[0].tick)}</span><span>峰值 {Math.round(Math.max(...values)*10)/10}</span><span>{tickName(rows.at(-1)!.tick)}</span>
    </div>
  </div>
}

export function HistoryPanel({rows,index,planet,log,jump,seek,terrain}: {
  terrain?:React.ReactNode
  rows:HistoryEntry[];index:number;planet?:Planet;log:ReturnType<typeof chronicle>
  jump:(moment:Moment)=>void; seek:(n:number)=>void
}) {
  const [tab,setTab] = useState('本回合')
  const [kind,setKind] = useState('')
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(60)
  const row = rows[index]
  const period = era(rows,index)
  const volumes = useMemo(()=>chapters(rows), [rows])
  const list = useMemo(()=>{
    if (tab==='纪元') return volumes.filter(m=>m.event.summary.includes(query.trim()))
    const items = tab==='本回合'?row.events.map(event=>({index,event})):tab==='里程碑'?log.milestones:log.events
    return items.filter(({event})=>(!kind || event.kind===kind) &&
      (event.summary+tickName(event.tick)).toLowerCase().includes(query.trim().toLowerCase()))
  },[index,kind,log,query,row,tab,volumes])
  return <aside className="flex w-[clamp(300px,26vw,376px)] shrink-0 flex-col overflow-y-auto border-l border-rule bg-panel text-xs">
    <div className="border-b border-rule px-4 py-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold tracking-widest">文明编年史</h2>
        <div className="font-mono text-[11px] text-signal">{period.range}</div>
      </div>
      <p className="mt-2 leading-relaxed text-[#c8cbd0]">{period.summary}</p>
      <p className="mt-1 text-[#98cdec]">{period.activity}</p>
      {rows[0].partial && <p className="pt-2 text-amber">旧存档从 {tickName(rows[0].tick)} 接续，首回合日志可能不完整。</p>}
    </div>
    {terrain}
    <Trend rows={rows} index={index} seek={seek}/>
    {planet && <div className="flex flex-wrap justify-between gap-1 border-b border-rule bg-ink px-4 py-2 text-[11px] text-[#aab9ca]">
      <span className="text-bone">{planet.name}</span>
      <span>科技 {Math.round(planet.techLevel)} · 稳定 {Math.round(planet.stability)} · 战力 {Math.round(planet.militaryPower)}</span>
    </div>}
    <div className="flex border-b border-rule">
      {['本回合','全部事件','里程碑','纪元'].map(name=><button key={name} aria-pressed={tab===name}
        onClick={()=>{setTab(name);setKind('');setQuery('');setLimit(60)}}
        className={'flex-1 py-2.5 '+(tab===name?'bg-signal/10 text-signal shadow-[inset_0_-2px_#df6b35]':'text-[#a4aeba] hover:text-bone')}>{name}</button>)}
    </div>
    <div className="flex gap-2 px-3 py-2">
      {tab!=='纪元' && <select aria-label="事件类别" value={kind} onChange={e=>setKind(e.target.value)} className="border border-rule bg-ink px-1">
        <option value="">全部类别</option>
        {Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>}
      <input type="search" className="min-w-0 flex-1 border border-rule bg-ink px-2 py-1.5" placeholder={tab==='纪元'?'搜索纪元摘要':'搜索星球、事件或 T编号'}
        aria-label="搜索星史" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    <div key={tab==='本回合'?index:tab} className="min-h-28 flex-1 overflow-y-auto px-3 pb-3">
      {list.length===0 && <p className="px-2 py-4 text-stone">{kind||query?'没有匹配事件':'本回合没有可见事件'}</p>}
      {list.slice(0,limit).map((moment,i)=>{
        const {event} = moment
        return <button key={i} onClick={()=>jump(moment)} className={'mb-1.5 block w-full border-l-2 px-3 py-2 text-left leading-relaxed hover:bg-panel-alt '+
          (index===moment.index?'border-signal bg-[#1b1c20]':'border-rule-strong bg-ink')}>
          <span className="mb-1 block font-mono text-[11px]" style={{color:colors[event.kind]??'#a4acba'}}>
            {event.kind==='era' ? '纪元 '+era(rows,moment.index).range :
              tickName(event.tick)+'　'+(kinds[event.kind] ?? event.kind)}　↗
          </span>{event.summary}
        </button>
      })}
      {list.length>limit && <button className={button+' w-full'} onClick={()=>setLimit(limit+60)}>继续查看 · 剩余 {list.length-limit} 条</button>}
    </div>
  </aside>
}
