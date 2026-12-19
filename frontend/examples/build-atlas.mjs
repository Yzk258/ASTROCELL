// Build a standalone inspection page from GenerationCheck's actual initial world.
// Full visibility belongs only to this offline fixture. No game API or save is used.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const folder = new URL('../../docs/generation/', import.meta.url)
mkdirSync(folder, {recursive:true})
const world = JSON.parse(readFileSync(new URL('../../backend/target/atlas.json',import.meta.url),'utf8'))
const data = {
  seed:world.worldSeed, systems:world.systems,
  planets:world.planets.map(({id,name,x,y,systemId,state,mineral,environment,isHomeworld})=>
    ({id,name,x,y,systemId,state,mineral,environment,isHomeworld})),
  edges:world.edges, civs:world.civilizations.map(c=>c.name)
}
function render({systems,planets,edges,civs,seed}) {
  const $ = id => document.getElementById(id)
  const names = {spiral:'螺旋',ring:'环状',elliptical:'椭圆'}
  const colors = {spiral:'#ff9e65',ring:'#65c8eb',elliptical:'#b7a4fc'}
  const states = {active_civ:'文明',barren:'荒芜',primitive:'原始',ruins:'遗迹'}
  const routes = edges.filter(e=>e.isInterSystem)
  const local = s => s.planetIds.map(i=>planets[i])
  const lanes = s => edges.filter(e=>!e.isInterSystem && planets[e.fromPlanetId].systemId===s.id)
  const avg = (s,k) => Math.round(local(s).reduce((a,p)=>a+p[k],0)/s.planetIds.length)
  const xy = (p,s) => s ? [p.x-s.x,p.y-s.y] : [p.x,p.y]
  const ns = 'http://www.w3.org/2000/svg'
  function node(parent,tag,attrs) {
    const n = document.createElementNS(ns,tag)
    for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,String(v))
    parent.append(n)
    return n
  }
  function line(parent,e,s,stroke,width) {
    const [x1,y1]=xy(planets[e.fromPlanetId],s), [x2,y2]=xy(planets[e.toPlanetId],s)
    return node(parent,'line',{x1,y1,x2,y2,stroke,'stroke-width':width})
  }
  let selected=0, mode='shape'
  function tint(s){
    if(mode==='shape') return colors[s.morphology]
    const t=Math.min(1,Math.max(0,(avg(s,mode)-(mode==='mineral'?48:20))/48))
    const end=mode==='mineral'?[255,183,64]:[80,246,178]
    return 'rgb('+[49,67,91].map((v,i)=>Math.round(v+(end[i]-v)*t)).join(',')+')'
  }
  function focus(id) {
    selected=id
    const s=systems[id], color=tint(s)
    $('name').textContent=s.name
    $('name').style.color=color
    $('owner').textContent=civs[s.dominantCivId]??'无主星系'
    $('class').textContent=names[s.morphology]+'型  /  '+s.planetIds.length+' 颗星球  /  '+lanes(s).length+' 条内部航线'
    const detail=$('detail')
    detail.replaceChildren()
    for(const r of [40,80]) node(detail,'circle',{cx:0,cy:0,r,stroke:'#2c3541','stroke-width':0.6,fill:'none','stroke-dasharray':'2 3'})
    for(const e of lanes(s)) line(detail,e,s,color,1.25)
    const table=$('planets')
    table.replaceChildren()
    for(const p of local(s)){
      const [cx,cy]=xy(p,s)
      const circle=node(detail,'circle',{cx,cy,r:6,fill:'#0c121b',stroke:color,'stroke-width':1})
      const n=node(detail,'text',{x:cx,y:cy+2.4,'font-size':7.5,'text-anchor':'middle',fill:'white','pointer-events':'none'})
      const index=s.planetIds.indexOf(p.id)+1
      n.textContent=index
      const row=table.insertRow()
      for(const text of [String(index).padStart(2,'0'),p.name,p.isHomeworld?'母星':states[p.state],p.mineral,p.environment]){
        row.insertCell().textContent=text
      }
      for(const el of [row,circle]){
        el.onmouseenter=()=>{row.classList.add('lit');circle.setAttribute('fill','#ae4d29')}
        el.onmouseleave=()=>{row.classList.remove('lit');circle.setAttribute('fill','#0c121b')}
      }
    }
    document.querySelectorAll('[data-sys]').forEach(el=>{
      const active=+el.dataset.sys===id
      el.classList.toggle('active',active)
      if(active) el.parentNode.append(el)
    })
    const adjacent=[]
    for(const edge of routes) {
      const a=planets[edge.fromPlanetId].systemId,b=planets[edge.toPlanetId].systemId
      const joined=a===id||b===id
      if(joined) adjacent.push(a===id?b:a)
      $('jump'+edge.id).classList.toggle('joined',joined)
    }
    $('links').replaceChildren()
    for(const dest of adjacent){
      const b=document.createElement('button')
      b.textContent=systems[dest].name+' ↗'
      b.onclick=()=>focus(dest)
      $('links').append(b)
    }
  }
  function draw() {
    const map=$('map')
    map.replaceChildren()
    const xs=systems.map(s=>s.x),ys=systems.map(s=>s.y)
    const x=Math.min(...xs)-142,y=Math.min(...ys)-147
    map.setAttribute('viewBox',[x,y,Math.max(...xs)-x+142,Math.max(...ys)-y+147].join(' '))
    for(const e of routes){
      const l=line(map,e,null,'#566579',4.5)
      l.id='jump'+e.id
      l.setAttribute('stroke-dasharray','12 10')
    }
    for(const s of systems){
      const c=tint(s)
      const g=node(map,'g',{'data-sys':s.id,role:'button',tabindex:0,'aria-label':s.name})
      g.style.color=c
      const label=s.name+' · '+names[s.morphology]+'型 · 平均矿产 '+avg(s,'mineral')+' · 平均环境 '+avg(s,'environment')
      node(g,'title',{}).textContent=label
      node(g,'circle',{cx:s.x,cy:s.y,r:111,fill:c,'fill-opacity':mode==='shape'?.08:.22,stroke:c,'stroke-opacity':.45,'stroke-width':2,class:'halo'})
      for(const e of lanes(s)) line(g,e,null,c,4)
      for(const p of local(s)){
        if(p.isHomeworld) node(g,'circle',{cx:p.x,cy:p.y,r:17,fill:'none',stroke:'white','stroke-width':3})
        node(g,'circle',{cx:p.x,cy:p.y,r:p.isHomeworld?10:7,fill:p.isHomeworld?'white':c})
      }
      node(g,'text',{x:s.x,y:s.y+139,'font-size':35,'text-anchor':'middle',fill:'#ccd6e4',stroke:'#0b1018','stroke-width':7,'paint-order':'stroke'}).textContent=mode==='shape'?s.name:avg(s,mode)
      g.onclick=()=>focus(s.id)
      g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault(); focus(s.id)}}
    }
    $('legend').replaceChildren()
    if(mode==='shape') {
      for(const [key,value] of Object.entries(names)){
        const b=document.createElement('button')
        b.style.color=colors[key]
        const all=systems.filter(s=>s.morphology===key)
        b.textContent='● '+value+'型  '+all.length
        b.onclick=()=>focus((all.find(s=>s.id>selected)??all[0]).id)
        $('legend').append(b)
      }
    } else {
      $('legend').textContent=mode==='mineral'?'平均矿产   低 → 高':'平均环境   低 → 高'
      const bar=document.createElement('span')
      bar.style.background='linear-gradient(90deg,#31435b,'+(mode==='mineral'?'#ffb740':'#50f6b2')+')'
      $('legend').append(bar)
    }
    focus(selected)
  }
  $('stats').textContent=systems.length+' 星系   /   '+planets.length+' 星球   /   '+civs.length+' 文明   /   '+routes.length+' 跃迁桥'
  $('seed').textContent='SEED  '+seed+'   ·   T000'
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
    mode=b.dataset.mode
    document.querySelectorAll('[data-mode]').forEach(t=>t.setAttribute('aria-pressed',t===b))
    draw()
  })
  draw()
}
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>生成样本 · 星际图谱</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0b1018;color:#ebe7df;font:13px/1.5 "Microsoft YaHei",sans-serif}
header,.row,footer,#legend{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
header{border-bottom:1px solid #303b48;padding:14px 22px;background:#111822}
h1,h2{font-size:19px;margin:0}h1{border-left:4px solid #ef844e;padding-left:12px}
#seed,#stats,#class,small{color:#a3b1c1;font:12px/1.6 Consolas,monospace;white-space:pre-wrap}
#seed{color:#ed935f}nav{display:flex;margin-left:auto}
button{background:#101823;border:1px solid #334253;color:#bfcddd;cursor:pointer;padding:6px 13px;font:inherit}
button:hover,button:focus-visible{border-color:#e88b54;color:white}button[aria-pressed=true]{background:#ede7dd;color:#181f27}
main{display:grid;grid-template-columns:minmax(0,1fr) 338px}section{background:radial-gradient(ellipse at center,#141f30,transparent 68%);align-self:start}
#map{display:block;width:100%;height:calc(100vh - 119px);min-height:530px;padding:12px}
g[data-sys]{cursor:pointer}g:hover .halo,g.active .halo,g:focus .halo{stroke:#fff;stroke-opacity:1;stroke-width:5;fill-opacity:.29}
.joined{stroke:#fff;stroke-width:6}footer{padding:9px 18px;border-top:1px solid #2e3947;justify-content:space-between;color:#97acbe;font-size:12px}
#legend{gap:5px}#legend button{padding:4px 8px}#legend span{width:120px;height:7px;margin-left:12px}
aside{border-left:1px solid #303b48;background:#101721;padding:18px;min-height:calc(100vh - 62px)}
.row{justify-content:space-between;margin-bottom:4px}#owner{color:#c5d3dd}#detail{width:100%;height:clamp(156px,26vh,255px);display:block;margin:8px auto}
table{width:100%;border-collapse:collapse;text-align:left;font-size:12px}td,th{padding:5px 3px;border-bottom:1px solid #27303b}
th,td:first-child{font-weight:400;color:#8596a9}td:nth-child(4){color:#efbb61}td:last-child{color:#87daba}
td:nth-child(n+4),th:nth-child(n+4){text-align:right}.lit{background:#393127}#links{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}#links button{padding:4px 9px;font-size:12px}
#paths{margin-top:16px;color:#94a5b5}@media(max-width:890px){main{display:block}#map{height:auto;min-height:0}nav{margin-left:0}aside{min-height:0}}
</style></head>
<body><header><h1>星际图谱</h1><span id="seed"></span><span id="stats"></span>
<nav><button data-mode="shape" aria-pressed="true">星系形态</button><button data-mode="mineral">矿产分布</button><button data-mode="environment">环境分布</button></nav></header>
<main><section><svg id="map" aria-label="完整星图"></svg><footer><div id="legend"></div><span>点选星系查看内部航线　◎ 母星　┄ 跃迁桥</span></footer></section>
<aside><div class="row"><h2 id="name"></h2><span id="owner"></span></div><small id="class"></small>
<svg id="detail" viewBox="-106 -96 212 192"></svg><table><thead><tr><th>#</th><th>星球</th><th>状态</th><th>矿产</th><th>环境</th></tr></thead><tbody id="planets"></tbody></table>
<div id="paths">相邻星系</div><div id="links"></div></aside></main>
<script>(${render.toString()})(${JSON.stringify(data).replaceAll('<','\\u003c')})</script></body></html>`
writeFileSync(new URL('星图预览.html',folder),html)
