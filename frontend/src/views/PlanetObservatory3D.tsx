import { useState } from 'react'
import type { Civilization, Planet, VisibleWorldResponse } from '../apis/client'
import { Icon } from './Hud'
import { PlanetScene3D, type Camera3D } from '../planet3d/PlanetScene3D'

type PlanetObservatory3DProps = {
  world: VisibleWorldResponse
  planet: Planet
  civ?: Civilization
  originView: 'galaxy' | 'system'
  camera: Camera3D
  onCameraChange: (c: Camera3D) => void
  onExit: () => void
}

export function PlanetObservatory3D({
  world,
  planet,
  civ,
  originView,
  camera,
  onCameraChange,
  onExit,
}: PlanetObservatory3DProps) {
  const [sunAngle, setSunAngle] = useState(122)
  const [wireframe, setWireframe] = useState(false)

  const sys = world.visibleSystems.find((s) => s.id === planet.systemId)
  const back = originView==='system'?'返回往来':'返回银河'

  return <section className="relative min-w-0 flex-1 overflow-hidden bg-ink" aria-label={planet.name+' 3D'}>
    <PlanetScene3D planet={planet} civ={civ} morphology={sys?.morphology ?? 'spiral'}
      camera={camera} onCameraChange={onCameraChange} sunAngle={sunAngle} wireframe={wireframe}/>
    <button className="hud-float hud-button absolute! left-3 top-3" title={back+' · Esc'} aria-label={back} onClick={onExit}>
      <Icon name="back"/>
    </button>
    <div className="hud-float absolute top-3 right-3 divide-x divide-rule">
      <label className="flex items-center gap-2 px-3 text-xs text-amber">
        <Icon name="light"/><input aria-label="光照角" type="range" min={-180} max={180} value={sunAngle}
          onChange={e=>setSunAngle(Number(e.target.value))} className="obs-slider w-20"/>
        <span className="w-9 text-right font-mono">{sunAngle}°</span>
      </label>
      <button aria-pressed={wireframe} title="网格线框" aria-label="网格线框" className="hud-button" onClick={()=>setWireframe(w=>!w)}>
        <Icon name="cube"/>
      </button>
    </div>
  </section>
}
