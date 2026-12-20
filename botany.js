// Rooted 3D grass and wildflowers for the district maps and the home garden.
// Roots come from a toroidal 1024-unit lattice; habitat() controls presence,
// palette controls the colour ramps, and every blade pixel carries its own
// depth so foreground geometry and close blades occlude correctly.
import {surface} from './geography.js'

const {abs,ceil,cos,floor,imul,max,min,round,sin,sqrt,PI}=Math
const TAU=PI*2
const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v
const smooth=t=>t*t*(3-2*t)
const fract=v=>v-floor(v)
const ink=c=>((0xff000000|((c&255)<<16)|(c&65280)|((c>>>16)&255))>>>0)
const shade=(c,f)=>{
 const r=min(255,round((c&255)*f)),g=min(255,round(((c>>8)&255)*f)),b=min(255,round(((c>>16)&255)*f))
 return (0xff000000|r|(g<<8)|(b<<16))>>>0
}

// Toroidal 1024-unit root field. 288 cells keep the density of the old
// outdoor turf while leaving enough room for fast low-angle LOD thinning.
const SIDE=288, SPACING=1024/SIDE, COUNT=SIDE*SIDE
const BLOCK=12, GRID=SIDE/BLOCK
const BASE_ALT={'02':0,'05':60,'06':0,'08':0,'19':66,home:0}

export const maps=['02','05','06','08','19','home','12','starry']
export const supports=id=>maps.includes(String(id))

// Ordinary RGB ramps, shadow -> sunlight. Flowers are petal colours; the
// small centre is shared unless overridden.
const PALETTES={
 starry:{grass:[0x152c40,0x1a3949,0x1a4549,0x266061,0x305d65,0x498379,0x739578,0x8fa776],flowers:[0xf8db7b,0xffda66,0xa1acff],center:0xfff7c0},
 '02':{
  grass:[0x164a3e,0x1e5c45,0x2a7248,0x3b874b,0x509b4c,0x6eb04b,0x91c353,0xc0dc6c],
  flowers:[0xffe8f0,0xff9dbb,0xfff5da,0xf7b7ce],center:0xffd36a
 },
 '05':{
  grass:[0x1a4544,0x235a4f,0x2f7252,0x418a55,0x5a9f57,0x7bb360,0xa3c978,0xd2e2a4],
  flowers:[0xf5f8e6,0xffdd85,0xb8d5ff,0xe8d9ff],center:0xffc44e
 },
 '06':{
  grass:[0x1f3b2c,0x2c4c2d,0x3c5f31,0x52743a,0x6f8840,0x909b48,0xb6ac54,0xdac56b],
  flowers:[0xffd166,0xffa63d,0xe8632b,0xd07a3d],center:0xfff0b0
 },
 '08':{
  grass:[0x1f4a45,0x2b6150,0x3e7a55,0x589259,0x76a75b,0x98ba61,0xbecf74,0xe0de96],
  flowers:[0xfff7e2,0xffdf6e,0xff9fb4,0xbfe8ff],center:0xffb63c
 },
 '19':{
  grass:[0x1c4751,0x295f5d,0x3b7864,0x54916a,0x73a970,0x94c083,0xb9d69b,0xdfecc1],
  flowers:[0xf7f0ff,0xffe291,0xa9ceff,0xd4b7ff],center:0xffcf62
 },
 home:{
  grass:[0x1a503d,0x236544,0x307b48,0x45904b,0x5da24c,0x7ab350,0x9ac55a,0xc3da78],
  flowers:[0xffe8ef,0xffd166,0xff9eb5,0xd7c4ff],center:0xffc84d
 }
}

const TRAITS={
 '02':{h:[9,15],fh:[13,20],flower:.016,lean:.23,wild:1},
 '05':{h:[7,12],fh:[11,17],flower:.014,lean:.29,wild:1},
 '06':{h:[8.5,15],fh:[13,21],flower:.015,lean:.21,wild:.9},
 '08':{h:[8,14.5],fh:[12,19],flower:.017,lean:.27,wild:1},
 '19':{h:[8,13.5],fh:[12,19],flower:.015,lean:.26,wild:1},
 home:{h:[9,15],fh:[13,20],flower:.02,lean:.23,wild:1}
}

