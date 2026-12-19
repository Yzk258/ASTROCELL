import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  Civilization,
  Planet,
  PlayerCommand,
  VisibleWorldResponse,
} from '../apis/client'
import { CameraButtons, Exploration, MapLegend, type ExplorationSource } from './MapLegend'
import { planetColor, systemColor, taskColor } from './atlasStyle'
import { planetFloat } from './planetFloat'
import { CosmicBackdrop } from '../components/CosmicBackdrop'
import {
  buildFloatingPath,
  buildIsoDistanceEnvelope,
} from './systemBoundary'

import { constrain, resolveView, routeStyle, zoomAt, type Cam2D } from './galaxyViewport'
import { GalaxyFog } from './GalaxyFog'
import { useFogReveal } from './useFogReveal'
import { edgeVisibility } from './fogReveal'
import { GalaxyLabels, nodeRadius } from './GalaxyLabels'
export type { Cam2D } from './galaxyViewport'

type GalaxyMap2DProps = {
  world: VisibleWorldResponse
  source: ExplorationSource
  onInspect?: (id:number|null)=>void
  inspectSystem?: number|null
  selectedId: number
  onSelect: (id: number) => void
  onEnterSystem: (id: number) => void
  cam: Cam2D
  onCamChange: (cam: Cam2D) => void
  pending: number[]
  onRevealed: () => void
  queuedCommands: Record<number, PlayerCommand>
}

