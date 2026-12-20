// Weather effects that live in the world, not in screen space. Every particle
// has a world anchor and projects through the shown camera, and every stamp is
// handed to `paint` with its eye depth so foreground geometry occludes it.
const {sin,cos,round,min,max,floor,abs,PI}=Math
const clamp=(v,a,b)=>v<a?a:v>b?b:v
const fract=v=>v-floor(v)
const pack=(a,r,g,b)=>((a&255)<<24)|((b&255)<<16)|((g&255)<<8)|(r&255)

// Integer hash of a lattice cell. No state, no per-frame tables.
function hash(i,j,k){
 let n=Math.imul(i|0,73856093)^Math.imul(j|0,19349663)^Math.imul(k|0,83492791)
 n=Math.imul(n^(n>>>16),0x45d9f3b)
 return (n^(n>>>13))>>>0
}
const unit=n=>n/4294967296

// Projection mirrors projection.set(view) without allocating a tuple per
// point. PU/PV/PD/PK hold the last result. Parallel cameras use the same
// linear formula as the scene projection; focal cameras share its eye depth.
let PU=0,PV=0,PD=0,PK=1
function projectTo(cam,x,y,z){
 if(cam.focal){
  const s=cam.s,c=cam.c,p=cam.p,q=cam.q
  const f=s*x+c*z,d=q*f+p*y,range=cam.eye-d
  if(range<5){PU=-1e5;PV=-1e5;PD=-Infinity;PK=0;return}
  const k=cam.focal/range,a=x-cam.x,b=z-cam.z
  PU=round(cam.cx+k*(a*c-b*s))
  PV=round(cam.cy+k*(p*(a*s+b*c)-q*(y-cam.y)))
  PD=d;PK=k
 }else{
  const s=cam.s,c=cam.c,p=cam.p,q=cam.q,f=s*x+c*z
  PU=round(cam.ox+cam.zoom*(c*x-s*z))
  PV=round(cam.oy+cam.zoom*(p*f-q*y))
  PD=q*f+p*y;PK=cam.zoom
 }
}

// The compositor is supplied by the scene. A local alpha compositor keeps the
// module usable in isolation (tests, tools) and defines the expected contract:
// packed little-endian 0xAABBGGRR, depth-tested against `depth`.
let W=0,H=0,PAINT=null,PIXELS=null,DEPTH=null
function fallbackPaint(x,y,d,color){
 const k=y*W+x
 if(DEPTH&&DEPTH[k]>d+2)return
 PIXELS[k]=color
}
// Blend translucent weather into the frame ourselves and hand the
// compositor a final opaque texel. This keeps the look identical whether the
// scene's paint simply writes a depth-tested pixel or alpha-blends it again.
function blit(x,y,d,color){
 if(x<0||x>=W||y<0||y>=H)return
 if(DEPTH&&DEPTH[y*W+x]>d+2)return
 let out=color
 const a=color>>>24
 if(a<=0)return
 if(a<255){
  const k=y*W+x,inv=255-a,dst=PIXELS[k]
  const r=round(((dst&255)*inv+(color&255)*a)/255)
  const g=round(((dst>>8&255)*inv+(color>>8&255)*a)/255)
  const b=round(((dst>>16&255)*inv+(color>>16&255)*a)/255)
  out=0xff000000|(b<<16)|(g<<8)|r
 }
 PAINT(x,y,d,out)
}

// Draw a thin depth-tested line directly in projection space, stamping one
// pixel per step. Endpoint depths interpolate linearly between d0 and d1.
function stroke(u0,v0,d0,u1,v1,d1,color,halo){
 const dx=u1-u0,dy=v1-v0,n=min(40,max(1,round(max(abs(dx),abs(dy)))))
 for(let i=0;i<=n;i++){
  const t=i/n,x=round(u0+dx*t),y=round(v0+dy*t),d=d0+(d1-d0)*t
  blit(x,y,d,color)
  if(halo){
   blit(x+1,y,d,halo);blit(x-1,y,d,halo)
   blit(x,y+1,d,halo);blit(x,y-1,d,halo)
  }
 }
}

