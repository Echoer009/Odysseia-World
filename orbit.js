import {trees as farmTrees,hub} from './sunfield.js'
import {npc} from './movement.js'
import {winterHouses} from './town.js'
import {forest} from './expansion.js'
import {isDistrict,surface,townHouses,border} from './geography.js'
import {scene,home} from './scene.js'
import {climate,seasonAt} from './weather.js'
import {behavior} from './behavior.js'
import {walkHeight} from './meadow.js'
import {mirrorLake} from './lake.js'
import {clamp,mix,provence,hills} from './perspective.js'
import {isDay,nightFor,rooms} from './maps.js'
import {panorama,skyFiles,moonlight,daylightShore,gulls} from './panorama.js'

// Pointer events set a destination, never a rendered pose. Time-based
// damping gives the same response on 60/120 Hz screens and clamps a long
// input gap without queuing individual moves or overshooting on release.
export function advanceCamera(camera,target,dt){
 const elapsed=clamp(dt,0,.04),response=-Math.expm1(-elapsed/.046)
 function follow(value,goal,speed){
  const delta=goal-value
  if(Math.abs(delta)<.00045)return goal
  return value+clamp(delta*response,-speed*elapsed,speed*elapsed)
 }
 const low=clamp((.62-camera.pitch)/.5,0,1)
 camera.pitch=follow(camera.pitch,target.pitch,4.2-1.6*low)
 camera.yaw=follow(camera.yaw,target.yaw,12-4*low)
 camera.zoom=follow(camera.zoom,target.zoom,4)
}

// The night plate includes a painted moon. Do not expose it through the
// daytime clouds while any part of the solar disc is above the horizon.
export function nightSkyWeight({sun,dark}){
 if(!sun)return dark
 const t=clamp((-sun.y-.065)/.14,0,1)
 return dark*t*t*(3-2*t)
}

