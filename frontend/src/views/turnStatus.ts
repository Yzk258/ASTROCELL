import type { TurnEvent, VisibleWorldResponse } from '../apis/client'

// The full settlement can include routes extending beyond the player's sight.
export function visibleEvents(world:VisibleWorldResponse,events:TurnEvent[]) {
  const known = new Set(world.visiblePlanets.map(p=>p.id))
  return events.filter(e=>e.tick===world.tick && [e.sourcePlanetId,e.targetPlanetId].every(id=>id==null||known.has(id)))
}

const priority = [
  ['crisis','母星危机'],['betrayal','盟友背刺'],['war_declared','战争爆发'],['first_contact','首次接触'],['alliance','建交成功'],
] as const
export function turnAlerts(events:TurnEvent[]) {
  const marks = new Set(events.map(e=>e.milestone??e.kind))
  return priority.flatMap(([key,label])=>marks.has(key)?[label]:[])
}
