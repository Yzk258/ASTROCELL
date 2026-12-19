import { matches, statusColors, type Corridor, type RingFilter, type StatusFilter } from './corridorGraph'
import type { layoutCorridors } from './corridorLayout'

const stateNames = {
  active_civ: '活跃文明', barren: '荒芜矿星', primitive: '原始生命', ruins: '文明废墟', void: '虚空',
}

export function routeDescription(link: Corridor) {
  const {a,b,activities,weight} = link
  const states = activities.map(item => {
    const direction = item.from == null ? '' : item.from === a.id ? ' → ' : ' ← '
    return direction + (item.detail || item.label)
  })
  return [a.name+' — '+b.name, weight == null ? '临时往来' : '边权 '+Math.round(weight), ...states].join(' · ')
}

type Props = {
  links: Corridor[]
  cards: ReturnType<typeof layoutCorridors>['cards']
  ring: RingFilter
  status: StatusFilter
  hovered: number | null
  onHover: (id: number | null) => void
}

export function CorridorRoutes({links, cards, ring, status, hovered, onHover}: Props) {
  const items = links.map(link => {
    const {a,b,activities,weight,start,x,y} = link
    const selected = matches(link,ring,status)
    const event = activities.find(item => item.kind === status) ?? activities[0]
    const external = link.ring === 'outer'
    const color = event ? statusColors[event.kind] : external ? '#78bfea' : '#b2bcca'
    const hot = hovered === link.id
    const opacity = hot ? 1 : !selected ? .14 : hovered != null ? .46 : 1
    const emphasized = hot || (selected && (ring !== 'all' || status !== 'all'))
    const dx = x-start.x, dy = y-start.y
    const len = Math.max(1,Math.hypot(dx,dy))
    const nx = -dy/len*9, ny = dx/len*9
    const trackA = `M ${start.x+nx} ${start.y+ny} L ${x+nx} ${y+ny}`
    const trackB = `M ${x-nx} ${y-ny} L ${start.x-nx} ${start.y-ny}`
    const moving = activities.find(item => item.moving)
    const title = weight == null ? '临时往来' : external ? '跨星系跃迁' : '星系内航线'
    const text = event?.label ?? title
    const detail = activities.find(item => item !== event)?.label ?? stateNames[b.state]
    const summary = weight == null ? '临时往来' : '边权 '+Math.round(weight)
    const hover = {
      onMouseEnter: () => onHover(link.id), onMouseLeave: () => onHover(null),
    }
    return {link, color, opacity, emphasized, trackA, trackB, moving, text, detail, summary, hover,
      forward:moving?.from === a.id, plate:cards.get(link.id)}
  }).sort((a,b)=>a.opacity-b.opacity)

  return <>
    {items.map(({link, color, opacity, emphasized, trackA, trackB, moving, forward, hover}) => (
      <g key={link.id} data-route={link.id} data-ring={link.ring} opacity={opacity} {...hover}>
        <title>{routeDescription(link)}</title>
        <line x1={link.start.x} y1={link.start.y} x2={link.x} y2={link.y} stroke="#1c212b" strokeWidth="20" strokeOpacity=".55"/>
        <path d={trackA} fill="none"
          stroke={link.activities.length || emphasized || link.ring === 'outer' ? color : '#4a5260'}
          strokeWidth={emphasized ? 2.6 : link.activities.length ? 1.8 : 1.1}
          strokeDasharray={link.weight == null ? '2 5' : link.activities.length ? '' : '4 4'}/>
        <path d={trackB} fill="none" stroke={emphasized ? color : '#5798c4'}
          strokeWidth={emphasized ? 2 : 1.3} strokeDasharray="3 3"
          strokeOpacity={emphasized || link.b.state === 'active_civ' || link.ring === 'outer' ? .85 : .34}/>
        {moving && <rect x="-4" y="-2.5" width="8" height="5" fill={statusColors[moving.kind]}>
          <animateMotion path={forward ? trackA : trackB} dur="2.6s" repeatCount="indefinite" rotate="auto"/>
        </rect>}
        {!moving && link.b.state === 'active_civ' && <circle r="2.8" fill="#5798c4">
          <animateMotion path={trackB} dur="3.8s" repeatCount="indefinite"/>
        </circle>}
      </g>
    ))}
    {items.map(({link,plate,opacity,color})=>plate?.displaced && (
      <g key={link.id} pointerEvents="none" stroke={color} strokeWidth="1" opacity={opacity*.78}>
        <line x1={plate.anchor.x} y1={plate.anchor.y} x2={plate.x} y2={plate.y}/>
        <circle cx={plate.anchor.x} cy={plate.anchor.y} r="2.4" fill="#0d1015"/>
      </g>
    ))}
    {items.map(({link, plate, opacity, color, emphasized, text, detail, summary, hover}) => {
      if (!plate) return null
      const name = link.b.name
      return <g key={link.id} data-corridor-card={link.id} opacity={opacity} {...hover}
        transform={`translate(${plate.x} ${plate.y}) scale(${plate.scale})`}>
        <title>{routeDescription(link)}</title>
        <rect x="-66" y="-20" width="132" height="40" fill="#0d1015fa"
          stroke={emphasized || link.activities.length ? color : '#394559'} strokeWidth={emphasized ? 1.7 : 1}/>
        <text x="-59" y="-5" fontSize="10.5" fontFamily="var(--font-mono)" fill={color}>{text}</text>
        <text x="59" y="-5" fontSize="10" textAnchor="end" fill="#dde5ec">
          {name.length > 5 ? name.slice(0,4)+'…' : name}
        </text>
        <line x1="-60" y1="2" x2="60" y2="2" stroke="#303947" strokeWidth=".8"/>
        <text x="-59" y="14" fontSize="10" fontFamily="var(--font-mono)" fill="#a5afbc">{summary}</text>
        <text x="59" y="14" textAnchor="end" fontSize="10" fill="#79badd">{detail}</text>
      </g>
    })}
  </>
}