const blendRGB=(a,b,t)=>{
 const r=round(((a>>16)&255)+(((b>>16)&255)-((a>>16)&255))*t)
 const g=round(((a>>8)&255)+(((b>>8)&255)-((a>>8)&255))*t)
 const bl=round((a&255)+((b&255)-(a&255))*t)
 return (r<<16)|(g<<8)|bl
}
function makeRamp(list){
 if(!Array.isArray(list)||!list.length)return null
 const out=new Uint32Array(8)
 if(list.length===1){out.fill(ink(list[0]&0xffffff));return out}
 for(let i=0;i<8;i++){
  const t=i*(list.length-1)/7,j=floor(t),f=t-j
  out[i]=ink(blendRGB((list[j]&0xffffff),(list[min(list.length-1,j+1)]&0xffffff),f))
 }
 return out
}
function resolvePalette(id,cfg){
 const key=String(id)
 let p=cfg.palette
 if(p&&!Array.isArray(p)&&typeof p==='object'&&p[key]&&typeof p[key]==='object')p=p[key]
 const base=PALETTES[key]??PALETTES.home
 const grass=p&&typeof p==='object'&&!Array.isArray(p)?(p.grass??p.blades??p.ramp):null
 const flowers=p&&typeof p==='object'&&!Array.isArray(p)?(p.flowers??p.petals??p.wild):Array.isArray(p)?p:null
 const center=p&&typeof p==='object'&&!Array.isArray(p)?(p.center??p.heart??p.stamen):null
 const grassColors=Array.isArray(grass)&&grass.length?grass:base.grass
 return {
  ramp:makeRamp(grassColors),
  flowers:(Array.isArray(flowers)&&flowers.length?flowers:base.flowers).map(c=>ink(c&0xffffff)),
  center:ink((center??base.center)&0xffffff)
 }
}

// Deterministic smooth wind field. The 256² table is shared by all layers.
const windTable=new Float32Array(256*256)
{
 let state=19573
 for(let i=0;i<windTable.length;i++){
  state=(state*16807)%2147483647
  windTable[i]=2*state/2147483647-1
 }
}
function windNoise(x,z){
 const i=floor(x),j=floor(z),u=x-i,v=z-j
 const su=u*u*(3-2*u),sv=v*v*(3-2*v)
 const a=(j&255)<<8,b=((j+1)&255)<<8,l=i&255,r=(i+1)&255
 const top=windTable[a+l]+(windTable[a+r]-windTable[a+l])*su
 const low=windTable[b+l]+(windTable[b+r]-windTable[b+l])*su
 return top+(low-top)*sv
}

// Small cached wildflower heads. Stamps are generated from the configured
// palette once and reused, like the summer field's crowns, without pinning a
// screen-space colour to the wrong map.
function createHeadCache(){
 const cache=new Map()
 let bytes=0
 function get(petal,center,variant,r,turn){
  const key=petal+','+center+','+variant+','+r+','+turn
  let head=cache.get(key)
  if(head)return head
  const n=5+variant%3,rot=variant*1.37+turn*(PI/4)
  const list=[]
  const light=shade(petal,1.12),dark=shade(petal,.74),mid=petal
  const core=shade(center,1.12),coreDark=shade(center,.78)
  for(let y=-r;y<=r;y++){
   const yy=y/(r*.93)
   for(let x=-r;x<=r;x++){
    const d=sqrt(x*x+y*y),theta=Math.atan2(y,x)
    if(d<=.27*r+.35){
     list.push(x,y,d<.14*r?core:coreDark)
     continue
    }
    if(d>r+ .15)continue
    const phase=(theta-rot)/(TAU)*n
    const ray=round(phase),fold=phase-ray
    const tip=.96+.07*sin(ray*2.1+variant)-.03*ray
    if(d/r>tip-.5*abs(2*fold)**1.45)continue
    const lit=-(x/(r||1))*.35-(y/(r||1))*.55
    const tone=lit>.13?light:lit<-.28?dark:mid
    list.push(x,y,tone)
   }
  }
  head=new Int32Array(list.length)
  for(let i=0;i<list.length;i+=3){head[i]=list[i];head[i+1]=list[i+1];head[i+2]=list[i+2]}
  cache.set(key,head);bytes+=head.byteLength
  while(cache.size>384&&bytes>2.5*1024*1024){
   const oldest=cache.keys().next().value
   const old=cache.get(oldest);bytes-=old.byteLength;cache.delete(oldest)
  }
  return head
 }
 return {get}
}

