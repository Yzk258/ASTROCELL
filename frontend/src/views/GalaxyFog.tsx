import { useMemo } from 'react'
import type { Planet, StarSystem, VisibleWorldResponse } from '../apis/client'
import { buildFloatingPath, type BoundarySample } from './systemBoundary'
import { spanningBridges, sweep, type Reveals } from './fogReveal'

type Props = {
  world: VisibleWorldResponse
  planetById: Map<number,Planet>
  envelopes: {sys:StarSystem; samples:BoundarySample[]}[]
  area: {x:number; y:number; width:number; height:number}
  invScale: number
  reveals: Reveals
  starts: ReadonlyMap<number,number>
}

export function GalaxyFog({world, planetById, envelopes, area, invScale, reveals, starts}: Props) {
  const bridges = useMemo(() => spanningBridges(world.visibleSystems), [world.visibleSystems])
  // Adding a system can replace an old spanning-tree bridge. Keep its gap
  // until the replacement has opened, so the old route never flashes shut.
  const retiring = useMemo(() => {
    if (!starts.size) return []
    const keys = new Set(bridges.map(b => b.key))
    return spanningBridges(world.visibleSystems.filter(s => !starts.has(s.id))).filter(b => !keys.has(b.key))
  }, [world.visibleSystems, bridges, starts])
  const paths = useMemo(() => envelopes.map(({sys,samples}) => ({
    sys, path:buildFloatingPath(samples,0,sys.id*1.7,3.2,42),
  })), [envelopes])
  if (!world.foggedSystems.length && !reveals.size) return null

  const remaining = 1 - Math.min(1, ...[...reveals.values()].map(r => r.clearing))
  const pulses: React.ReactNode[] = []
  const lanes = world.visibleEdges.map(edge => {
    const a = planetById.get(edge.fromPlanetId), b = planetById.get(edge.toPlanetId)
    if (!a || !b) return null
    if (!edge.isInterSystem) {
      return <line key={edge.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
        strokeWidth={72} opacity={reveals.get(a.systemId)?.clearing}/>
    }
    const {t, ...line} = sweep(a,b,reveals)
    const phase = Math.min(reveals.get(a.systemId)?.stars ?? 1, reveals.get(b.systemId)?.stars ?? 1)
    if (phase < 1 && t > 0) {
      pulses.push(<g key={edge.id} opacity={Math.min(1,t*6)*(1-phase)}>
        <line {...line} stroke="#7fd7ff" strokeWidth={1.5*invScale}/>
        <circle cx={line.x2} cy={line.y2} r={10*invScale} fill="#7fd7ff" fillOpacity=".18"/>
        <circle cx={line.x2} cy={line.y2} r={3*invScale} fill="#e3f7ff"/>
      </g>)
    }
    return <line key={edge.id} {...line} strokeWidth={120*t} opacity={t}/>
  })

  return <g pointerEvents="none" data-revealing={reveals.size}>
    <defs>
      <radialGradient id="fog-cloud">
        <stop offset="0" stopColor="#27364f" stopOpacity=".4" />
        <stop offset="1" stopColor="#0c1426" stopOpacity=".92" />
      </radialGradient>
      <filter id="fog-edge" filterUnits="userSpaceOnUse" {...area}>
        <feGaussianBlur stdDeviation={18*invScale} />
      </filter>
      <mask id="continuous-fog-mask" maskUnits="userSpaceOnUse" {...area}>
        <rect {...area} fill="white"/>
        <g filter="url(#fog-edge)" fill="black">
          <g stroke="black" strokeLinecap="round">
            {retiring.map(({key,a,b}) =>
              <line key={'old'+key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={170} opacity={remaining}/>)}
            {bridges.map(({a,b,key}) => {
              const {t,...line} = sweep(a,b,reveals)
              const open = Math.min(reveals.get(a.systemId)?.clearing ?? 1, reveals.get(b.systemId)?.clearing ?? 1)
              return <line key={key} {...line} strokeWidth={170*(.24*t+.76*open)} opacity={.42*t+.58*open}/>
            })}
            {lanes}
          </g>
          {paths.map(({sys,path}) => {
            const progress = reveals.get(sys.id)?.clearing ?? 1
            // Grow the existing organic silhouette around its own world-space center.
            const transform = progress < 1 ? `translate(${sys.x} ${sys.y}) scale(${.1+.9*progress}) translate(${-sys.x} ${-sys.y})` : undefined
            return <path key={sys.id} d={path} transform={transform} opacity={progress}/>
          })}
        </g>
      </mask>
    </defs>
    <rect {...area} mask="url(#continuous-fog-mask)" fill="url(#fog-cloud)"
      opacity={world.foggedSystems.length ? 1 : remaining}/>
    {pulses}
    {envelopes.map(({sys,samples}) => {
      const r = reveals.get(sys.id)
      if (!r || !r.clearing || r.clearing === 1) return null
      const scale = .1 + .9*r.clearing
      return <g key={sys.id} data-scan={sys.id} transform={`translate(${sys.x} ${sys.y}) scale(${scale}) translate(${-sys.x} ${-sys.y})`}
        opacity={Math.sin(Math.PI*r.clearing)}>
        <path d={buildFloatingPath(samples,r.clearing*3,sys.id*1.7,9,42)}
          stroke="#87d7ff" strokeOpacity=".62" strokeWidth={1.15*invScale/scale}
          fill="#77caff" fillOpacity=".08"/>
      </g>
    })}
  </g>
}
