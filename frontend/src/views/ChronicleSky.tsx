import { memo } from 'react'

// A deterministic local plate for offline play, in-flight images and quota fallback.
export const ChronicleSky = memo(function ChronicleSky({tick,reason}:{tick:number;reason:string}) {
  let seed = 9931+tick*731
  const random = () => ((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const battle = ['betrayal','crisis','war_declared'].includes(reason)
  const light = battle?'#ff9764':reason==='era'?'#ffcd8c':'#8de8ed'
  const ground = battle?'#883933':reason==='era'?'#a96843':'#24758b'
  const px = 500+random()*160, py = 130+random()*55
  const angle = battle?-27:-13
  return <svg className="block h-full w-full" viewBox="0 0 850 306" preserveAspectRatio="xMidYMid slice" role="img" aria-label="本地绘制的纪元星景">
    <defs>
      <radialGradient id="sky"><stop stopColor={ground}/><stop offset=".52" stopColor="#1a263b"/><stop offset="1" stopColor="#070c16"/></radialGradient>
      <radialGradient id="planet" cx=".13" cy=".28" r=".85">
        <stop stopColor={light}/><stop offset=".4" stopColor={ground}/><stop offset=".81" stopColor="#101425"/><stop offset="1" stopColor="#080c16"/>
      </radialGradient>
      <radialGradient id="sun"><stop stopColor="white"/><stop offset=".12" stopColor={light}/><stop offset="1" stopColor={ground} stopOpacity="0"/></radialGradient>
      <clipPath id="world"><circle r="105"/></clipPath>
      <filter id="clouds" x="-20%" width="140%" y="-20%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency=".013 .05" numOctaves="4" seed={tick}/>
        <feColorMatrix type="saturate" values="0"/>
      </filter>
    </defs>
    <rect width="850" height="306" fill="#080c16"/>
    <ellipse cx={px-160} cy="115" rx="600" ry="245" fill="url(#sky)" transform="rotate(-8 300 130)"/>
    {Array.from({length:490},(_,i)=><circle key={i} cx={random()*850} cy={random()*306} r={random()**5*1.15+.23}
      opacity={.25+random()*.7} fill={i%3===0?light:'#e6ecff'}/>)}
    <g transform={`translate(${px} ${py}) rotate(${angle})`}>
      {[145,168,214,222,253,278].map((rx,i)=><ellipse key={i} rx={rx} ry={rx*.19} stroke={light}
        fill="none" strokeOpacity={i===2?.22:.4} strokeWidth={i===2?12:1}/>)}
      <circle r="131" fill="url(#sun)"/>
      <circle r="105" fill="url(#planet)" stroke={light} strokeOpacity=".55"/>
      <g clipPath="url(#world)">
        <rect x="-110" y="-110" width="220" height="220" filter="url(#clouds)" opacity=".52" style={{mixBlendMode:'overlay'}}/>
        <circle cx="31" cy="25" r="110" fill="#080e1a" opacity=".58"/>
      </g>
      {[168,214,222,253].map(rx=><path key={rx} d={`M ${-rx} 0 a ${rx} ${rx*.19} 0 0 0 ${2*rx} 0`}
        stroke={light} fill="none" strokeOpacity=".53" strokeWidth={rx===214?10:1.4}/>)}
      <circle cx="-180" cy="-98" r="17" fill="url(#planet)" stroke={light} strokeOpacity=".44"/>
    </g>
    <g transform="translate(207 98)">
      <circle r="92" fill="url(#sun)"/><circle r="7" fill="#fff4c3"/>
      <path d="M-105 0H105 M0 -42V42" stroke={light} opacity=".5"/>
    </g>
    <path d="M-25 228 Q206 150 528 335 H-25Z" fill="#070e18" stroke={light} strokeWidth="2"/>
    <path d="M-25 233 Q206 154 526 337" fill="none" stroke={ground} strokeWidth="4"/>
    {Array.from({length:battle?18:5},(_,i)=><g key={i} transform={`translate(${125+random()*290} ${120+random()*95}) rotate(-16) scale(${random()+.45})`}>
      <path d="M-30 0H0" stroke={light} opacity=".54"/>
      <path d="M0 -3L17 0L0 3L4 0Z" fill="#ddeaf1"/>
    </g>)}
  </svg>
})
