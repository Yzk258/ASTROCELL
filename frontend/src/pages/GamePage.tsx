import { BranchTree, type BranchAccess } from '../views/BranchTree'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  type ActionType,
  type ChronicleBook,
  type DiplomacyReply,
  type Planet,
  type PlayerCommand,
  type VisibleWorldResponse,
} from '../apis/client'
import type { Camera3D } from '../planet3d/PlanetScene3D'
import { GalaxyMap2D, type Cam2D } from '../views/GalaxyMap2D'
import { queueDiscoveries } from '../views/fogReveal'
import { Handbook } from '../views/Handbook'
import { GameHelp, EmpireStatus, Icon } from '../views/Hud'
import { Inspector } from '../views/Inspector'
import { TurnPlaybackView, type Playback } from '../views/TurnPlaybackView'
import type { TurnPlaybackControls } from '../views/turnPlayback'
import { turnAlerts, visibleEvents } from '../views/turnStatus'
import { STATE_LABELS } from '../views/atlasStyle'
import { GameSettings } from '../views/GameSettings'
import { ChronicleLibrary } from '../views/ChronicleLibrary'
import { HistoryPage } from './HistoryPage'
import { PlanetObservatory3D } from '../views/PlanetObservatory3D'
import { SystemCorridor25D } from '../views/SystemCorridor25D'

type ViewMode = 'galaxy' | 'system' | 'planet'
const VIEW_DEPTH: Record<ViewMode, number> = { galaxy: 0, system: 1, planet: 2 }

const ACTION_META: {
  id: ActionType
  label: string
  gain?: string
  cost?: string
  hint?: string
  needsTarget: 'none' | 'unowned' | 'foreign' | 'own'
}[] = [
  { id:'rest_and_develop', label:'静养民生', gain:'财力 · 科技', cost:'环境 · 矿产', needsTarget:'none' },
  { id:'build_military', label:'整军备战', gain:'战力', cost:'财力 · 环境 · 矿产', needsTarget:'none' },
  { id:'restore_eco', label:'生态修复', gain:'环境 · 稳定', cost:'财力', needsTarget:'none' },
  { id:'colonize', label:'拓荒殖民', cost:'财力 · 环境', hint:'向无主星派出舰队', needsTarget:'unowned' },
  { id:'transfer_internal', label:'文明内调拨', hint:'在己方领星之间转移物资', needsTarget:'own' },
  { id:'propose_alliance', label:'文明建交', hint:'下回合答复', needsTarget:'foreign' },
  { id:'transfer_external', label:'文明间运送', gain:'好感', needsTarget:'foreign' },
  { id:'cultural_outreach', label:'文化辐射', hint:'劝服对方和平臣服', needsTarget:'foreign' },
  { id:'declare_war', label:'发动战争', hint:'夺取目标星球的控制权', needsTarget:'foreign' },
]

const ENDING_INFO: Record<string, { title: string; desc: string }> = {
  dominion: { title: '结局 1 · 统治结局', desc: '武力征服或文化领导力臣服，星海共主！' },
  chaos: { title: '结局 2 · 混沌结局', desc: '内忧外患或环境崩盘，母星彻底毁灭。' },
  as_before: { title: '结局 3 · 一切如初结局', desc: '漫长岁月未曾接触任何外星文明，星际交融如大梦一场。' },
  grand_unity: { title: '结局 4 · 文明大团结结局', desc: '你与宇宙中所有现存独立外星文明成功建交，星际大同！' },
  utopian_illusion: { title: '结局 5 · 乌托邦式幻想结局', desc: '信任错付，母星在曾建交盟友的背刺战火中沦陷。' },
  poetry: { title: '结局 6 · 诗歌结局', desc: '未竟霸业亦未消亡，在璀璨星河中书写了属于自己的独特史诗。' },
}

