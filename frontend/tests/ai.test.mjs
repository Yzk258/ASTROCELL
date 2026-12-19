import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chronicle,summarize } from '../src/views/chronicle.ts'

const demo = JSON.parse(readFileSync(new URL('../examples/chronicles.json',import.meta.url)))
const frames = JSON.parse(readFileSync(new URL('../examples/history.json',import.meta.url)))

test('离线图文篇章均可在当时视野内追溯，不含模型凭证或图片请求',()=>{
  assert.equal(demo.mode,'MOCK')
  assert.equal(demo.textUsed+demo.imageUsed,0)
  assert.deepEqual(demo.entries.map(e=>e.tick),[15,12,8,7])
  for (const e of demo.entries) {
    assert.equal(e.status,'ready')
    assert.ok(!e.aiText && !e.illustrated)
    assert.ok(e.facts.length>0 && e.facts.length<=16)
    const records = frames.filter(w=>w.tick>=e.startTick && w.tick<=e.tick)
      .flatMap(w=>w.recentEvents.map(event=>'T'+event.tick+'　'+event.summary))
    assert.ok(e.facts.every(f=>records.includes(f)))
  }
})
test('首次接触取可见目标，发出或拒绝建交请求不会触发正式建交里程碑',()=>{
  const first=frames[7].recentEvents.find(e=>e.milestone==='first_contact')
  assert.ok(frames[7].visiblePlanets.some(p=>p.id===first.targetPlanetId))
  const row=summarize(frames[2])
  row.events=['发出建交照会','婉拒了建交请求','双方文明正式建交'].map((summary,i)=>({
    kind:'diplomacy',tick:2,summary,milestone:i===2?'alliance':null
  }))
  assert.equal(chronicle([row]).milestones.length,1)
})
