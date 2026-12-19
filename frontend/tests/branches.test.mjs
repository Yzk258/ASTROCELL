import test from 'node:test'
import assert from 'node:assert/strict'
import { branchLanes, forkReason, sourceAt } from '../src/views/branches.ts'

const rows = [
  {saveId:'root',parentId:null,forkTick:0,tick:20,firstRestorable:3,ending:'chaos'},
  {saveId:'later',parentId:'root',forkTick:10,tick:12,firstRestorable:10},
  {saveId:'first',parentId:'root',forkTick:5,tick:16,firstRestorable:5},
  {saveId:'second',parentId:'root',forkTick:5,tick:5,firstRestorable:5},
  {saveId:'nested',parentId:'first',forkTick:10,tick:11,firstRestorable:10},
  {saveId:'same',parentId:'nested',forkTick:10,tick:10,firstRestorable:10},
]
test('分支树按回合排列同级分支，子树相邻且父线位于上方',()=>{
  const lanes = branchLanes(rows)
  assert.deepEqual(lanes.map(l=>l.saveId),['root','first','nested','same','second','later'])
  assert.notEqual(lanes[1].track,lanes[4].track)
  for(const lane of lanes.slice(1)){
    assert.ok(lane.parentIndex<lane.index)
    assert.equal(lanes[lane.parentIndex].saveId,lane.parentId)
  }
})
test('历史分叉定位到正确的祖先，旧记录与结局不允许创建分支',()=>{
  assert.equal(sourceAt(rows,'same',10).saveId,'same')
  assert.equal(sourceAt(rows,'same',9).saveId,'first')
  assert.equal(sourceAt(rows,'same',4).saveId,'root')
  assert.ok(forkReason(rows[0],2))
  assert.ok(forkReason(rows[0],20))
  assert.equal(forkReason(rows[0],19),'')
  assert.ok(forkReason(rows[1],9))
  assert.equal(forkReason(rows[1],10),'')
  assert.ok(forkReason(rows[1],13))
})
