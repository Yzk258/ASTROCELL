import { Icon } from './Hud'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type BranchInfo, type VisibleWorldResponse } from '../apis/client'
import { branchLanes, forkReason, sourceAt } from './branches'
import { tickName } from './chronicle'

export type BranchAccess = Pick<typeof api,'forkBranch'|'getVisibleWorld'|'listBranches'>
export type BranchProps = {
  access?: BranchAccess
  onEnter: (world:VisibleWorldResponse)=>void
  hasOrders: boolean
}
type Props = BranchProps & {
  userToken:string
  saveId:string
  tick:number
  disabled?:boolean
  onOpen?:()=>void
  branchName?:string
}
type Lane = ReturnType<typeof branchLanes>[number]
const rowHeight = 66
const axisHeight = 36
const side = 190
const y = (i:number)=>axisHeight+(i+.5)*rowHeight
const button = 'shrink-0 border border-rule-strong bg-panel px-3 py-2 text-bone hover:border-cerulean disabled:hover:border-rule-strong'
const tag = 'font-mono text-[10px] tracking-widest text-stone'

export function BranchTree(props:Props) {
  const [open,setOpen] = useState(false)
  return <>
    <button disabled={props.disabled} onClick={()=>{props.onOpen?.();setOpen(true)}}
      title={props.branchName ? '分支树 · '+props.branchName : '平行宇宙分支'}
      aria-label="分支" className="hud-button">
      <Icon name="branch" size={15}/><span className="max-w-[16vw] truncate">{props.branchName??'分支'}</span>
    </button>
    {open && <BranchDialog {...props} close={()=>setOpen(false)}/>}
  </>
}

