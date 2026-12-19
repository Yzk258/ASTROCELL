import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { localGuide } from '../src/views/fieldGuide.ts'
import { planetColor, systemColor, taskColor } from '../src/views/atlasStyle.ts'

const frames = JSON.parse(readFileSync(new URL('../examples/history.json',import.meta.url),'utf8'))

test('记录手册按回合隔离，失去视野的对象保留最后可见数据',()=>{
  const early = localGuide(frames[0],frames)
  assert.equal(early.planets.length,33)
  assert.equal(early.civilizations.length,1)
  const guide = localGuide(frames[16],frames)
  assert.equal(guide.planets.length,102)
  assert.equal(guide.planets.filter(p=>p.lastTick===16).length,68)
  for (const [key,field] of [['planets','visiblePlanets'],['systems','visibleSystems'],['civilizations','visibleCivilizations']]) {
    const history = frames.slice(0,17)
    assert.deepEqual(guide[key].map(r=>r.data.id),[...new Set(history.flatMap(f=>f[field].map(o=>o.id)))])
    for (const row of guide[key]) {
      const seen = history.filter(f=>f[field].some(o=>o.id===row.data.id))
      assert.equal(row.firstTick,seen[0].tick)
      assert.equal(row.lastTick,seen.at(-1).tick)
      const last = seen.at(-1)
      if (key==='civilizations') assert.ok(row.data.ownedPlanets.every(id=>last.visiblePlanets.some(p=>p.id===id)))
      else assert.deepEqual(row.data,last[field].find(o=>o.id===row.data.id))
    }
  }
  const legacy = localGuide(frames[16],[{...frames[0],saveId:'other'}])
  assert.equal(legacy.startTick,16)
  assert.equal(legacy.planets.length,68)
})

test('手册与星图共用星球、边界与任务配色',()=>{
  const civs = new Map([[0,{color:'#df6b35'}]])
  assert.equal(systemColor({dominantCivId:0},civs),planetColor({ownerCivId:0},civs))
  assert.equal(systemColor({dominantCivId:0,isContested:true},civs),'#c94c4c')
  assert.equal(systemColor({dominantCivId:null},civs),'#5798c4')
  assert.notEqual(planetColor({state:'ruins',ownerCivId:null},civs),planetColor({ownerCivId:null},civs))
  assert.equal(taskColor('colonize'),'#6ba368')
  assert.equal(taskColor('transfer_internal'),taskColor('transfer_external'))
  assert.notEqual(taskColor('transfer_external'),taskColor('colonize'))
})
