import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GamePage } from '../../src/pages/GamePage'
import type { BranchInfo, ChronicleBook, VisibleWorldResponse } from '../../src/apis/client'
import library from '../chronicles.json'
import type { BranchAccess } from '../../src/views/BranchTree'
import recordings from '../history.json'
import examples from './worlds.json'
import '../../src/style.css'
import './home.css'

const frames=recordings as VisibleWorldResponse[]
const book=library as ChronicleBook
const maps=examples as VisibleWorldResponse[]
const presets=['小型','中型','大型']
const menu=[['play','继续游戏'],['add','新建宇宙'],['archive','载入存档'],['book','游戏指南']] as const
const icons={
  play:'M6 4v16l13-8Z',
  add:'M12 2v20M2 12h20',
  archive:'M3 9v11h18V9M2 4h20v5H2zM9 13h6',
  book:'M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  right:'M3 12h17m-6-6 6 6-6 6',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a8 6 0 1 1 16 0v1Z',
  muted:'M3 9v6h4l5 4V5L7 9zM16 10l5 5m0-5-5 5',
  sound:'M3 9v6h4l5 4V5L7 9zM16 8q4 4 0 8m3-11q6 7 0 14',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  close:'M5 5l14 14m0-14L5 19',
  down:'M6 9l6 6 6-6',
}
function Icon({name,size=20}:{name:keyof typeof icons;size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill={name==='play'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"><path d={icons[name]}/></svg>
}
function Logo(){
  return <div className="oa-brand"><svg viewBox="0 0 48 48" width="42" height="42" aria-hidden>
    <circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" strokeWidth="1"/>
    <path fill="currentColor" d="M24 0l3.2 18 9.5-7.2-6.8 10.3L48 24l-18 3 6.7 10L27 30l-3 18-3-18-10 7 7-10L0 24l18-3-7-10 10 7z"/>
    <circle cx="24" cy="24" r="3.2" fill="#0a121d"/>
  </svg>ASTROCELL</div>
}

type Page='setup'|'saves'|'guide'|'profile'|'planet'
type World=VisibleWorldResponse
const tick=(t:number)=>'T'+String(t).padStart(3,'0')
const initial=frames.slice(0,13).map(w=>({...w,saveName:'启明纪元',saveId:'home-original'}))
const timelines=new Map<string,World[]>([['home-original',initial]])
const branches:BranchInfo[]=[]
function rowFor(w:World,parentId:string|null=null):BranchInfo{
  return {saveId:w.saveId,saveName:w.saveName,parentId,forkTick:parentId?w.tick:0,
    tick:w.tick,ending:w.ending,firstRestorable:0}
}
branches.push(rowFor(initial.at(-1)!))
const localAccess:BranchAccess={
  async listBranches(_,id){
    function root(s:string):string{
      const parent=branches.find(b=>b.saveId===s)?.parentId
      return parent?root(parent):s
    }
    return branches.filter(b=>root(b.saveId)===root(id))
  },
  async getVisibleWorld(_,id){return timelines.get(id)!.at(-1)!},
  async forkBranch(_,parent,t,name){
    const saveId='home-branch-'+branches.length
    const past=timelines.get(parent)!.slice(0,t+1).map(f=>({...f,saveId,saveName:name||'平行宇宙 '+branches.length}))
    const next=past.at(-1)!
    timelines.set(saveId,past)
    branches.push(rowFor(next,parent))
    return next
  },
}

function Modal({children,close,title}:{children:ReactNode;close:()=>void;title:string}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current!;d.showModal();return ()=>d.close()},[])
  return <dialog ref={ref} className="oa-dialog" aria-label={title} onCancel={close}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div>
      <div className="oa-modal-title"><h2>{title}</h2><button aria-label="关闭" onClick={close}><Icon name="close"/></button></div>
      {children}
    </div>
  </dialog>
}

