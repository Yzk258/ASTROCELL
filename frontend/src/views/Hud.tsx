import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Civilization } from '../apis/client'

const paths = {
  atlas:'M2 12h20M12 2v20M5 5l14 14M5 19 19 5M12 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z',
  book:'M12 6Q8 2 2 4v15q6-2 10 1 4-3 10-1V4q-6-2-10 2v14',
  scroll:'M7 4h12a3 3 0 0 1 3 3v2h-5M19 4q-2 0-2 3v11a3 3 0 0 1-3 3H5m2-6V7a3 3 0 0 1 3-3M2 15h10v3q0 3 3 3H5a3 3 0 0 1-3-3ZM10 8h4m-4 3h4',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  home:'M2 11 12 3l10 8M5 9v12h5v-6h4v6h5V9',
  reset:'M4 5v6h6M4 11a8 8 0 1 1 1 6',
  help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9 9a3 3 0 1 1 5 2.2q-2 1-2 3M12 17h.01',
  panel:'M3 4h18v16H3ZM15 4v16M7 9l3 3-3 3',
  branch:'M6 6h12M8 6c5 0 3 12 10 12M6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  bell:'M5 10a7 7 0 0 1 14 0c0 4 2 5 2 7H3c0-2 2-3 2-7M10 20q2 3 4 0',
  tier:'M12 2 3 7v10l9 5 9-5V7ZM7 13l5-5 5 5m-10 4 5-5 5 5',
  vision:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  culture:'M12 2q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10Z',
  galaxy:'M20 13c-1 8-14 10-16 1C2 5 16 1 18 10c2 8-10 9-10 3s6-5 6-1',
  planet:'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M5 12c-11 10 11 2 16-4 1-2-1-2-4-1',
  back:'M21 12H3m8-8-8 8 8 8',
  light:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  cube:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10',
}
export function Icon({name,size=17}:{name:keyof typeof paths;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export function HudInfo({label,trigger,children,above=false,hover=false,onShow}:{
  label:string;trigger:ReactNode;children:ReactNode;above?:boolean;hover?:boolean;onShow?:()=>void
}) {
  const [open,setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!open) return
    const outside = (e:Event)=>{if(!ref.current?.contains(e.target as Node)) setOpen(false)}
    const esc = (e:KeyboardEvent)=>{
      if(e.key==='Escape') {e.stopPropagation();setOpen(false)}
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',esc)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',esc)
    }
  },[open])
  function show() { if(!open){setOpen(true);onShow?.()} }
  return <div ref={ref} className="relative shrink-0" onMouseEnter={hover?()=>{if(window.matchMedia('(hover: hover)').matches)show()}:undefined} onMouseLeave={hover?()=>setOpen(false):undefined}>
    <button className="hud-button" aria-expanded={open} aria-label={label} title={hover?undefined:label}
      onClick={e=>{if(open && (!hover || e.detail===0 || !window.matchMedia('(hover: hover)').matches))setOpen(false);else show()}}>{trigger}</button>
    {open && <div className={'absolute z-40 w-max max-w-[min(330px,88vw)] '+(above?'bottom-full left-0 pb-1':'top-full right-0 pt-1')}>
      <div onClick={e=>{if((e.target as Element).closest('button'))setOpen(false)}} className="max-h-[65dvh] overflow-auto border border-rule-strong bg-[#111720] p-4 font-sans text-xs leading-relaxed text-[#bdc7d4] shadow-xl">
        {children}
      </div>
    </div>}
  </div>
}

export function EmpireStatus({civ}:{civ:Civilization}) {
  return <HudInfo label="文明发展" hover trigger={<span className="flex items-center gap-3 font-mono">
    <span className="inline-flex items-center gap-1 text-[#82c7ef]"><Icon name="tier"/>T{civ.techTier}</span>
    <span className="hidden items-center gap-1 sm:inline-flex"><Icon name="vision"/>{civ.visionRadius}</span>
    <span className="hidden items-center gap-1 text-[#e4b662] sm:inline-flex"><Icon name="culture"/>{Math.round(civ.culturePower)}</span>
  </span>}>
    <strong className="text-bone">{civ.name}</strong>
    <p>科技 T{civ.techTier}　观测半径 {civ.visionRadius}　文化 {Math.round(civ.culturePower*10)/10}</p>
    <p className="mt-2 max-w-60 border-t border-rule pt-2">{civ.techTier>=3?'已达最高科技等级。':
      civ.techTier===2?'任一领星科技达到 72，升至 T3，可殖民废墟。':'任一领星科技达到 38，升至 T2，解锁跨星系航线探测。'}</p>
  </HudInfo>
}

export function GameHelp({demo}:{demo?:ReactNode}) {
  return <HudInfo label="操作帮助" trigger={<Icon name="help"/>}>
    <div className="grid max-w-64 grid-cols-[auto_1fr] gap-x-4 gap-y-2">
      <b className="text-bone">银河</b><span>滚轮缩放，拖动平移。点击星球查看指标，点击星系名称或边界查看星系，点击空白查看己方文明。</span>
      <b className="text-bone">往来</b><span>双击银河中的星球进入。通过内外环和状态筛选航线，悬停查看详情。</span>
      <b className="text-bone">星球</b><span>双击往来视角的星球进入 3D。拖动旋转，滚轮调距离。</span>
      <b className="text-bone">快捷键</b><span>Esc 逐层返回，地图上按 Tab 收起或展开资料面板。</span>
    </div>
    {demo}
  </HudInfo>
}
