import { Icon } from './Hud'
import { useEffect, useRef, useState } from 'react'
import { api, type Chronicle, type ChronicleBook } from '../apis/client'
import { ChronicleSky } from './ChronicleSky'
import { tickName } from './chronicle'

const labels: Record<string,string> = {
  first_contact:'首次接触', alliance:'首次建交', betrayal:'盟友背刺', war_declared:'战争爆发',
  crisis:'母星危机', ending:'终局', era:'纪元回顾',
}
const modes = { MOCK:'本地模式', TEXT_ONLY:'AI 叙事', FULL:'AI 图文' }
const phases = { generating:'撰写中', text_ready:'插图生成中', ready:'已收录', fallback:'已降级' }
const busy = (e:Chronicle) => e.status==='generating' || e.status==='text_ready'
type Props = {
  expandedLabel?: boolean
  saveId:string
  userToken:string
  tick:number
  demoBook?:ChronicleBook
  onRead?:(tick:number)=>void
  onOpen?:()=>void
}

function Plate({entry,saveId,userToken}:{entry:Chronicle;saveId:string;userToken:string}) {
  const [image,setImage] = useState('')
  const [failed,setFailed] = useState(false)
  const [expanded,setExpanded] = useState(false)
  useEffect(()=>{
    if (!entry.illustrated) return
    const abort = new AbortController()
    api.chronicleImage(userToken,saveId,entry.id,abort.signal)
      .then(value=>{if (!abort.signal.aborted) setImage(value)})
      .catch(()=>{if (!abort.signal.aborted) setFailed(true)})
    return ()=>abort.abort()
  },[saveId,userToken,entry.id,entry.illustrated])
  return <div className="relative overflow-hidden border-b border-rule bg-ink">
    {image && !failed ?
      <button className="block w-full" onClick={()=>setExpanded(!expanded)} title="切换完整插图">
        <img src={image} alt={entry.title} onError={()=>setFailed(true)}
          className={expanded?'max-h-[58vh] w-full object-contain':'h-[clamp(155px,29vh,306px)] w-full object-cover'}/>
      </button> :
      <div className="h-[clamp(155px,29vh,306px)]"><ChronicleSky tick={entry.tick} reason={entry.reasons[0]}/></div>}
    <span className="pointer-events-none absolute right-3 bottom-3 border border-white/20 bg-black/70 px-2 py-1 text-[10px] text-bone">
      {failed?'插图加载失败 · 本地星景':image?'AI 插图 · 点击缩放':entry.illustrated?'正在读取插图':'程序化星景'}
    </span>
  </div>
}

