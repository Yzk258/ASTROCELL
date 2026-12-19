import { useState, type FormEvent } from 'react'
import type { api, UniverseSize } from '../apis/client'
import { Icon } from './LobbyMenu'

const SIZE_PRESETS: {
  id: UniverseSize
  label: string
  sysRange: string
  minSys: number
  maxSys: number
  minP: number
  maxP: number
  note: string
}[] = [
  {
    id: 'small',
    label: '小型',
    sysRange: '5–10 星系',
    minSys: 5,
    maxSys: 10,
    minP: 3,
    maxP: 5,
    note: '每星系 3–5 颗星，节奏紧凑',
  },
  {
    id: 'medium',
    label: '中型',
    sysRange: '10–20 星系',
    minSys: 10,
    maxSys: 20,
    minP: 5,
    maxP: 7,
    note: '每星系 5–7 颗星，标准格局',
  },
  {
    id: 'large',
    label: '大型',
    sysRange: '20–100 星系',
    minSys: 20,
    maxSys: 100,
    minP: 7,
    maxP: 10,
    note: '每星系 7–10 颗星，星系数按指数分布抽样',
  },
]


type Options=Parameters<typeof api.createSave>[1]

export function NewUniverse({create,busy}:{create:(options:Options)=>void;busy:boolean}){
  const [preset,select]=useState(SIZE_PRESETS[0])
  const [advanced,toggle]=useState(false)
  const [min,setMin]=useState(preset.minP)
  const [max,setMax]=useState(preset.maxP)

  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const seed=String(data.get('seed')??'').trim()
    const count=Number(data.get('count'))
    // Preserve the existing mapping of text seeds to a signed 32-bit integer.
    const worldSeed=!seed ? null : Number.isFinite(Number(seed)) ? Number(seed)
      : Array.from(seed).reduce((acc,ch)=>(acc*31+ch.charCodeAt(0))|0,7)
    create({
      saveName:String(data.get('saveName')).trim() || '未命名星域存档',
      universeSize:preset.id,systemCount:count||null,
      planetsPerSystemMin:min,planetsPerSystemMax:max,worldSeed,
    })
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy}>
      <label>宇宙名称<input name="saveName" defaultValue="启明纪元 · 存档一" placeholder="输入存档名称"/></label>
      <div className="oa-heading">星图规模</div>
      <div className="oa-presets">{SIZE_PRESETS.map(p=>
        <button type="button" key={p.id} aria-pressed={p.id===preset.id}
          onClick={()=>{select(p);setMin(p.minP);setMax(p.maxP)}}>
          {p.label}<small>{p.sysRange}</small>
        </button>)}</div>
      <p>{preset.note}</p>
      <button type="button" className="oa-link" aria-expanded={advanced} onClick={()=>toggle(!advanced)}>
        {advanced?'收起高级参数':'更多世界选项'} <Icon name="down" size={16}/>
      </button>
      <div hidden={!advanced} className="oa-advanced">
        <label>指定星系数（可选）
          <input key={preset.id} name="count" type="number" min={3} max={100} placeholder={preset.minSys+' ~ '+preset.maxSys}
            onInvalid={()=>toggle(true)}/>
        </label>
        <div className="oa-range">
          <label>每系最少星球数<input type="number" required min={3} max={12} value={min} onInvalid={()=>toggle(true)}
            onChange={e=>{const v=+e.target.value;setMin(v);setMax(Math.max(v,max))}}/></label>
          <label>每系最多星球数<input type="number" required min={min} max={12} value={max} onInvalid={()=>toggle(true)}
            onChange={e=>setMax(+e.target.value)}/></label>
        </div>
        <label>世界随机种子<input name="seed" placeholder="留空随机生成"/></label>
      </div>
      <button className="oa-action">{busy?'生成中…':'生成并进入宇宙'} <Icon name="right"/></button>
    </fieldset>
  </form>
}
