import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { StarSystem } from '../apis/client'
import { revealAt, revealDuration, scheduleReveals, type Reveal } from './fogReveal'

const settled = new Map<number, Reveal>()

export function useFogReveal(systems: StarSystem[], pending: number[], consume: () => void) {
  const [starts, setStarts] = useState(new Map<number, number>())
  const [notice, setNotice] = useState<number[]>([])
  const [clock, setClock] = useState({now:0, waveTime:0})
  const media = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  const subscribe = useMemo(() => (change: () => void) => {
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [media])
  const reduce = useSyncExternalStore(subscribe, () => media.matches)

  useLayoutEffect(() => {
    const now = performance.now()
    if (pending.length) {
      setNotice(prev => [...new Set([...prev, ...pending])])
      consume()
    }
    setStarts(prev => {
      if (!pending.length && !prev.size) return prev
      return reduce ? new Map() : scheduleReveals(prev, pending, systems, now)
    })
  }, [systems, pending, consume, reduce])

  useEffect(() => {
    if (!notice.length) return
    const timeout = window.setTimeout(() => setNotice([]), 9500)
    return () => window.clearTimeout(timeout)
  }, [notice])

  // Share the existing boundary clock. Only increase the frame rate while
  // clearing fog, and never restart the boundary wave on a new turn.
  useEffect(() => {
    if (reduce) return
    let raf = 0, last = 0
    const end = Math.max(...starts.values()) + revealDuration
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (!starts.size && now-last < 50) return
      last = now
      setClock({now, waveTime:now/1000})
      if (starts.size && now >= end) setStarts(new Map())
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [reduce, starts])

  const reveals = useMemo(() => {
    if (!starts.size || reduce) return settled
    return new Map([...starts].map(([id,start]) => [id, revealAt(clock.now-start)]))
  }, [starts, clock.now, reduce])

  const discoveries = systems.filter(s => notice.includes(s.id))
  return {reveals, starts, waveTime:clock.waveTime, discoveries, dismiss:() => setNotice([])}
}
