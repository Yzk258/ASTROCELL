// Offline artwork baker. Run with Node and local Chromium, no runtime GPU required.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')

async function render(){
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
try{
const page=await browser.newPage()
const data=await page.evaluate((width)=>{
 const canvas=document.createElement('canvas')
 const W=canvas.width=width,H=canvas.height=W*9/16
 const ctx=canvas.getContext('2d')
 let seed=432444
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
 const lut=Float32Array.from({length:65536},rnd)
 const mix=(a,b,t)=>a+(b-a)*t
 const clamp=t=>Math.min(1,Math.max(0,t))
 const smooth=t=>t*t*(3-2*t)
 const step=(a,b,t)=>smooth(clamp((t-a)/(b-a)))
 function n(x,y){
   const ix=Math.floor(x),iy=Math.floor(y),t=smooth(x-ix),v=smooth(y-iy),i=ix+iy*337
   return mix(mix(lut[i&65535],lut[(i+1)&65535],t),mix(lut[(i+337)&65535],lut[(i+338)&65535],t),v)
 }
 function f(x,y,k=7,fall=.53){
   let a=1,total=0,v=0
   for(let i=0;i<k;i++){
     v+=a*n(x,y);total+=a;a*=fall
     const tx=1.624*x+1.251*y
     y=-1.251*x+1.624*y+65.4;x=tx+13.2
   }
   return v/total
 }
 const R=H*.346,X=W*.735,Y=H*.478
 const sx=-.777,sy=-.645,tilt=-.408,c=Math.cos(tilt),s=Math.sin(tilt)
 const surface=ctx.createImageData(W,H)
 const rgb=surface.data
 const overlay=(x,y,alpha,red,green,blue)=>{
   const j=(y*W+x)*4
   rgb[j]=mix(rgb[j],red,alpha);rgb[j+1]=mix(rgb[j+1],green,alpha);rgb[j+2]=mix(rgb[j+2],blue,alpha);rgb[j+3]=255
 }
 for(let py=0;py<H;py++){
  for(let px=0;px<W;px++){
   const x=(px-X)/R,y=(py-Y)/R
   const u=x*c+y*s,v=-x*s+y*c
   const neb=f(3*u+6,3.5*v-3,9,.65)
   const w=v+.39+.15*Math.sin(u*2)+.6*(neb-.5)
   const dust=f(5*u+3*neb,7*v+3*neb,7,.62)
   const band=Math.exp(-w*w*2.6)
   const m=(.1+1.3*Math.pow(neb,2.4)+2.7*Math.pow(dust,4))*band
   const glow=27*Math.exp(-.59*(x*x+y*y))
   const grain=(rnd()-.5)*4
   const warm=step(-.1,-1.6,u)
   const haze=(m*63+glow)*step(-3.6,-.85,x)
   overlay(px,py,1,5+haze*(.54+.73*warm)+grain,9+haze*(.78+.23*warm)+grain,17+haze*(1.15-.38*warm)+grain)
  }
 }
 ctx.putImageData(surface,0,0)
 function flare(x,y,r,col,strength=1) {
   ctx.save();ctx.globalCompositeOperation='lighter'
   ctx.globalAlpha=strength
   const g=ctx.createRadialGradient(x,y,0,x,y,r)
   g.addColorStop(0,col+'ff');g.addColorStop(.09,col+'88');g.addColorStop(.34,col+'24');g.addColorStop(1,col+'00')
   ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore()
 }
 for(let i=0;i<14500;i++){
   const x=rnd()*W,y=rnd()*H
   const v=((y-Y)*c-(x-X)*s)/R
   if(i>7600 && Math.abs(v+.5)>rnd()*.58)continue
   const b=rnd()**7,sz=(.4+rnd()*.9+b*1.45)*W/2560
   const col=rnd()<.24?'#ffd0a0':rnd()<.43?'#afd3ff':'#fffbee'
   if(b>.93)flare(x,y,sz*5,col,.35*rnd())
   ctx.fillStyle=col;ctx.globalAlpha=.14+.68*rnd()
   ctx.fillRect(x,y,sz,sz)
 }
 ctx.globalAlpha=1
 rgb.set(ctx.getImageData(0,0,W,H).data)
 function rings(front){
   for(let py=0;py<H;py++) for(let px=0;px<W;px++){
    const x=(px-X)/R,y=(py-Y)/R,u=c*x+s*y,v=-s*x+c*y
    if((v>0)!==front||Math.abs(v)>.56) continue
    const z=v*4.04,r=Math.sqrt(u*u+v*v+z*z)
    if(r<1.24||r>2.35)continue
    const t=(r-1.24)/1.11
    const shadow=x*.751+y*.622+z*.232
    const light=shadow>0?step(.92,1.07,Math.sqrt(Math.max(0,r*r-shadow*shadow))):1
    const a=n(378*t,344),b=n(46*t,17),h=n(1600*t,182)
    const alpha=(.15+.55*b+.3*a)*step(.02,.22,t)*step(1,.93,t)
      *(1-.85*step(.515,.522,t)*step(.59,.57,t))*(t>.78?.55:1)*(t>.82&&t<.83?.2:1)
    const intensity=(.16+.84*light)*(.74+.29*a+.13*h+.23*(rnd()-.5))
    const local=step(.12,.38,t)*(1-step(.67,.95,t))
    overlay(px,py,alpha, (120+110*local)*intensity,(144+67*local)*intensity,(165+22*local)*intensity)
   }
 }
 rings(false)
 function globe(cx,cy,r,moon){
  const margin=r*1.35
  for(let py=Math.max(0,Math.floor(cy-margin));py<Math.min(H,cy+margin);py++)
   for(let px=Math.max(0,Math.floor(cx-margin));px<Math.min(W,cx+margin);px++){
    const x=(px-cx)/r,y=(py-cy)/r,d=Math.hypot(x,y),j=(py*W+px)*4
    const facing=-x*.751-y*.622
    const rim=clamp(facing*.68+.42)
    if(d>=1){
     if(!moon){
      const t=d-1,fr=(Math.exp(-t*15)*.26+Math.exp(-t*120)*.74)*rim
      rgb[j]+=fr*135;rgb[j+1]+=fr*205;rgb[j+2]+=fr*315
     }
     continue
    }
    const z=Math.sqrt(1-d*d),sun=facing-.232*z
    const day=Math.pow(clamp(sun*1.43),.62)
    const a=1-Math.pow(z,.75)
    const u=x*c+s*y+.24*z, v=-s*x+c*y-.36*z
    const warp=f(2.8*u+81,3.1*v,6)
    const h=f(4*u+1.45*warp,4*v+warp*2.3,10,.65)
    const elevation=step(.49,.516,h)
    const land=step(.49,.69,h)
    const snow=step(.568,.692,h+v*v*.046)
    const sea=1-elevation
    const glitter=sea*Math.pow(clamp(.48-2*(x+.55)**2-2.6*(y+.47)**2)*2,5)
    const curl=f(5*u-58,v*4.5+warp*2.4,7,.57)
    const clouds=step(.435,.73,f(u*6+3.2*curl,v*11+2.8*warp+2.2*curl,9,.67))*(.45+.55*curl)
    const grain=(rnd()-.5)*6
    const texture=.48+.74*f(u*25,v*25,7,.67)
    const mask=moon?0:clouds
    const water=[12+glitter*71,54+glitter*110,90+glitter*108]
    const terrain=[81+66*land+snow*94,103+42*land+snow*93,101+20*land+snow*102]
    const ringshadow=step(.05,.08,v+.36*z)*step(.31,.25,v+.36*z)
    const illumination=day*(moon?1:1-.5*ringshadow)
    const light=(channel)=>{
      const base=moon? h*165 : mix(water[channel],terrain[channel],elevation)
      const albedo=mix(base,252,mask)
      return texture*albedo*illumination
    }
    const night=step(.17,-.24,sun)
    const towns=moon?0:step(.38,.58,f(41*u,41*v,5,.59))*step(.39,.53,h)*step(.67,.52,h)*night
    const city=towns*(Math.pow(clamp(n(380*u,380*v)),9)*485+Math.pow(n(92*u,92*v),5)*70+7)
    const air=moon?0:a*rim
    const edge=Math.pow(d,85)*rim
    const rgb0=light(0)+5+city+air*18+edge*120
    const rgb1=light(1)+9+city*.59+air*76+edge*164
    const rgb2=light(2)+18+city*.23+air*157+edge*220
    overlay(px,py,1,rgb0+grain,rgb1+grain,rgb2+grain)
   }
 }
 globe(X,Y,R,false)
 rings(true)
 globe(X-R*1.18,Y-R*.886,R*.093,true)
 globe(X+R*.91,Y+R*.76,R*.052,true)
 ctx.putImageData(surface,0,0)
 const sunX=X+R*sx,sunY=Y+R*sy
 flare(sunX,sunY,R*.95,'#ff8345',.63)
 flare(sunX,sunY,R*.34,'#ffbc75',.95)
 flare(sunX,sunY,R*.142,'#ffdf9c')
 flare(sunX,sunY,R*.078,'#ffffff')
 ctx.translate(sunX,sunY);ctx.scale(1,.012)
 flare(0,0,R*.82,'#ffe8b1',.75)
 const scaled=document.createElement('canvas')
 scaled.width=Math.min(W,2560);scaled.height=scaled.width*9/16
 const g=scaled.getContext('2d')
 g.imageSmoothingQuality='high'
 g.drawImage(canvas,0,0,scaled.width,scaled.height)
 return scaled.toDataURL('image/webp',.945)
}, Number(process.argv[2]||4608))
fs.writeFileSync(path.join(__dirname,'orbit.webp'),Buffer.from(data.split(',')[1],'base64'))
}finally{await browser.close()}
}
render().catch(e=>{console.error(e);process.exitCode=1})
