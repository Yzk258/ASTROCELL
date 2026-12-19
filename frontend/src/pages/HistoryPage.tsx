import { Terrain } from '../views/Inspector'
import { Icon } from '../views/Hud'
import { BranchTree, type BranchProps } from '../views/BranchTree'
import { Handbook } from '../views/Handbook'
import { useEffect, useMemo, useState } from 'react'
import { ChronicleLibrary } from '../views/ChronicleLibrary'
import type { ChronicleBook, Planet, VisibleWorldResponse } from '../apis/client'
import type { Camera3D } from '../planet3d/PlanetScene3D'
import { GalaxyMap2D, type Cam2D } from '../views/GalaxyMap2D'
import { SystemCorridor25D } from '../views/SystemCorridor25D'
import { PlanetObservatory3D } from '../views/PlanetObservatory3D'
import { HistoryBar, HistoryPanel } from '../views/HistoryControls'
import { chronicle, tickName, type Moment } from '../views/chronicle'
import { useHistory } from '../views/useHistory'

const tabs = ['银河','往来','星球']
const noOrders = {}
const noDiscoveries: number[] = []
const noop = () => {}

type Props = {
  branchProps:BranchProps
  userToken:string
  saveId:string
  demo?:VisibleWorldResponse[]
  demoBook?:ChronicleBook
  initialTick?:number
  initialTarget?:Planet
  finished:boolean
  onClose:()=>void
}

