import {cypresses,paintedPath as route,paintedWidth as width} from './geography.js'
import {model,projection} from './scene.js'
const {sin,cos,round,min,max,floor,abs,sqrt,atan2,PI}=Math
export const clamp=(x,lo,hi)=>max(lo,min(hi,x))
// Full perspective is an endpoint of the scene lens, not another camera.
export function lens(w,h,options={}){
 return projection(w,h).set({yaw:0,pitch:.705,zoom:1.25,u:0,v:0,...options,orbit:true,night:true})
}
export function mix(a,b,f){
 const t=clamp(round(f*256),0,256)
 return 0xff000000|((((a&0xff00ff)*(256-t)+(b&0xff00ff)*t)>>>8)&0xff00ff)|((((a&0xff00)*(256-t)+(b&0xff00)*t)>>>8)&0xff00)
}
// Cache stationary point clouds between camera changes. Rasterize in eye
// space, not as flat stamps: each roof, branch and stalk has its own depth.
export function scenery(cam,world,pixels,depth){
 const {x,y,z,cx,cy,c,s,p,q,focal,w,h,project}=cam
 for(const obj of world.objects){
  const {sprite,r}=obj,half=sprite.length*.5,dx=obj.x-x,dz=obj.z-z
  const f=dx*s+dz*c,right=dx*c-dz*s,D=-q*f,Y=f*p
  const bound=r+half+10,center=D-p*(half-y)
  if(center+bound<10||center>840+bound||abs(right)>cx*center/focal+bound*1.6||abs(Y-q*(half-y))>cy*center/focal+bound*1.4)continue
  const step=obj.tuft?(center>focal*1.6?3:center>focal*.82?2:1):!obj.lod?1:center>focal*1.4?4:center>focal*.62?2:1
  const model=step===1||obj.tuft?sprite:obj.lod[step===2?0:1]
  for(let j=0;j<model.length;j+=step){
   const a=model[j];if(!a)continue
   const row=Y-q*(j-y),d=D-p*(j-y)
   for(let k=0;k<a.length;k+=3){
    const b=a[k]*s+a[k+1]*c,range=d-q*b
    if(range<10)continue
    const scale=focal/range,X=round(cx+(right+a[k]*c-a[k+1]*s)*scale),V=round(cy+(row+p*b)*scale)
    if(X<0||X>=w||V<0||V>=h)continue
    const size=min(64,1+floor(scale*(obj.tuft?1.16:step*1.28))),color=a[k+2]
    const idx=V*w+X
    if(size===1){if(-range>=depth[idx]){pixels[idx]=color;depth[idx]=-range};continue}
    const bottom=min(h,V+size),rightEdge=min(w,X+size)
    for(let yy=V;yy<bottom;yy++)for(let xx=X,idx=yy*w+X;xx<rightEdge;xx++,idx++){
     if(-range>=depth[idx]){pixels[idx]=color;depth[idx]=-range}
    }
   }
  }
 }
}

