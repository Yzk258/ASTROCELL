import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { constrain, fit, project, zoomAt, placeLabel, resolveView, overlaps, routeStyle } from '../src/views/galaxyViewport.ts'

test('航线随缩放增粗，双轨保持间距，高倍限制最大线宽', () => {
  assert.equal(routeStyle(1).weight, 1)
  assert.equal(routeStyle(4).weight, 2)
  assert.ok(routeStyle(10).weight > 3)
  assert.equal(routeStyle(100).weight, 4)
  for (const zoom of [1, 2.85, 4, 10, 16, 40]) {
    const { weight, trackGap } = routeStyle(zoom)
    assert.ok(trackGap * 2 > (1.8 + 1) * weight / 2)
  }
})

const world = JSON.parse(readFileSync(new URL('../examples/large.json', import.meta.url)))
const planets = world.visiblePlanets
const home = planets.filter(p => p.systemId === 0)
const size = {width:1088, height:656}

test('开局聚焦母星，缩回全览可看到全部已探索星球', () => {
  for (const vp of [size, {width:700,height:485}, {width:1620,height:1024}]) {
    const {camera, min} = resolveView({mode:'system',id:0},planets,vp)
    assert.ok(camera.scale > 3*min)
    const ys = home.map(p => project(p,camera,vp).y)
    assert.ok(Math.max(...ys)-Math.min(...ys) > vp.height*.5)
    const overview = resolveView({mode:'overview'},planets,vp).camera
    assert.equal(overview.scale,min)
    for (const p of planets) {
      const {x,y} = project(p,overview,vp)
      assert.ok(x > 30 && x < vp.width-30 && y > 30 && y < vp.height-30)
    }
  }
})

test('缩放时保持指针下的世界坐标不变', () => {
  const camera = fit(home,size,false)
  const p = home[1]
  const anchor = project(p,camera,size)
  for (const factor of [1.25,.8,2]) {
    const next = zoomAt(camera,camera.scale*factor,anchor,size)
    const pos = project(p,next,size)
    assert.ok(Math.hypot(pos.x-anchor.x,pos.y-anchor.y) < 1e-8)
  }
})

test('向地图四角拖拽时不丢失所有节点', () => {
  const overview = fit(planets,size,true)
  assert.deepEqual(constrain({x:-10000,y:10000,scale:overview.scale},planets,size,overview.scale,12),overview)
  for(const x of [-10000,10000]) for(const y of [-10000,10000]) {
    const cam = constrain({x,y,scale:50},planets,size,.6,12)
    assert.equal(cam.scale,12)
    assert.ok(planets.some(p => {
      const s = project(p,cam,size)
      return s.x>0 && s.x<size.width && s.y>0 && s.y<size.height
    }))
  }
})

test('卡片避开边缘和已占位置，空间不足时不重叠', () => {
  const taken=[]
  const options=[{x:0,y:0},{x:200,y:80},{x:200,y:130}]
  const a=placeLabel(size,taken,88,26,options)
  const b=placeLabel(size,taken,88,26,options)
  assert.equal(a.y,80)
  assert.ok(!overlaps(a,b))
  assert.equal(placeLabel(size,taken,88,26,options),undefined)
})
