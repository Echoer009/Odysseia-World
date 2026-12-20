// The same sky feeds both halves. Refract the reflected image, including
// the characters, before drawing the upright sprites on the waterline.
const {sin,cos,min,max,round,floor,abs,sqrt}=Math
export const shallows=(x,z)=>3.6+.75*sin(x*.036+z*.012)+.51*cos(z*.051)
export function mirrorLake(w,h,width,texture){
 let horizon=round(h*.5),camera
 function tint(a,b,t){
  const q=round(min(1,max(0,t))*256)
  return 0xff000000|((((a&0xff00ff)*(256-q)+(b&0xff00ff)*q)>>>8)&0xff00ff)|((((a&65280)*(256-q)+(b&65280)*q)>>>8)&65280)
 }
 const phaseX=Float32Array.from({length:w},(_,i)=>sin(i*.039)),phaseY=Float32Array.from({length:w},(_,i)=>cos(i*.039))
 const base=texture?new Uint32Array(width*h):null,mirror=new Uint32Array(w*h)
 const rings=[],feet=new Map(),dx=new Float32Array(w*h),dy=new Float32Array(w*h)
 if(texture)for(let y=0;y<horizon;y++)for(let x=0;x<width;x++){
  const c=texture[Math.floor(y*360/horizon)*1280+Math.floor(x*1280/width)]
  base[y*width+x]=c
  const v=1-y/horizon
  base[(h-1-y)*width+x]=0xff000000|((c&255)*(.81-.19*v))|((c>>8&255)*(.84-.15*v))<<8|((c>>16&255)*(.9-.09*v)+8)<<16
 }
 function ripple(x,y,time,strength,drop=false){
  if(drop&&camera){
   // A deterministic subset, not the last rows visited by the rain grid.
   // Reject off-camera impacts before competing for the finite ripple pool.
   const [u,v,,k]=camera.project(x,0,y)
   if(!k||u<0||u>=w||v<horizon||v>=h)return
   if((Math.imul(round(x*16),31)^round(y*16))&15)return
  }
  if(rings.length>=80){
   const i=rings.findIndex(r=>r.drop)
   if(drop&&i<0)return
   rings.splice(max(0,i),1)
  }
  rings.push({x,y,time,strength,drop})
 }
 function draw(pixels,time,offset,players,project,view){
  camera=view
  if(camera){
   horizon=min(h,max(0,Math.ceil(camera.horizon)))
   const start=horizon*w
   mirror.set(pixels.subarray(start),start)
  }else{
  for(let y=0;y<horizon;y++)pixels.set(base.subarray(y*width+offset,y*width+offset+w),y*w)
  for(let y=horizon;y<h;y++)mirror.set(base.subarray(y*width+offset,y*width+offset+w),y*w)
  }
  for(const id of feet.keys())if(!players.some(p=>p.id===id))feet.delete(id)
  for(const p of players){
   if(p.cuddle!=null||p.lift>0){feet.delete(p.id);continue}
   const [x,y]=project(p.u,0,p.v),last=feet.get(p.id)
   if(!last||p.landed||Math.hypot(p.u-last.u,p.v-last.v)>11){
    ripple(camera?p.u:x+offset,camera?p.v:y,time,p.landed?1.65:.78)
    feet.set(p.id,{u:p.u,v:p.v,time})
   }else if(camera&&time-last.time>1.8){
    ripple(p.u,p.v,time,.36);last.time=time
   }
  }
 }
 function reflect(x,y,data,size,ax,ay,altitude,factor=1,d=0){
  const elevation=camera?min(1,camera.y/max(1,-d)):0
  const strength=camera?max(0,1-elevation**3):1
  if(!strength)return
  const ratio=camera?factor*(1-.53*elevation):.91
  for(let step=0;step<ay*ratio;step++){
   const j=ay-1-floor(step/ratio)
   const row=y+step+altitude
   if(row>=h||row<horizon)continue
   const alpha=.63*strength*(1-.48*(ay-j)/ay),inv=1-alpha
   for(let i=max(0,round(ax*factor)-x);i<min(size*factor,w-x+round(ax*factor));i++){
    const c=data[j*size+floor(i/factor)];if(!c||c===0xff62dfff)continue
    const k=row*w+x+i-round(ax*factor),b=mirror[k]
    mirror[k]=0xff000000|((c&255)*alpha+(b&255)*inv)|((c>>8&255)*alpha+(b>>8&255)*inv)<<8|((c>>16&255)*alpha+(b>>16&255)*inv+9)<<16
   }
  }
 }
 function surface(pixels,time,offset,air={}){
  const {dark=1,rain=0}=air
  dx.fill(0);dy.fill(0)
  for(let i=rings.length-1;i>=0;i--){
   const r=rings[i],age=time-r.time
   const life=r.drop?.48:2.6
   if(age>life){rings.splice(i,1);continue}
   const [cx,cy,,scale]=camera?camera.project(r.x,0,r.y):[r.x-offset,r.y,0,1]
   if(!scale||scale>5)continue
   const aspect=camera?min(1,max(.09,camera.y*scale/camera.focal)):.38
   const radius=(5+age*29)*r.strength*scale,outer=radius+10
   const power=(r.drop?6:2.4)*r.strength*(1-age/life)**2
   for(let y=max(horizon,round(cy-outer*aspect));y<min(h,cy+outer*aspect);y++)for(let x=max(0,round(cx-outer));x<min(w,cx+outer);x++){
    const a=x-cx,b=(y-cy)/aspect,d=sqrt(a*a+b*b),dist=radius-d
    if(dist< -8||dist>22)continue
    const wave=power*cos(dist*.65)*max(0,1-abs(dist-4)/15)/(1+d),k=y*w+x
    dx[k]+=a*wave;dy[k]+=b*wave
   }
  }
  for(let y=horizon;y<h;y++){
   const z=(y-horizon)/(h-horizon),drift=sin(y*1.72+time*.9)+sin(y*.51-time*.63)
   // Refraction vanishes at grazing incidence. Do not smear the first
   // reflected scanline across the shore when the horizon enters the frame.
   const waterWeight=camera?min(1,max(0,(y-camera.horizon)/6)):1
   const chop=sin(y*.9+time*.97)*(.39+.39*rain)
   const v=camera?(y-camera.cy)/camera.focal:0,down=camera?camera.p+v*camera.q:0
   // Shallow, clear water: a smooth aquamarine transmission term only.
   // At grazing angles the uninterrupted sky reflection dominates.
   const trans=camera?min(.66,max(0,down*1.27-.095))*(1-.55*dark):0
   const bottom=tint(tint(0xfff2dfad,0xff864272,(air.dusk??0)*(1-(air.cloud??0))),0xff512b13,dark*.95)
   const phase=offset*.039+y*.73+time*.8,S=sin(phase),C=cos(phase)
   const gain=(.64+.7*z)*(camera?1-.54*camera.p:1)
   for(let x=0,k=y*w;x<w;x++,k++){
    const slant=phaseX[x]*C+phaseY[x]*S
    const a=round(waterWeight*(dx[k]+(drift+slant*.55)*gain))
    const b=round(waterWeight*(1.8*dy[k]+chop+.27*slant))
    let c=mirror[min(h-1,max(horizon,y+b))*w+min(w-1,max(0,x+a))]
    if(trans>0)c=tint(c,bottom,trans)
    const glint=max(0,dy[k]*.52+dx[k]*.12-.05)
    pixels[k]=glint?0xff000000|min(255,(c&255)+glint*73)|min(255,(c>>8&255)+glint*128)<<8|min(255,(c>>16&255)+glint*168)<<16:c
   }
  }
  // Short, sparse glints on wave crests. Their positions stay registered
  // with the water when the camera rotates or the player moves.
  if(camera&&air.sunlight>.1){
   const {sun,sunlight}=air
   for(let i=0;i<650;i++){
    const pulse=sin(i*43.7+time*(1.68+.48*sin(i*7)))
    if(pulse<.84)continue
    const X=460*sin(i*25.67),Z=420*cos(i*11.22)
    const [x,y,,k]=camera.project(X,0,Z)
    if(!k||x<3||x>=w-3||y<horizon+3||y>=h)continue
    const align=((X-camera.x)*sun.x-(Z-camera.z)*sun.z)/max(1,Math.hypot(X-camera.x,Z-camera.z))
    const power=sunlight*(pulse-.84)*5.8*min(1,k)*(.6+.4*max(0,align))
    const pos=y*w+x
    pixels[pos]=tint(pixels[pos],0xffeeffff,power)
    if(power>.38){
     pixels[pos-1]=tint(pixels[pos-1],0xffeeffff,power*.74)
     pixels[pos+1]=tint(pixels[pos+1],0xffeeffff,power*.74)
    }
   }
  }
 }
 function immerse(pixels,k,c,depth,time){
  const wave=dy[k]*.42+.22*sin((k%w)*.87+time*3)
  const below=depth+wave
  if(below<-.47)return c
  if(below<.48)return tint(pixels[k],0xfffffbe0,.82)
  const x=k%w,shift=round(wave+dx[k])
  const water=pixels[k-x+max(0,min(w-1,x+shift))]
  return tint(tint(c,0xffd6b14a,.27),water,min(.83,.29+.096*below))
 }
 return {draw,reflect,surface,ripple,immerse,shallows}
}
