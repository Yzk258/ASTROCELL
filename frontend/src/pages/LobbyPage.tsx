import { useEffect, useState, type FormEvent } from 'react'
import { api, type AuthResponse, type SaveSummary, type VisibleWorldResponse } from '../apis/client'
import { Icon, LobbyMenu, Modal, tick, type Destination } from '../lobby/LobbyMenu'
import { NewUniverse } from '../lobby/NewUniverse'
import { STAT_ROWS } from '../views/atlasStyle'

const ENDING_NAMES: Record<string, string> = {
  dominion: '统治结局',
  chaos: '混沌结局',
  as_before: '一切如初结局',
  grand_unity: '文明大团结结局',
  utopian_illusion: '乌托邦式幻想结局',
  poetry: '诗歌结局',
}


const titles={setup:'新建宇宙',saves:'载入存档',guide:'游戏指南',profile:'指挥官账号',
  planet:'启明母星',resume:'继续游戏',remove:'删除存档',auth:'指挥官登录'}
type Page=keyof typeof titles
const message=(e:unknown)=>e instanceof Error && !(e instanceof TypeError)?e.message:'无法连接游戏服务，请检查后端后重试。'

export function LobbyPage({auth,onAuth,onLogout,onEnterWorld,lastSaveId}:{
  auth:AuthResponse|null
  onAuth:(auth:AuthResponse)=>void
  onLogout:()=>void
  onEnterWorld:(world:VisibleWorldResponse)=>void
  lastSaveId?:string
}){
  const [page,setPage]=useState<Page>()
  const [intent,setIntent]=useState<Destination>('profile')
  const [register,setRegister]=useState(false)
  const [saves,setSaves]=useState<SaveSummary[]>()
  const [listError,setListError]=useState('')
  const [refresh,reload]=useState(0)
  const [removing,setRemoving]=useState<SaveSummary>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [db,setDb]=useState<string>()
  const [preview,setPreview]=useState<VisibleWorldResponse>()
  const token=auth?.userToken
  // The server orders saves by modification time. Prefer the branch just played in this session.
  const recent=saves?.find(s=>s.saveId===lastSaveId)??saves?.[0]

  useEffect(()=>{
    let live=true
    api.health().then(h=>{if(live)setDb(h.dbMode)}).catch(()=>{if(live)setDb('')})
    return ()=>{live=false}
  },[refresh,token])

  useEffect(()=>{
    if(!token)return
    let live=true
    api.listSaves(token).then(r=>{if(live)setSaves(r.saves)})
      .catch(e=>{if(live)setListError(message(e))})
    return ()=>{live=false}
  },[token,refresh])

  function show(next?:Page){
    setError('')
    setPage(next)
  }
  function open(next:Destination){
    if(busy)return
    if(auth || next==='guide' || next==='planet')return show(next)
    setIntent(next)
    setRegister(next==='setup')
    show('auth')
  }

  // Read the actual visible snapshot only when the user requests it.
  useEffect(()=>{
    if(!token || !saves || (page!=='resume' && page!=='planet'))return
    if(!recent){
      if(page==='resume')setPage('setup')
      return
    }
    let live=true
    api.getVisibleWorld(token,recent.saveId).then(world=>{
      if(!live)return
      if(page==='resume')onEnterWorld(world)
      else setPreview(world)
    }).catch(e=>{if(live)setError(message(e))})
    return ()=>{live=false}
  },[page,recent,saves,token,onEnterWorld])

  async function run(action:()=>Promise<void>){
    if(busy)return
    setBusy(true)
    setError('')
    try{await action()}catch(e){setError(message(e))}finally{setBusy(false)}
  }
  function authenticate(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    void run(async()=>{
      const login=register?api.register:api.login
      const result=await login(String(data.get('username')).trim(),String(data.get('password')))
      onAuth(result)
      show(intent==='profile'?(register?'setup':undefined):intent)
    })
  }
  function logout(){
    setSaves(undefined)
    setPreview(undefined)
    setRemoving(undefined)
    setListError('')
    show()
    onLogout()
  }
  const home=preview?.visiblePlanets.find(p=>p.id===preview.visibleCivilizations.find(c=>c.id===preview.playerCivId)?.homePlanetId)
  const waiting=!!auth && !saves && (page==='resume'||page==='saves'||page==='planet')
  const title=page==='auth' && register?'注册新指挥官':page && titles[page]

  return <LobbyMenu recent={recent} name={auth?.user.username} connected={db===undefined?null:!!db}
    open={open} blocked={!!page || busy}>
    {page && title && <Modal key={page} title={title} close={()=>show()} busy={busy}>
      {page==='auth' && <form onSubmit={authenticate}>
        <label>用户名<input name="username" autoComplete="username" required minLength={2} placeholder="至少 2 个字符"/></label>
        <label>密码<input name="password" autoComplete={register?'new-password':'current-password'}
          required minLength={3} type="password" placeholder="至少 3 个字符"/></label>
        <button className="oa-action" disabled={busy}>{busy?'连接中…':register?'注册并进入':'登录'} <Icon name="right"/></button>
        <button type="button" className="oa-link oa-switch" disabled={busy} onClick={()=>{setRegister(!register);setError('')}}>
          {register?'已有账号？登录':'没有账号？注册新指挥官'}
        </button>
      </form>}
      {page==='profile' && auth && <>
        <h3>{auth.user.username}</h3>
        <p>存档 {saves?.length??'—'}　／　数据库 {db||'未连接'}</p>
        <button className="oa-action" onClick={logout}>退出登录</button>
      </>}
      {page==='guide' && <div className="oa-guide">
        <h3>银河　2D</h3><p>滚轮缩放，拖动平移。点击领星下达指令，双击星球进入往来视角。</p>
        <h3>往来　2.5D</h3><p>内环显示系内航线，外环显示跨星系往来。筛选建交、运送或交战，双击星球观察地表。</p>
        <h3>星球　3D</h3><p>拖动旋转，滚轮调整距离。按 Esc 逐层返回，点击顶栏的房屋图标返回首页。</p>
        <h3>星史与分支</h3><p>结束回合后自动保存。打开星史回看过去，在「分支」中选择回合创建平行宇宙。</p>
      </div>}
      {page==='setup' && token && <NewUniverse busy={busy} create={opts=>run(async()=>{
        onEnterWorld(await api.createSave(token,opts))
      })}/>}
      {waiting && (listError ? <>
        <p role="alert">{listError}</p>
        <button className="oa-action" onClick={()=>{setListError('');reload(n=>n+1)}}>重新获取存档</button>
      </> : <p>读取存档中…</p>)}
      {page==='resume' && saves && !error && <p>正在载入 {recent?.saveName}…</p>}
      {page==='saves' && token && saves && <>
        {saves.length===0?<p>还没有存档，创建你的第一个宇宙。</p>:
          <div className="oa-saves">{saves.map(s=><div className="oa-save" key={s.saveId}>
            <button disabled={busy} onClick={()=>run(async()=>onEnterWorld(await api.getVisibleWorld(token,s.saveId)))}>
              <Icon name="archive"/><span>{s.saveName}<small>{tick(s.tick)} · {s.ending?ENDING_NAMES[s.ending]:'进行中'}</small></span>
              <Icon name="right"/>
            </button>
            <button disabled={busy} className="oa-delete" aria-label={'删除 '+s.saveName}
              onClick={()=>{setRemoving(s);show('remove')}}>删除</button>
          </div>)}</div>}
        <button className="oa-action" disabled={busy} onClick={()=>show('setup')}>新建宇宙 <Icon name="add"/></button>
      </>}
      {page==='remove' && removing && token && <>
        <p>确定删除「{removing.saveName}」及其历史记录？删除后无法恢复。</p>
        <button className="oa-action" disabled={busy} onClick={()=>run(async()=>{
          await api.deleteSave(token,removing.saveId)
          setSaves(current=>current?.filter(s=>s.saveId!==removing.saveId))
          setPreview(undefined)
          setRemoving(undefined)
          show('saves')
        })}>确认删除</button>
        <button className="oa-link oa-switch" disabled={busy} onClick={()=>show('saves')}>返回存档列表</button>
      </>}
      {page==='planet' && !waiting && !error && (recent && token ?
        preview?.saveId===recent.saveId ? <>
          <p>{recent.saveName}　／　{tick(preview.tick)}</p>
          {home?<div className="oa-stats">{STAT_ROWS.map(([key,label])=>
            <div key={key}>{label.split(' ')[0]}<b>{Math.round(home[key])}</b></div>)}</div>:<p>当前无法观测母星。</p>}
          <button className="oa-action" onClick={()=>onEnterWorld(preview)}>进入星图 <Icon name="right"/></button>
        </>:<p>正在观测母星…</p>
        : <>
          <p>启明星系是你出发的地方。发展母星、派出殖民舰队，或与其他文明建立联系。</p>
          <button className="oa-action" onClick={()=>open('setup')}>新建宇宙 <Icon name="right"/></button>
        </>)}
      {error && <p role="alert">{error}</p>}
    </Modal>}
  </LobbyMenu>
}
