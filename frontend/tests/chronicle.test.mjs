import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { chapters, chronicle, era, summarize } from '../src/views/chronicle.ts'

const frames = JSON.parse(readFileSync(new URL('../examples/history.json',import.meta.url),'utf8'))
const rows = frames.map(summarize)

test('实机回合记录保留每帧视野、事件和我方领星',()=>{
  assert.equal(rows.length,21)
  assert.equal(rows[0].territory,1)
  assert.equal(rows[7].territory,3)
  assert.equal(rows[20].territory,1)
  assert.ok(rows[7].systems>rows[0].systems)
  for (const [index,frame] of frames.entries()) {
    const visible = new Set(frame.visiblePlanets.map(p=>p.id))
    assert.equal(frame.tick,index)
    assert.ok(rows[index].events.every(e=>e.tick===index &&
      [e.sourcePlanetId,e.targetPlanetId].every(id=>id===null || visible.has(id))))
  }
})

test('编年史保留超过 24 条事件，标注视野扩张、领星变化、战争与接触',()=>{
  const {events,milestones} = chronicle(rows)
  assert.ok(events.length>24)
  assert.equal(events.length,frames.flatMap(f=>f.recentEvents).length)
  for(const kind of ['war','contact','discovery','territory']) {
    assert.ok(milestones.some(m=>m.event.kind===kind))
  }
  assert.ok(milestones.every(m=>m.event.tick===rows[m.index].tick))
})

test('纪元摘要分段且当前回合摘要不提前读取未来',()=>{
  const volumes=chapters(rows)
  assert.deepEqual(volumes.map(v=>v.event.tick),[14,20])
  assert.equal(era(rows,6).range,'T000 – T006')
  assert.deepEqual(era(rows,6),era(rows.slice(0,7),6))
  assert.equal(era(rows,20).range,'T015 – T020')
  assert.equal(chapters([]).length,0)
})

test('旧存档首条历史可以从非零回合开始，单回合可查看',()=>{
  const legacy=[{...rows[7],tick:73,partial:true,events:[]}]
  assert.equal(chronicle(legacy).milestones[0].event.tick,73)
  assert.equal(era(legacy,0).range,'T073 – T073')
  assert.equal(chapters(legacy).length,1)
})
