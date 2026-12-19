import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { center, getCorridors, matches, outer } from '../src/views/corridorGraph.ts'
import { layoutCorridors } from '../src/views/corridorLayout.ts'
import { overlaps } from '../src/views/galaxyViewport.ts'

const world = JSON.parse(readFileSync(new URL('../examples/large.json', import.meta.url), 'utf8'))

test('内环保留原始方位，外环从本星系的实际端点出发', () => {
  const { links, nodes } = getCorridors(world, 0)
  const focus = world.visiblePlanets[0]
  const inner = links.filter(l => l.ring === 'inner')
  assert.deepEqual(inner.map(l => l.b.id), [1,2,3,4,5,6])
  inner.forEach(({start, x, y, b}, index) => {
    assert.equal(start, center)
    const angle = Math.atan2(b.y-focus.y, b.x-focus.x)
    const radius = 195 + index % 2 * 38
    assert.ok(Math.abs(x-center.x-radius*Math.cos(angle)) < 1e-6)
    assert.ok(Math.abs(y-center.y-radius*.86*Math.sin(angle)) < 1e-6)
  })
  const jumps = links.filter(l => l.ring === 'outer').sort((a,b) => a.a.id-b.a.id)
  assert.deepEqual(jumps.map(l => [l.a.id, l.b.id]), [[1,141],[3,300],[5,382]])
  for (const {start, a, x, y} of jumps) {
    assert.equal(start, nodes.get(a.id))
    assert.ok(Math.abs(Math.hypot((x-center.x)/outer.rx,(y-center.y)/outer.ry)-1) < 1e-6)
  }
  const reverse = getCorridors(world, 141).links.find(l => l.b.id === 1)
  assert.equal(reverse.start, center)
  assert.equal(reverse.ring, 'outer')
  const fogged = {...world, visiblePlanets:world.visiblePlanets.filter(p => p.id !== 141)}
  assert.ok(!getCorridors(fogged, 0).nodes.has(141))
})

test('组合筛选保留同一条边上的多种状态和实际运送方向', () => {
  const active = {
    ...world,
    visiblePlanets: world.visiblePlanets.map(p => p.id===1 || p.id===141 ?
      {...p, ownerCivId:p.id===1 ? 0 : 1} : p),
    relations: [{civA:1, civB:0, relation:'allied'}],
    incomingRequests: [{fromCivId:2, kind:'alliance', fromPlanetId:300, toPlanetId:3}],
    outgoingRequests: [{fromCivId:0, kind:'alliance', fromPlanetId:5, toPlanetId:382}],
    visibleTasks: [{kind:'transfer_external', fromPlanetId:141, toPlanetId:1,
      mineralPayload:10, militaryPayload:2, remainingTicks:3}],
    visibleWars: [{attackerPlanetId:2, defenderPlanetId:0, startedTick:3}],
  }
  const {links} = getCorridors(active, 0, {0:{action:'colonize',planetId:0,targetPlanetId:6}})
  assert.equal(links.length,9)
  const select = (ring, status) => links.filter(l => matches(l,ring,status))
  assert.equal(select('outer','alliance').length,3)
  assert.equal(select('inner','transfer').length,0)
  assert.equal(select('inner','war').length,1)
  assert.equal(select('all','colonize')[0].activities[0].label,'殖民拟定')
  const [transport] = select('outer','transfer')
  assert.equal(transport.activities[0].from,141)
  assert.deepEqual(transport.activities.map(a=>a.label),['运送 3T','已建交'])
  assert.equal(links.find(l=>l.b.id===300).activities[0].label,'建交待我方')
  assert.equal(links.find(l=>l.b.id===382).activities[0].label,'建交待对方')
})

test('临时往来无虚构边权，隐藏端点与无关星系不出现在图中', () => {
  const temporary = {...world, visibleTasks:[135,999].map(toPlanetId=>({
    kind:'transfer_external',fromPlanetId:0,toPlanetId,remainingTicks:1,mineralPayload:1,militaryPayload:0
  }))}
  const {links, nodes} = getCorridors(temporary,0)
  assert.equal(links.length,10)
  assert.equal(links.find(l=>l.b.id===135).weight,undefined)
  assert.ok(!nodes.has(999))
  assert.ok(!getCorridors(temporary,376).nodes.has(135))
})

test('33 个焦点、三种窗口、六档缩放下卡片完整且避开其他卡片、星球与名称', () => {
  for (const {id} of world.visiblePlanets) {
    const {links,nodes} = getCorridors(world,id)
    const planets = [...nodes.values()]
    for (const [width,height] of [[744,447],[1088,627],[1568,887]]) {
      for (const zoom of [.6,1,1.5,2,2.5,3]) {
        const {cards,captions} = layoutCorridors(links,planets,{width,height},zoom)
        const context = [id,width,height,zoom].join('/')
        assert.equal(cards.size,links.length,context)
        const taken = [{...center,w:96,h:96}, ...captions.values(),
          ...planets.map(p => ({x:p.x,y:p.y,w:40,h:40}))]
        for (const card of cards.values()) {
          assert.ok(!taken.some(box => overlaps(card,box)),context)
          taken.push(card)
        }
      }
    }
  }
})