// Fit the actual stepped silhouette instead of enclosing empty corners.
const corners=Object.entries(rooms).filter(([key])=>key!=='garden').flatMap(([name,[l,t,r,b]])=>{
 const height=name==='balcony'||name==='entry'?38:100
 return [[l,t,height],[r,t,height],[l,b,26],[r,b,26]]
})
// Each room owns one scene for its entire lifetime. Only numeric camera
// parameters cross the worker boundary, never a second copy of the world.
const cabin=[[-138,-93,126,94]]
const mill=[[hub.x,hub.z-45,82,82]]
const farmGrove=[]
for(const [x,z] of farmTrees)for(const dx of [-1024,0,1024])for(const dz of [-1024,0,1024])farmGrove.push([x+dx,z+dz])
// Pull the lens in front of a crown instead of deleting the foreground.
// Blend the clearance across a fringe so grazing the silhouette cannot snap zoom.
export function cameraClearance(map,u,v,yaw,pitch){
 if(pitch>=.65)return undefined
 const houses=map==='12'?townHouses:map==='25'?winterHouses:map==='grove'?cabin:map==='04'?mill:[]
 const c=Math.cos(yaw),s=Math.sin(yaw),trees=map==='grove'?forest:map==='04'?farmGrove:border[map]
 // Interpolate inverse distance. A missed corner tends to parallel projection
 // rather than switching from a short arm to an infinite one in one frame.
 const nearResident=clamp((190-Math.hypot(u-npc.x,v-npc.z))/80,0,1)
 let strength=0
 function limit(x,z,r,front=r,building=false){
  const along=(x-u)*s+(z-v)*c
  if(along<=0||along>640)return
  const across=Math.abs((x-u)*c-(z-v)*s)
  const fade=clamp(1-(across-r)/(70+.38*along),0,1)
  const near=clamp(along/63,0,1),far=clamp((640-along)/200,0,1)
  const gap=along-front-16
  // A fixed 132-unit minimum put the eye inside the nearest pine. Shorten
  // for a direct hit, retaining a longer arm when only skimming the crown.
  const core=clamp(1-(across-r*.65)/(r*.55+18),0,1)
  const lower=132-(1-nearResident)*(building?55:60)*core*core*(3-2*core)
  strength=Math.max(strength,fade*fade*(3-2*fade)*near*far/Math.max(lower,gap))
 }
 for(const [x,z,w,d] of houses)limit(x,z,(Math.abs(c)*w+Math.abs(s)*d)/2+10,(Math.abs(s)*w+Math.abs(c)*d)/2+10,true)
 const radius=map==='grove'||map==='05'||map==='04'?21:map==='08'?31:42
 for(const [x,z] of trees??[])limit(x,z,radius)
 const t=clamp((.65-pitch)/.17,0,1)
 return strength?1/(strength*t*t*(3-2*t)):undefined
}
// Close to a facade the shortest useful arm can still reach *inside* the
// house. Lift over the eave, with a soft margin at the two ends of the wall.
export function eavePitch(map,u,v,yaw,pitch){
 const lots=map==='12'?townHouses:map==='25'?winterHouses:map==='grove'?cabin:map==='04'?mill:null
 if(!lots)return pitch
 const s=Math.sin(yaw),c=Math.cos(yaw)
 let result=pitch
 for(const [x,z,w,d] of lots){
  const dx=x-u,dz=z-v,rx=Math.max(0,Math.abs(dx)-w/2),rz=Math.max(0,Math.abs(dz)-d/2)
  const gap=Math.hypot(rx,rz)
  if(gap>=115)continue
  const along=dx*s+dz*c,side=Math.abs(dx*c-dz*s)-.5*(w*Math.abs(c)+d*Math.abs(s))
  const facing=clamp((along-3)/35,0,1)*clamp(1-side/32,0,1)
  const t=clamp((115-gap)/53,0,1)*facing
  const lift=Math.atan2(169,Math.max(2,gap-18))
  result=Math.max(result,pitch+(lift-pitch)*t*t*(3-2*t))
 }
 return result
}
export function cameraRig(canvas,map,style='classic',faces=false,moves=false,options={}){
 const w=canvas.width,h=canvas.height,lake=map==='lake',art=map==='starry',night=lake||art
 const indoor=map==='home',continuous=map==='world'
 const mind=behavior(style,faces,moves,night||indoor||isDistrict(map)||map==='01')
 const water=lake?mirrorLake(w,h,w,null):null
 const world=art?provence(typeof Worker==='function'&&!!canvas.ownerDocument):null
 const district=isDistrict(map),summer=isDay(map)||district||continuous,skyMap=district||continuous?'01':map,relief=map==='01'&&options.relief===true
 const images=[],face={land:world},skies=[],blendSky=new Uint32Array(w*h)
 let disposed=false,previous,failed=false
 const initial=art||!!(options.dark??nightFor(map))
 const air=climate(options.period??(initial?'night':'day'),options.weather??'clear',continuous)
 function load(file,ready){
  const image=new Image();images.push(image)
  image.onload=()=>{
   if(disposed)return
   const a=document.createElement('canvas');a.width=image.width;a.height=image.height
   const source=a.getContext('2d');source.drawImage(image,0,0)
   ready(new Uint32Array(source.getImageData(0,0,a.width,a.height).data.buffer),a.width,a.height)
  }
  image.onerror=()=>{failed=true;console.warn('Sky texture unavailable:',file)}
  image.src='./'+file
 }
 const season=continuous?options.season??seasonAt(options.worldTime?.()??Date.now()):undefined
 const environment={season,relief,sky,night,water,world,mix,hills,provence,gulls,dark:Number(initial)}
 if(!art)face.air=environment
 if(lake)load('galaxy.png',data=>{face.pixels=data})
 if(!indoor&&!summer)load(skyFiles[map]+(night?'.webp':'.png'),(data,x,y)=>{
  skies[1]=panorama(skyMap,w,h,data,x,y,face)
 })
 if(!art&&!indoor)load('clouds.png',(data,x,y)=>{
  skies[0]=panorama(skyMap,w,h,summer?data:daylightShore(data,x,y,!lake),x,y,{sunlit:true,air:environment})
  if(summer)skies[1]=panorama(skyMap,w,h,moonlight(data,x,y),x,y,{moon:true,air:environment})
 })
 function sky(cam,time){
  const f=nightSkyWeight(environment)
  let sky
  if(!skies[0]||f===1)sky=(skies[1]??skies[0])?.(cam,time)
  else if(!skies[1]||f===0)sky=skies[0](cam,time)
  else{
   const day=skies[0](cam,time),night=skies[1](cam,time)
   for(let i=0;i<blendSky.length;i++)blendSky[i]=mix(day[i],night[i],f)
   sky=blendSky
  }
  if(!sky||!['05','08','19'].includes(map))return sky
  const sea=map==='08',horizon=cam.horizon
  if(sky!==blendSky)blendSky.set(sky)
  const storm=environment.cloud??0
  const warmth=environment.dawn+environment.dusk
  const base=mix(mix(mix(sea?0xffdbbe88:0xfff8e6c9,0xff9da5f0,warmth*.78),0xffbba58e,storm),0xff483025,environment.dark)
  const high=mix(base,0xfffff9ec,.46*(1-storm*.6)*(1-environment.dark))
  for(let j=Math.max(0,Math.floor(horizon-h*.16));j<h;j++){
   const q=clamp((j-horizon+h*.12)/(h*.12),0,1)
   for(let i=0;i<w;i++){
    const bearing=cam.yaw+Math.atan((i-w/2)/cam.focal)
    const a=Math.sin(bearing*24+j*.14)+.48*Math.cos(bearing*51-j*.22)+.27*Math.sin(bearing*128)
    const k=j*w+i,edge=clamp(q+.04*a,0,1)
    const col=mix(base,high,clamp(.45+.34*a,0,1))
    blendSky[k]=mix(sky[k],col,edge*edge*(3-2*edge))
   }
  }
  return blendSky
 }
 const view=scene(canvas,map,style,faces,moves,mind,environment)
 function draw(camera,time,players,...args){
  const me=players.find(p=>p.local)
  const follow=continuous||night||camera.pitch<home.pitch
  const u=follow?(me?.anchorU??me?.u??0):0,v=follow?(me?.anchorV??me?.v??0):0
  const pose={...camera,orbit:true,u,v}
  if(indoor){
   // A parallel cutaway with a centred overview. Zooming in follows the
   // local player, without moving the world or changing the pick transform.
   const c=Math.cos(camera.yaw),s=Math.sin(camera.yaw),p=Math.sin(camera.pitch),q=Math.cos(camera.pitch)
   let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
   for(const [x,z,height] of corners){
    const u=c*x-s*z,v=p*(x*s+z*c)
    left=Math.min(left,u);right=Math.max(right,u)
    top=Math.min(top,v-q*height);bottom=Math.max(bottom,v)
   }
   const fit=Math.min(w/(right-left+72),h/(bottom-top+46))
   const scale=clamp(fit+(camera.zoom-1.25)*1.7,.38,1.95)
   const X=me?.anchorU??me?.u??0,Z=me?.anchorV??me?.v??0
   const blend=clamp((scale-fit)*1.6,0,1)
   const cx=(left+right)/2,cy=(top+bottom)/2
   const pan=(pos,center,edge)=>clamp(center+(pos-center)*blend,pos-edge,pos+edge)
   Object.assign(pose,{orbit:false,zoom:scale,u:0,v:0,
    panX:Math.round(pan(scale*(c*X-s*Z),scale*cx,w*.37)),
    panY:Math.round(42*scale+pan(scale*(p*(s*X+c*Z)-12),scale*cy,h*.36))})
  }
  if(indoor&&camera.focus){
   const {x,z,mobile,closed}=camera.focus
   const s=Math.sin(camera.yaw),c=Math.cos(camera.yaw)
   const scale=closed?Math.min(pose.zoom,w/260,h/265):pose.zoom
   const vertical=Math.sin(camera.pitch)*(x*s+z*c)-Math.cos(camera.pitch)*(closed?39:26)
   Object.assign(pose,{zoom:scale,panX:Math.round(scale*(x*c-z*s)-(mobile?0:w*.09)),
    panY:Math.round(scale*(42+vertical)+(mobile?h*.14:0))})
  }
  if(district||map==='25'||map==='grove'||map==='04'){
   const X=me?.anchorU??me?.u??0,Z=me?.anchorV??me?.v??0
   const raised=eavePitch(map,X,Z,pose.yaw,pose.pitch)
   if(raised>pose.pitch){
    const along=X*Math.sin(pose.yaw)+Z*Math.cos(pose.yaw)
    pose.panY=(pose.panY??0)+Math.round(along*pose.zoom*(Math.sin(raised)-Math.sin(pose.pitch)))
    pose.pitch=raised
   }
   pose.boomLimit=cameraClearance(map,u,v,pose.yaw,pose.pitch)
  }
  if(district){
   const rise=me?.underBridge?0:surface(map,me?.u??0,me?.v??0)
   pose.height=26+rise
   pose.panY=(pose.panY??0)-Math.round(rise*Math.cos(pose.pitch)*pose.zoom)
  }
  if(relief){
   pose.relief=true
   pose.altitude=walkHeight(me?.anchorU??me?.u??0,me?.anchorV??me?.v??0)
  }
  if(night){
   // Keep the painted skyline and both feet in the old opening composition.
   const width=Math.max(w,Math.round(h*1.32)),offset=Math.round(clamp(width*(.535+u/820)-w/2,0,width-w))
   const t=clamp(Math.hypot((camera.pitch-(lake?0:-.211))*1.7,Math.sin(camera.yaw/2)*2.2,Math.log(camera.zoom/1.25)),0,1)
   const follow=t*t*(3-2*t)
   pose.night=true
   pose.zoom*=((1-follow)*clamp(h/336,.84,1.28)/1.25+follow)
   const center=((w/2+offset)/width-.535)*820
   pose.u=(1-follow)*clamp(center,u-w*.38/pose.zoom,u+w*.38/pose.zoom)+follow*u
   pose.v=(1-follow)*clamp(50,v-52,v+148)+follow*v
   pose.height=(1-follow)*h*(lake?.207:.329)/clamp(h/336,.84,1.28)+follow*26
   pose.altitude=world?.height(pose.u,pose.v)??0
  }
  if(continuous){
   // The continuous world always tracks the player, not the nearest roof.
   // Translate the pivot up a slope without changing pitch, focal length or arm.
   pose.season=season
   pose.followPlayer=true
   const rise=options.ground?.(u,v)??0
   const f=u*Math.sin(pose.yaw)+v*Math.cos(pose.yaw),p=Math.sin(pose.pitch),q=Math.cos(pose.pitch)
   pose.panX=Math.round(pose.zoom*(u*Math.cos(pose.yaw)-v*Math.sin(pose.yaw)))
   pose.panY=Math.round(pose.zoom*(42+p*f-(26+rise)*q))
   pose.altitude=rise
  }
  if(!art)Object.assign(environment,air.update(time,args[2]??time,continuous?new Date(options.worldTime?.()??Date.now()):undefined))
  if(!skies[environment.dark>=.5?1:0]&&!failed&&night&&previous==null)return false
  previous=time
  return view.draw(pose,time,players,...args)
 }
 return {draw,project:view.project,pick:view.pick,hit:view.hit,visible:view.visible,playerScale:view.playerScale,
  get ready(){return view.ready},get yaw(){return view.yaw},sync:mind.sync,react:mind.react,
  setNight(value){if(!art)air.set(value?'night':'day',options.weather)},
  get hour(){return environment.hour},get air(){return environment},
  setClimate(period,weather){if(!art)air.set(period,weather)},
  dispose(){disposed=true;for(const image of images)image.onload=image.onerror=null;view.dispose()}}
}
