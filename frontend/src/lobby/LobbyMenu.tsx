import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SaveSummary } from '../apis/client'
import './home.css'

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
export function Icon({name,size=20}:{name:keyof typeof icons;size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill={name==='play'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"><path d={icons[name]}/></svg>
}
function Logo(){
  return <div className="oa-brand"><svg viewBox="0 0 48 48" width="42" height="42" aria-hidden>
    <circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" strokeWidth="1"/>
    <path fill="currentColor" d="M24 0l3.2 18 9.5-7.2-6.8 10.3L48 24l-18 3 6.7 10L27 30l-3 18-3-18-10 7 7-10L0 24l18-3-7-10 10 7z"/>
    <circle cx="24" cy="24" r="3.2" fill="#0a121d"/>
  </svg>ASTROCELL</div>
}


export const tick=(t:number)=>'T'+String(t).padStart(3,'0')

export function Modal({children,close,title,busy}:{children:ReactNode;close:()=>void;title:string;busy:boolean}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current!;d.showModal();return ()=>d.close()},[])
  return <dialog ref={ref} className="oa-dialog" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(!busy && e.target===ref.current)close()}}>
    <div>
      <div className="oa-modal-title"><h2>{title}</h2><button disabled={busy} aria-label="关闭" onClick={close}><Icon name="close"/></button></div>
      {children}
    </div>
  </dialog>
}


export type Destination='resume'|'setup'|'saves'|'guide'|'profile'|'planet'
const actions:Destination[]=['resume','setup','saves','guide']

export function LobbyMenu({name,recent,connected,open,blocked,children}:{
  name?:string
  recent?:SaveSummary
  connected:boolean|null
  open:(destination:Destination)=>void
  blocked:boolean
  children:ReactNode
}) {
  const [sound,toggleSound]=useState(false)
  const [full,toggleFull]=useState(!!document.fullscreenElement)
  const [choice,choose]=useState(0)
  const menuRef=useRef<HTMLElement>(null)
  const speaker=useRef<AudioContext|null>(null)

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
    if(blocked)return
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
  },[blocked,choice])


  return <div className="oa">
    <div className="oa-sky" aria-hidden/>
    <div className="oa-shade" aria-hidden/>
    <header>
      <Logo/>
      <div className="oa-tools">
        <button title={sound?'关闭环境音':'开启环境音'} aria-label="环境音" aria-pressed={sound} onClick={mute}><Icon name={sound?'sound':'muted'}/></button>
        {document.fullscreenEnabled && <button title={full?'退出全屏':'全屏显示'} aria-label="全屏" aria-pressed={full}
          onClick={()=>full?document.exitFullscreen():document.documentElement.requestFullscreen()}><Icon name="full" size={18}/></button>}
        <button onClick={()=>open('profile')} className="oa-identity" aria-label={name?"当前账号 "+name:"登录或注册"}><Icon name="user" size={18}/><span>{name??"登录 / 注册"}</span><Icon name="down" size={14}/></button>
      </div>
    </header>
    <main>
      <h1>星胞</h1>
      <div className="oa-subtitle"><i/>星际文明演化模拟</div>
      <nav ref={menuRef} aria-label="主菜单">
        {menu.map(([icon,label],i)=><button key={label} className={i===choice?'oa-choice':''}
          onFocus={()=>choose(i)} onMouseEnter={()=>choose(i)} onClick={()=>open(actions[i])} title={i===0?recent?.saveName:undefined}>
          <Icon name={icon}/><span>{label}</span>
          {i===0 && recent?<small>{tick(recent.tick)}</small>:null}
          <Icon name="right" size={21}/>
        </button>)}
      </nav>
    </main>
    <button className="oa-pin" onClick={()=>open('planet')} aria-label="查看母星">
      <i/><span><small>启明星系</small>启明母星<Icon name="right" size={16}/></span>
    </button>
    <footer>
      <div className="oa-keys"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>Enter</kbd> 确认 <kbd>Esc</kbd> 返回</div>
      <div className="oa-version"><i className={connected===false?"oa-down":""}/>{connected===null?"连接中":connected?"服务在线":"服务未连接"}<span/>V 0.1.0</div>
    </footer>

    {children}
  </div>
}