// Saint-Rémy: solid, step-sided columns. One terrain cell is three world
// units wide; the height, not a bit of the painting, determines visibility.
const ink=c=>(0xff000000|(c&255)<<16|(c&65280)|c>>>16)>>>0
export function provence(groundOnly=false){
 const side=512,N=side*side,heights=new Uint8Array(N),tops=new Uint32Array(N)
 const objects=[],lamps=[]
 let seed=8213
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const colors=[0x152c4b,0x183753,0x214353,0x23505c,0x305d65,0x3b6971,0x4e7976].map(ink)
 const road=[0x314970,0x3d5684,0x486392,0x566c93,0x677ca1,0x7686a0,0x979681].map(ink)
 const index=(x,z)=>((floor(z/3)+256)&511)*512+((floor(x/3)+256)&511)
 const height=(x,z)=>heights[index(x,z)]
 for(let j=0;j<side;j++){
  const z=(j-256)*3,center=route(z),wide=width(z)
  for(let i=0;i<side;i++){
   const x=(i-256)*3,k=j*side+i
   const dist=abs(x-center)-wide+3*sin(x*.095+z*.15)+rand()*4
   const slope=clamp(dist/71,0,1)
   const brush=sin(x*.072+z*.141)+sin(x*.058-z*.098)+.66*cos(z*.38+x*.075)
   const hill=6+3*sin(x*.017+z*.013)+2.1*cos(x*.029-z*.022)+sin(z*.069+x*.043)
   const stone=floor((x+9*sin(z*.23))/9)*23+floor(z/6)*17
   const n=dist<=0?sin(stone)*1.1+cos(z*.25)*.8+sin(x*.023+z*.015):brush
   heights[k]=dist<=0?Number(sin(stone)>.48):round(1+hill*slope+rand()*1.7)
   const id=clamp(floor(2.9+n+rand()*1.5),0,6)
   tops[k]=dist<0?(rand()>.983?ink(0xc9ad64):road[id]):colors[id]
  }
 }
 if(groundOnly)return {height,heights,tops,index}
 // Flower clusters and bent seed heads are sparse voxel shells above the
 // soil, so the player can pass behind them at grazing angles.
 const stems=[0x152c40,0x1a4549,0x266061,0x498379,0x739578,0x8fa776]
 for(let j=-12;j<=12;j++)for(let i=-12;i<=12;i++){
  const X=i*52,Z=j*52
  const sprite=model(dot=>{
   for(let n=0;n<165;n++){
    const x=floor(rand()*52)-26,z=floor(rand()*52)-26,wx=X+x,wz=Z+z
    const margin=abs(wx-route(wz))-width(wz)
    if(margin<rand()*10-2||max(abs(wx),abs(wz))<495)continue
    const hill=height(wx,wz),sway=sin(wz*.056+wx*.029)+.45*sin(wz*.11)
    const gold=sin(wx*.025+wz*.037)+cos(wz*.07)>.97
    const tall=round(3+rand()*6+4*gold+3*abs(sway))
    const shade=rand()<.22?1:0
    const tip=round(1.6*sway+rand()*2)
    for(let y=0;y<=tall;y++){
     const f=y/tall,dx=round(tip*f*f)
     dot(x+dx,hill+y,z,stems[min(5,floor(f*4.2)+shade)])
     if(y<4)dot(x+dx-1,hill+y,z,stems[shade])
    }
    if(gold&&rand()<.46){
     dot(x+tip,hill+tall,z,0xbf8f42);dot(x+tip,hill+tall+1,z,0xe6bb52)
     dot(x+tip+1,hill+tall+2,z,0xf8db7b)
    }else if(rand()<.105){
     const petal=rand()<.5?0xa1acff:0xffda66
     for(const s of [-1,1]){dot(x+tip+s,hill+tall,z,petal);dot(x+tip,hill+tall,z+s,petal)}
     dot(x+tip,hill+tall+1,z,0xfff7c0)
    }
   }
  })
  if(sprite.length)objects.push({x:X,z:Z,sprite,r:38,tuft:true})
 }
 const trees=Array.from({length:5},(_,k)=>model(dot=>{
  const H=59+k*14
  for(let y=0;y<H;y++){
   const t=y/H,r=1+(7+k)*sin(PI*t)**.5*(1.23-.7*t)
   const bend=3*sin(t*6+k)+2*sin(t*15+k*.5)
   for(let j=0;j<max(12,r*8);j++){
    const a=2*PI*j/max(12,r*8),b=r*(.94+.11*sin(7*a+7*t)+rand()*.12)
    const light=cos(a)*.5-sin(a)*.45+rand()*.44+.26*cos(8*a+8*t)
    dot(bend+b*sin(a),y,b*cos(a),light>.98?0x43706a:light>.63?0x245458:light>.18?0x183a48:light>-.34?0x11273b:0x091830)
   }
  }
 }))
 for(const [x,z] of cypresses){
  for(let j=0;j<3;j++)objects.push({x:x+j*17,z:z+j*10,sprite:trees[(j*3+1)%5],r:18})
 }
 const houses=Array.from({length:5},(_,n)=>model(dot=>{
  const H=23+n*2
  for(let y=0;y<=H;y++)for(let i=-18;i<=18;i++)for(const side of [-1,1]){
   const window=y>H-12&&y<H-4&&abs(i)%11<5
   dot(i,y,side*15,window?0xffcf69:side>0?0x59627c:0x353b57)
   dot(side*18,y,i*.84,window?0xffb54f:0x374164)
  }
  for(let i=-21;i<=21;i++)for(let j=-18;j<=18;j++){
   const y=H+14-abs(j)*.78
   dot(i,y,j,j%4===0?0x27334a:j<0?0x573c4a:0x765048)
   if(abs(i)===18)for(let k=H;k<y;k++)dot(i,k,j,0x5b6583)
  }
 }))
 for(let i=0;i<44;i++){
  const a=i*2.4,d=590/max(abs(sin(a)),abs(cos(a)))+rand()*91,x=round(d*sin(a)),z=round(d*cos(a))
  objects.push({x,z,sprite:houses[i%5],r:28})
  lamps.push([x,17+i%5*2,z+16,0xffab4a,15])
 }
 return {objects,lamps,height,heights,tops,index}
}

// Front-to-back DDA through a grid of solid columns. A side hit uses the
// vertical face colour. Fog blends into the actual skyline, never flat grey.
export function hills(cam,world,pixels,depth){
 const {x,y,z,cx,cy,c,s,p,q,focal,w,h}=cam
 const {heights,tops,index}=world
 for(let j=0;j<h;j++){
  const r=(j-cy)/focal,down=p+r*q,along=r*p-q
  if(down<=0&&y>=15)continue
  const enter=down>0?max(1,(y-15)/down):1
  if(enter>960)continue
  const exit=down>0?min(960,y/down+1):min(320,(15-y)/-down)
  if(exit<enter)continue
  for(let i=0,k=j*w;i<w;i++,k++){
   const sx=(i-cx)/focal,dx=c*sx+s*along,dz=c*along-s*sx
   let t=enter,X=x+t*dx,Z=z+t*dz
   const strideX=3/max(1e-8,abs(dx)),strideZ=3/max(1e-8,abs(dz))
   let tx=t+abs(floor(X/3)+(dx>0?1:0)-X/3)*strideX
   let tz=t+abs(floor(Z/3)+(dz>0?1:0)-Z/3)*strideZ
   let cellX=floor(X/3)+256,cellZ=floor(Z/3)+256,shade=0
   while(t<=exit){
    const cell=(cellZ&511)*512+(cellX&511),height=heights[cell]
    const top=down>0?(y-height)/down:Infinity
    if(y-t*down<=height||top<=min(tx,tz)){
     const front=top>t?0:shade
     pixels[k]=front?mix(tops[cell],0xff301508,front):tops[cell]
     depth[k]=-max(t,down>0?top:0);break
    }
    if(tx<tz){t=tx;tx+=strideX;cellX+=dx>0?1:-1;shade=.48}
    else{t=tz;tz+=strideZ;cellZ+=dz>0?1:-1;shade=.29}
   }
  }
 }
 scenery(cam,world,pixels,depth)
}

