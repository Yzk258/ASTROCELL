import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  edgeVisibility, queueDiscoveries, revealAt, revealDuration, scheduleReveals, spanningBridges, sweep,
} from '../src/views/fogReveal.ts'

const {visibleSystems:systems} = JSON.parse(readFileSync(new URL('../examples/large.json', import.meta.url),'utf8'))
const turn = (tick, count) => ({saveId:'one',tick,visibleSystems:systems.slice(0,count)})
const [home, west, north, south] = systems

test('仅同档推进回合触发消雾，切换视角期间合并发现并剔除失去的视野', () => {
  const before = turn(1,1), next = turn(2,2)
  assert.deepEqual(queueDiscoveries([],before,before),[])
  assert.deepEqual(queueDiscoveries([],before,{...next,saveId:'two'}),[])
  assert.deepEqual(queueDiscoveries([],before,{...next,ending:'grand_unity'}),[])
  const ids = queueDiscoveries([],before,next)
  assert.deepEqual(ids,[west.id])
  assert.deepEqual(queueDiscoveries(ids,next,turn(3,3)),[west.id,north.id])
  assert.deepEqual(queueDiscoveries(ids,next,turn(3,1)),[])
  assert.deepEqual(queueDiscoveries([],next,turn(3,2)),[])
})

test('新星系按距离错峰，连续回合不会重启正在播放的消雾', () => {
  const starts = scheduleReveals(new Map(),[west.id,north.id,south.id],systems,500)
  assert.deepEqual([...starts.keys()],[north.id,west.id,south.id])
  assert.equal(starts.get(north.id),500)
  assert.ok(starts.get(south.id)-500 <= 800)
  const active = scheduleReveals(new Map([[north.id,500]]),[south.id],systems,900)
  assert.equal(active.get(north.id),500)
  assert.equal(active.get(south.id),900)
  assert.equal(scheduleReveals(active,[],systems,900+revealDuration).size,0)
})

test('按航线、雾、星球、文字的顺序渐显，不降低已探索区域亮度', () => {
  let prev = revealAt(-100)
  assert.deepEqual(Object.values(prev),[0,0,0,0])
  for (let t=0;t<=revealDuration;t+=10) {
    const frame = revealAt(t)
    for (const k of Object.keys(frame)) assert.ok(frame[k] >= prev[k] && frame[k] <= 1)
    assert.ok(frame.lane >= frame.clearing && frame.clearing >= frame.stars && frame.stars >= frame.labels)
    const reveals = new Map([[west.id,frame]])
    assert.equal(edgeVisibility(reveals,home.id,north.id),1)
    assert.equal(edgeVisibility(reveals,home.id,west.id,'labels'),frame.labels)
    prev = frame
  }
  assert.deepEqual(Object.values(prev),[1,1,1,1])
})

test('反向存储的航线也从已探索端出发，过渡结束后回到完整通道', () => {
  const a = {...home,systemId:home.id}, b = {...west,systemId:west.id}
  const reveals = new Map([[west.id,revealAt(500)]])
  const line = sweep(b,a,reveals)
  assert.deepEqual(line,sweep(a,b,reveals))
  assert.equal(line.x1,a.x)
  assert.ok(line.t > 0 && line.t < 1)
  assert.equal(sweep(a,b,new Map()).x2,b.x)
  assert.equal(spanningBridges(systems).length,systems.length-1)
  assert.equal(spanningBridges([]).length,0)
})
