import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import type { VisibleWorldResponse } from '../apis/client'
import { CosmicBackdrop } from '../components/CosmicBackdrop'
import { STATE_LABELS, STAT_ROWS } from './atlasStyle'
import { effects, planTurn, TurnClock, type TurnPlaybackControls, type TurnResult } from './turnPlayback'
import { turnScene } from './turnScene'

export type Playback = {before:VisibleWorldResponse; result:TurnResult; selected:number}

export function TurnPlaybackView({playback,onFinish,ref}:{
  playback:Playback
  onFinish:()=>void
  ref?:Ref<TurnPlaybackControls>
}) {
  const {before,result,selected}=playback
  const {world}=result
  const [clock]=useState(()=>new TurnClock(planTurn(before,result,selected)))
  const [index,show]=useState(0)
  const dialog=useRef<HTMLDialogElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const progress=useRef<HTMLDivElement>(null)
  useImperativeHandle(ref,()=>clock,[clock])

  useLayoutEffect(()=>{
    const modal=dialog.current!
    modal.showModal()
    const surface=canvas.current!
    const ctx=surface.getContext('2d')
    const draw=ctx && turnScene(ctx,world)
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    let resized=true
    const resize=()=>{
      const dpr=Math.min(window.devicePixelRatio||1,2)
      surface.width=Math.round(surface.clientWidth*dpr)
      surface.height=Math.round(surface.clientHeight*dpr)
      resized=true
    }
    const observer=new ResizeObserver(resize)
    observer.observe(surface)
    resize()
    let frame=0,last=0,shown=-1
    function animate(now:number) {
      // A suspended tab must not jump past unread events on its first frame back.
      if(last) clock.advance(Math.min(100,now-last))
      last=now
      const shot=clock.current
      if(!shot || !draw) {onFinish();return}
      if(shown!==clock.index || resized || !motion.matches) {
        draw(shot,clock.shots[clock.index-1]?.planet,clock.elapsed,motion.matches)
        resized=false
      }
      if(shown!==clock.index) {
        shown=clock.index
        show(shown)
      }
      const fraction=(shown+(motion.matches?0:clock.elapsed/shot.duration))/clock.shots.length
      progress.current!.style.transform='scaleX('+fraction+')'
      frame=requestAnimationFrame(animate)
    }
    frame=requestAnimationFrame(animate)
    return ()=>{
      cancelAnimationFrame(frame)
      observer.disconnect()
      modal.close()
    }
  },[clock,world,onFinish])

  const shot=clock.shots[index]
  const planet=shot?.planet
  const prev=before.visiblePlanets.find(p=>p.id===planet?.id)
  const owner=world.visibleCivilizations.find(c=>c.id===planet?.ownerCivId)
  const system=world.visibleSystems.find(s=>s.id===planet?.systemId)
  const [action,color]=effects[shot?.kind??'scan']
  const changes=prev ? STAT_ROWS.flatMap(([key,label])=>{
    const delta=Math.round((planet[key]-prev[key])*10)/10
    return delta?[<span key={key} className={delta>0?'text-[#90d9a6]':'text-[#ff967e]'}>
      {label.split(' ')[0]} {delta>0?'+':''}{delta}</span>]:[]
  }):[]

  return <dialog ref={dialog} aria-label="回合演算" onCancel={e=>{e.preventDefault();clock.skip()}}
    className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#070c14] text-bone backdrop:bg-ink">
    <div className="absolute inset-0 opacity-65 motion-reduce:hidden"><CosmicBackdrop/></div>
    <div className="obs-grid absolute inset-0 opacity-35"/>
    <div className="relative flex h-full flex-col">
      <div className="flex min-h-14 items-center gap-4 border-b border-rule-strong bg-panel/95 px-4 text-sm sm:px-8">
        <b className="font-mono text-signal">T{String(world.tick).padStart(3,'0')}</b>
        <span>回合演算</span>
        <span className="ml-auto font-mono">{shot?.position} / {world.visiblePlanets.length} <span className="hidden text-stone sm:inline">可见星球</span></span>
        <button onClick={()=>clock.skip()} className="border-l border-rule-strong pl-4 text-xs text-[#abb7c6] hover:text-bone">
          <span className="hidden sm:inline">Esc　</span>结束播放
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full"/>
        {planet && <div className="pointer-events-none absolute top-3 left-4 sm:top-6 sm:left-8">
          <div className="text-xs text-[#a3b9ce]">{system?.name}　{!prev && '进入视野'}</div>
          <h2 data-planet-id={planet.id} className="mt-1 text-xl font-semibold tracking-wide sm:text-3xl">{planet.name}</h2>
          <div className="mt-2 text-xs" style={{color:owner?.color??'#a3b9ce'}}>{owner?.name??STATE_LABELS[planet.state]}</div>
        </div>}
      </div>
      <div className="relative flex min-h-32 flex-col justify-center gap-2 border-t border-rule-strong bg-panel/95 px-4 py-3 sm:px-8">
        <div ref={progress} className="absolute inset-x-0 top-0 h-0.5 origin-left bg-signal"/>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <b className="border-l-2 pl-3 text-lg tracking-widest" style={{color}}>{action}</b>
          {changes.length>0 && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs sm:text-sm">
            <span className="text-[#a3b9ce]">本回合净变化</span>{changes}
          </div>}
        </div>
        <div className="text-sm text-[#cbd3de] sm:text-base">{shot?.summary || (planet && STATE_LABELS[planet.state])}</div>
      </div>
    </div>
  </dialog>
}
