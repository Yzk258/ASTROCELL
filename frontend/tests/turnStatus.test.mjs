import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleEvents, turnAlerts } from '../src/views/turnStatus.ts'

test('turn updates only include the current tick and visible endpoints', () => {
  const world = { tick: 7, visiblePlanets: [{ id: 1 }, { id: 2 }] }
  const visible = [
    { tick: 7, kind: 'transport', sourcePlanetId: 1, targetPlanetId: 2 },
    { tick: 7, kind: 'research', sourcePlanetId: 2, targetPlanetId: null },
    { tick: 7, kind: 'summary' },
  ]
  const result = visibleEvents(world, [
    ...visible,
    { tick: 6, kind: 'crisis' },
    { tick: 7, kind: 'war_declared', sourcePlanetId: 1, targetPlanetId: 3 },
    { tick: 7, kind: 'betrayal', sourcePlanetId: 3, targetPlanetId: 2 },
  ])
  assert.deepEqual(result, visible)
  assert.deepEqual(turnAlerts(result), [])
})

test('important events are grouped once in urgency order', () => {
  assert.deepEqual(turnAlerts([
    {kind:'alliance'}, {kind:'contact',milestone:'first_contact'},
    {kind:'war_declared'}, {kind:'crisis'}, {kind:'betrayal'},
    {kind:'warning',milestone:'crisis'}, {kind:'transport'},
  ]), ['母星危机','盟友背刺','战争爆发','首次接触','建交成功'])
})