export function weatherEffects({air,time=0,project,paint,camera,players,map,w,h,pixels,depth,streaks=true}={}){
 if(!air||!camera||map==='home'||!w||!h||!pixels)return
 if(camera.s===undefined||camera.p===undefined||camera.q===undefined)return
 W=w;H=h;PIXELS=pixels;DEPTH=depth
 PAINT=typeof paint==='function'?paint:fallbackPaint

 const rain=air.rain??0
 const rate=air.rainRate??1
 const snow=air.snow??0
 const fog=air.fog??0,storm=air.storm??0,cloud=air.cloud??0
 const wind=air.wind??0,gust=air.gust??0,flash=air.flash??0
 const wx=air.windX??.7,wz=air.windZ??-.7
 const dayLight=1-(air.dark??0),warm=clamp((air.dawn??0)+(air.dusk??0),0,1)
 let cx,cz
 if(camera.followPlayer){cx=camera.u;cz=camera.v}
 else if(camera.focal){cx=camera.x;cz=camera.z}
 else if(typeof camera.pick==='function'){
  const p=camera.pick(w*.5,h*.68)
  cx=p[0];cz=p[1]
 }else{cx=0;cz=0}
 if(!Number.isFinite(cx)||!Number.isFinite(cz)){cx=0;cz=0}

 // ---- Low mist banks -----------------------------------------------------
 // Fog is painted as world-anchored soft banks that drift with the wind.
 // Storm rain, snowfall and very thick cloud add thinner veils of their own.
 const veil=fog*.95+max(0,cloud-.82)*.55+storm*.2+snow*.12+rain*.07
 if(veil>.025){
  const cell=54,R=4
  const travel=time*(5+veil*8+storm*7)
  const offX=wx*travel,offZ=wz*travel
  const ci=floor((cx-offX)/cell),cj=floor((cz-offZ)/cell)
  // Cool white by daylight, rose at dawn/dusk, deep blue-grey at night.
  let r=232,g=238,b=244
  if(warm>0){r=round(r+(246-r)*warm);g=round(g+(214-g)*warm);b=round(b+(192-b)*warm)}
  const dark=clamp(air.dark??0,0,1)
  if(dark>0){r=round(r+(58-r)*dark);g=round(g+(74-g)*dark);b=round(b+(100-b)*dark)}
  const flashLift=round(flash*90)
  r=min(255,r+flashLift);g=min(255,g+flashLift);b=min(255,b+round(flashLift*1.15))
  const prob=min(.9,.3+.6*veil)
  const bandA=min(52,round(5+veil*25))
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
   const n=hash(ci+i,cj+j,131)
   if(unit(n)>prob)continue
   const phase=unit(hash(ci+i,cj+j,132))*PI*2
   const x=(ci+i)*cell+offX+(unit(hash(ci+i,cj+j,133))-.5)*cell
   const z=(cj+j)*cell+offZ+(unit(hash(ci+i,cj+j,134))-.5)*cell
   const y=5+unit(hash(ci+i,cj+j,135))*(18+veil*16)+sin(time*.37+phase)*3
   projectTo(camera,x,y,z)
   if(PK<=0||PU<-120||PU>w+120||PV<-80||PV>h+80)continue
   const scale=camera.focal?clamp(PK,.3,2.1):1
   const rx=clamp(round((20+unit(hash(ci+i,cj+j,136))*26)*scale),12,84)
   const ry=clamp(round(rx*.4),4,26)
   const seedA=bandA*(.7+.5*unit(hash(ci+i,cj+j,137)))
   const u=PU,v=PV,d=PD
   for(let oy=-ry;oy<=ry;oy+=2){
    const fall=1-abs(oy)/(ry+1)
    const half=round(rx*fall*(.75+.25*sin(time*.31+phase+oy*.09)))
    if(half<2)continue
    const a=round(seedA*fall*fall)
    if(a<3)continue
    const color=pack(a,r,g,b)
    for(let ox=-half;ox<=half;ox+=1)blit(u+ox,v+oy,d,color)
   }
  }
 }

 // ---- Wind: leaves and fast travelling gusts -----------------------------
 const windFeel=clamp((wind-.45)/.45+max(0,gust-.4)*.6,0,1)
 if(windFeel>.02){
  const cell=30,R=5
  const travel=time*(85+gust*130+windFeel*40)
  const offX=wx*travel,offZ=wz*travel
  const ci=floor((cx-offX)/cell),cj=floor((cz-offZ)/cell)
  const winter=map!=='01'&&map!=='04'
  const palettes=winter?[0xfffaf2eb,0xffe8d8c8,0xffece4dc]:[0xff2d7836,0xff3ea058,0xff3aa5cd,0xff2a68ba,0xff46b8dc]
  const reduce=rain>.55?.4:1
  const prob=min(.9,(.18+.5*windFeel)*reduce)
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
   const n=hash(ci+i,cj+j,211)
   if(unit(n)>prob)continue
   const phase=unit(hash(ci+i,cj+j,212))*PI*2
   const x=(ci+i)*cell+offX+(unit(hash(ci+i,cj+j,213))-.5)*cell
   const z=(cj+j)*cell+offZ+(unit(hash(ci+i,cj+j,214))-.5)*cell
   const lift=3+unit(hash(ci+i,cj+j,215))*(18+gust*42)
   const y=lift+sin(time*(2.1+unit(hash(ci+i,cj+j,216)))+phase)*5*(.4+windFeel)
   projectTo(camera,x,y,z)
   if(PK<=0||PU<-8||PU>w+8||PV<-8||PV>h+8)continue
   const color=palettes[hash(ci+i,cj+j,217)%palettes.length]
   const a=round(105+90*windFeel)
   const packed=(a<<24)|(color&0xffffff)
   const u=PU,v=PV,d=PD
   blit(u,v,d,packed)
   if(windFeel>.35)blit(u+1,v,d,(round(a*.66)<<24)|(color&0xffffff))
   if(PK>1.15||gust>.5)blit(u,v+1,d,(round(a*.5)<<24)|(color&0xffffff))
  }
  if(windFeel>.4&&rain<.2&&snow<.015){
   // Thin streaming gust lines, again anchored in world cells.
   const gcell=42,GR=4
   const gtravel=time*(150+gust*160)
   const gox=wx*gtravel,goz=wz*gtravel
   const gi=floor((cx-gox)/gcell),gj=floor((cz-goz)/gcell)
   const len=14+gust*20
   for(let j=-GR;j<=GR;j++)for(let i=-GR;i<=GR;i++){
    const n=hash(gi+i,gj+j,241)
    if(unit(n)>.42*windFeel)continue
    const x=(gi+i)*gcell+gox+(unit(hash(gi+i,gj+j,242))-.5)*gcell
    const z=(gj+j)*gcell+goz+(unit(hash(gi+i,gj+j,243))-.5)*gcell
    const y=6+unit(hash(gi+i,gj+j,244))*26
    projectTo(camera,x,y,z)
    if(PK<=0||PU<-40||PU>w+40||PV<-20||PV>h+20)continue
    const u0=PU,v0=PV,d0=PD
    projectTo(camera,x+wx*len,y+sin(time*3+i)*1.5,z+wz*len)
    if(PK<=0)continue
    const a=round(14+30*windFeel)
    const color=pack(a,246,248,252)
    stroke(u0,v0,d0,PU,PV,PD,color,0)
   }
  }
 }

 // ---- Snow ---------------------------------------------------------------
 if(snow>.015){
  const span=150,cell=22,R=6
  const ci=floor(cx/cell),cj=floor(cz/cell)
  const drift=(wind*.8+gust*.55)
  const prob=min(1,snow*.95)
  const baseA=round(70+120*clamp(snow,0,1))
  const flakeR=248,flakeG=250,flakeB=255
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
   for(let layer=0;layer<4;layer++){
    const tag=97+layer*17
    const n=hash(ci+i,cj+j,tag)
    if(unit(n)>prob)continue
    const speed=11+unit(hash(ci+i,cj+j,tag+1))*17+layer*2.5
    const phase=unit(hash(ci+i,cj+j,tag+2))
    const age=fract(time*speed/span+phase)
    const y=span*(1-age)+(camera.altitude??0)
    const spread=unit(hash(ci+i,cj+j,tag+3))
    const swayT=time*(.7+spread*.9)+phase*PI*2
    const x=(ci+i)*cell+((unit(hash(ci+i,cj+j,tag+4))-.5)*cell)+sin(swayT)*7+wx*age*span*drift*.4
    const z=(cj+j)*cell+((unit(hash(ci+i,cj+j,tag+5))-.5)*cell)+cos(swayT*.77)*5+wz*age*span*drift*.4
    projectTo(camera,x,y,z)
    if(PK<=0||PU<-4||PU>w+4||PV<-4||PV>h+4)continue
    const size=clamp(unit(hash(ci+i,cj+j,tag+6)),0,1)
    const a=round(baseA*(.45+.55*size))
    const color=pack(a,flakeR,flakeG,flakeB)
    const u=PU,v=PV,d=PD
    blit(u,v,d,color)
    if(size>.55||PK>1.4){
     blit(u+1,v,d,pack(round(a*.62),flakeR,flakeG,flakeB))
     if(size>.8)blit(u,v+1,d,pack(round(a*.5),flakeR,flakeG,flakeB))
    }
   }
  }
 }

 // ---- Rain / drizzle / storm streaks -------------------------------------
 if(streaks&&rain>.015){
  const span=130,cell=9
  const R=round(7+5*clamp(rain,0,1))
  const ci=floor(cx/cell),cj=floor(cz/cell)
  const slant=.32
  const fall=95+rate*140
  const len=2.4+rate*7.2
  const maxA=min(.78,.18+.42*rate)
  const bright=255
  const flashBoost=round(flash*60)
  const windPush=wind*.36+gust*.22
  const prob=min(1,rain*1.05)
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
   const n=hash(ci+i,cj+j,41)
   if(unit(n)>prob)continue
   const phase=unit(hash(ci+i,cj+j,42))
   const age=fract(time*fall/span+phase)
   const y=span*(1-age)
   const x0=(ci+i)*cell+(unit(hash(ci+i,cj+j,43))-.5)*cell
   const z0=(cj+j)*cell+(unit(hash(ci+i,cj+j,44))-.5)*cell
   const push=span*slant*windPush
   const bx=x0+wx*push*(1-age),bz=z0+wz*push*(1-age)
   projectTo(camera,bx,y,bz)
   if(PK<=0)continue
   const u1=PU,v1=PV,d1=PD
   const tx=bx-wx*len*(slant*.9+windPush),tz=bz-wz*len*(slant*.9+windPush)
   projectTo(camera,tx,y+len,tz)
   if(PK<=0)continue
   const u2=PU,v2=PV,d2=PD
   if(max(u1,u2)<-8||min(u1,u2)>w+8||max(v1,v2)<-12||min(v1,v2)>h+12)continue
   const size=clamp(unit(hash(ci+i,cj+j,45))*0.5+0.75,.7,1.25)
   const dx=u2-u1,dy=v2-v1,nStep=clamp(round(max(abs(dx),abs(dy))),1,22)
   const a0=round(255*(maxA*(.65+.35*unit(hash(ci+i,cj+j,46)))))+flashBoost
   for(let s=0;s<=nStep;s++){
    const t=s/nStep
    const a=min(255,round((a0*(1-t*.62))*size))
    if(a<3)continue
    const x=round(u1+dx*t),y2=round(v1+dy*t)
    const col=pack(a,bright,round(236+flash*19),round(214+flash*30))
    blit(x,y2,d1+(d2-d1)*t,col)
   }
  }
 }

 // ---- Lightning bolt -----------------------------------------------------
 if(flash>.02&&storm>.03){
  const age=air.flashAge??-1
  if(age>=0&&age<.36){
   const bearing=air.flashBearing??0,seed=air.flashSeed??0
   const dist=560
   // Sky bearing A points along world (-sin? ) (sin A, -cos A), matching the
   // panorama's cylindrical columns and the camera's -Z forward axis.
   const sb=sin(bearing),cb=cos(bearing)
   const bx=cx+sb*dist,bz=cz-cb*dist
   const dirX=cb,dirZ=sb
   const strength=min(1,flash*1.5)
   const coreA=round(90+165*strength)
   const core=pack(coreA,238,245,255)
   const halo=pack(round(coreA*.28),130,175,255)
   let lastU=0,lastV=0,lastD=0,has=false
   const segs=9
   for(let k=0;k<=segs;k++){
    const t=k/segs,y=198-178*t
    const j1=(unit(hash(seed,k,301))-.5)*24*(.35+.65*(1-t))
    const j2=(unit(hash(seed,k,302))-.5)*18*(1-t*.5)
    const x=bx+dirX*j1+sb*j2*.35
    const z=bz+dirZ*j1-cb*j2*.35
    projectTo(camera,x,y,z)
    if(PK<=0){has=false;continue}
    if(has)stroke(lastU,lastV,lastD,PU,PV,PD,core,halo)
    lastU=PU;lastV=PV;lastD=PD;has=true
    if((k===3||k===6)&&(seed+k)%3===0){
     // Fork from this joint down and outward.
     const sign=(hash(seed,k,303)&1)?1:-1
     const fx=x+dirX*sign*22, fz=z+dirZ*sign*22
     projectTo(camera,fx,y-34,fz)
     if(PK>0){
      const fa=pack(round(coreA*.55),215,230,255)
      stroke(lastU,lastV,lastD,PU,PV,PD,fa,0)
     }
    }
   }
   // A soft glow around the ground contact lights the rainy air locally.
   const contactY=22
   projectTo(camera,bx,contactY,bz)
   if(PK>0){
    const u=PU,v=PV,d=PD,rad=round(12+18*strength)
    const glow=pack(round(26*strength),140,180,255)
    for(let j=-rad;j<=rad;j+=2)for(let i=-rad;i<=rad;i+=2){
     const r2=i*i+j*j
     if(r2>rad*rad)continue
     blit(u+i,v+j,d,glow)
    }
   }
  }
 }
}
