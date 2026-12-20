import {characterTile,ballTile} from './scene.js'
import {behavior} from './behavior.js'
import {npc} from './movement.js'

// Vincent van Gogh, The Starry Night (1889), public domain. Reframed from
// Wikimedia Commons' Google Art Project scan with a painted walkable foreground.
const {sin,cos,round,min,max,hypot,exp}=Math
const clamp=(n,a,b)=>max(a,min(b,n))
const stars=[[.103,.039],[.232,.028],[.366,.032],[.435,.059],[.643,.08],[.231,.17],[.732,.186],[.333,.34],[.368,.54],[.918,.176],[.133,.451],[.034,.423]]
// Two overlapping passes advect the brushwork forward. Each pass resets
// only at zero opacity, so the wind never reverses or tears the canvas.
export function landscape(w,h,texture,viewport){
 const sw=960,sh=540,sky=round(h*.61)
 const base=new Int32Array(w*h),dx=new Float32Array(w*sky),dy=new Float32Array(w*sky)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,u=x/w,v=y/h
  base[i]=Math.floor(v*sh)*sw+Math.floor(u*sw)
  if(y>=sky||u<.244||v>.58)continue
  const mask=clamp((u-.244)*18,0,1)*clamp((.58-v)*19,0,1)*clamp(v*10,0,1)*clamp((1-u)*12,0,1)
  const X=u*sw,Y=v*sh
  const stream=mask*exp(-((Y-174-55*sin(X*.012))**2)/4800)
  dx[i]=-32*stream;dy[i]=-19*cos(X*.012)*stream
  for(const [cx,cy,r,rate] of [[493,195,101,1.17],[674,257,64,-1.38],[394,123,85,-.25],[882,93,78,.27]]){
   const a=X-cx,b=Y-cy,f=mask*rate*exp(-(a*a+b*b)/(r*r))
   dx[i]-=b*f;dy[i]+=a*f
  }
 }
 return (pixels,time,offset)=>{
  const phase=(time/5)%1,f=phase-.5,g=f+(phase<.5?.5:-.5),alpha=round(128-128*cos(phase*2*Math.PI))
  for(let y=0;y<h;y++)for(let x=0,k=y*viewport;x<viewport;x++,k++){
   const j=y*w+x+offset,b=base[j]
   if(y>=sky||(!dx[j]&&!dy[j])){pixels[k]=texture[b];continue}
   const c=texture[b+round(dx[j]*f)+sw*round(dy[j]*f)]
   const d=texture[b+round(dx[j]*g)+sw*round(dy[j]*g)]
   const rb=(((c&0xff00ff)*alpha+(d&0xff00ff)*(256-alpha))>>>8)&0xff00ff
   pixels[k]=0xff000000|rb|((((c&0xff00)*alpha+(d&0xff00)*(256-alpha))>>>8)&0xff00)
  }
 }
}
export function starryScene(canvas,map='starry',sharedMind,groundLayer){
 const lake=map==='lake'
 let water
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d',{alpha:false})
 const frame=ctx.createImageData(w,h),pixels=new Uint32Array(frame.data.buffer)
 const width=max(w,round(h*1.32)),tile=characterTile(),mind=sharedMind??behavior('classic',false,false,true)
 const sky=new Image(),zScale=clamp(h/336,.84,1.28)
 let paint,offset=round((width-w)/2),current,now=0,disposed=false
 sky.onload=async()=>{
  if(disposed)return
  const scratch=document.createElement('canvas');scratch.width=960;scratch.height=540
  const source=scratch.getContext('2d',{willReadFrequently:true})
  if(lake){
   scratch.width=1280;scratch.height=360
   source.drawImage(sky,0,0)
   const {mirrorLake}=await import('./lake.js')
   if(disposed)return
   water=mirrorLake(w,h,width,new Uint32Array(source.getImageData(0,0,1280,360).data.buffer))
   paint=water.draw;return
  }
  source.drawImage(sky,0,0)
  paint=landscape(width,h,new Uint32Array(source.getImageData(0,0,960,540).data.buffer),w)
 }
 sky.src=lake?'./galaxy.png':'./saint-remy.png'
 const foot=lake?.64:.789,step=lake?.00135:.00084
 const project=(u,y,v)=>[round(width*(.535+u/820))-offset,round(h*(foot+step*v)-(y+(groundLayer?.height(u,v)??0))*zScale),v]
 function pick(x,y){
  const u=((x+offset)/width-.535)*820
  let v=(y/h-foot)/step
  if(groundLayer)for(let n=0;n<3;n++)v=((y+groundLayer.height(u,v)*zScale)/h-foot)/step
  return [u,v]
 }
 const scale=v=>clamp(zScale*(.91+.0012*v),.76,1.3)
 function light(x,y,r,power,blue=false){
  for(let j=max(0,round(y-r));j<=min(h-1,round(y+r));j++)for(let i=max(0,round(x-r));i<=min(w-1,round(x+r));i++){
   const f=1-((i-x)**2+(j-y)**2)/(r*r)
   if(f<=0)continue
   const k=j*w+i,v=pixels[k],a=f*f*power
   pixels[k]=0xff000000|min(255,(v&255)+a*(blue?112:255))|min(255,(v>>8&255)+a*(blue?201:195))<<8|min(255,(v>>16&255)+a*(blue?255:76))<<16
  }
 }
 const wishes=[]
 function hit(x,y){
  if(!current)return null
  const [u,v]=project(npc.x,0,npc.z),i=round(x-u)+52,j=round(y-v)+87
  if(i>=0&&i<104&&j>=0&&j<87-26*scale(npc.z)&&tile.output[j*104+i])return 'pat'
  if(lake&&y>=h*.5)water.ripple(x+offset,y,now,.65)
  if(y<h*(lake?.5:.72)){
   let best=Infinity,star
   if(!lake)for(const s of stars){const d=hypot(s[0]*width-x-offset,s[1]*h-y);if(d<best){star=s;best=d}}
   if(wishes.length>=6)wishes.shift()
   wishes.push({x:best<h*.09?star[0]*width:x+offset,y:best<h*.09?star[1]*h:y,start:now})
   return 'star'
  }
  return null
 }
 function sprite(u,v,data,size,ax,ay,zoom,lift=0){
  const [x,y]=project(u,0,v),r=round(15*zoom)
  for(let j=-5;j<=5;j++)for(let i=-r;i<=r;i++){
   if(x+i<0||x+i>=w||y+j<0||y+j>=h)continue
   const k=(y+j)*w+x+i,c=pixels[k],f=1-.57*max(0,1-i*i/(r*r)-j*j/25)
   pixels[k]=0xff000000|((c&255)*f)|((c>>8&255)*f)<<8|((c>>16&255)*f)<<16
  }
  ay+=lift
  for(let j=max(0,ay-y);j<min(size,h-y+ay);j++)for(let i=max(0,ax-x);i<min(size,w-x+ax);i++){
   const c=data[j*size+i];if(!c)continue
   const k=(y+j-ay)*w+x+i-ax
   if(groundLayer&&groundLayer.depth[(y+j-ay)*width+x+i-ax+offset]>v+5&&ay-j<4)continue
   // Cool skylight in the shadows, gold rim on the moon-facing edge.
   const rim=i>ax&&!data[j*size+i+1]?1:0
   pixels[k]=0xff000000|min(255,(c&255)*.91+rim*43)|min(255,(c>>8&255)*.93+rim*32)<<8|min(255,(c>>16&255)*.97+19)<<16
  }
 }
 function draw(camera,time,players,lights,burst,clock=time){
  if(!paint)return false
  now=time
  const me=players.find(p=>p.local)
  offset=round(clamp(width*(.535+(me?.anchorU??me?.u??0)/820)-w/2,0,width-w))
  paint(pixels,time,offset,players,project)
  groundLayer?.(pixels,width,h,offset)
  if(!lake){
  for(const [i,[x,y]] of stars.entries()){
   const pulse=.5+.5*sin(time*(1.16+.08*i)+i*4.8)
   const cx=x*width-offset,cy=y*h,r=h*(i===9?.094:.046)
   light(cx,cy,r*(1.05+.74*pulse),.09+.32*pulse)
   for(let j=0;j<9;j++){
    const a=i+j*2.4+time*(i%2?.55:-.48),radius=r*(.63+.034*j)
    light(cx+radius*cos(a),cy+radius*sin(a),1.75,.32*(.5+.5*sin(time*2+j)))
   }
  }
  }else{
   for(let i=0;i<76;i++){
    const x=(i*.618%1)*width-offset,y=(i*.37321%1)*h*.38
    const pulse=max(0,sin(time*(.84+i%4*.27)+i))**6
    if(pulse>.05){light(x,y,1.42,.89*pulse,true);light(x,y,4.5,.14*pulse,true)}
   }
  }
  for(let i=wishes.length-1;i>=0;i--){
   const {x,y,start}=wishes[i],t=(time-start)/2.3
   if(t>1){wishes.splice(i,1);continue}
   light(x-offset,y,h*.13,.7*(1-t)**3)
   for(let j=0;j<30;j++){
    const q=t-j*.006;if(q<0)break
    const px=x-offset+(x>width*.5?-1:1)*q*width*.27,py=y+h*(q*.12+.23*q*q)
    light(px,py,j<2?3:1.45,(1-j/30)*(1-t),j>8)
   }
  }
  current=mind.update(time,players,burst,clock)
  tile.render(0,.705,scale(npc.z),current)
  const actors=[...players.filter(p=>!p.carried),{npc:true,u:npc.x,v:npc.z}].sort((a,b)=>(a.v+(a.lift??0)*2)-(b.v+(b.lift??0)*2))
  for(const p of actors){
   if(p.npc)continue
   p.nightTile=ballTile(p,0,.705,scale(p.v))
  }
  if(water){
   for(const p of actors){
    const [x,y]=project(p.u,0,p.v)
    if(p.npc)water.reflect(x,y,tile.output,104,52,87,0)
    else water.reflect(x,y,p.nightTile,40,20,34,p.lift??0)
   }
   water.surface(pixels,time,offset)
  }
  for(const p of actors){
   const z=scale(p.v)
   if(p.npc)sprite(p.u,p.v,tile.output,104,52,87,z)
   else{
    sprite(p.u,p.v,p.nightTile,40,20,34,z,p.lift??0)
    if(p.local&&p.cuddle==null){const [x,y]=project(p.u,0,p.v);light(x,y-19*z-(p.hop??0)-(p.lift??0)-6,2.5,.98)}
   }
  }
  for(let i=0;!lake&&i<54;i++){
   const x=(i*.618034%1)*width-offset+sin(i+time*.56)*11,y=h*(.66+.33*(i*.3817%1))+7*cos(i*8+time*.75)
   const a=max(0,sin(time*1.48+i*19))**3
   if(a>.01){light(x,y,6,.24*a);light(x,y,1.65,1.5*a)}
  }
  ctx.putImageData(frame,0,0);return true
 }
 return {draw,project,pick,hit,playerScale:scale,get ready(){return !!paint},yaw:0,visible:()=>true,sync:mind.sync,react:mind.react,dispose(){disposed=true;sky.onload=null}}
}
