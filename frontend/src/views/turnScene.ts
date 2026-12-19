import type { Planet, VisibleWorldResponse } from '../apis/client'
import { planetColor } from './atlasStyle'
import { effects, type Shot } from './turnPlayback'

const tau=Math.PI*2
const mix=(a:number,b:number,k:number)=>a+(b-a)*k
const smooth=(t:number)=>t*t*(3-2*t)
type Point={x:number;y:number}

export function turnScene(ctx:CanvasRenderingContext2D,world:VisibleWorldResponse) {
  const planets=new Map(world.visiblePlanets.map(p=>[p.id,p]))
  const civs=new Map(world.visibleCivilizations.map(c=>[c.id,c]))
  const links=world.visibleEdges.flatMap(e=>{
    const a=planets.get(e.fromPlanetId), b=planets.get(e.toPlanetId)
    return a && b ? [{a,b,bridge:e.isInterSystem}] : []
  })
  function circle(x:number,y:number,r:number,fill?:string) {
    ctx.beginPath()
    ctx.arc(x,y,r,0,tau)
    if(fill) {ctx.fillStyle=fill;ctx.fill()} else ctx.stroke()
  }
  function ray(x:number,y:number,u:number,v:number) {
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(u,v)
    ctx.stroke()
  }

  function signal(a:Point,b:Point,kind:Shot['kind'],color:string,t:number) {
    const len=Math.hypot(b.x-a.x,b.y-a.y)
    if(len<1) return
    ctx.save()
    ctx.translate(a.x,a.y)
    ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x))
    ctx.strokeStyle=color
    ctx.setLineDash([6,6])
    ctx.lineDashOffset=-t*60
    ctx.lineWidth=1.6
    ray(0,0,len,0)
    ctx.setLineDash([])
    ctx.shadowBlur=10
    ctx.shadowColor=color
    for(let i=0;i<3;i++) {
      const x=len*Math.min(1,Math.max(0,t*1.4-i*.19))
      if(kind==='war') {
        ctx.lineWidth=3
        ray(x-14,6-i*6,x,6-i*6)
        if(x===len) {ctx.lineWidth=1;circle(len,0,12+30*(t-.7)+i*4)}
      } else if(kind==='transfer' || kind==='colonize') {
        ctx.fillStyle=color
        ctx.beginPath()
        ctx.moveTo(x+7,0)
        ctx.lineTo(x-6,-5)
        ctx.lineTo(x-3,0)
        ctx.lineTo(x-6,5)
        ctx.fill()
      } else {
        circle(x,0,4,color)
        circle(len-x,0,3,'#fcf6df')
      }
    }
    ctx.restore()
  }

  function focus(p:Planet,kind:Shot['kind'],color:string,t:number,scale:number) {
    ctx.save()
    ctx.scale(scale,scale)
    ctx.strokeStyle=color
    const attack=kind==='war'||kind==='crisis'||kind==='ruins'
    const survey=kind==='scan'||kind==='discovery'
    const radius=survey?23:36
    const halo=ctx.createRadialGradient(0,0,radius,0,0,104)
    halo.addColorStop(0,color+'4d')
    halo.addColorStop(1,color+'00')
    ctx.fillStyle=halo
    ctx.fillRect(-104,-104,208,208)
    ctx.save()
    ctx.rotate(t*(survey?1:2))
    ctx.setLineDash([2,5])
    circle(0,0,radius+22)
    ctx.setLineDash([])
    for(let i=0;i<4;i++) {
      ctx.rotate(tau/4)
      ctx.lineWidth=2
      ctx.beginPath()
      ctx.arc(0,0,radius+12,0,.82)
      ctx.stroke()
    }
    ctx.restore()
    if(survey || kind==='contact' || kind==='diplomacy') {
      ctx.globalAlpha=1-t
      circle(0,0,radius+85*t)
      ctx.globalAlpha=1
    } else if(kind==='develop'||kind==='military'||kind==='eco') {
      for(let i=0;i<18;i++) {
        const u=(i*.37+t)%1
        const a=i*tau/18
        const r=radius+(kind==='eco'?1-u:u)*65
        ctx.globalAlpha=Math.sin(Math.PI*u)
        if(kind==='military') {
          ctx.lineWidth=4
          ctx.beginPath()
          ctx.arc(0,0,r,a,a+.21)
          ctx.stroke()
        } else if(kind==='develop') {
          const x=r*Math.cos(a),y=r*Math.sin(a)
          ctx.fillStyle=color
          ctx.fillRect(x-2,y-2,4,4)
          ray(x,y,x,y-11)
        } else circle(r*Math.cos(a),r*Math.sin(a),3,color)
      }
    } else if(attack) {
      for(let i=0;i<24;i++) {
        const u=(t*1.6+i*.39)%1,a=i*2.4,r=radius+u*74
        ctx.globalAlpha=1-u
        ray(r*Math.cos(a),r*Math.sin(a),(r+13)*Math.cos(a),(r+13)*Math.sin(a))
      }
    }
    ctx.globalAlpha=1
    const surface=ctx.createRadialGradient(-radius*.42,-radius*.52,1,0,0,radius)
    surface.addColorStop(0,'#fff4db')
    surface.addColorStop(.39,planetColor(p,civs))
    surface.addColorStop(1,'#09111c')
    ctx.fillStyle=surface
    ctx.beginPath()
    ctx.arc(0,0,radius,0,tau)
    ctx.fill()
    ctx.stroke()
    ctx.clip()
    ctx.globalAlpha=.3
    ctx.strokeStyle='#fff'
    for(let i=-4;i<=4;i++) {
      ctx.beginPath()
      ctx.ellipse(0,i*radius*.23,radius*1.1,radius*.22,-.28,0,Math.PI)
      ctx.stroke()
    }
    ctx.restore()
  }

  return (shot:Shot,prior:Planet|undefined,ms:number,reduced:boolean)=>{
    const {planet,kind,from,to}=shot
    const color=effects[kind][1]
    const w=ctx.canvas.clientWidth,h=ctx.canvas.clientHeight
    if(w<1 || h<1) return
    ctx.setTransform(ctx.canvas.width/w,0,0,ctx.canvas.height/h,0,0)
    ctx.clearRect(0,0,w,h)
    const u=!shot.travel || reduced ? 1 : smooth(Math.min(1,ms/shot.travel))
    const t=reduced ? .62 : Math.max(0,(ms-shot.travel)/(shot.duration-shot.travel))
    const prev=prior ?? planet
    const crossing=prev.systemId!==planet.systemId
    // Fade between distant systems instead of flying through unexplored space.
    const k=crossing ? (u<.5?0:1) : u
    const center={x:mix(prev.x,planet.x,k),y:mix(prev.y,planet.y,k)}
    const base=Math.min(w,h)
    const zoom=Math.min(8,base/96)*(1-.18*Math.sin(u*Math.PI))
    const project=(p:Point)=>({x:w/2+(p.x-center.x)*zoom,y:h/2+(p.y-center.y)*zoom})
    const pos=project(planet)
    const target=from && to ? (from.id===planet.id?to:from) : undefined
    const peer=target && project(target)
    // For long routes, attach the remote endpoint to the border with a bearing.
    const offscreen=peer && (peer.x<46 || peer.x>w-46 || peer.y<22 || peer.y>h-42)
    const factor=offscreen?Math.max(1,Math.abs(peer.x-w/2)/(w*.38),Math.abs(peer.y-h/2)/(h*.35)):1
    const remote=peer && {x:w/2+(peer.x-w/2)/factor,y:h/2+(peer.y-h/2)/factor}
    const opacity=crossing?Math.abs(u*2-1):1
    ctx.save()
    ctx.globalAlpha=opacity
    for(const {a,b,bridge} of links) {
      const s=project(a),e=project(b)
      if(Math.max(s.x,e.x)<0 || Math.min(s.x,e.x)>w || Math.max(s.y,e.y)<0 || Math.min(s.y,e.y)>h) continue
      ctx.strokeStyle=bridge?'#679bc178':a===planet||b===planet?'#92accf80':'#8195b43d'
      ctx.setLineDash(bridge?[6,8]:[])
      ray(s.x,s.y,e.x,e.y)
    }
    ctx.setLineDash([])
    ctx.textAlign='center'
    ctx.font='12px system-ui'
    for(const p of planets.values()) {
      const {x,y}=project(p)
      if(x<0||x>w||y<0||y>h||p===target) continue
      circle(x,y,p.isHomeworld?9:6,planetColor(p,civs))
      if(p===planet || Math.hypot(x-pos.x,y-pos.y)<108 || remote && Math.hypot(x-remote.x,y-remote.y)<80) continue
      ctx.fillStyle='#b4c0ce'
      ctx.fillText(p.name,x,y+26)
    }
    ctx.globalAlpha=opacity*u
    if(remote && target) {
      if(from===planet) signal(pos,remote,kind,color,t)
      else signal(remote,pos,kind,color,t)
      circle(remote.x,remote.y,10,planetColor(target,civs))
      ctx.strokeStyle=color
      circle(remote.x,remote.y,15)
      ctx.fillStyle=color
      ctx.font='bold 14px system-ui'
      ctx.fillText((offscreen?'远端 · ':'')+target.name,remote.x,remote.y+36)
    }
    ctx.translate(pos.x,pos.y)
    focus(planet,kind,color,t,Math.min(1,base/350)*(.45+.55*u))
    ctx.restore()
  }
}