export function GamePage({
  userToken,
  initialWorld,
  onEnterBranch,
  branchAccess,
  onBackToLobby,
  preview = false,
  exampleWorld,
  demoHistory,
  demoBook,
}: {
  userToken: string
  initialWorld: VisibleWorldResponse
  onEnterBranch: (world:VisibleWorldResponse)=>void
  branchAccess?: BranchAccess
  onBackToLobby: () => void
  preview?: boolean
  exampleWorld?: VisibleWorldResponse
  demoHistory?: VisibleWorldResponse[]
  demoBook?: ChronicleBook
}) {
  const [storedWorld, setWorld] = useState<VisibleWorldResponse>(initialWorld)
  const [historyTarget,setHistoryTarget] = useState<Planet>()
  const [historyTick, setHistoryTick] = useState<number>()
  const [endingDismissed,setEndingDismissed] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [example, setExample] = useState(false)
  const world = preview && example && exampleWorld ? exampleWorld : storedWorld
  const home = initialWorld.visiblePlanets.find(p => p.isHomeworld && p.ownerCivId === initialWorld.playerCivId)
    ?? initialWorld.visiblePlanets[0]
  const [selectedId, setSelectedId] = useState<number>(home?.id ?? 0)
  const [scope,inspect] = useState<'planet'|'system'|'empire'>('planet')
  const [immersive,setImmersive] = useState(()=>window.innerWidth<768)
  const eventRef = useRef<HTMLDetailsElement>(null)
  const requestsRef = useRef<HTMLDivElement>(null)
  const [settlement,setSettlement] = useState<VisibleWorldResponse['recentEvents']>()
  const [viewMode, setViewMode] = useState<ViewMode>('galaxy')
  const [originView, setOriginView] = useState<'galaxy' | 'system'>('galaxy')
  const [transitionDir, setTransitionDir] = useState<'dive' | 'pull'>('dive')
  const [transitionSeq, setTransitionSeq] = useState(0)

  const [pending, setPending] = useState<number[]>([])
  const consumeDiscoveries = useCallback(() => setPending([]), [])
  const [cam2D, setCam2D] = useState<Cam2D>(home ? { mode: 'system', id: home.systemId } : { mode: 'overview' })
  const [zoom25D, setZoom25D] = useState<number>(1)
  const [cam3D, setCam3D] = useState<Camera3D>({ azimuth: 0.55, elevation: 0.24, distance: 4.5 })

  const [queuedCommands, setQueuedCommands] = useState<Record<number, PlayerCommand>>({})
  const [replies, setReplies] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [playback,setPlayback] = useState<Playback>()
  const playbackControls = useRef<TurnPlaybackControls>(null)
  const finishPlayback = useCallback(()=>{
    if(!playback) return
    if(!preview) {
      const {before,result}=playback
      setPending(ids=>queueDiscoveries(ids,before,result.world))
      setSettlement(visibleEvents(result.world,result.turnEvents))
      setWorld(result.world)
      setQueuedCommands({})
      setReplies({})
    }
    setPlayback(undefined)
    setBusy(false)
  },[playback,preview])
  const [error, setError] = useState<string | null>(null)

  const transitionTo = useCallback(
    (next: ViewMode) => {
      inspect('planet')
      if (next === viewMode) return
      setTransitionDir(VIEW_DEPTH[next] >= VIEW_DEPTH[viewMode] ? 'dive' : 'pull')
      setTransitionSeq((s) => s + 1)
      setViewMode(next)
    },
    [viewMode],
  )

  const enterSystem = useCallback((planetId?: number) => {
    if (planetId !== undefined) setSelectedId(planetId)
    transitionTo('system')
  }, [transitionTo])

  const exitToGalaxy = useCallback(() => {
    transitionTo('galaxy')
  }, [transitionTo])

  const enterPlanet3D = useCallback(
    (planetId?: number) => {
      if (typeof planetId === 'number') setSelectedId(planetId)
      if (viewMode !== 'planet') setOriginView(viewMode)
      transitionTo('planet')
    },
    [transitionTo, viewMode],
  )

  const exitPlanet3D = useCallback(() => {
    transitionTo(originView)
  }, [originView, transitionTo])

  useEffect(() => {
    if (historyOpen || busy) return
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || e.defaultPrevented) return
      if (e.key==='Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.target===document.body) {
        e.preventDefault()
        if(!e.repeat) setImmersive(v=>!v)
        return
      }
      if (e.key !== 'Escape') return
      if (viewMode === 'planet') exitPlanet3D()
      else if (viewMode === 'system') exitToGalaxy()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [historyOpen, busy, viewMode, exitPlanet3D, exitToGalaxy])

  const branchProps = {access:branchAccess,onEnter:onEnterBranch,
    hasOrders:Object.keys(queuedCommands).length>0 || Object.keys(replies).length>0}
  if (historyOpen) return (
    <HistoryPage branchProps={branchProps} userToken={userToken} saveId={storedWorld.saveId} demo={demoHistory}
      initialTick={historyTick} initialTarget={historyTarget} demoBook={demoBook}
      onClose={() => {setHistoryOpen(false);setHistoryTick(undefined);setHistoryTarget(undefined)}} finished={!!storedWorld.ending}/>
  )

  const showEnding = !!world.ending && !endingDismissed
  const settings = <GameSettings userToken={userToken} saveId={storedWorld.saveId} preview={preview} />
  const library = <ChronicleLibrary expandedLabel={showEnding} userToken={userToken} saveId={world.saveId} tick={world.tick}
    demoBook={demoBook} onRead={busy?undefined:t=>{setHistoryTick(t);setHistoryOpen(true)}}/>
  const civById = new Map(world.visibleCivilizations.map((c) => [c.id, c]))
  const planetById = new Map(world.visiblePlanets.map((p) => [p.id, p]))
  const playerCiv = civById.get(world.playerCivId)
  const selectedPlanet: Planet | null = planetById.get(selectedId) ?? world.visiblePlanets[0] ?? null
  const isPlayerOwned = selectedPlanet !== null && selectedPlanet.ownerCivId === world.playerCivId

  const currentCmd: PlayerCommand = selectedPlanet
    ? queuedCommands[selectedPlanet.id] ?? {
        planetId: selectedPlanet.id,
        action: 'rest_and_develop',
        targetPlanetId: null,
      }
    : { planetId: -1, action: 'rest_and_develop', targetPlanetId: null }

  const selectedActionMeta = ACTION_META.find((a) => a.id === currentCmd.action) ?? ACTION_META[0]

  const validTargets = selectedPlanet
    ? world.visiblePlanets.filter((p) => {
        if (p.id === selectedPlanet.id) return false
        if (selectedActionMeta.needsTarget === 'unowned') {
          return (
            p.ownerCivId === null &&
            (p.state === 'barren' ||
              p.state === 'primitive' ||
              (p.state === 'ruins' && (playerCiv?.techTier ?? 1) >= 3))
          )
        }
        if (selectedActionMeta.needsTarget === 'own') {
          return p.ownerCivId === world.playerCivId
        }
        if (selectedActionMeta.needsTarget === 'foreign') {
          return p.ownerCivId !== null && p.ownerCivId !== world.playerCivId && p.state === 'active_civ'
        }
        return false
      })
    : []

  const setCommandForSelected = (patch: Partial<PlayerCommand>) => {
    if (!selectedPlanet) return
    setQueuedCommands((prev) => ({
      ...prev,
      [selectedPlanet.id]: { ...currentCmd, ...patch, planetId: selectedPlanet.id },
    }))
  }

  const handleToggleAuto = async (planet: Planet) => {
    setBusy(true)
    setError(null)
    try {
      const next = await api.toggleAutoManage(userToken, world.saveId, planet.id, !planet.isAutoManaged)
      setWorld(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : '切换托管失败')
    } finally {
      setBusy(false)
    }
  }

  const handleEndTurn = async () => {
    if(busy || preview || world.ending) return
    setBusy(true)
    setError(null)
    try {
      const cmds = Object.values(queuedCommands)
      const dipReplies: DiplomacyReply[] = world.incomingRequests.map((r) => ({
        requestId: r.id,
        accept: replies[r.id] ?? true,
      }))
      const res = await api.advanceTurn(userToken, world.saveId, world.tick, cmds, dipReplies)
      setPlayback({before:world,result:res,selected:selectedId})
    } catch (e) {
      setError(e instanceof Error ? e.message : '推进回合失败')
      setBusy(false)
    }
  }

  const handleAcceptIsolationEnding = async () => {
    setBusy(true)
    try {
      const next = await api.triggerIsolationEnding(userToken, world.saveId)
      setPending([])
      setSettlement(undefined)
      setQueuedCommands({})
      setReplies({})
      setWorld(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : '结算失败')
    } finally {
      setBusy(false)
    }
  }

  const selectedCiv =
    selectedPlanet && selectedPlanet.ownerCivId !== null
      ? civById.get(selectedPlanet.ownerCivId)
      : undefined
  const pendingReplies = world.ending ? 0 : world.incomingRequests.length
  const unanswered = world.incomingRequests.filter(r=>replies[r.id]===undefined).length
  const events = settlement ?? world.recentEvents.filter(ev=>ev.tick===world.tick)
  const alerts = turnAlerts(events)
  const showUpdates = (requests:boolean)=>{
    setImmersive(false)
    requestAnimationFrame(()=>{
      if(!requests && eventRef.current) eventRef.current.open=true
      const target = requests ? requestsRef.current : eventRef.current
      target?.scrollIntoView({block:'nearest'})
    })
  }
  const selectPlanet = (id:number)=>{
    setSelectedId(id)
    inspect('planet')
  }
  const inspectMap = (id:number|null)=>{
    if(id===null) inspect('empire')
    else {
      const member=world.visiblePlanets.find(p=>p.systemId===id)
      if(!member) return
      if(selectedPlanet?.systemId!==id) setSelectedId(member.id)
      inspect('system')
    }
  }
  const exploration = {userToken,frames:example ? undefined : demoHistory}
  const requests = pendingReplies>0 && (
    <div ref={requestsRef} className="px-4 py-3 text-xs">
      <div className="font-mono text-[10px] tracking-widest text-amber">
        外交请求 ({world.incomingRequests.length})
      </div>
      <div className="mt-2 space-y-2">
        {world.incomingRequests.map((req) => {
          const accepted = replies[req.id] ?? true
          return (
            <div key={req.id} className="border border-amber/40 bg-ink p-2.5">
              <div>
                <strong>{civById.get(req.fromCivId)?.name ?? '外星文明'}</strong> 发起
                {req.kind === 'alliance' ? '「文明建交」' : '「物资互助」'}请求
              </div>
              {!preview && <div className="mt-2 grid grid-cols-2 border border-rule font-mono text-[11px]">
                <button
                  disabled={busy} aria-pressed={accepted} onClick={() => setReplies((r) => ({ ...r, [req.id]: true }))}
                  className={
                    'border-r border-rule py-1 ' +
                    (accepted ? 'bg-sage font-semibold text-ink' : 'text-stone')
                  }
                >
                  {replies[req.id]===undefined?'同意（默认）':'同意'}
                </button>
                <button
                  disabled={busy} aria-pressed={!accepted} onClick={() => setReplies((r) => ({ ...r, [req.id]: false }))}
                  className={
                    'py-1 ' + (!accepted ? 'bg-crimson font-semibold text-ink' : 'text-stone')
                  }
                >
                  拒绝
                </button>
              </div>}
            </div>
          )
        })}
      </div>
    </div>
  )

  const playerManualPlanets = world.visiblePlanets.filter(
    (p) => p.ownerCivId === world.playerCivId && !p.isAutoManaged,
  )

  const enterClass =
    transitionSeq === 0 ? '' : transitionDir === 'dive' ? 'view-enter-dive' : 'view-enter-pull'

  return (
    <div className="flex h-dvh min-h-[480px] flex-col bg-[#0b0d10] text-bone">
      <header className="z-30 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-y-1 border-b border-rule-strong bg-panel px-3 py-1 text-xs">
        <nav className="flex items-center gap-1" aria-label="视角切换">
          <span className="mr-3 hidden border-r border-rule-strong pr-4 text-signal md:inline-flex" title="星胞 · Astrocell"><Icon name="atlas" size={23}/></span>
          {([['galaxy','银河','2D'],['system','往来','2.5D'],['planet','星球','3D']] as const).map(([mode,label,unit])=>
            <button key={mode} title={label+' '+unit} aria-pressed={mode===viewMode}
              onClick={()=>mode==='galaxy'?exitToGalaxy():mode==='system'?enterSystem():enterPlanet3D()}
              className={'h-8 whitespace-nowrap px-3 font-semibold '+(mode===viewMode?'bg-bone text-ink':'text-[#aeb6c1] hover:bg-rule hover:text-white')}>
              {label}
            </button>)}
          <button className="h-8 border-l border-rule-strong px-3 text-amber hover:bg-rule" disabled={busy}
            onClick={()=>setHistoryOpen(true)}>星史</button>
          <BranchTree {...branchProps} userToken={userToken} saveId={world.saveId} tick={world.tick} disabled={busy}/>
        </nav>
        <div className="ml-auto flex items-center gap-0.5 xl:gap-1.5">
          {preview && exampleWorld && <button aria-pressed={example} className="mr-2 border border-amber/60 px-2 py-1 text-amber"
            onClick={()=>{setExample(!example);setSelectedId(home?.id??0);setZoom25D(1);enterSystem()}}>
            {example?'还原快照':'演示往来'}
          </button>}
          {playerCiv && <EmpireStatus civ={playerCiv}/>}
          <span className="mx-1 h-5 border-r border-rule-strong"/>
          <Handbook world={world} {...exploration} offline={preview} disabled={busy}
            onLocate={p=>{selectPlanet(p.id);setCam2D({mode:'system',id:p.systemId});exitToGalaxy()}}
            onRecall={(t,p)=>{setHistoryTarget(p);setHistoryTick(t);setHistoryOpen(true)}}/>
          {!showEnding && library}
          <GameHelp demo={preview && <div className="mt-3 border-t border-rule pt-2">
            <p>{exampleWorld?'「演示往来」可查看建交、运送与交战示例。':'离线分支仅供回看，刷新后清空。'}</p>
            <button className="mt-2 text-[#93ceef]" onClick={()=>{
              selectPlanet(home?.id??0);setCam2D({mode:'overview'})
              setPending(world.visibleSystems.filter(s=>s.id!==home?.systemId).map(s=>s.id));exitToGalaxy()
            }}>演示迷雾消散 →</button></div>}/>
          {!world.ending && settings}
          <button disabled={busy} className="hud-button" aria-label={preview?'重置演示':'存档大厅'} title={preview?'重置演示':'存档大厅'} onClick={onBackToLobby}>
            <Icon name={preview?'reset':'home'}/>
          </button>
          {immersive && <button className="hud-button" title="展开资料面板 · Tab" aria-label="展开资料面板"
            onClick={()=>setImmersive(false)}><span className="rotate-180 text-signal"><Icon name="panel"/></span></button>}
        </div>
      </header>

      {/* Error & Tick 30 Isolation Warning Strip */}
      {error && (
        <div className="border-b border-crimson bg-crimson/15 px-4 py-1.5 font-mono text-xs text-crimson">
          {error}
        </div>
      )}
      {world.isolationWarning && !world.ending && (
        <div className="flex items-center justify-between border-b border-amber bg-amber/15 px-4 py-1.5 font-mono text-xs text-amber">
          <span>
            【孤岛预警】已达第 {world.tick} 回合仍未接触任何外星文明（孤岛阈值 {world.isolationThreshold}）。可继续探索或提前结算「一切如初结局」。
          </span>
          <button
            disabled={busy} onClick={handleAcceptIsolationEnding}
            className="border border-amber bg-amber px-2.5 py-0.5 font-semibold text-ink"
          >
            提前结算孤岛结局
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Viewport with Directional Optical Transitions & 1px Reticle Sweep */}
        <div className="relative flex min-w-0 flex-1 overflow-hidden">
          <div
            key={`${viewMode}-${transitionSeq}`}
            className={`flex min-w-0 flex-1 overflow-hidden ${enterClass}`}
          >
            {viewMode === 'galaxy' && (
              <GalaxyMap2D source={exploration} onInspect={inspectMap}
                inspectSystem={scope==='planet'?undefined:scope==='system'?selectedPlanet?.systemId:null}
                pending={pending}
                onRevealed={consumeDiscoveries}
                world={world}
                selectedId={selectedPlanet?.id??selectedId}
                onSelect={selectPlanet}
                onEnterSystem={enterSystem}
                cam={cam2D}
                onCamChange={setCam2D}
                queuedCommands={queuedCommands}
              />
            )}
            {viewMode === 'system' && (
              <SystemCorridor25D
                key={example ? 'example' : 'game'}
                world={world}
                commands={queuedCommands}
                selectedId={selectedPlanet?.id??selectedId}
                onSelect={selectPlanet}
                onExitToGalaxy={exitToGalaxy}
                onEnter3D={enterPlanet3D}
                zoom={zoom25D}
                onZoomChange={setZoom25D}
              />
            )}
            {viewMode === 'planet' && selectedPlanet && (
              <PlanetObservatory3D
                world={world}
                planet={selectedPlanet}
                civ={selectedCiv}
                originView={originView}
                camera={cam3D}
                onCameraChange={setCam3D}
                onExit={exitPlanet3D}
              />
            )}
          </div>

          {transitionSeq > 0 && (
            <div
              key={`reticle-${transitionSeq}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 flex motion-reduce:hidden items-center justify-center overflow-hidden"
            >
              <div
                className={`relative size-64 border border-signal/70 ${
                  transitionDir === 'dive' ? 'reticle-dive' : 'reticle-pull'
                }`}
              >
                <span className="absolute top-1/2 -left-8 h-px w-8 bg-signal/70" />
                <span className="absolute top-1/2 -right-8 h-px w-8 bg-signal/70" />
                <span className="absolute -top-8 left-1/2 h-8 w-px bg-signal/70" />
                <span className="absolute -bottom-8 left-1/2 h-8 w-px bg-signal/70" />
              </div>
            </div>
          )}
        </div>

        {!immersive && <Inspector world={world} planet={selectedPlanet} scope={scope} three={viewMode==='planet'}
          close={()=>setImmersive(true)} inspect={inspect} requests={requests} events={events} eventRef={eventRef}
          onHistory={busy?undefined:()=>{setHistoryTick(world.tick);setHistoryOpen(true)}}
          select={p=>{selectPlanet(p.id);setCam2D({mode:'system',id:p.systemId})}}>
          {!preview && selectedPlanet && isPlayerOwned && !world.ending && (
            <div className="px-4 py-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold tracking-wider text-bone">
                  本回合指令
                </span>
                <button
                  aria-label="自动托管" title="切换自动托管" disabled={busy} aria-pressed={selectedPlanet.isAutoManaged}
                  onClick={() => handleToggleAuto(selectedPlanet)}
                  className={
                    'border px-2 py-0.5 font-mono text-[10px] ' +
                    (selectedPlanet.isAutoManaged
                      ? 'border-amber bg-amber text-ink font-semibold'
                      : 'border-rule bg-ink text-stone hover:text-bone')
                  }
                >
                  {selectedPlanet.isAutoManaged ? '托管已开' : '托管已关'}
                </button>
              </div>

              {selectedPlanet.isAutoManaged ? (
                <p className="mt-2 border border-rule bg-ink p-2.5 font-mono text-[11px] text-stone">
                  回合结束时按文明倾向自动行动。
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  <select aria-label="本回合指令" disabled={busy}
                    value={currentCmd.action}
                    onChange={(e) =>
                      setCommandForSelected({
                        action: e.target.value as ActionType,
                        targetPlanetId: null,
                      })
                    }
                    className="w-full border border-rule bg-ink px-2.5 py-2 text-xs text-bone focus:border-signal focus:outline-none"
                  >
                    {ACTION_META.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#aeb8c3]">
                    {selectedActionMeta.gain && <span className="text-[#91ce91]">↑ {selectedActionMeta.gain}</span>}
                    {selectedActionMeta.cost && <span className="text-[#f29783]">↓ {selectedActionMeta.cost}</span>}
                    {selectedActionMeta.hint}
                  </div>
                  {selectedActionMeta.needsTarget !== 'none' && (
                    <div>
                      <label className="block font-mono text-[10px] text-stone">
                        目标星球
                      </label>
                      {validTargets.length === 0 ? (
                        <div className="mt-1 border border-rule bg-ink px-2.5 py-1.5 font-mono text-[11px] text-amber">
                          当前视野内暂无可选目标
                        </div>
                      ) : (
                        <select aria-label="目标星球" disabled={busy}
                          value={currentCmd.targetPlanetId ?? ''}
                          onChange={(e) =>
                            setCommandForSelected({
                              targetPlanetId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="mt-1 w-full border border-rule bg-ink px-2.5 py-1.5 text-xs text-bone"
                        >
                          <option value="">-- 请选择目标星球 --</option>
                          {validTargets.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({STATE_LABELS[t.state]} · 矿{Math.round(t.mineral)} · 战{Math.round(t.militaryPower)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Inspector>}
      </main>

      <footer className="z-20 flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-t border-rule-strong bg-panel px-3 py-1 text-xs">
        <span className="shrink-0 font-mono font-semibold text-signal">T{String(world.tick).padStart(3,'0')} / {world.maxTicks}</span>
        <div role="progressbar" aria-label="回合进度" aria-valuenow={world.tick} aria-valuemin={0} aria-valuemax={world.maxTicks}
          className="mx-2 hidden h-1 w-[15vw] max-w-56 bg-rule-strong sm:block">
          <div className="h-full bg-signal" style={{width:100*world.tick/world.maxTicks+'%'}}/>
        </div>
        <BranchTree {...branchProps} userToken={userToken} saveId={world.saveId} tick={world.tick} branchName={world.saveName} disabled={busy}/>
        {world.ending ? <span className="text-stone">终局 · 只读</span> :
          <span className="hidden text-stone lg:inline">手动 {playerManualPlanets.length}</span>}
        <div className="ml-auto flex items-center gap-2">
          {pendingReplies>0 && <button className="border border-amber/60 px-2 py-1 text-amber" onClick={()=>showUpdates(true)}>
            {unanswered?'待答复 '+unanswered:'已答复 '+pendingReplies}
          </button>}
          {alerts.length>0 && <button onClick={()=>showUpdates(false)} title={alerts.join(' · ')}
            className="text-[#ffab7a]">{alerts[0]}{alerts.length>1?' +'+(alerts.length-1):''}</button>}
          <button aria-label="本回合事件" title="本回合事件" className="hud-button" onClick={()=>showUpdates(false)}>
            <Icon name="bell"/>{events.length}
          </button>
        </div>
        {preview && !world.ending && demoHistory?.[2] && <button disabled={busy}
          className="border border-signal/70 px-3 py-1.5 text-signal hover:bg-panel-alt" title="播放录制的第 2 回合，不改变当前快照"
          onClick={()=>{
            const next=demoHistory[2]
            setBusy(true)
            setPlayback({before:demoHistory[1],result:{world:next,turnEvents:next.recentEvents},selected:selectedId})
          }}>演示回合</button>}
        {world.ending ? <button className="shrink-0 border border-signal px-4 py-1.5 text-signal hover:bg-signal hover:text-ink"
          onClick={()=>setEndingDismissed(false)}>查看结局</button> : preview ? <span className="shrink-0 text-amber">离线 · 只读</span> : <button
          disabled={busy || world.ending !== null}
          onClick={handleEndTurn}
          className="shrink-0 bg-signal px-4 py-1.5 font-semibold text-ink hover:brightness-110"
        >
          {busy ? '结算中…' : '结束回合 →'}
        </button>}
      </footer>

      {playback && <TurnPlaybackView playback={playback} onFinish={finishPlayback} ref={playbackControls}/>}

      {/* 6-Ending Overlay Modal */}
      {showEnding && world.ending && (
        <dialog ref={node=>{if (node && !node.open) node.showModal()}} aria-label="对局结局"
          onCancel={()=>setEndingDismissed(true)}
          className="fixed inset-0 m-auto w-[min(94vw,470px)] border border-signal bg-panel p-6 text-bone backdrop:bg-black/80">
            <button className="absolute top-3 right-3 size-8 text-xl text-stone hover:text-bone"
              aria-label="关闭结局" onClick={()=>setEndingDismissed(true)}>×</button>
            <div className="font-mono text-[10px] tracking-widest text-signal">
              TIMELINE CONCLUDED // TICK {world.tick}
            </div>
            <h2 className="mt-2 text-2xl font-bold text-bone">
              {ENDING_INFO[world.ending]?.title ?? world.ending}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone">
              {ENDING_INFO[world.ending]?.desc}
            </p>
            <button onClick={()=>setEndingDismissed(true)}
              className="mt-6 w-full bg-signal py-2.5 text-sm font-semibold text-ink hover:brightness-110">查看终局星图 →</button>
            <div className="mt-3 flex flex-wrap justify-between gap-2 font-mono text-xs">
              {library}
              <button className="border border-signal px-4 py-2 text-signal" onClick={() => setHistoryOpen(true)}>星史复盘</button>
              <button onClick={onBackToLobby} className="border border-rule-strong px-4 py-2 text-bone hover:bg-panel-alt">
                返回存档大厅
              </button>
            </div>
        </dialog>
      )}
    </div>
  )
}