export function GalaxyMap2D({
  world, source, onInspect, inspectSystem,
  selectedId,
  onSelect,
  onEnterSystem,
  cam,
  onCamChange,
  queuedCommands,
  pending,
  onRevealed,
}: GalaxyMap2DProps) {
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const { reveals, starts, waveTime, discoveries, dismiss } = useFogReveal(world.visibleSystems, pending, onRevealed)
  const edgeOpacity = (a: Planet,b: Planet) => edgeVisibility(reveals,a.systemId,b.systemId)
  const viewport = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({width: 1, height: 1})
  const press = useRef<{x:number;y:number;system:number|null}|null>(null)
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  useLayoutEffect(() => {
    const el = viewport.current!
    const measure = () => setSize({width: Math.max(1, el.clientWidth), height: Math.max(1, el.clientHeight)})
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const planetById = useMemo(
    () => new Map<number, Planet>(world.visiblePlanets.map((p) => [p.id, p])),
    [world.visiblePlanets],
  )
  const civById = useMemo(
    () => new Map<number, Civilization>(world.visibleCivilizations.map((c) => [c.id, c])),
    [world.visibleCivilizations],
  )
  const selectedPlanet = inspectSystem!==undefined ? null : planetById.get(selectedId) ?? world.visiblePlanets[0] ?? null
  const activeSys = world.visibleSystems.find(s=>s.id===(inspectSystem??planetById.get(selectedId)?.systemId)) ?? world.visibleSystems[0]

  // Hidden systems never participate in framing or label placement.
  const visibleEnvelopes = useMemo(() => {
    return world.visibleSystems.map((sys) => {
      const pts = sys.planetIds
        .map((id) => planetById.get(id))
        .filter((p): p is Planet => Boolean(p))
        .map((p) => ({ x: p.x, y: p.y }))
      const samples = buildIsoDistanceEnvelope(pts.length > 0 ? pts : [{ x: sys.x, y: sys.y }], 36)
      return { sys, samples }
    })
  }, [world.visibleSystems, planetById])

  const connectedEdges = selectedPlanet
    ? world.visibleEdges.filter(
        (e) =>
          (e.fromPlanetId === selectedPlanet.id || e.toPlanetId === selectedPlanet.id) &&
          planetById.has(e.fromPlanetId) &&
          planetById.has(e.toPlanetId),
      )
    : []
  const connectedIds = new Set(connectedEdges.flatMap((e) => [e.fromPlanetId, e.toPlanetId]))
  const connectedEdgeIds = new Set(connectedEdges.map((e) => e.id))

  const { camera, min, max } = useMemo(
    () => resolveView(cam, world.visiblePlanets, size), [cam, world.visiblePlanets, size])
  const invScale = 1 / camera.scale
  const viewWidth = size.width * invScale
  const viewHeight = size.height * invScale
  const left = camera.x - viewWidth / 2
  const top = camera.y - viewHeight / 2
  const zoom = camera.scale / min
  const { weight, spacing, trackGap } = routeStyle(zoom)
  const markerScale = spacing * invScale
  const applyZoom = (factor: number, anchor = {x:size.width / 2, y:size.height / 2}) => {
    const scale = Math.max(min, Math.min(max, camera.scale * factor))
    if (scale <= min) return onCamChange({ mode: 'overview' })
    const next = zoomAt(camera, scale, anchor, size)
    onCamChange({ mode:'manual', ...constrain(next, world.visiblePlanets, size, min, max) })
  }
  const centerSystem = () => {
    if (activeSys) onCamChange({mode:'system', id:activeSys.id})
  }

  return (
    <section
      className="relative min-w-0 flex-1 overflow-hidden bg-[#06080c] select-none"
      aria-label="银河 2D 星图"
    >
      <CosmicBackdrop
        morphology={activeSys?.morphology ?? 'spiral'}
        offsetX={(world.worldWidth / 2 - camera.x) * .5}
        offsetY={(world.worldHeight / 2 - camera.y) * .5}
        zoom={Math.min(zoom, 4)}
      />
      <div className="obs-grid pointer-events-none absolute inset-0 opacity-60" />

      <div
        ref={viewport}
        className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing"
        onWheel={(e) => {
          if (e.ctrlKey || !e.deltaY) return
          const rect = e.currentTarget.getBoundingClientRect()
          const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1)
          applyZoom(Math.exp(-Math.max(-.25, Math.min(.25, delta * .002))), {
            x: (e.clientX - rect.left) * size.width / rect.width,
            y: (e.clientY - rect.top) * size.height / rect.height,
          })
        }}
        onPointerDown={(e) => {
          const target = e.target as Element
          press.current=null
          if(target.closest('[data-star-node]') || e.button!==0) return
          const id=target.closest('[data-system-edge]')?.getAttribute('data-system-edge')
          press.current={x:e.clientX,y:e.clientY,system:id==null?null:Number(id)}
          if(camera.scale<=min) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragRef.current = { x: e.clientX, y: e.clientY, px: camera.x, py: camera.y }
        }}
        onPointerUp={e=>{
          const p=press.current
          if(p && Math.hypot(e.clientX-p.x,e.clientY-p.y)<4) onInspect?.(p.system)
          press.current=null
        }}
        onLostPointerCapture={() => {
          dragRef.current = null
        }}
        onPointerMove={(e) => {
          const d = dragRef.current
          if (!d) return
          const next = {
            x: d.px - (e.clientX - d.x) * invScale,
            y: d.py - (e.clientY - d.y) * invScale,
            scale: camera.scale,
          }
          onCamChange({ mode:'manual', ...constrain(next, world.visiblePlanets, size, min, max) })
        }}
      >
          <svg viewBox={`${left} ${top} ${viewWidth} ${viewHeight}`} className="absolute inset-0 size-full">
            {/* 1. Visible Star Systems: Constant-Distance Minkowski Floating Organic Envelopes */}
            {visibleEnvelopes.map(({ sys, samples }) => {
              const strokeColor = systemColor(sys,civById)
              const innerPath = buildFloatingPath(samples, waveTime, sys.id * 1.7, 3.0, 0)
              const outerEchoPath = buildFloatingPath(samples, waveTime * 0.85, sys.id * 1.7 + 2.1, 3.8, 7.5)

              return (
                <g key={`sys-${sys.id}`} opacity={reveals.get(sys.id)?.stars}>
                  {/* Outer floating harmonic echo contour */}
                  <path
                    d={outerEchoPath}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity="0.22"
                    strokeWidth={0.9 * spacing}
                    strokeDasharray={`${3 * spacing} ${5 * spacing}`}
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* Primary constant-distance iso-clearance envelope */}
                  <path
                    d={innerPath}
                    fill={strokeColor}
                    fillOpacity="0.055"
                    stroke={strokeColor}
                    strokeOpacity={inspectSystem===sys.id?1:sys.isContested ? 0.78 : 0.48}
                    strokeWidth={(inspectSystem===sys.id?2.4:sys.isContested ? 1.5 : 1.15) * spacing}
                    vectorEffect="non-scaling-stroke"
                  />
                  {onInspect && <path d={innerPath} data-system-edge={sys.id} fill="none" stroke="transparent" strokeWidth="12"
                    vectorEffect="non-scaling-stroke" className="cursor-pointer"><title>{sys.name}</title></path>}
                </g>
              )
            })}

            {/* 3. Background Non-Selected Edges */}
            {world.visibleEdges.map((edge) => {
              if (connectedEdgeIds.has(edge.id)) return null
              const A = planetById.get(edge.fromPlanetId)
              const B = planetById.get(edge.toPlanetId)
              if (!A || !B) return null
              return (
                <line
                  key={`bg-${edge.id}`} opacity={edgeOpacity(A,B)}
                  x1={A.x}
                  y1={A.y}
                  x2={B.x}
                  y2={B.y}
                  stroke={edge.isInterSystem ? '#5798c4' : '#ebe7df'}
                  strokeOpacity={edge.isInterSystem ? 0.35 : 0.19}
                  strokeWidth={(edge.isInterSystem ? 1 : 0.85) * weight}
                  strokeDasharray={edge.isInterSystem ? `${4 * spacing} ${4 * spacing}` : undefined}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}

            {/* 4. Illuminated Connected Edges for Selected Planet */}
            {selectedPlanet &&
              connectedEdges.map((edge) => {
                const otherId = edge.fromPlanetId === selectedPlanet.id ? edge.toPlanetId : edge.fromPlanetId
                const nb = planetById.get(otherId)
                if (!nb) return null
                const dx = nb.x - selectedPlanet.x
                const dy = nb.y - selectedPlanet.y
                const len = Math.max(1, Math.hypot(dx, dy))
                const trackOffset = Math.min(4.5, trackGap * invScale)
                const nx = (-dy / len) * trackOffset
                const ny = (dx / len) * trackOffset

                const trackA = `M ${selectedPlanet.x + nx} ${selectedPlanet.y + ny} L ${nb.x + nx} ${nb.y + ny}`
                const trackB = `M ${nb.x - nx} ${nb.y - ny} L ${selectedPlanet.x - nx} ${selectedPlanet.y - ny}`
                const activeTask = world.visibleTasks.find(
                  (t) =>
                    (t.fromPlanetId === selectedPlanet.id && t.toPlanetId === nb.id) ||
                    (t.fromPlanetId === nb.id && t.toPlanetId === selectedPlanet.id),
                )
                const activeWar = world.visibleWars.find(
                  (w) =>
                    (w.attackerPlanetId === selectedPlanet.id && w.defenderPlanetId === nb.id) ||
                    (w.attackerPlanetId === nb.id && w.defenderPlanetId === selectedPlanet.id),
                )

                return (
                  <g key={`focus-${edge.id}`} opacity={edgeOpacity(selectedPlanet,nb)}>
                    <path
                      d={trackA}
                      fill="none"
                      stroke={activeWar ? '#c94c4c' : activeTask ? taskColor(activeTask.kind) : '#df6b35'}
                      strokeWidth={(activeWar || activeTask ? 1.8 : 1.15) * weight}
                      strokeOpacity={activeWar || activeTask ? 0.92 : 0.78}
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d={trackB}
                      fill="none"
                      stroke="#5798c4"
                      strokeWidth={weight}
                      strokeDasharray={`${2 * spacing} ${3 * spacing}`}
                      strokeOpacity="0.86"
                      vectorEffect="non-scaling-stroke"
                    />
                    {/* Tasks already have a direction-aware marker on their own path. */}
                    {activeWar && (
                      <rect
                        x={-3.5 * markerScale}
                        y={-2 * markerScale}
                        width={7 * markerScale}
                        height={4 * markerScale}
                        fill="#c94c4c"
                      >
                        <animateMotion path={trackA} dur="2.4s" repeatCount="indefinite" rotate="auto" />
                      </rect>
                    )}
                    {nb.state === 'active_civ' && (
                      <circle r={2.2 * markerScale} fill="#5798c4">
                        <animateMotion path={trackB} dur="4.2s" repeatCount="indefinite" />
                      </circle>
                    )}
                  </g>
                )
              })}

            {/* 5. Global Active Tasks & Wars */}
            {world.visibleTasks.map((task) => {
              const A = planetById.get(task.fromPlanetId)
              const B = planetById.get(task.toPlanetId)
              if (!A || !B) return null
              const color = taskColor(task.kind)
              const path = `M ${A.x} ${A.y} L ${B.x} ${B.y}`
              return (
                <g key={`task-${task.id}`} opacity={edgeOpacity(A,B)}>
                  <path d={path} stroke={color} strokeWidth={1.6 * weight} vectorEffect="non-scaling-stroke"
                    strokeDasharray={`${3 * spacing} ${3 * spacing}`} fill="none" />
                  <rect x={-3.5 * markerScale} y={-2 * markerScale} width={7 * markerScale} height={4 * markerScale} fill={color}>
                    <animateMotion path={path} dur="2.5s" repeatCount="indefinite" rotate="auto" />
                  </rect>
                </g>
              )
            })}

            {world.visibleWars.map((war) => {
              const A = planetById.get(war.attackerPlanetId)
              const B = planetById.get(war.defenderPlanetId)
              if (!A || !B) return null
              return (
                <line
                  key={`war-${war.id}`} opacity={edgeOpacity(A,B)}
                  x1={A.x}
                  y1={A.y}
                  x2={B.x}
                  y2={B.y}
                  stroke="#c94c4c"
                  strokeWidth={2.2 * weight} vectorEffect="non-scaling-stroke"
                />
              )
            })}

            {/* 6. Visible Planet Nodes */}
            {world.visiblePlanets.map((p) => {
              const isSel = selectedPlanet?.id === p.id
              const isNb = connectedIds.has(p.id) && !isSel
              const isHov = hoveredId === p.id
              const ownerColor =
                p.ownerCivId !== null ? civById.get(p.ownerCivId)?.color ?? '#ebe7df' : '#636c7d'
              const r = nodeRadius(p, camera.scale)
              const nodeScale = invScale

              return (
                <g
                  key={p.id}
                  opacity={reveals.get(p.systemId)?.stars}
                  pointerEvents={(reveals.get(p.systemId)?.stars ?? 1) < .35 ? 'none' : undefined}
                  data-star-node={p.id} aria-label={p.name}
                  transform={`translate(${p.x}, ${p.y})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(p.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelect(p.id)}
                  onDoubleClick={() => onEnterSystem(p.id)}
                >
                  <g transform={`scale(${nodeScale})`}>
                    <circle r={Math.max(r + 5, Math.min(16, 12 * camera.scale))} fill="transparent" />
                    {isSel && (
                      <g stroke="#df6b35" strokeWidth="1.2" fill="none">
                        <rect x={-(r + 7)} y={-(r + 7)} width={(r + 7) * 2} height={(r + 7) * 2} />
                        <line x1={-(r + 13)} y1="0" x2={-(r + 7)} y2="0" />
                        <line x1={r + 7} y1="0" x2={r + 13} y2="0" />
                        <line x1="0" y1={-(r + 13)} x2="0" y2={-(r + 7)} />
                        <line x1="0" y1={r + 7} x2="0" y2={r + 13} />
                      </g>
                    )}
                    {isNb && (
                      <circle r={r + 4} fill="none" stroke="#ebe7df" strokeOpacity="0.45" strokeWidth="0.9" strokeDasharray="2 2" />
                    )}
                    <circle
                      className="planet-float"
                      style={planetFloat(p.id, Math.min(2.4, r * .20))}
                      r={r}
                      fill={planetColor(p,civById)}
                      fillOpacity={isSel || isNb || isHov ? 0.96 : 0.78}
                      stroke={isSel || p.isHomeworld ? '#ebe7df' : ownerColor}
                      strokeWidth={isSel ? 1.5 : 0.9}
                    />
                  </g>
                </g>
              )
            })}

            <GalaxyFog world={world} envelopes={visibleEnvelopes} planetById={planetById}
              area={{x:left, y:top, width:viewWidth, height:viewHeight}} invScale={invScale}
              reveals={reveals} starts={starts}/>
          </svg>
          <GalaxyLabels reveals={reveals} size={size} camera={camera} world={world} selected={selectedPlanet}
            onInspect={onInspect} hoveredId={hoveredId} commands={queuedCommands} onSelect={onSelect} onEnterSystem={onEnterSystem} />
      </div>

      {discoveries.length > 0 && (
        <div className="absolute top-3 right-3 z-10 flex items-center border border-cerulean/60 bg-[#0b111bee] text-xs text-[#a6dafa]">
          <button className="px-3 py-2 hover:bg-panel-alt" onClick={() => {
            onCamChange(discoveries.length === 1 ? {mode:'system',id:discoveries[0].id} : {mode:'overview'})
            dismiss()
          }}>
            {discoveries.length === 1 ? '发现 '+discoveries[0].name+' · 定位' : '发现 '+discoveries.length+' 个新星系 · 查看全览'} →
          </button>
          <button aria-label="关闭发现提示" onClick={dismiss} className="border-l border-rule px-2 py-2 hover:text-white">×</button>
        </div>
      )}
      <div className="@container pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 text-xs">
        <div className="pointer-events-auto flex items-center gap-2">
          <CameraButtons focus={centerSystem} overview={()=>onCamChange({mode:'overview'})}/>
          <Exploration world={world} source={source}/>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <MapLegend world={world}/>
          <div className="hud-float shrink-0 divide-x divide-rule font-mono">
          <button className="h-8 w-8 hover:bg-panel-alt" onClick={() => applyZoom(.8)}
            title="缩小" disabled={camera.scale <= min}>−</button>
          <button className="h-8 w-14 text-bone hover:text-signal" title="重置到已探索全览"
            onClick={() => onCamChange({mode:'overview'})}>{Math.round(zoom * 100)}%</button>
          <button className="h-8 w-8 hover:bg-panel-alt" onClick={() => applyZoom(1.25)}
            title="放大" disabled={camera.scale >= max}>+</button>
          </div>
        </div>
      </div>
    </section>
  )
}
