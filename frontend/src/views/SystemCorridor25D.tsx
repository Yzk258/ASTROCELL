import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CorridorRoutes, routeDescription } from './CorridorRoutes'
import { center, getCorridors, outer, matches, statusColors, statusNames, type RingFilter, type Status, type StatusFilter } from './corridorGraph'
import { layoutCorridors } from './corridorLayout'
import type { Civilization, PlayerCommand, VisibleWorldResponse } from '../apis/client'
import { Icon } from './Hud'
import { planetFloat } from './planetFloat'
import { CosmicBackdrop } from '../components/CosmicBackdrop'

const rings = [['all','全部'], ['inner','内环'], ['outer','外环']] as const
const statuses = Object.keys(statusNames) as Status[]

type SystemCorridor25DProps = {
  world: VisibleWorldResponse
  commands: Record<number, PlayerCommand>
  selectedId: number
  onSelect: (id: number) => void
  onExitToGalaxy: () => void
  onEnter3D: (id: number) => void
  zoom: number
  onZoomChange: (zoom: number) => void
}

export function SystemCorridor25D({
  world,
  commands,
  selectedId,
  onSelect,
  onExitToGalaxy,
  onEnter3D,
  zoom,
  onZoomChange,
}: SystemCorridor25DProps) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 })

  const stage = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({width: 1000, height: 680})
  const localScale = Math.max(0.6, Math.min(3.0, zoom))
  const pixelsPerUnit = Math.min(size.width / 1000, size.height / 680) * localScale
  const floatRange = Math.min(3, 3.5 / pixelsPerUnit)
  const {x: cx, y: cy} = center
  const [ring, setRing] = useState<RingFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [hovered, setHovered] = useState<number|null>(null)
  const [pan, setPan] = useState({x:0, y:0})
  const drag = useRef<{x:number;y:number}|null>(null)
  const graph = useMemo(() => getCorridors(world, selectedId, commands), [world, selectedId, commands])
  const {links} = graph
  const neighbors = useMemo(() => [...graph.nodes.values()], [graph])
  const {cards, captions} = useMemo(() => layoutCorridors(links, neighbors, size, localScale), [links, neighbors, size, localScale])
  const hits = links.filter(link => matches(link,ring,status))
  const lit = new Set(hits.flatMap(link=>[link.a.id,link.b.id]))
  const highlight = links.find(link=>link.id === hovered)
  const count = (r:RingFilter, s:StatusFilter) => links.filter(link=>matches(link,r,s)).length

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => {
      if (el.clientWidth && el.clientHeight) setSize({width:el.clientWidth, height:el.clientHeight})
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [world.visiblePlanets.length])

  const civById = new Map<number, Civilization>(world.visibleCivilizations.map((c) => [c.id, c]))
  const focus = world.visiblePlanets.find(p => p.id === selectedId) ?? world.visiblePlanets[0]
  if (!focus) return null

  const activeSys = world.visibleSystems.find((s) => s.id === focus.systemId)
  const handleZoom = (factor: number) => {
    const next = Math.max(0.6, Math.min(3.0, Number((localScale * factor).toFixed(2))))
    if (next <= 1) setPan({x:0,y:0})
    else setPan({x:pan.x*next/localScale,y:pan.y*next/localScale})
    onZoomChange(next)
  }

  const focusColor =
    focus.ownerCivId !== null ? civById.get(focus.ownerCivId)?.color ?? '#df6b35' : '#8f8c84'

  return (
    <section
      className="relative min-w-0 flex-1 overflow-hidden bg-[#07090d] select-none"
      aria-label="星系 2.5D 往来走廊视角"
      onWheel={(e) => { if (!e.ctrlKey) handleZoom(e.deltaY < 0 ? 1.14 : 1 / 1.14) }}
      onPointerDown={e => {
        if (localScale <= 1 || (e.target as Element).closest('button,[data-corridor-planet]')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={x:e.clientX-pan.x,y:e.clientY-pan.y}
      }}
      onLostPointerCapture={()=>{drag.current=null}}
      onPointerLeave={()=>setHovered(null)}
      onPointerMove={(e) => {
        if (drag.current) {
          const limit = (n:number, extent:number) => Math.min(extent, Math.max(-extent, n))
          setPan({x:limit(e.clientX-drag.current.x,size.width*(localScale-1)/2),
            y:limit(e.clientY-drag.current.y,size.height*(localScale-1)/2)})
          return
        }
        const rect = e.currentTarget.getBoundingClientRect()
        setTilt({
          x: (e.clientX - rect.left) / rect.width - 0.5,
          y: (e.clientY - rect.top) / rect.height - 0.5,
        })
      }}
    >
      <CosmicBackdrop
        morphology={activeSys?.morphology ?? 'spiral'}
        offsetX={-tilt.x * 150}
        offsetY={-tilt.y * 110}
        zoom={localScale * 0.9}
      />
      <div className="obs-grid pointer-events-none absolute inset-0 opacity-65" />

      <div className="absolute inset-x-0 top-0 z-10 border-b border-rule bg-[#0b0d10f2] text-xs">
        <div className="flex h-10 items-stretch gap-2 overflow-x-auto px-2 font-mono text-[11px] whitespace-nowrap">
          <button title="返回银河 · Esc" aria-label="返回银河" onClick={onExitToGalaxy} className="hud-button self-center"><Icon name="back"/></button>
          <div className="flex shrink-0" role="group" aria-label="航线范围">
            {rings.map(([key,name])=>
              <button key={key} aria-pressed={ring===key}
                onClick={()=>{setRing(key);if(key==='all') setStatus('all')}}
                className={'px-2 hover:text-white '+(ring===key?'bg-signal/15 text-signal shadow-[inset_0_-2px_#df6b35]':'text-[#b8c0ca]')}>
                {name} {count(key,'all')}
              </button>)}
          </div>
          <div className="flex shrink-0 border-l border-rule pl-2" role="group" aria-label="往来状态">
            <button className={'px-2 '+(status==='all'?'text-bone':'text-stone')} aria-pressed={status==='all'}
              onClick={()=>setStatus('all')}>全部状态</button>
            {statuses.map(key=>
              <button key={key} aria-pressed={status===key} title={key==='alliance'?'已建交与建交请求':statusNames[key]}
                style={{color:statusColors[key],boxShadow:status===key?'inset 0 -2px '+statusColors[key]:undefined}}
                className={'px-2 hover:bg-panel-alt '+(status===key?'bg-panel-alt':'')}
                onClick={()=>setStatus(status===key?'all':key)}>
                {statusNames[key]} {count(ring,key)}
              </button>)}
          </div>
        </div>
      </div>

      {/* 2.5D Tilted Drafting Plane */}
      <div
        ref={stage}
        className="absolute inset-0 top-10 bottom-10 flex items-center justify-center transition-transform duration-200 ease-out"
        style={{
          transform: `translate(${pan.x}px,${pan.y}px) perspective(1200px) rotateX(${20 - tilt.y * 5}deg) rotateY(${tilt.x * 5}deg) scale(${localScale})`,
        }}
      >
        <svg viewBox="0 0 1000 680" className="size-full max-h-full max-w-full overflow-visible">
          <g stroke="#262b34" fill="none" strokeWidth="1">
            <circle cx={cx} cy={cy} r="110" strokeDasharray="3 4" />
            <circle cx={cx} cy={cy} r="205" />
            <ellipse cx={cx} cy={cy} rx={outer.rx} ry={outer.ry} stroke="#5798c4" strokeOpacity={ring==='inner'?.15:.65} strokeDasharray="5 6"/>
            <ellipse cx={cx} cy={cy} rx={outer.rx+7} ry={outer.ry+6} stroke="#5798c4" strokeOpacity=".18"/>
            <line x1={cx - 330} y1={cy} x2={cx + 330} y2={cy} strokeOpacity="0.45" />
            <line x1={cx} y1={cy - 280} x2={cx} y2={cy + 280} strokeOpacity="0.45" />
          </g>

          <CorridorRoutes links={links} cards={cards} ring={ring} status={status} hovered={hovered} onHover={setHovered}/>

          {/* Neighbor Planets */}
          {neighbors.map(({ nb, x, y, outer:outside, systemName }) => {
            const hot = highlight && (highlight.a.id===nb.id || highlight.b.id===nb.id)
            const bright = hot || lit.has(nb.id)
            const color = nb.ownerCivId !== null ? civById.get(nb.ownerCivId)?.color ?? '#ebe7df' : '#636c7d'
            const r = nb.state === 'active_civ' ? 18 : 14
            const caption = captions.get(nb.id)!
            return (
              <g
                key={nb.id}
                data-corridor-planet={nb.id}
                opacity={bright ? 1 : .18}
                data-orbit={outside?'outer':'inner'}
                transform={`translate(${x}, ${y})`}
                className="cursor-pointer"
                onClick={() => {onSelect(nb.id);setHovered(null);setPan({x:0,y:0})}}
                onDoubleClick={() => onEnter3D(nb.id)}
              >
                <title>{systemName} · {nb.name} · 矿 {Math.round(nb.mineral)} · 战 {Math.round(nb.militaryPower)}</title>
                {(outside || hot) && <circle r={r+10} stroke={hot?'#ebe7df':'#5798c4'} strokeDasharray="3 3" fill="none"/>}
                <circle r={r + 12} fill="transparent" />
                <circle r={r + 6} fill="none" stroke={color} strokeOpacity="0.35" strokeWidth="1" />
                <g className="planet-float" style={planetFloat(nb.id, floatRange)}>
                  <circle r={r} fill="#141820" stroke={color} strokeWidth="1.6" />
                  <path
                    d={`M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${r * 0.45} ${r} 0 0 0 0 ${-r} Z`}
                    fill={color}
                    fillOpacity="0.32"
                  />
                </g>
                <g transform={`translate(${caption.x - x}, ${caption.y - y})`}>
                  <text y="-2" textAnchor="middle" fontSize="12" fontWeight="600" fill="#ebe7df">
                    {nb.name}
                  </text>
                  <text y="11" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="#8f8c84">
                    {outside ? systemName : `矿 ${Math.round(nb.mineral)} · 战 ${Math.round(nb.militaryPower)}`}
                  </text>
                </g>
              </g>
            )
          })}

          {/* Center Focused Planet */}
          <g data-corridor-planet={focus.id} transform={`translate(${cx}, ${cy})`} className="cursor-pointer" onDoubleClick={() => onEnter3D(focus.id)}>
            <circle r="44" fill="none" stroke="#df6b35" strokeOpacity="0.4" strokeDasharray="4 4" />
            <circle r="36" fill="transparent" />
            <g className="planet-float" style={planetFloat(focus.id, floatRange * 1.2)}>
              <circle r="30" fill="#141820" stroke="#df6b35" strokeWidth="2" />
              <path d="M 0 -30 A 30 30 0 0 1 0 30 A 13 30 0 0 0 0 -30 Z" fill={focusColor} fillOpacity="0.38" />
            </g>
            <rect x="-38" y="-38" width="76" height="76" fill="none" stroke="#df6b35" strokeWidth="1" strokeOpacity="0.65" />
            <text y="54" textAnchor="middle" fontSize="13" fontWeight="700" fill="#ebe7df">
              {focus.name}
            </text>

          </g>
        </svg>
      </div>

      {/* Bottom Controls */}
      {(highlight || ring!=='all' || status!=='all' || !links.length) &&
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 max-w-[calc(100%-148px)] border border-rule-strong bg-ink/95 px-3 py-2 text-xs text-[#c3d7eb]">
          {highlight ? routeDescription(highlight) : hits.length ? '匹配 '+hits.length+' / '+links.length : '无匹配航线'}
        </div>}
      <div className="hud-float absolute right-3 bottom-2 z-10">
        <button aria-label="缩小" onClick={() => handleZoom(1 / 1.2)} className="border-r border-rule px-3 py-1.5 font-mono text-xs text-bone hover:bg-panel-alt">
          -
        </button>
        <button
          aria-label="复位缩放" onClick={() => {setPan({x:0,y:0});onZoomChange(1)}}
          className="border-r border-rule px-2.5 py-1.5 font-mono text-[11px] text-stone hover:bg-panel-alt hover:text-bone"
        >
          {Math.round(localScale * 100)}%
        </button>
        <button aria-label="放大" onClick={() => handleZoom(1.2)} className="px-3 py-1.5 font-mono text-xs text-bone hover:bg-panel-alt">
          +
        </button>
      </div>
    </section>
  )
}
