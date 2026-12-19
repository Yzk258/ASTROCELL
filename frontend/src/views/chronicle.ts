import type { HistoryEntry, TurnEvent, VisibleWorldResponse } from '../apis/client'

export const tickName = (tick: number) => 'T'+String(tick).padStart(3,'0')
export const metrics = {
  territory: '我方领星', systems: '可见星系', civilizations: '可见文明', technology: '平均科技', strength: '总战力',
}
export type Metric = keyof typeof metrics
export const kinds: Record<string,string> = {
  crisis:'母星危机', system:'起源', develop:'发展', military:'军备', eco:'生态', colonize:'殖民', transfer:'运送',
  war:'战争', diplomacy:'外交', contact:'接触', ruins:'覆灭', ending:'终局', discovery:'探索', territory:'领土',
}
export const colors: Record<string,string> = {
  crisis:'#f58766', system:'#f3aa77', contact:'#77caef', war:'#ff847d', ruins:'#ff847d', diplomacy:'#a593f4',
  colonize:'#9cce8a', transfer:'#efc06b', ending:'#f1844b', discovery:'#77caef', territory:'#9cce8a',
}

export function summarize(view: VisibleWorldResponse): HistoryEntry {
  const owned = view.visiblePlanets.filter(p=>p.ownerCivId === view.playerCivId)
  return {
    tick:view.tick, systems:view.visibleSystems.length, territory:owned.length,
    civilizations:view.visibleCivilizations.filter(c=>c.isAlive).length,
    strength:owned.reduce((n,p)=>n+p.militaryPower,0),
    technology:owned.reduce((n,p)=>n+p.techLevel,0)/Math.max(1,owned.length),
    events:view.recentEvents.filter(e=>e.tick===view.tick), partial:false,
  }
}

export type Moment = {index:number; event:TurnEvent}
export function chronicle(rows: HistoryEntry[]) {
  const events: Moment[] = [], milestones: Moment[] = []
  const marked = new Set<string>()
  rows.forEach((row,index) => {
    const prev = rows[index-1]
    const note = (summary:string,kind:string) => milestones.push({ index,
      event:{tick:row.tick,kind,summary,sourcePlanetId:null,targetPlanetId:null} })
    if (row.partial) note('从旧存档接续，起始回合仅保留部分日志。','system')
    if (prev && row.systems > prev.systems) note('可见星系从 '+prev.systems+' 个增加到 '+row.systems+' 个。','discovery')
    if (prev && row.territory !== prev.territory) note('我方领星从 '+prev.territory+' 颗变为 '+row.territory+' 颗。','territory')
    for (const event of row.events) {
      const moment = {index,event}
      events.push(moment)
      if (event.milestone || ['system','contact','ruins','ending'].includes(event.kind) ||
          (event.kind === 'war' && (!marked.has('war') || /背刺|攻占|夺取/.test(event.summary))) ||
          (event.kind === 'diplomacy' && /正式建交|臣服|结盟/.test(event.summary)) ||
          (['colonize','transfer'].includes(event.kind) && !marked.has(event.kind))) milestones.push(moment)
      marked.add(event.kind)
    }
  })
  return { events, milestones }
}

// Summaries use only the interval up to the displayed frame, never future data.
export function era(rows: HistoryEntry[], index: number) {
  const start = Math.floor(index/15)*15
  const interval = rows.slice(start,index+1)
  const first = interval[0], last = rows[index]
  const events = interval.flatMap(row=>row.events)
  const peak = Math.max(...interval.map(row=>row.territory))
  const counts = ['colonize','contact','war','diplomacy','transfer']
    .map(kind=>({kind,n:events.filter(e=>e.kind===kind).length})).filter(c=>c.n)
  const activity = counts.map(({kind,n})=>kinds[kind]+' '+n).join(' · ')
  return {range:tickName(first.tick)+' – '+tickName(last.tick),
    summary:'我方领星峰值 '+peak+' 颗，当前 '+last.territory+' 颗。可见星系 '+last.systems+' 个。',
    activity:activity || '已记录 '+events.length+' 条事件'}
}

// Each chapter spans at most 15 recorded frames. The closing frame is also
// the destination when a reader selects the chapter.
export function chapters(rows: HistoryEntry[]): Moment[] {
  const result: Moment[] = []
  for (let start=0; start<rows.length; start+=15) {
    const index = Math.min(start+14,rows.length-1)
    const period = rows.slice(start,index+1)
    const first = rows[start], last = rows[index]
    const events = period.flatMap(row=>row.events)
    const highlight = ['ending','contact','war','diplomacy','colonize','transfer'].map(
      kind=>events.find(e=>e.kind===kind)).find(Boolean)
    const territory = first.territory===last.territory ?
      '期初和期末均有 '+last.territory+' 颗领星' :
      '领星从 '+first.territory+' 颗变为 '+last.territory+' 颗'
    const exploration = '观测范围最多覆盖 '+Math.max(...period.map(r=>r.systems))+' 个星系'
    const facts = highlight ? tickName(highlight.tick)+'，'+highlight.summary : ''
    result.push({index,event:{
      tick:last.tick, kind:'era', sourcePlanetId:null, targetPlanetId:null,
      summary:territory+'，'+exploration+'。共记录 '+events.length+' 条可见事件。'+facts,
    }})
  }
  return result
}
