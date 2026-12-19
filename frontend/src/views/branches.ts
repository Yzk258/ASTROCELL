import type { BranchInfo } from '../apis/client'

const palette = ['#f28a52','#67bde6','#9ccd86','#c0a3ff','#ecc568','#ed879f','#57caba']

// Depth-first layout keeps descendants together even when a later fork predates a sibling.
export function branchLanes(rows: BranchInfo[]) {
  const children = new Map<string|null,BranchInfo[]>()
  rows.forEach(row=>{
    const list = children.get(row.parentId) ?? []
    list.push(row)
    children.set(row.parentId,list)
  })
  const order: BranchInfo[] = []
  const stack = [...(children.get(null) ?? [])]
  while (stack.length) {
    const row = stack.pop()!
    order.push(row)
    const next = children.get(row.saveId) ?? []
    stack.push(...next.sort((a,b)=>a.forkTick-b.forkTick).reverse())
  }
  const indices = new Map(order.map((row,i)=>[row.saveId,i]))
  const colors = new Map(rows.map((row,i)=>[row.saveId,palette[i%palette.length]]))
  const tracks = new Map<number,number[]>()
  return order.map((row,i)=>{
    const parentIndex = row.parentId ? indices.get(row.parentId) : undefined
    // Give simultaneous forks separate connector tracks until their vertical ranges no longer overlap.
    const ends = tracks.get(row.forkTick) ?? []
    const free = ends.findIndex(end=>end<=(parentIndex??0))
    const track = free<0 ? ends.length : free
    if (parentIndex!==undefined) ends[track]=i
    tracks.set(row.forkTick,ends)
    return {...row,index:i,color:colors.get(row.saveId)!,parentIndex,track}
  })
}

// A historical frame before the current branch's origin belongs to an ancestor.
export function sourceAt(rows: BranchInfo[], id: string, tick: number) {
  const byId = new Map(rows.map(r=>[r.saveId,r]))
  let source = byId.get(id)
  while (source?.parentId && tick < source.forkTick) source = byId.get(source.parentId)
  return source
}

export function forkReason(row: BranchInfo, tick: number) {
  if (tick<row.forkTick || tick>row.tick) return '请选择时间线上的节点'
  if (row.ending && tick===row.tick) return '终局只读，请选择结局前的回合'
  if (tick<row.firstRestorable) return '旧记录缺少完整世界数据，仅供回看'
  return ''
}
