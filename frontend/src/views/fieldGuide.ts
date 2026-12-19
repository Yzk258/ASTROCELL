import type { Civilization, FieldGuide, Observation, Planet, StarSystem, VisibleWorldResponse } from '../apis/client'

// The offline timeline and the stand-alone demo use the same visibility cutoff as the server.
export function localGuide(world: VisibleWorldResponse, history: VisibleWorldResponse[] = []): FieldGuide {
  const frames = history.filter(f => f.saveId === world.saveId && f.tick < world.tick)
    .sort((a,b) => a.tick - b.tick).concat(world)
  function collect<A extends {id:number}>(select: (frame: VisibleWorldResponse) => A[]) {
    const rows = new Map<number, Observation<A>>()
    for (const frame of frames) for (const data of select(frame)) {
      const firstTick = rows.get(data.id)?.firstTick ?? frame.tick
      rows.set(data.id,{firstTick,lastTick:frame.tick,data})
    }
    return Array.from(rows.values())
  }
  const planets = collect<Planet>(f => f.visiblePlanets)
  const systems = collect<StarSystem>(f => f.visibleSystems)
  const firstSeen = new Map(planets.map(r=>[r.data.id,r.firstTick]))
  const civilizations = collect<Civilization>(f => {
    const visible = new Set(f.visiblePlanets.map(p => p.id))
    return f.visibleCivilizations.map(c => ({...c,
      homePlanetId: (firstSeen.get(c.homePlanetId) ?? Infinity) <= f.tick ? c.homePlanetId : -1,
      ownedPlanets: c.ownedPlanets.filter(id => visible.has(id))}))
  })
  const relations = civilizations.flatMap(({lastTick,data}) => {
    if (data.id === world.playerCivId) return []
    return frames.find(f => f.tick === lastTick)!.relations.filter(r =>
      (r.civA === world.playerCivId && r.civB === data.id) || (r.civB === world.playerCivId && r.civA === data.id))
  })
  return {startTick:frames[0].tick,tick:world.tick,planets,systems,civilizations,relations}
}
