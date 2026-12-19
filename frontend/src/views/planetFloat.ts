import type { CSSProperties } from 'react'

// Only the body drifts inside its fixed orbit marker. Negative delays start
// each planet at a different point in its cycle, even after a turn update.
export function planetFloat(id: number, amplitude: number): CSSProperties {
  const period = 5.4 + ((id * 17 + 13) % 31) / 10
  return {
    '--drift-y': amplitude + 'px',
    '--drift-x': amplitude * (id % 2 ? -.28 : .28) + 'px',
    animationDuration: period + 's',
    animationDelay: -period * ((id * .618034 + .18) % 1) + 's',
  } as CSSProperties
}