export function create(id,w,h,pixels,config={}){
 id=String(id)
 const traits=TRAITS[id]??TRAITS.home
 const palette=resolvePalette(id,config)
 const ramp=palette.ramp,flowerCols=palette.flowers,centerColor=palette.center
 const habitat=typeof config.habitat==='function'?config.habitat:null
 const densityMul=clamp(config.density??1,0,1)
 const heightMul=max(.25,config.height??1)
 const flowerChance=clamp(config.flowerDensity??config.wildflowers??traits.flower,0,1)
 const baseAlt=BASE_ALT[id]??0
 const wrap=!['home','05','19','starry','08'].includes(id)
 const altSpan=id==='19'?67:id==='02'?26:id==='08'?10:0
 const ground=config.ground??((x,z)=>surface(id,x,z))

 // One root per cell, jittered and filtered by habitat density. Keep the
 // arrays flat and typed: the hot draw loop never touches objects.
 const xs=new Float32Array(COUNT),zs=new Float32Array(COUNT),alt=new Float32Array(COUNT)
 const size=new Float32Array(COUNT),bias=new Float32Array(COUNT),tint=new Float32Array(COUNT)
 const lod=new Float32Array(COUNT),warp=new Float32Array(COUNT),curl=new Float32Array(COUNT)
 const leanX=new Float32Array(COUNT),leanZ=new Float32Array(COUNT)
 const fanX=new Float32Array(COUNT),fanZ=new Float32Array(COUNT)
 const kind=new Uint8Array(COUNT),colorIdx=new Uint8Array(COUNT)
 let state=(config.seed??71)>>>0
 if(!state)state=1
 const rnd=()=>{
  state=(state*16807)%2147483647
  return state/2147483647
 }
 let roots=0
 const blockMask=new Uint8Array(GRID*GRID)
 for(let j=0,k=0;j<SIDE;j++)for(let i=0;i<SIDE;i++,k++){
  const x=(i+.5+(rnd()-.5)*.84)*SPACING-512
  const z=(j+.5+(rnd()-.5)*.84)*SPACING-512
  let d=1
  if(habitat){
   const raw=habitat(x,z)
   d=Number.isFinite(raw)?raw:0
   d=clamp(d*densityMul,0,1)
  }else d=densityMul
  if(d<=0||rnd()>=d)continue
  const rad=rnd()
  const patch=2*windNoise(x*.017,z*.017)+windNoise(x*.04,z*.04)
  bias[k]=rnd()-.5
  lod[k]=rnd()
  warp[k]=(rnd()-.5)*24
  curl[k]=(rnd()-.5)*18
  const ang=rnd()*TAU,amt=(rnd()-.5)*2*traits.lean
  leanX[k]=cos(ang)*amt;leanZ[k]=sin(ang)*amt
  const fa=ang+1.57+(rnd()-.5)*1.1,fl=traits.lean*(.45+rnd()*.55)
  fanX[k]=cos(fa)*fl;fanZ[k]=sin(fa)*fl
  tint[k]=patch*.5+rnd()*1.8
  xs[k]=x;zs[k]=z;alt[k]=ground(x,z)
  if(rad<flowerChance){
   kind[k]=1
   size[k]=(traits.fh[0]+rnd()*(traits.fh[1]-traits.fh[0])+patch)*heightMul
   colorIdx[k]=floor(rnd()*flowerCols.length)%flowerCols.length
  }else{
   size[k]=(traits.h[0]+rnd()*(traits.h[1]-traits.h[0])+patch)*heightMul
  }
  blockMask[(j/BLOCK|0)*GRID+(i/BLOCK|0)]=1
  roots++
 }
 const blockList=[]
 for(let bj=0;bj<GRID;bj++)for(let bi=0;bi<GRID;bi++)if(blockMask[bj*GRID+bi])blockList.push(bi,bj)
 const blocks=Int16Array.from(blockList)

 // Damped spring state for player contact. Only touched roots stay active.
 const bx=new Float32Array(COUNT),bz=new Float32Array(COUNT)
 const vx=new Float32Array(COUNT),vz=new Float32Array(COUNT)
 const tx=new Float32Array(COUNT),tz=new Float32Array(COUNT)
 const activeFlag=new Uint8Array(COUNT),active=new Int32Array(COUNT)
 let activeCount=0,lastTime=0,hasTime=false

 function activate(k){if(!activeFlag[k]){activeFlag[k]=1;active[activeCount++]=k}}

 // Owned depth: copied from the scene every frame, never mutating the input.
 const ownDepth=new Float32Array(w*h)
 const heads=new Int32Array(h+96)
 heads.fill(-1)
 let slotCap=1024,slots=0
 let slotRoot=new Int32Array(slotCap),slotX=new Float32Array(slotCap),slotZ=new Float32Array(slotCap)
 let slotU=new Float32Array(slotCap),slotV=new Float32Array(slotCap),slotScale=new Float32Array(slotCap)
 let slotDepth=new Float32Array(slotCap),slotNext=new Int32Array(slotCap)
 function growSlots(){
  const cap=slotCap*2
  const grow=(old,n)=>new old.constructor(n)
  const nr=grow(slotRoot,cap),nx=grow(slotX,cap),nz=grow(slotZ,cap),nu=grow(slotU,cap)
  const nv=grow(slotV,cap),ns=grow(slotScale,cap),nd=grow(slotDepth,cap),nn=grow(slotNext,cap)
  nr.set(slotRoot);nx.set(slotX);nz.set(slotZ);nu.set(slotU);nv.set(slotV);ns.set(slotScale);nd.set(slotDepth);nn.set(slotNext)
  slotRoot=nr;slotX=nx;slotZ=nz;slotU=nu;slotV=nv;slotScale=ns;slotDepth=nd;slotNext=nn;slotCap=cap
 }
 let prev={}
 const camKeys=['yaw','pitch','zoom','panX','panY','u','v','altitude','orbit','focal','x','y','z','cx','cy','ox','oy','eye','far','c','s','p','q']
 function cameraChanged(cam){
  for(let i=0;i<camKeys.length;i++){
   const k=camKeys[i]
   if(prev[k]!==cam[k])return true
  }
  return false
 }
 function remember(cam){
  for(let i=0;i<camKeys.length;i++){const k=camKeys[i];prev[k]=cam[k]}
 }
 function addSlot(k,wx,wz,u,v,scale,D,bin){
  if(slots===slotCap)growSlots()
  const s=slots++
  slotRoot[s]=k;slotX[s]=wx;slotZ[s]=wz;slotU[s]=u;slotV[s]=v;slotScale[s]=scale;slotDepth[s]=D
  slotNext[s]=heads[bin];heads[bin]=s
 }

 const MIN_SCALE=.085, FULL_SCALE=.88, KEEP_FLOOR=.055
 function lodKeep(scale,seed){
  if(scale>=FULL_SCALE)return true
  if(scale<MIN_SCALE)return false
  const q=scale/FULL_SCALE
  const keep=max(KEEP_FLOOR,q*q*sqrt(q))
  return seed<=keep
 }

 // Focal camera: screen-space binning with conservative block frustum culling.
 // Ground maps wrap across neighbouring 1024-unit tiles and cover ±510; the
 // floating maps/garden render only their owned roots without periodic copies.
 function cameraRoots(cam){
  const {x,y,z,s,c,p,q,focal,cx,cy,eye,far}=cam
  const baseY=y-baseAlt
  const near=max(5,.125*focal)
  const padBase=BLOCK*SPACING*.72+26+altSpan
  heads.fill(-1);slots=0
  const centerTx=floor(x/1024),centerTz=floor(z/1024)
  const tx0=wrap?centerTx-1:0,tx1=wrap?centerTx+1:0
  const tz0=wrap?centerTz-1:0,tz1=wrap?centerTz+1:0
  for(let tz=tz0;tz<=tz1;tz++)for(let tx=tx0;tx<=tx1;tx++){
   const ox=tx*1024,oz=tz*1024
   for(let b=0;b<blocks.length;b+=2){
    const bx0=(blocks[b]*BLOCK+BLOCK*.5)*SPACING-512+ox
    const bz0=(blocks[b+1]*BLOCK+BLOCK*.5)*SPACING-512+oz
    const X=bx0-x,Z=bz0-z
    const fwd=X*s+Z*c
    const range=p*baseY-q*fwd
    const pad=padBase
    if(range-pad>far||range+pad<near)continue
    const span=(range+pad)/focal
    if(span<=0)continue
    if(abs(X*c-Z*s)>pad+(cx+40)*span)continue
    const vertical=p*fwd+q*baseY
    if(vertical>pad+(h+96-cy+24)*span||vertical< -pad-(cy+40)*span)continue
    const i0=blocks[b]*BLOCK,j0=blocks[b+1]*BLOCK
    for(let j=j0;j<j0+BLOCK;j++){
     let k=j*SIDE+i0
     for(let i=i0;i<i0+BLOCK;i++,k++){
      if(!size[k])continue
      const altK=alt[k],wx=xs[k]+ox,wz=zs[k]+oz
      const a=wx-x,b=wz-z,f=a*s+b*c
      const Y=y-altK,rangeRoot=p*Y-q*f
      if(rangeRoot<near||rangeRoot>far)continue
      const scale=focal/rangeRoot
      if(!lodKeep(scale,lod[k]))continue
      const u=cx+scale*(a*c-b*s),v=cy+scale*(p*f+q*Y)
      const edge=22+size[k]*scale*1.35
      if(u< -edge||u>=w+edge||v<0||v>=heads.length)continue
      const bin=round(v)
      if(bin<0||bin>=heads.length)continue
      addSlot(k,wx,wz,u,v,scale,eye-rangeRoot,bin)
     }
    }
   }
  }
 }

 // Orthographic camera: inverse-map the visible ground trapezoid, then bin
 // roots by scanline. Works for home/projection previews and legacy tests.
 function projectRoots(cam){
  const {s,c,p,q,zoom=1,ox,oy}=cam
  heads.fill(-1);slots=0
  const inv=1/zoom,pSafe=max(.06,p)
  const altPx=zoom*q*altSpan
  const vTop=-32-altPx,vBot=heads.length+32+altPx
  const f0=((vTop-oy)*inv+q*baseAlt)/pSafe
  const f1=((vBot-oy)*inv+q*baseAlt)/pSafe
  const fMin=min(f0,f1),fMax=max(f0,f1)
  const l0=(-64-ox)*inv,l1=(w+64-ox)*inv
  const lm=(l0+l1)*.5,hm=(l1-l0)*.5,fm=(fMin+fMax)*.5,fh=(fMax-fMin)*.5
  const wx0=c*lm+s*fm,wz0=c*fm-s*lm
  const rx=abs(c)*hm+abs(s)*fh+14,rz=abs(s)*hm+abs(c)*fh+14
  let i0=floor((wx0-rx+512)/SPACING),i1=floor((wx0+rx+512)/SPACING)
  let j0=floor((wz0-rz+512)/SPACING),j1=floor((wz0+rz+512)/SPACING)
  if(!wrap){
   i0=max(0,i0);i1=min(SIDE-1,i1);j0=max(0,j0);j1=min(SIDE-1,j1)
  }
  for(let j=j0;j<=j1;j++){
   const tz=wrap?floor(j/SIDE):0,jj=wrap?j-tz*SIDE:j,row=jj*SIDE,zoff=tz*1024
   for(let i=i0;i<=i1;i++){
    const tx=wrap?floor(i/SIDE):0,k=row+(i-tx*SIDE)
    if(!size[k])continue
    const scale=zoom
    if(!lodKeep(scale,lod[k]))continue
    const wx=xs[k]+tx*1024,wz=zs[k]+zoff,altK=alt[k]
    const u=ox+zoom*(c*wx-s*wz)
    const f=s*wx+c*wz,v=oy+zoom*(p*f-q*altK)
    const edge=22+size[k]*scale*1.35
    if(u< -edge||u>=w+edge||v<0||v>=heads.length)continue
    const bin=round(v)
    if(bin<0||bin>=heads.length)continue
    addSlot(k,wx,wz,u,v,scale,q*f+p*altK,bin)
   }
  }
 }

 function contact(players){
  for(let a=0;a<activeCount;a++){const k=active[a];tx[k]=0;tz[k]=0}
  if(!players)return
  for(const player of players??[]){
   if(!player||player.moving===false)continue
   const u=player.u,v=player.v
   if(!Number.isFinite(u)||!Number.isFinite(v))continue
   const angle=player.heading??player.facing??0
   const sx=sin(angle),cz=cos(angle),rightX=cz,rightZ=-sx
   const hop=player.hop??0,squeeze=player.squeeze??0
   const radius=(17.5+squeeze*4)*(1-min(.3,hop*.03))
   if(radius<=.5)continue
   const cells=ceil(radius/SPACING)
   const ci=floor((u+512)/SPACING),cj=floor((v+512)/SPACING)
   const cutoff=4.5
   for(let dj=-cells;dj<=cells;dj++){
    let jj=cj+dj
    if(wrap){jj%=SIDE;if(jj<0)jj+=SIDE}
    else if(jj<0||jj>=SIDE)continue
    const row=jj*SIDE
    for(let di=-cells;di<=cells;di++){
     let ii=ci+di
     if(wrap){ii%=SIDE;if(ii<0)ii+=SIDE}
     else if(ii<0||ii>=SIDE)continue
     const k=row+ii
     if(!size[k])continue
     let dx=xs[k]-u,dz=zs[k]-v
     if(wrap){
      if(dx>512)dx-=1024;else if(dx<-512)dx+=1024
      if(dz>512)dz-=1024;else if(dz<-512)dz+=1024
     }
     const d=sqrt(dx*dx+dz*dz)
     if(d>=radius)continue
     const forward=dx*sx+dz*cz
     if(forward>=cutoff)continue
     const cross=dx*rightX+dz*rightZ
     const side=abs(cross)<.45?(bias[k]<0?-1:1):Math.sign(cross)
     const force=(kind[k]?.94:.82)*smooth(clamp((radius-d)/6,0,1))*smooth(clamp((cutoff-forward)/cutoff,0,1))
     if(force<=0)continue
     const ux=side*force*rightX,uz=side*force*rightZ
     if(ux*ux+uz*uz>tx[k]*tx[k]+tz[k]*tz[k]){
      tx[k]=ux;tz[k]=uz;activate(k)
     }
    }
   }
  }
 }

 function advance(dt){
  if(dt<=0||!activeCount)return
  const steps=max(1,ceil(dt*90)),hsub=dt/steps
  for(let a=activeCount-1;a>=0;a--){
   const k=active[a]
   let X=bx[k],Z=bz[k],VX=vx[k],VZ=vz[k]
   const tx0=tx[k],tz0=tz[k]
   const pressed=tx0!==0||tz0!==0
   const spring=pressed?165:62,drag=pressed?19:9.5
   for(let s=0;s<steps;s++){
    VX+=((tx0-X)*spring-drag*VX)*hsub
    VZ+=((tz0-Z)*spring-drag*VZ)*hsub
    X+=VX*hsub;Z+=VZ*hsub
   }
   bx[k]=X;bz[k]=Z;vx[k]=VX;vz[k]=VZ
   if(!pressed&&X*X+Z*Z+VX*VX+VZ*VZ<2e-5){
    bx[k]=bz[k]=vx[k]=vz[k]=0
    const last=active[--activeCount]
    if(last!==k){active[a]=last;activeFlag[last]=1}
    activeFlag[k]=0
   }
  }
 }

 const headCache=createHeadCache()
 let stats={roots,visible:0,rendered:0}

 // Raster helpers. write() tests the scene's untouched base depth with a
 // sub-pixel tolerance only for the first plant pixel on a base-ground texel;
 // plant-vs-plant ordering stays strict.
 let pixelsRef=pixels,wRef=w,hRef=h,depthRef=ownDepth,baseRef=null
 let wrote=0
 function write(x,y,d,color,tol){
  if(x<0||x>=wRef||y<0||y>=hRef)return
  const idx=y*wRef+x,old=depthRef[idx]
  if(d<old){
   if(!baseRef||old!==baseRef[idx]||d+tol<old)return
  }
  depthRef[idx]=d
  pixelsRef[idx]=color
  wrote++
 }
 function line(x0,y0,d0,x1,y1,d1,color,tol,thick){
  const dx=x1-x0,dy=y1-y0,steps=max(1,round(max(abs(dx),abs(dy))))
  const inv=1/steps,dd=(d1-d0)*inv
  for(let i=0;i<=steps;i++){
   const t=i*inv,x=round(x0+dx*t),y=round(y0+dy*t),d=d0+dd*i
   write(x,y,d,color,tol)
   if(thick&&i<steps*.55)write(x+1,y,d,color,tol)
  }
 }
 function drawGrass(sl,x,y,u,v,scale,Droot,height,tx0,tz0,windAmt,airX,airZ,crest,press,tol,extra){
  const k=slotRoot[sl]
  const focal=!!focalRef
  const dxW=height*tx0,dzW=height*tz0
  const lift=max(.52,1-.22*min(1.3,tx0*tx0+tz0*tz0)-.05*crest)
  const dyW=height*lift
  const dRight=cRef*dxW-sRef*dzW,dFwd=sRef*dxW+cRef*dzW
  const dUp=pRef*dFwd-qRef*dyW,dD=qRef*dFwd+pRef*dyW
  const right0=(x-cxRef)/scale,up0=(y-cyRef)/scale
  let uT,vT,DT
  if(focal){
   const range1=focalRef/(scale||1)-dD
   if(range1<=1)return
   const scale1=focalRef/range1
   uT=cxRef+(right0+dRight)*scale1;vT=cyRef+(up0+dUp)*scale1;DT=Droot+dD
  }else{
   uT=u+zoomRef*dRight;vT=v+zoomRef*dUp;DT=Droot+dD
  }
  const shade=clamp(round(3+tint[k]+2.3*crest-2*press+(bias[k]>.28?1:0)),1,7)
  const col0=ramp[max(0,shade-1)],col1=ramp[shade],col2=ramp[min(7,shade+1+(lod[k]>.7?1:0))]
  if(scale<.58){
   line(x,y,Droot,uT,vT,DT,col1,tol,false)
   if(scale<MIN_SCALE*2)write(round(x),round(y),Droot,col0,tol)
   return
  }
  // Curved rooted blade: the base rises almost vertically, the tip gives way.
  const mdx=dxW*.36,mdz=dzW*.36,mdy=dyW*.55
  const mdR=cRef*mdx-sRef*mdz,mdF=sRef*mdx+cRef*mdz
  const mdU=pRef*mdF-qRef*mdy,mdD=qRef*mdF+pRef*mdy
  let uM,vM,DM
  if(focal){
   const rangeM=focalRef/(scale||1)-mdD
   if(rangeM<=1)return
   const scaleM=focalRef/rangeM
   uM=cxRef+(right0+mdR)*scaleM;vM=cyRef+(up0+mdU)*scaleM;DM=Droot+mdD
  }else{
   uM=u+zoomRef*mdR;vM=v+zoomRef*mdU;DM=Droot+mdD
  }
  const thick=scale>=.72
  line(x,y,Droot,uM,vM,DM,col0,tol,thick)
  line(uM,vM,DM,uT,vT,DT,col2,tol,thick)
  // Near tufts get one or two shorter companion blades catching the light.
  if(extra&&scale>=.62){
   const h2=height*(.55+.27*fract(lod[k]*7.31))
   const hx2=bx[k]*.5+windAmt*airX*.82+leanX[k]*.5+fanX[k]
   const hz2=bz[k]*.5+windAmt*airZ*.82+leanZ[k]*.5+fanZ[k]
   const lift2=max(.55,1-.2*min(1.2,hx2*hx2+hz2*hz2))
   const dx2=h2*hx2,dz2=h2*hz2,dy2=h2*lift2
   const dR2=cRef*dx2-sRef*dz2,dF2=sRef*dx2+cRef*dz2
   const dU2=pRef*dF2-qRef*dy2,dD2=qRef*dF2+pRef*dy2
   let u2,v2,D2
   if(focal){
    const r2=focalRef/(scale||1)-dD2
    if(r2>1){const sc2=focalRef/r2;u2=cxRef+(right0+dR2)*sc2;v2=cyRef+(up0+dU2)*sc2;D2=Droot+dD2}else{u2=u;v2=v;D2=Droot}
   }else{u2=u+zoomRef*dR2;v2=v+zoomRef*dU2;D2=Droot+dD2}
   line(x,y,Droot,u2,v2,D2,ramp[max(0,shade-1)],tol,false)
   if(scale>=1.3&&lod[k]>.62){
    const h3=height*(.4+.2*fract(lod[k]*13.7))
    const hx3=bx[k]*.35+windAmt*airX*.7-leanX[k]*.5-fanX[k]*.8
    const hz3=bz[k]*.35+windAmt*airZ*.7-leanZ[k]*.5-fanZ[k]*.8
    const lift3=max(.55,1-.2*min(1.2,hx3*hx3+hz3*hz3))
    const dx3=h3*hx3,dz3=h3*hz3,dy3=h3*lift3
    const dR3=cRef*dx3-sRef*dz3,dF3=sRef*dx3+cRef*dz3
    const dU3=pRef*dF3-qRef*dy3,dD3=qRef*dF3+pRef*dy3
    let u3,v3,D3
    if(focal){
     const r3=focalRef/(scale||1)-dD3
     if(r3>1){const sc3=focalRef/r3;u3=cxRef+(right0+dR3)*sc3;v3=cyRef+(up0+dU3)*sc3;D3=Droot+dD3}else{u3=u;v3=v;D3=Droot}
    }else{u3=u+zoomRef*dR3;v3=v+zoomRef*dU3;D3=Droot+dD3}
    line(x,y,Droot,u3,v3,D3,ramp[max(0,shade-2)],tol,false)
   }
  }
  // Bright tip pixel gives the blade a lit crown at close and middle range.
  if(scale>=.65)write(round(uT),round(vT),DT,col2,tol)
 }

 function drawFlower(sl,x,y,u,v,scale,Droot,height,tx0,tz0,crest,press,tol){
  const k=slotRoot[sl],focal=!!focalRef
  const dxW=height*tx0,dzW=height*tz0
  const lift=max(.56,1-.2*min(1.25,tx0*tx0+tz0*tz0)-.04*crest)
  const dyW=height*lift
  const dRight=cRef*dxW-sRef*dzW,dFwd=sRef*dxW+cRef*dzW
  const dUp=pRef*dFwd-qRef*dyW,dD=qRef*dFwd+pRef*dyW
  const right0=(x-cxRef)/scale,up0=(y-cyRef)/scale
  let uT,vT,DT
  if(focal){
   const r1=focalRef/(scale||1)-dD
   if(r1<=1)return
   const sc1=focalRef/r1
   uT=cxRef+(right0+dRight)*sc1;vT=cyRef+(up0+dUp)*sc1;DT=Droot+dD
  }else{
   uT=u+zoomRef*dRight;vT=v+zoomRef*dUp;DT=Droot+dD
  }
  const mdx=dxW*.37,mdz=dzW*.37,mdy=dyW*.52
  const mdR=cRef*mdx-sRef*mdz,mdF=sRef*mdx+cRef*mdz
  const mdU=pRef*mdF-qRef*mdy,mdD=qRef*mdF+pRef*mdy
  let uM,vM,DM
  if(focal){
   const rm=focalRef/(scale||1)-mdD
   if(rm<=1)return
   const sm=focalRef/rm
   uM=cxRef+(right0+mdR)*sm;vM=cyRef+(up0+mdU)*sm;DM=Droot+mdD
  }else{
   uM=u+zoomRef*mdR;vM=v+zoomRef*mdU;DM=Droot+mdD
  }
  const sh=clamp(round(3+tint[k]+1.8*crest-1.8*press),1,7)
  const stemA=ramp[max(0,sh-2)],stemB=ramp[max(0,sh-1)]
  // Leaves first, so the stem sits visibly in front at their junction.
  if(scale>=.52){
   const side=(lod[k]>.5?1:-1)
   const leafLen=max(1,round((2.2+2.2*(lod[k]*5.3%1))*scale))
   const lx1=round(u+(uM-u)*.58),ly1=round(v+(vM-v)*.58),ld1=Droot+(DM-Droot)*.58
   line(lx1,ly1,ld1,lx1+side*leafLen,ly1-round(leafLen*.36),ld1,stemB,tol,false)
   const lx2=round(uM+(uT-uM)*.48),ly2=round(vM+(vT-vM)*.48),ld2=DM+(DT-DM)*.48
   line(lx2,ly2,ld2,lx2-side*leafLen,ly2-round(leafLen*.42),ld2,ramp[max(0,sh-1)],tol,false)
  }
  line(x,y,Droot,uM,vM,DM,stemA,tol,false)
  line(uM,vM,DM,uT,vT,DT,stemB,tol,false)
  const ix=round(uT),iy=round(vT),petal=flowerCols[colorIdx[k]%flowerCols.length]
  const r=clamp(round(1.55*scale+ .7*((lod[k]*11.3)%1)*scale),1,10)
  if(scale<.5||r<2){
   write(ix,iy,DT,centerColor,tol)
   write(ix-1,iy,DT,petal,tol);write(ix+1,iy,DT,petal,tol)
   write(ix,iy-1,DT,petal,tol);write(ix,iy+1,DT,petal,tol)
   if(scale>=.34)write(ix,iy+1,DT,shade(petal,.9),tol)
  }else{
   const variant=(lod[k]*4.7|0)%3
   const turn=((round(yawRef/(PI/4))%8)+8)%8
   const head=headCache.get(petal,centerColor,variant,r,turn)
   for(let i=0;i<head.length;i+=3){
    write(ix+head[i],iy+head[i+1],DT+head[i+1]*.012,head[i+2],tol)
   }
  }
 }

 let focalRef=0,zoomRef=1,cRef=1,sRef=0,pRef=0,qRef=1,cxRef=0,cyRef=0,yawRef=0
 function draw(time,camera,players,project,inputDepth,weather){
  if(!pixels||!w||!h||!camera)return
  // Copy the scene depth; the caller's buffer is read-only.
  if(inputDepth&&inputDepth!==ownDepth)ownDepth.set(inputDepth)
  else if(!inputDepth)ownDepth.fill(-Infinity)
  baseRef=(inputDepth&&inputDepth!==ownDepth)?inputDepth:null
  pixelsRef=pixels;wRef=w;hRef=h;depthRef=ownDepth

  const changed=cameraChanged(camera)
  if(changed){
   if(camera.focal)cameraRoots(camera)
   else projectRoots(camera)
   remember(camera)
  }
  const dt=hasTime?clamp(time-lastTime,0,.1):0
  lastTime=time;hasTime=true
  contact(players)
  advance(dt)

  const {s,c,p,q,zoom=1,yaw=0}=camera
  cRef=c;sRef=s;pRef=p;qRef=q;zoomRef=zoom;yawRef=yaw;focalRef=camera.focal||0
  cxRef=camera.cx??w*.5;cyRef=camera.cy??h*.5
  const windClock=weather?.windTime??time
  const gust=weather?.gust??0
  const drift=windClock*29+14*windNoise(.38*time,51)
  const sweep=windClock*9+26*windNoise(93,time*.18)
  const breeze=.58+.38*windNoise(time*.26,64)+.37*gust
  const dir=.7*windNoise(51,time*.21)
  const airX=cos(dir),airZ=sin(dir)
  let rendered=0
  wrote=0
  for(let bin=heads.length-1;bin>=0;bin--){
   for(let sl=heads[bin];sl!==-1;sl=slotNext[sl]){
    const k=slotRoot[sl]
    const x=slotU[sl],y=slotV[sl],scale=slotScale[sl]
    const wx=slotX[sl],wz=slotZ[sl],D0=slotDepth[sl]
    const xx=wx+warp[k],zz=wz+curl[k]
    const broad=windNoise((xx-drift)*.014,(zz-sweep)*.012)
    let crest,windAmt
    if(scale>=.36){
     const ripple=windNoise((xx-drift*1.4)*.046,(zz+sweep)*.04)
     crest=smooth(clamp(.16+breeze*(broad+.48*ripple+.18*bias[k]),0,1))
     windAmt=.09+.32*gust+.52*crest+.1*ripple+.07*bias[k]
    }else{
     const eddy=bias[k]
     crest=smooth(clamp(.16+breeze*(broad+.42*eddy),0,1))
     windAmt=.1+.28*gust+.48*crest+.08*eddy
    }
    const press=min(1.25,bx[k]*bx[k]+bz[k]*bz[k])
    // Contact spring and wind share one normalized tip displacement. Cap the
    // combined vector so a gust cannot fold a blade through the ground.
    let hx=bx[k]+(windAmt*airX+leanX[k])*(kind[k]?.86:1)
    let hz=bz[k]+(windAmt*airZ+leanZ[k])*(kind[k]?.86:1)
    const mag2=hx*hx+hz*hz
    if(mag2>1.3*1.3){const f=1.3/sqrt(mag2);hx*=f;hz*=f}
    const tol=baseRef?min(24,.8*q/max(.05,abs(p)*max(.08,scale))):0
    if(kind[k])drawFlower(sl,x,y,slotU[sl],slotV[sl],scale,D0,size[k],hx,hz,crest,press,tol)
    else drawGrass(sl,x,y,slotU[sl],slotV[sl],scale,D0,size[k],hx,hz,windAmt,airX,airZ,crest,press,tol,true)
    rendered++
   }
  }
  stats.visible=slots;stats.rendered=rendered;stats.wrote=wrote
 }
 function details(){}
 return {draw,details,depth:ownDepth,stats}
}