function Home(){
  const [page,setPage]=useState<Page>()
  const [active,setActive]=useState<World>()
  const [recent,setRecent]=useState(initial.at(-1)!)
  const [name,rename]=useState('观测者')
  const [universe,setUniverse]=useState('远星纪元')
  const [size,selectSize]=useState(1)
  const [sound,toggleSound]=useState(false)
  const [full,toggleFull]=useState(false)
  const [choice,choose]=useState(0)
  const menuRef=useRef<HTMLElement>(null)
  const speaker=useRef<AudioContext|null>(null)
  function openWorld(w:World) {
    setRecent(w);setActive(w);setPage(undefined);choose(0)
  }
  function start(){
    if(!universe.trim())return
    const w={...maps[size],saveName:universe.trim(),saveId:'home-world-'+branches.length}
    timelines.set(w.saveId,[w])
    branches.push(rowFor(w))
    openWorld(w)
  }
  function mute(){
    if(speaker.current){
      void speaker.current.close()
      speaker.current=null;toggleSound(false);return
    }
    const ctx=speaker.current=new AudioContext()
    const gain=ctx.createGain()
    gain.gain.setValueAtTime(0,ctx.currentTime)
    gain.gain.linearRampToValueAtTime(.031,ctx.currentTime+1)
    gain.connect(ctx.destination)
    for(const hz of [110,164.81,220.15,246.94,329.6]){
      const tone=ctx.createOscillator()
      tone.frequency.value=hz;tone.connect(gain);tone.start()
    }
    toggleSound(true)
  }
  useEffect(()=>{
    const change=()=>toggleFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',change)
    return ()=>{document.removeEventListener('fullscreenchange',change);void speaker.current?.close()}
  },[])
  useEffect(()=>{
    if(active||page)return
    function onKey(e:KeyboardEvent){
      const items=menuRef.current!.querySelectorAll('button')
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault()
        items[(choice+(e.key==='ArrowDown'?1:items.length-1))%items.length].focus()
      }
      if(e.key==='Enter' && (e.target===document.body || menuRef.current!.contains(e.target as Node))){
        e.preventDefault()
        items[choice].click()
      }
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[page,choice,active])

  if(active)return <GamePage key={active.saveId} preview initialWorld={active} userToken=""
    onBackToLobby={()=>setActive(undefined)} onEnterBranch={openWorld} branchAccess={localAccess}
    demoHistory={timelines.get(active.saveId)} demoBook={{...book,entries:active.saveId==='home-original'?book.entries.filter(e=>e.tick<=active.tick):[]}}/>
  const target=recent.visiblePlanets.find(p=>p.isHomeworld && p.ownerCivId===recent.playerCivId)??recent.visiblePlanets[0]
  const system=recent.visibleSystems.find(s=>s.id===target.systemId)!
  const choices=[()=>openWorld(recent),()=>setPage('setup'),()=>setPage('saves'),()=>setPage('guide')]
  const close=()=>setPage(undefined)
  const labels={setup:'新建宇宙',saves:'载入存档',guide:'游戏指南',profile:'观测者档案',planet:target.name}
  return <div className="oa">
    <div className="oa-sky" aria-hidden/>
    <div className="oa-shade" aria-hidden/>
    <header>
      <Logo/>
      <div className="oa-tools">
        <button title={sound?'关闭环境音':'开启环境音'} aria-label="环境音" aria-pressed={sound} onClick={mute}><Icon name={sound?'sound':'muted'}/></button>
        {document.fullscreenEnabled && <button title={full?'退出全屏':'全屏显示'} aria-label="全屏" aria-pressed={full}
          onClick={()=>full?document.exitFullscreen():document.documentElement.requestFullscreen()}><Icon name="full" size={18}/></button>}
        <button onClick={()=>setPage('profile')} className="oa-identity"><Icon name="user" size={18}/>{name}<Icon name="down" size={14}/></button>
      </div>
    </header>
    <main>
      <h1>星胞</h1>
      <div className="oa-subtitle"><i/>星际文明演化模拟</div>
      <nav ref={menuRef} aria-label="主菜单">
        {menu.map(([icon,label],i)=><button key={label} className={i===choice?'oa-choice':''}
          onFocus={()=>choose(i)} onMouseEnter={()=>choose(i)} onClick={choices[i]}>
          <Icon name={icon}/><span>{label}</span>
          {i===0?<small>{tick(recent.tick)}</small>:null}
          <Icon name="right" size={21}/>
        </button>)}
      </nav>
    </main>
    <button className="oa-pin" onClick={()=>setPage('planet')} aria-label="查看母星">
      <i/><span><small>{system.name}</small>{target.name}<Icon name="right" size={16}/></span>
    </button>
    <footer>
      <div className="oa-keys"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>Enter</kbd> 确认 <kbd>Esc</kbd> 返回</div>
      <div className="oa-version"><i/>离线预览<span/>V 0.1.0</div>
    </footer>
    {page && <Modal title={labels[page]} close={close}>
      {page==='setup' && <form onSubmit={e=>{e.preventDefault();start()}}>
        <label>宇宙名称<input required maxLength={28} value={universe} onChange={e=>setUniverse(e.target.value)}/></label>
        <div className="oa-heading">星图规模</div>
        <div className="oa-presets">{maps.map((w,i)=>
          <button type="button" key={i} aria-pressed={size===i} onClick={()=>selectSize(i)}>
            {presets[i]}<small>{w.visibleSystems.length+w.foggedSystems.length} 星系</small>
          </button>)}</div>
        <p>{maps[size].totalPlanetCount} 颗星球，开局可见 {maps[size].visiblePlanets.length} 颗。预览使用固定星图，刷新后清空临时存档。</p>
        <button className="oa-action" disabled={!universe.trim()}>进入星图 <Icon name="right"/></button>
      </form>}
      {page==='saves' && <>
        <div className="oa-saves">{[...branches].reverse().map(b=>
          <button key={b.saveId} onClick={()=>openWorld(timelines.get(b.saveId)!.at(-1)!)}>
            <Icon name="archive"/><span>{b.saveName}</span><small>{tick(b.tick)}</small><Icon name="right"/>
          </button>)}</div>
        <p>仅列出本地演示存档。进入星图后，点击顶栏右侧的回转箭头返回首页。</p>
      </>}
      {page==='guide' && <div className="oa-guide">
        <h3>银河　2D</h3><p>滚轮缩放星图，拖动平移。单击星球看指标，双击进入往来视角。</p>
        <h3>往来　2.5D</h3><p>内环显示星系内部航线，外环显示跨星系往来。双击星球观察地表。</p>
        <h3>星球　3D</h3><p>拖动旋转星球，滚轮调整距离，按 Esc 逐层返回。顶栏回转箭头返回主菜单。</p>
        <h3>星史与分支</h3><p>在「载入存档」中选择启明纪元，从星史回看文明演化，也可以选择回合创建临时分支。</p>
      </div>}
      {page==='profile' && <form onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get('alias')).trim();if(value){rename(value);close()}}}>
        <label>显示名称<input name="alias" defaultValue={name} maxLength={8} required pattern=".*\S.*"/></label>
        <p>本次预览使用访客身份，无需登录。昵称仅在当前页面有效。</p>
        <button className="oa-action">应用</button>
      </form>}
      {page==='planet' && <>
        <p>{system.name}　／　{recent.saveName}　／　{tick(recent.tick)}</p>
        <div className="oa-stats">{([['矿产',target.mineral],['环境',target.environment],['财力',target.wealth],['科技',target.techLevel],['稳定',target.stability],['战力',target.militaryPower]] as const).map(([name,val])=>
          <div key={name}>{name}<b>{Math.round(val)}</b></div>)}</div>
        <button className="oa-action" onClick={()=>openWorld(recent)}>前往母星 <Icon name="right"/></button>
      </>}
    </Modal>}
  </div>
}
createRoot(document.getElementById('root')!).render(<Home/>)