export function ChronicleLibrary({userToken,saveId,tick,demoBook,onRead,onOpen,expandedLabel}:Props) {
  const [book,setBook] = useState(demoBook)
  const [selected,setSelected] = useState('')
  const [error,setError] = useState('')
  const [open,setOpen] = useState(false)
  const [submitting,setSubmitting] = useState(false)
  const [refresh,setRefresh] = useState(0)
  const [seen,setSeen] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const pane = useRef<HTMLElement>(null)
  const entries = book?.entries ?? []
  const entry = entries.find(e=>e.id===selected) ?? entries[0]
  const latest = entries[0]
  useEffect(()=>{
    if (demoBook) return
    const abort = new AbortController()
    let timer:number|undefined
    async function poll() {
      try {
        const fresh = await api.chronicles(userToken,saveId,abort.signal)
        if (abort.signal.aborted) return
        setBook(fresh)
        setError('')
        if (fresh.entries.some(busy)) timer=window.setTimeout(poll,2500)
      } catch {
        if (!abort.signal.aborted) setError('暂时无法读取编年史，请检查后端是否已更新。')
      }
    }
    void poll()
    return ()=>{abort.abort();window.clearTimeout(timer)}
  },[saveId,userToken,tick,demoBook,open,refresh])
  useEffect(()=>{
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  },[open])
  useEffect(()=>{pane.current?.scrollTo(0,0)},[entry?.id,open])

  async function retry(e:Chronicle) {
    const withImage = book?.mode==='FULL' && book.imageUsed<book.imageLimit && book.dailyImages<book.dailyLimit &&
      (e.reasons[0]!=='era' || e.reasons.length>1 || book.periodicImage)
    const action = e.aiText?'仅生成插图':withImage?'生成叙事和插图':'生成叙事'
    if (submitting || !window.confirm('将用本篇可见事件和前情摘要请求模型，'+action+'，可能产生费用。继续吗？')) return
    setSubmitting(true)
    try {
      await api.retryChronicle(userToken,saveId,e.id)
      setRefresh(n=>n+1)
    } catch (err) {
      setError(err instanceof Error ? err.message : '重试失败')
    } finally {setSubmitting(false)}
  }

  function close() {
    setSeen(latest?.id ?? '')
    setOpen(false)
  }
  const unread = latest && latest.id!==seen && !demoBook && latest.tick===tick
  return <>
    <button className="hud-button" aria-label="图文编年史" title={unread?'图文编年史 · 有新篇章':'图文编年史'}
      onClick={()=>{setSelected('');setOpen(true);onOpen?.()}}>
      <Icon name="scroll"/>
      {expandedLabel && '图文编年史'}
      {unread && <span className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-amber" aria-label="新篇章"/>}
    </button>
    {open && <dialog ref={dialog} onCancel={close} aria-label="图文编年史"
      className="fixed inset-0 m-auto h-[min(90dvh,850px)] max-h-none w-[min(94vw,1080px)] max-w-none overflow-hidden border border-rule-strong bg-panel text-left font-sans text-bone shadow-2xl backdrop:bg-black/80">
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-4 border-b border-rule px-5 py-3">
          <strong className="text-base tracking-widest">图文编年史</strong>
          <span className="hidden font-mono text-[10px] tracking-widest text-stone sm:inline">STELLAR CHRONICLES</span>
          <span className="ml-auto text-xs text-amber">{book && modes[book.mode]}{demoBook?' · 离线演示':''}</span>
          <button className="border border-rule-strong px-3 py-1 text-xs hover:text-signal" onClick={close}>关闭 ×</button>
        </div>
        {error && <p className="bg-crimson/15 px-5 py-2 text-xs text-[#ffabab]">{error}
          <button className="ml-3 underline" onClick={()=>setRefresh(n=>n+1)}>刷新</button></p>}
        {book && book.mode!=='MOCK' && !book.configured && <p className="bg-amber/10 px-5 py-2 text-xs text-amber">当前没有可用密钥，已使用本地内容。可在游戏右上角「设置」中填写 API Key。</p>}
        {book && entry ? <div className="flex min-h-0 flex-1">
          <nav className="w-[28%] shrink-0 overflow-y-auto border-r border-rule bg-ink" aria-label="篇章目录">
            <div className="border-b border-rule px-4 py-3 text-xs tracking-widest text-stone">倒序目录 · {entries.length} 篇</div>
            {entries.map(e=><button key={e.id} onClick={()=>setSelected(e.id)} aria-pressed={e.id===entry.id}
              className={'block w-full border-b border-l-2 border-b-rule px-4 py-4 text-left hover:bg-panel-alt '+
                (entry.id===e.id?'border-l-signal bg-[#241c19]':'border-l-transparent')}>
              <span className="flex flex-wrap justify-between gap-1 font-mono text-[11px] text-[#94a7ba]">
                <span className="text-signal">{tickName(e.tick)}</span>{labels[e.reasons[0]]}
              </span>
              <span className="mt-2 block text-sm leading-relaxed">{e.title}</span>
              {busy(e) && <span className="text-xs text-amber">{phases[e.status]}</span>}
            </button>)}
          </nav>
          <article className="min-w-0 flex-1 overflow-y-auto" ref={pane}>
            <Plate key={entry.id} entry={entry} userToken={userToken} saveId={saveId}/>
            <div className="px-6 pt-5 pb-7 md:px-9">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span className="text-signal">{entry.startTick!==entry.tick?tickName(entry.startTick)+' — ':''}{tickName(entry.tick)}</span>
                <span className="text-[#92c8ea]">{entry.reasons.map(r=>labels[r]).join(' · ')}</span>
                <span className="text-stone">{entry.aiText?'AI 叙事':'本地纪要'} · {phases[entry.status]}</span>
                {onRead && <button className="ml-auto border border-rule-strong px-2 py-1 hover:text-signal" onClick={()=>{close();onRead(entry.tick)}}>查看当时星图 →</button>}
              </div>
              <h2 className="mt-3 text-2xl font-semibold tracking-wide">{entry.title}</h2>
              <div className="mt-4 space-y-2 text-sm leading-[1.95] text-[#d1d4d7]">
                {entry.text.split('\n').filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}
              </div>
              {entry.notice && <p className="mt-4 text-xs leading-relaxed text-stone">{entry.notice}
              </p>}
              {!busy(entry) && !entry.illustrated && entry.attempts<2 && book.configured && book.mode!=='MOCK' &&
                  (entry.aiText ? book.imageUsed<book.imageLimit && book.dailyImages<book.dailyLimit : book.textUsed<book.textLimit) &&
                  (!entry.aiText || (book.mode==='FULL' && (entry.reasons[0]!=='era' || entry.reasons.length>1 || book.periodicImage))) &&
                  <button className="mt-3 border border-amber/60 px-3 py-1.5 text-xs text-amber" disabled={submitting} onClick={()=>retry(entry)}>
                    {entry.aiText?'生成插图':entry.status==='fallback'?'重试生成':'生成 AI 版'} · 可能计费
                  </button>}
              <details key={entry.id} className="mt-5 border-t border-rule pt-3 text-xs text-[#acbaca]">
                <summary className="cursor-pointer text-[#a1ccef]">核对原始事件 · {entry.facts.length} 条摘录</summary>
                {entry.facts.map((f,i)=><p className="mt-2 leading-relaxed" key={i}>{f}</p>)}
              </details>
            </div>
          </article>
        </div> : <div className="m-auto max-w-lg px-4 text-sm leading-8 text-[#bcc8d3]">
          {book?'暂无篇章。首次接触、正式建交、宣战、母星危机、结局和每 15 回合会自动记录。':error?'':'正在读取编年史…'}
        </div>}
        {book && <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-1 border-t border-rule bg-ink px-5 py-3 font-mono text-[11px] text-[#a7b1bc]">
          <span>本局文本 {book.textUsed} / {book.textLimit}</span>
          <span>本局插图 {book.imageUsed} / {book.imageLimit}</span>
          <span>今日插图 {book.dailyImages} / {book.dailyLimit}</span>
          <span>已报告文本用量 {book.tokens} tokens</span>
          <span className="ml-auto text-stone">次数含请求失败</span>
        </div>}
      </div>
    </dialog>}
  </>
}