// Isolated viewer. Live orders, selection, cameras and turn controls stay in GamePage.
export function HistoryPage({branchProps,userToken,saveId,demo,demoBook,initialTick,initialTarget,finished,onClose}:Props) {
  const state = useHistory(userToken,saveId,demo,initialTick)
  const {rows,index,frame,seek,ready,error} = state
  const log = useMemo(()=>chronicle(rows),[rows])
  const [mode,setMode] = useState(0)
  const [origin,setOrigin] = useState(0)
  const [selected,setSelected] = useState<number|undefined>(initialTarget?.id)
  const [cam,setCam] = useState<Cam2D>(initialTarget ? {mode:'system',id:initialTarget.systemId} : {mode:'overview'})
  const [zoom,setZoom] = useState(1)
  const [camera,setCamera] = useState<Camera3D>({azimuth:.55,elevation:.24,distance:4.5})
  const [location,setLocation] = useState<Moment>()
  const current = frame ? rows.findIndex(row=>row.tick===frame.tick) : -1
  const planet = frame?.visiblePlanets.find(p=>p.id===selected) ??
    frame?.visiblePlanets.find(p=>p.isHomeworld && p.ownerCivId===frame.playerCivId) ?? frame?.visiblePlanets[0]

  function show3D(id?:number) {
    if (id!==undefined) setSelected(id)
    if (mode!==2) setOrigin(mode)
    setMode(2)
  }
  function jump(moment:Moment) {
    seek(moment.index)
    setLocation(moment)
  }
  useEffect(()=>{
    if (!location || !ready || !frame) return
    if (location.index===index) {
      const event = location.event
      const focus = frame.visiblePlanets.find(p=>p.id===event.targetPlanetId) ??
        frame.visiblePlanets.find(p=>p.id===event.sourcePlanetId)
      if (focus) {
        setSelected(focus.id)
        setCam({mode:'system',id:focus.systemId})
      } else {
        setCam({mode:'overview'})
        setMode(0)
      }
    }
    setLocation(undefined)
  },[location,ready,frame,index])

  useEffect(()=>{
    function handle(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if ((e.target as Element).closest('input, select, textarea')) return
      if (e.key==='Escape') {
        if (mode===2) setMode(origin)
        else if (mode===1) setMode(0)
        else onClose()
      }
      if (rows.length && (e.key==='ArrowLeft' || e.key==='ArrowRight')) {
        e.preventDefault()
        seek(index+(e.key==='ArrowLeft'?-1:1))
      }
    }
    window.addEventListener('keydown',handle)
    return ()=>window.removeEventListener('keydown',handle)
  },[mode,origin,onClose,index,seek,rows.length])

  return <div className="flex h-dvh min-h-[480px] flex-col bg-ink text-bone" aria-label="只读星史">
    <header className="flex min-h-11 flex-wrap py-1 shrink-0 items-center gap-3 border-b border-rule bg-panel px-3 font-mono text-[11px]">
      <span className="hidden items-center gap-2 border-r border-rule pr-3 text-xs font-semibold tracking-widest xl:flex">
        <Icon name="atlas" size={22}/>
      </span>
      <nav aria-label="历史视角" className="flex shrink-0 items-center border border-rule bg-ink">
        {tabs.map((name,i)=><button key={i} aria-pressed={mode===i} onClick={()=>i===2?show3D():setMode(i)}
          className={'border-r border-rule px-3 py-1 '+(mode===i?'bg-bone font-semibold text-ink':'text-stone hover:text-bone')}>{name}</button>)}
        <span className="bg-signal/15 px-3 py-1 text-signal">星史</span>
        <BranchTree {...branchProps} userToken={userToken} saveId={saveId} tick={frame?.tick??0}
          disabled={!ready} onOpen={()=>seek(index)}/>
      </nav>
      <span className="hidden max-w-36 truncate text-stone 2xl:inline">{frame?.saveName}</span>
      <strong className="ml-auto shrink-0 text-amber">{demo?'离线演示':finished?'终局复盘':'历史回看'} · 只读</strong>
      {frame && <Handbook world={frame} userToken={userToken} offline={!!demo} frames={demo}
        disabled={!ready} onOpen={()=>seek(index)}
        onLocate={p=>{setMode(0);setSelected(p.id);setCam({mode:'system',id:p.systemId})}}
        onRecall={(t,p)=>{
          seek(rows.findIndex(row=>row.tick===t))
          setMode(0)
          setSelected(p?.id)
          setCam(p ? {mode:'system',id:p.systemId} : {mode:'overview'})
        }}/>}
      {rows.length>0 && <ChronicleLibrary userToken={userToken} saveId={saveId} tick={rows[rows.length-1].tick} demoBook={demoBook}
        onOpen={()=>seek(index)} onRead={tick=>{seek(rows.findIndex(row=>row.tick===tick));setMode(0);setCam({mode:'overview'})}}/>}
      <button className="shrink-0 border border-signal px-3 py-1 text-signal hover:bg-signal hover:text-ink"
        onClick={onClose}>{finished?'返回结局':'返回现在'} →</button>
    </header>
    {error ? <div className="m-auto text-sm text-bone">{error}
      <button className="ml-3 border border-signal px-3 py-1 text-signal" onClick={state.reload}>重新载入</button>
    </div> : !frame || current<0 ? <div className="m-auto text-xs text-stone">正在读取星史…</div> : <>
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1">
          {mode===0 && <GalaxyMap2D source={{userToken,frames:demo}} pending={noDiscoveries} onRevealed={noop} world={frame}
            selectedId={planet?.id??-1} onSelect={setSelected} onEnterSystem={id=>{setSelected(id);setMode(1)}}
            cam={cam} onCamChange={setCam} queuedCommands={noOrders}/>}
          {mode===1 && planet && <SystemCorridor25D world={frame} commands={noOrders} selectedId={planet.id}
            onSelect={setSelected} onExitToGalaxy={()=>setMode(0)} onEnter3D={show3D} zoom={zoom} onZoomChange={setZoom}/>}
          {mode===2 && planet && <PlanetObservatory3D world={frame} planet={planet}
            civ={frame.visibleCivilizations.find(c=>c.id===planet.ownerCivId)}
            originView={origin===1?'system':'galaxy'} camera={camera} onCameraChange={setCamera}
            onExit={()=>setMode(origin)}/>}
          {mode!==0 && !planet && <div className="m-auto text-stone">该回合没有可见星球</div>}
          {!ready && !state.playing && <div className="absolute inset-0 z-40 grid place-items-center bg-ink/60 text-sm">
            正在读取 {tickName(rows[index].tick)}…
          </div>}
        </div>
        <HistoryPanel terrain={mode===2 && planet && <Terrain planet={planet} civ={frame.visibleCivilizations.find(c=>c.id===planet.ownerCivId)}/>} rows={rows} index={current} planet={planet} log={log} jump={jump} seek={seek}/>
      </main>
      <HistoryBar state={state} milestones={log.milestones}/>
    </>}
  </div>
}
