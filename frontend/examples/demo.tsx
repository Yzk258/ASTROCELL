import { useState } from 'react'
import type { BranchAccess } from '../src/views/BranchTree'
import type { BranchInfo } from '../src/apis/client'
import { createRoot } from 'react-dom/client'
import { GamePage } from '../src/pages/GamePage'
import book from './chronicles.json'
import type { ChronicleBook, VisibleWorldResponse } from '../src/apis/client'
import world from './large.json'
import history from './history.json'
import '../src/style.css'

// Separate, opt-in illustration. Never write synthetic events into the original snapshot.
const example = structuredClone(world) as VisibleWorldResponse
const player = example.visibleCivilizations[0]
player.ownedPlanets = [0,1,3,5]
player.techTier = 2
player.hasEverContacted = true
const foreign = [
  {id:1, name:'紫微联邦', color:'#6ba368', homePlanetId:141, relation:'allied'},
  {id:2, name:'轸宿议会', color:'#5798c4', homePlanetId:300, relation:'contacted'},
  {id:3, name:'奎宿帝国', color:'#c94c4c', homePlanetId:382, relation:'war'},
] as const
for (const {relation,...civ} of foreign) {
  example.visibleCivilizations.push({...player,...civ, tendency:'diplomatic', ownedPlanets:[civ.homePlanetId]})
  example.relations.find(r=>r.civB===civ.id)!.relation=relation
}
for (const civ of example.visibleCivilizations) {
  for (const id of civ.ownedPlanets) {
    const planet = example.visiblePlanets.find(p=>p.id===id)!
    planet.ownerCivId = civ.id
    planet.state = 'active_civ'
    planet.isHomeworld = id===civ.homePlanetId
  }
}
example.visibleTasks = [
  {id:'demo-transfer',kind:'transfer_external',fromPlanetId:1,toPlanetId:141,initiatorCivId:0,remainingTicks:3,mineralPayload:12,militaryPayload:5},
  {id:'demo-colony',kind:'colonize',fromPlanetId:0,toPlanetId:6,initiatorCivId:0,remainingTicks:2,mineralPayload:0,militaryPayload:8},
]
example.incomingRequests = [{id:'demo-request',fromCivId:2,toCivId:0,fromPlanetId:300,toPlanetId:3,kind:'alliance',mineralAmount:0,militaryAmount:0,createdTick:0}]
example.visibleWars = [{id:'demo-war',attackerPlanetId:382,defenderPlanetId:5,attackerCivId:3,defenderCivId:0,startedTick:0,wasAlliedBefore:false}]

// The demo can explore and fork its recorded turns, but has no simulation server.
const frames = history as VisibleWorldResponse[]
const root = world as VisibleWorldResponse
const branches:BranchInfo[] = [{saveId:root.saveId,saveName:root.saveName,parentId:null,
  forkTick:0,tick:frames.at(-1)!.tick,ending:null,firstRestorable:0}]
function frameAt(row:BranchInfo, tick:number) {
  return {...frames[tick],saveId:row.saveId,saveName:row.saveName}
}
const access: BranchAccess = {
  async listBranches() { return branches.slice() },
  async getVisibleWorld(_,id) {
    const row = branches.find(b=>b.saveId===id)!
    return frameAt(row,row.tick)
  },
  async forkBranch(_,parentId,tick,name) {
    const row = {saveId:'demo-'+branches.length,saveName:name,parentId,forkTick:tick,tick,ending:null,firstRestorable:tick}
    branches.push(row)
    return frameAt(row,tick)
  },
}

function Demo() {
  const [active,enter] = useState(root)
  const row = branches.find(b=>b.saveId===active.saveId)!
  const timeline = frames.slice(0,row.tick+1).map(f=>frameAt(row,f.tick))
  const chapters = book as ChronicleBook
  return <GamePage key={active.saveId} preview branchAccess={access} onEnterBranch={enter}
    demoBook={{...chapters,entries:chapters.entries.filter(e=>e.tick<=row.tick)}} demoHistory={timeline}
    userToken="" initialWorld={active} exampleWorld={active===root?example:undefined} onBackToLobby={()=>location.reload()} />
}

createRoot(document.getElementById('root')!).render(<Demo/>)
