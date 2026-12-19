import test from 'node:test'
import assert from 'node:assert/strict'
import { planTurn, TurnClock } from '../src/views/turnPlayback.ts'

const star=(id,systemId,x)=>({id,systemId,x,y:0,name:'星球'+id,ownerCivId:1})
const before={visiblePlanets:[star(1,1,0),star(2,1,20),star(3,1,60),star(4,2,40)]}
const world={...before,tick:4,playerCivId:1,visibleWars:[],visibleTasks:[]}
const event=(kind,sourcePlanetId,targetPlanetId=null)=>({tick:4,kind,sourcePlanetId,targetPlanetId,summary:kind})

test('tour starts at selection, finishes its system and includes only newly settled visible stars',()=>{
  const next={...world,visiblePlanets:[...before.visiblePlanets.slice(1),star(5,3,100)]}
  const shots=planTurn(before,{world:next,turnEvents:[
    event('war',1,2),event('diplomacy',2,1),{...event('eco',3),tick:3},event('ending',3),
  ]},2)
  assert.deepEqual(shots.map(s=>s.planet.id),[2,3,4,5])
  assert.deepEqual(shots.map(s=>s.kind),['scan','scan','scan','discovery'])
  assert.deepEqual(planTurn(before,{world:{...world,visiblePlanets:[]},turnEvents:[]},1),[])
})

test('preserves multiple actions without moving off the star, and shows real ongoing routes only',()=>{
  const next={...world,visibleTasks:[
    {fromPlanetId:2,toPlanetId:3,kind:'colonize',remainingTicks:2},
    {fromPlanetId:3,toPlanetId:99,kind:'transfer_external',remainingTicks:1},
  ],visibleWars:[{attackerPlanetId:4,defenderPlanetId:3}]}
  const shots=planTurn(before,{world:next,turnEvents:[
    event('transfer',1,3),event('eco',1),event('colonize',2,3),
  ]},1)
  assert.deepEqual(shots.map(s=>s.position),[1,1,2,3,4])
  assert.deepEqual(shots.slice(0,3).map(s=>s.kind),['transfer','eco','colonize'])
  assert.equal(shots[1].travel,0)
  assert.equal(shots.at(-1).kind,'war')
  assert.equal(shots.some(s=>s.to?.id===99),false)
})

test('clock consumes elapsed time at the requested rate, finishes naturally or skips idempotently',()=>{
  const shots=planTurn(before,{world,turnEvents:[event('develop',1)]},1)
  const clock=new TurnClock(shots)
  clock.advance(100)
  clock.setPlaybackRate(2)
  clock.setPlaybackRate(0)
  clock.setPlaybackRate(NaN)
  clock.advance((shots[0].duration-100)/2)
  assert.equal(clock.current,shots[1])
  assert.equal(clock.elapsed,0)
  clock.advance(shots.slice(1).reduce((sum,s)=>sum+s.duration,0)/2)
  assert.equal(clock.current,undefined)
  const skipped=new TurnClock(shots)
  skipped.skip()
  skipped.skip()
  skipped.advance(300)
  assert.equal(skipped.current,undefined)
})
