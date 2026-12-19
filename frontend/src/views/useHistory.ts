import { useEffect, useRef, useState } from 'react'
import { api, type HistoryEntry, type VisibleWorldResponse } from '../apis/client'
import { summarize } from './chronicle'

export function useHistory(userToken:string, saveId:string, demo?:VisibleWorldResponse[], initialTick?:number) {
  const [rows,setRows] = useState<HistoryEntry[]>([])
  const [index,setIndex] = useState(0)
  const [frame,setFrame] = useState<VisibleWorldResponse>()
  const [playing,setPlaying] = useState(false)
  const [speed,setSpeed] = useState(1)
  const [error,setError] = useState('')
  const [attempt,retry] = useState(0)
  const cache = useRef(new Map<number,VisibleWorldResponse>())

  useEffect(() => {
    const abort = new AbortController()
    const load = async () => {
      try {
        const entries = demo ? demo.map(summarize) : await api.listHistory(userToken,saveId,abort.signal)
        if (abort.signal.aborted) return
        if (!entries.length) throw new Error('此存档尚无可回看的星图。')
        setRows(entries)
        const start = entries.findIndex(row=>row.tick===initialTick)
        setIndex(start<0 ? entries.length-1 : start)
      } catch (e) {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '星史加载失败')
      }
    }
    void load()
    return () => abort.abort()
  }, [userToken,saveId,demo,attempt,initialTick])

  function remember(next:VisibleWorldResponse) {
    const frames = cache.current
    if (frames.size >= 12 && !frames.has(next.tick)) frames.delete(frames.keys().next().value!)
    frames.set(next.tick,next)
  }

  const target = rows[index]
  useEffect(() => {
    if (!target) return
    const tick = target.tick
    const known = demo?.[index] ?? cache.current.get(tick)
    if (known) { setFrame(known); return }
    const abort = new AbortController()
    // Debounce dragging. Stale responses cannot replace a newer selection.
    const timer = window.setTimeout(async () => {
      try {
        const next = await api.historyFrame(userToken,saveId,tick,abort.signal)
        if (abort.signal.aborted) return
        if (next.tick !== tick || next.saveId !== saveId) throw new Error('回合数据不匹配，请重新载入。')
        remember(next)
        setFrame(next)
      } catch (e) {
        if (!abort.signal.aborted) {
          setPlaying(false)
          setError(e instanceof Error ? e.message : '星图加载失败')
        }
      }
    }, 45)
    return () => { abort.abort(); window.clearTimeout(timer) }
  },[target,index,userToken,saveId,demo])

  const ready = !!frame && target?.tick === frame.tick
  const last = rows.length-1
  useEffect(() => {
    if (!playing || !ready) return
    if (index === last) { setPlaying(false); return }
    const abort = new AbortController()
    const next = rows[index+1].tick
    if (!demo && !cache.current.has(next)) {
      // Fetch during the dwell time, with normal foreground loading as fallback.
      void api.historyFrame(userToken,saveId,next,abort.signal).then(view=>{
        if (!abort.signal.aborted && view.tick===next && view.saveId===saveId) remember(view)
      }).catch(()=>{})
    }
    const timer = window.setTimeout(()=>setIndex(index+1),1300/speed)
    return () => { abort.abort(); window.clearTimeout(timer) }
  },[playing,index,last,speed,ready,rows,demo,userToken,saveId])

  function seek(value:number) {
    setPlaying(false)
    setIndex(Math.max(0,Math.min(last,value)))
  }
  function toggle() {
    if (!playing && index === last) setIndex(0)
    setPlaying(!playing)
  }
  return {rows,frame,index,playing,speed,setSpeed,seek,toggle,ready,error,
    reload:()=>{setError('');retry(n=>n+1)}}
}