function BranchDialog({userToken,saveId,tick,hasOrders,onEnter,access=api,close}:Props & {close:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [rows,setRows] = useState<BranchInfo[]>([])
  const [choice,choose] = useState({id:saveId,tick})
  const [error,setError] = useState('')
  const [working,setWorking] = useState(false)
  const [attempt,retry] = useState(0)
  const [name,setName] = useState('')
  const lanes = useMemo(()=>branchLanes(rows),[rows])
  const selected = lanes.find(l=>l.saveId===choice.id)
  const current = lanes.find(l=>l.saveId===saveId)
  const reason = selected ? forkReason(selected,choice.tick) : ''
  const offline = access!==api

  useEffect(()=>{
    if(!dialog.current?.open) dialog.current?.showModal()
    const ctrl = new AbortController()
    setError('')
    access.listBranches(userToken,saveId,ctrl.signal).then(data=>{
      if (ctrl.signal.aborted) return
      const source = sourceAt(data,saveId,tick)
      if (!source) throw new Error('当前时间线已不存在，请返回大厅重新载入。')
      setRows(data)
      choose({id:source.saveId,tick:Math.min(tick,source.tick)})
    }).catch(e=>{if(!ctrl.signal.aborted) setError(e.message)})
    return ()=>ctrl.abort()
  },[saveId,userToken,tick,access,attempt])

  async function enter(fork:boolean) {
    if(!selected || working || (fork && reason)) return
    setError('')
    setWorking(true)
    try {
      const next = fork ? await access.forkBranch(userToken,selected.saveId,choice.tick,name.trim() || '平行宇宙 '+rows.length)
        : await access.getVisibleWorld(userToken,selected.saveId)
      onEnter(next)
    } catch(e) {
      setError(e instanceof Error ? e.message : '时间线操作失败')
      setWorking(false)
    }
  }
  return <dialog ref={dialog} aria-label="平行宇宙" onCancel={e=>{e.preventDefault();if(!working) close()}}
    className="fixed inset-0 m-auto w-[min(1140px,96vw)] max-h-[94dvh] overflow-auto border border-rule-strong bg-panel font-sans text-xs text-bone shadow-2xl backdrop:bg-black/80">
    <header className="flex items-center justify-between gap-4 border-b border-rule-strong px-5 py-4">
      <div className="shrink-0 border-l-3 border-cerulean pl-3">
        <div className={tag}>PARALLEL UNIVERSES</div>
        <h2 className="mt-0.5 text-lg font-semibold tracking-widest">平行宇宙</h2>
      </div>
      <span className="ml-auto truncate text-[#bcc5ce]">当前 · {current?.saveName}　{current && tickName(current.tick)}</span>
      <button aria-label="关闭分支树" disabled={working} onClick={close} className="size-8 text-xl text-stone hover:text-bone">×</button>
    </header>
    {selected && <fieldset disabled={working} className="min-w-0">
      <Timeline lanes={lanes} currentId={saveId} selected={selected} tick={choice.tick}
        pick={(l,t)=>{choose({id:l.saveId,tick:t});setError('')}}/>
      <div className="grid gap-5 border-t border-rule-strong p-5 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <div className={tag}>SOURCE // 分叉起点</div>
          <div className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{background:selected.color}}/>
            <strong className="truncate text-base" title={selected.saveName}>{selected.saveName}</strong>
            <span className="shrink-0 font-mono text-sm" style={{color:selected.color}}>{tickName(choice.tick)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={button} disabled={choice.tick<=selected.forkTick}
              onClick={()=>choose({...choice,tick:choice.tick-1})} aria-label="上一回合">−</button>
            <input className="w-36 flex-1 accent-cerulean" type="range" aria-label="分叉回合"
              min={selected.forkTick} max={selected.tick} value={choice.tick} disabled={selected.tick===selected.forkTick}
              onChange={e=>choose({...choice,tick:Number(e.target.value)})}/>
            <button className={button} disabled={choice.tick>=selected.tick}
              onClick={()=>choose({...choice,tick:choice.tick+1})} aria-label="下一回合">+</button>
            {selected.saveId!==saveId && <button className={button} onClick={()=>enter(false)}>
              切换至末端 {tickName(selected.tick)} →
            </button>}
          </div>
          <div className={reason?'text-amber':'text-[#aeb8c4]'}>{reason ||
            (selected.parentId ? '源自 '+lanes[selected.parentIndex!].saveName+' · '+tickName(selected.forkTick) : '主时间线') +
            '　/　'+(selected.ending?'已结局':'进行中')+' · '+tickName(selected.tick)}</div>
        </div>
        <form className="min-w-0 space-y-3 md:border-l md:border-rule md:pl-5" onSubmit={e=>{e.preventDefault();void enter(true)}}>
          <label className={tag} htmlFor="branch-name">NEW BRANCH // 新分支名称</label>
          <div className="mt-3 flex gap-2">
            <input id="branch-name" maxLength={48} value={name} placeholder={'平行宇宙 '+rows.length}
              className="min-w-0 flex-1 border border-rule-strong bg-ink px-3 py-2.5 text-sm placeholder:text-stone"
              onChange={e=>setName(e.target.value)}/>
            <button type="submit" disabled={!!reason}
              className="shrink-0 bg-signal px-4 font-semibold text-ink hover:brightness-110">
              {working?'正在载入…':'创建并进入 →'}
            </button>
          </div>
          <p className="leading-relaxed text-[#aeb8c4]">{offline
            ? '离线演示使用 T000 至 T020 的只读快照。分支可切换，刷新后清空，正式对局可继续推演。'
            : '从选中回合的已结算状态出发。原时间线保留，新分支独立自动存档，同一宇宙共享 AI 用量。'}</p>
          {hasOrders && <p className="text-amber">切换或创建分支会舍弃当前尚未提交的指令与答复。</p>}
        </form>
      </div>
    </fieldset>}
    {!selected && !error && <p role="status" className="p-12 text-center text-stone">正在读取时间线…</p>}
    {error && <p role="alert" className="border-t border-rule p-4 text-amber">{error}
      <button className="ml-3 underline" onClick={()=>retry(a=>a+1)}>刷新分支树</button></p>}
  </dialog>
}

function Timeline({lanes,currentId,selected,tick,pick}:{
  lanes:Lane[];currentId:string;selected:Lane;tick:number;pick:(lane:Lane,tick:number)=>void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [space,setSpace] = useState(800)
  const [zoom,setZoom] = useState(0)
  useEffect(()=>{
    const box = panel.current!
    const observer = new ResizeObserver(()=>setSpace(box.clientWidth-side-124))
    observer.observe(box)
    return ()=>observer.disconnect()
  },[])
  const last = Math.max(6,...lanes.map(r=>r.tick))
  const fit = Math.max(26,Math.min(138,Math.floor(space/last)))
  const step = Math.max(20,Math.min(180,Math.round(fit*1.5**zoom)))
  const x = (t:number)=>36+t*step
  const width = x(last)+86
  const height = axisHeight+lanes.length*rowHeight
  const grid = Array.from({length:last+1},(_,t)=>t)
  const labelEvery = step>=50?1:step>=28?2:5
  useEffect(()=>{
    const box = panel.current!
    const left = 36+tick*step
    const top = y(selected.index)
    if(left<box.scrollLeft+15 || left>box.scrollLeft+box.clientWidth-side-42)
      box.scrollLeft=left-(box.clientWidth-side)/2
    if(top<box.scrollTop+axisHeight+20 || top>box.scrollTop+box.clientHeight-24)
      box.scrollTop=top-box.clientHeight/2
  },[selected.index,tick,step,space])
  return <>
    <div className="flex flex-wrap items-center gap-3 bg-panel-alt px-5 py-2 text-[#abb6c5]">
      <strong className="text-bone">{lanes.length} 条时间线</strong>
      <span>点击节点选择回合 · 点击名称选择末端</span>
      <div className="ml-auto flex items-center gap-3 font-mono">
        <span className="text-cerulean">◎ 当前</span><span className="text-amber">◆ 终局</span>
        <button aria-label="缩小时间轴" className="size-6 border border-rule-strong" disabled={step<=20}
          onClick={()=>setZoom(z=>z-1)}>−</button>
        <button aria-label="放大时间轴" className="size-6 border border-rule-strong" disabled={step>=180}
          onClick={()=>setZoom(z=>z+1)}>+</button>
      </div>
    </div>
    <div ref={panel} style={{height:Math.max(186,height+16)}} className="relative max-h-[clamp(190px,45dvh,470px)] overflow-auto border-t border-rule bg-[#0a1019]">
      <div className="relative min-w-full" style={{width:width+side,minHeight:'100%',height}}>
        <div className="sticky top-0 z-20 flex border-b border-rule-strong bg-[#101823] font-mono text-[11px]" style={{height:axisHeight}}>
          <div className="sticky left-0 z-10 flex items-center border-r border-rule-strong bg-panel px-4 tracking-wider text-stone" style={{width:side}}>时间线　/　回合 →</div>
          <div className="relative flex-1">
            {grid.map(t=>t%labelEvery===0 && Math.abs(t-tick)*step>=44 &&
              <span key={t} className="absolute top-2.5 -translate-x-1/2 text-[#8291a4]" style={{left:x(t)}}>{tickName(t)}</span>)}
            <span className="absolute top-1.5 -translate-x-1/2 bg-bone px-1.5 py-1 font-bold text-ink" style={{left:x(tick)}}>{tickName(tick)}</span>
          </div>
        </div>
        <svg aria-hidden="true" width={width} height={height} className="pointer-events-none absolute top-0" style={{left:side}}>
          {grid.map(t=><path key={t} d={'M'+x(t)+' 0V'+height} stroke={tick===t?'#aeb9c9':'#223041'}
            strokeOpacity=".65" strokeDasharray={tick===t?'3 4':undefined}/>)}
          {lanes.map(l=><path key={l.saveId} d={'M0 '+(y(l.index)+rowHeight/2)+'h'+width} stroke="#1c2736"/>)}
          {lanes.map(l=>{
            if(l.parentIndex===undefined) return null
            const a=y(l.parentIndex),b=y(l.index),left=x(l.forkTick)
            const distance = Math.min(step*.44,14+7*Math.floor(l.track/2))
            const bend = l.track%2 ? -distance : distance
            const d = `M${left} ${a} C${left} ${a+16} ${left+bend} ${a+14} ${left+bend} ${a+28} V${b-27} Q${left+bend} ${b-14} ${left} ${b}`
            return <g key={l.saveId} fill="none"><path d={d} stroke="#0a1019" strokeWidth="5"/>
              <path d={d} stroke={l.color} strokeWidth="2" opacity=".88"/></g>
          })}
          {lanes.map(l=>{
            const cy=y(l.index)
            return <g key={l.saveId} stroke={l.color}>
              <path d={`M${x(l.forkTick)} ${cy}H${x(l.tick)}`} strokeWidth="2.5"/>
              {l.firstRestorable>l.forkTick && <path d={`M${x(l.forkTick)} ${cy}H${x(l.firstRestorable)}`} stroke="#526170" strokeWidth="3"/>}
              {l.saveId===currentId && <circle cx={x(l.tick)} cy={cy} r="11" strokeWidth="1.5" fill="none"/>}
            </g>
          })}
        </svg>
        {lanes.map(l=><div key={l.saveId} className="relative flex items-center"
          style={{height:rowHeight,background:selected===l?'#8cc6ff08':undefined}}>
          <button onClick={()=>pick(l,l.tick)} aria-pressed={selected===l} title={l.saveName}
            className="sticky left-0 z-10 flex h-full items-center gap-3 border-r border-b border-rule-strong px-3 text-left hover:brightness-125"
            style={{width:side,background:selected===l?'#202d3f':'#10161f',boxShadow:selected===l?'inset 3px 0 '+l.color:undefined}}>
            <span className="size-2.5 shrink-0 rounded-full" style={{background:l.color}}/>
            <span className="min-w-0">
              <strong className="block truncate text-[13px]">{l.saveName}</strong>
              <span className="mt-1 block truncate font-mono text-[10px] text-[#a3afbd]">
                {l.saveId===currentId?'当前 · ':''}{l.parentIndex===undefined?'主线':tickName(l.forkTick)+' ← '+lanes[l.parentIndex].saveName}
              </span>
            </span>
          </button>
          {grid.slice(l.forkTick,l.tick+1).map(t=>{
            const active = selected===l && tick===t
            const end = t===l.tick && l.ending
            const tip = t===l.tick || t===l.forkTick
            const color = end?'#ecc568':t<l.firstRestorable?'#637085':l.color
            return <button key={t} aria-label={l.saveName+' '+tickName(t)} aria-pressed={active}
              title={l.saveName+' · '+tickName(t)+' '+forkReason(l,t)} onClick={()=>pick(l,t)}
              className="group absolute grid h-10 -translate-x-1/2 place-items-center"
              style={{left:side+x(t),width:Math.min(step,32)}}>
              <span className={'border-2 group-hover:scale-125 '+(end?'rotate-45 ':'rounded-full ')+(tip?'size-3.5':'size-2.5')}
                style={{borderColor:active?'#fff':color,background:tip||active?color:'#0b111a',
                  boxShadow:active?'0 0 0 6px '+color+'36, 0 0 16px '+color:undefined}}/>
            </button>
          })}
          <span className="pointer-events-none absolute bg-[#0a1019] font-mono text-[11px]" style={{left:side+x(l.tick)+19,color:l.color}}>
            {l.ending?'终局':tickName(l.tick)}
          </span>
        </div>)}
        {lanes.length===1 && <p className="sticky left-0 w-fit max-w-[90vw] px-5 py-6 text-[#919fb0]">
          选择主线上的回合，创建第一条平行时间线。分支也可以继续分叉。
        </p>}
      </div>
    </div>
  </>
}
