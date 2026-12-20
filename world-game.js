import {login,wsUrl,wsProtocols} from './world-login.js'
import {createWorldClient} from './world-client.js?v=507d953a576b'
import {loadContinuous,turnPlayer,stepHop,home} from './scene.js'
import {cameraRig,advanceCamera} from './orbit.js'
import {worldStep,worldFree,worldHeight,worldRoute,canReach,ramp} from './world-space.js'
import {springControl,canEmbrace,clamp} from './movement.js'
import {instrument} from './music.js'
import {weatherModes,seasonAt} from './weather.js'
import {createWorldLife,canHug} from './world-life-plan.js'
const $=s=>document.querySelector(s),canvas=$('canvas'),query=new URLSearchParams(location.search)
const {sin,cos,hypot,min,max,round}=Math
const anchors={'13':[105,-1510,.22,.85],gate:[0,-1108,0,.51],trail:[0,-780,3.15,.28],'25':[12,122,0,.705],deck:[150,1100,-1.1,.75],'01':[0,3118,0,.49]}
const spawn=Object.hasOwn(anchors,query.get('map'))?query.get('map'):'25'
const defaults={...home,zoom:1.25},camera={...defaults},goal={...defaults}
let me,view,remote,resident,client,life,dev=false,flying=false,weather='auto',offset=0,last=0,sent=0,failures=0,exiting=false
let route=[],charge=null,voices,lastStatus=0,noticeUntil=Infinity
const people=new Map(),keys=new Set(),pointers=new Map(),music=instrument()
const worldNow=()=>dev?Date.now()+offset:client?.clock?client.serverNow():Date.now()
const localDate=()=>new Date(worldNow()+8*3600000)
const body=()=>resident?.kind==='bath'?{privateBath:true}:resident&&resident.kind!=='sleep'?{x:resident.x,z:resident.z,r:19}:null
let arrival=$('#arrival')
function status(text,seconds=Infinity,failed=false){
 if(arrival){
  $('#arrivalText').textContent=text||'正在进入世界'
  if(failed)arrival.setAttribute('data-error','')
  return
 }
 const n=$('#notice');n.textContent=text;n.hidden=!text;noticeUntil=performance.now()+seconds*1000
}
function reveal(){
 const screen=arrival
 arrival=null
 screen.setAttribute('data-ready','')
 screen.setAttribute('aria-hidden','true')
 setTimeout(()=>screen.remove(),450)
}
function actor(id,name,x,z,local=false){
 const tag=document.createElement('span');tag.textContent=name;tag.hidden=true;$('#tags').append(tag)
 const p={id,name,tag,u:x,v:z,x,z,local,facing:0,spring:springControl()};people.set(id,p);return p
}
function teleport(place){
 const [x,z,yaw,pitch]=place,point=worldFree(x,z,body())
 me.u=point.x;me.v=point.z;me.altitude=me.jumpOrigin=null;me.spring.reset();me.action=null;charge=null;route=[]
 Object.assign(goal,defaults,{yaw,pitch});Object.assign(camera,goal)
}
let renderedSeason
function resize(){
 const season=seasonAt(worldNow())
 const ratio=min(1,Math.sqrt(170000/(innerWidth*innerHeight)),max(296/innerHeight,295/innerWidth))
 const width=max(1,round(innerWidth*ratio)),height=max(1,round(innerHeight*ratio))
 if(view&&renderedSeason===season&&canvas.width===width&&canvas.height===height)return
 renderedSeason=season
 view?.dispose()
 // Retain the last complete frame while a seasonal replacement is baking.
 if(canvas.width!==width)canvas.width=width
 if(canvas.height!==height)canvas.height=height
 view=cameraRig(canvas,'world','classic',false,false,{period:'local',weather,season:renderedSeason,ground:worldHeight,worldTime:worldNow})
}
function syncPeers(peers){
 const keep=new Set()
 for(const {id,name,x,z} of peers){
  if(id===me?.id)continue
  const p=people.get(id)??actor(id,name,x,z)
  if(p.name!==name){p.name=name;p.tag.textContent=name}
  p.x=x;p.z=z;keep.add(id)
 }
 for(const [id,p] of people)if(!p.local&&!keep.has(id)){p.tag.remove();people.delete(id)}
}
// Predict only our own takeoff. The server still owns collisions and catches.
function sampleFlight(p,now){
 const launch=p.launch
 if(!launch)return p.spring.sample(p,now/1000)
 const t=performance.now()/1000
 const pose=p.spring.sample(p,t)
 if(launch.join&&pose!==p){
  const fade=1-ramp((t-launch.join.at)/.16)
  pose.lift+=launch.join.offset*fade
  pose.approach*=1-fade
  pose.u=p.u+(pose.u-p.u)*(1-fade)
  pose.v=p.v+(pose.v-p.v)*(1-fade)
  if(!fade)launch.join=null
 }
 if(!p.spring.busy&&!launch.pending)p.launch=null
 return pose
}
function action(e){
 const p=people.get(e.id);if(!p)return
 if(e.kind==='pat'){view?.react({kind:'pout',seq:e.startAt},performance.now()/1000);return}
 if(e.kind==='charge'&&p.local)return
 if(p.local&&p.launch?.pending){
  if(e.kind==='cancel')return // an older cancelled press, delivered in socket order
  if(e.kind==='jump'||e.kind==='cuddle'){
   p.launch.pending=false
   p.action=e
   if(e.kind==='jump')return
   const at=performance.now()/1000
   const lift=p.spring.sample(p,at).lift??0
   // Give even a delayed catch a visible approach to the hands.
   p.spring.replay(max(p.launch.start,at-.18),e.power,true,resident??remote)
   p.launch.join={at,offset:lift-p.spring.sample(p,at).lift}
   p.jumpOrigin=null
   return
  }
 }
 p.launch=null
 p.action=e.kind==='cancel'?null:e;p.spring.reset()
 if(!p.action||e.kind==='charge')return
 const at=e.startAt/1000
 p.spring.replay(at,clamp(e.power??0,0,1),e.kind==='cuddle',resident??remote)
}
function sendPosition(){
 if(dev||!client?.connected||!me)return
 const x=me.u-client.x,z=me.v-client.z
 if(hypot(x,z)>.001)client.sendMove(x,z)
}
function startPress(pointer){
 if(!me||charge||me.spring.busy||me.launch?.pending)return
 route=[];sendPosition();charge={pointer,at:performance.now()};client?.charge()
}
function release(pointer,cancel=false){
 if(charge?.pointer!==pointer)return
 const elapsed=performance.now()-charge.at;charge=null
 if(cancel||elapsed<180){client?.cancel();return}
 const power=ramp(elapsed/950)
 if(!dev){
  if(!client?.jump(power))return
  const start=performance.now()/1000
  me.launch={start,pending:true}
  me.action={kind:'jump',power}
  me.spring.replay(start,power,false)
  return
 }
 const hug=resident&&canHug(resident)&&canReach(me.u,me.v,resident)&&canEmbrace(me.u,me.v,{...resident,home:false})
 action({id:me.id,kind:hug?'cuddle':'jump',startAt:worldNow(),power,duration:hug?3120:480+340*power})
}
function replayMove(x,z,dx,dz){
 const lift=max(0,(me?.altitude??0)-worldHeight(x,z))
 return worldStep(x,z,dx,dz,hypot(dx,dz),body(),lift)
}
function connect(){
 if(exiting)return
 client=createWorldClient({url:wsUrl(),protocols:wsProtocols(),world:query.get('map'),friend:query.get('friend'),
  onSnapshot(msg){
   for(const p of people.values())p.tag.remove();people.clear()
   me=actor(msg.id,msg.name,msg.x,msg.z,true);syncPeers(msg.peers);status('');failures=0
  },onPeers:syncPeers,onEvent:action,
  onResident(r,clock){if(r)remote={...r,received:clock}},
  onReject(e){
   if(e.kind!=='jump'||!me?.launch?.pending)return
   me.spring.reset();me.action=null;me.launch=null;me.jumpOrigin=null
  },
  replay:replayMove,
  onCorrection({x,z},previous){
   if(!me)return
   // Keep the fraction of a step drawn since the last network send.
   const pos=previous?replayMove(x,z,me.u-previous.x,me.v-previous.z):{x,z}
   me.u=pos.x;me.v=pos.z
  },
  onClose(){
   if(exiting)return
   charge=null;route=[];keys.clear();me=null;remote=resident=null
   if(++failures>5){status('连接中断，请刷新后重新登录',Infinity,true);return}
   status('正在重新连接');setTimeout(connect,min(10000,500*2**failures))
  }
 })
}
function developer(){
 $('#atlas').hidden=false;$('#light').hidden=false;$('#cameraTools').hidden=false;$('#listen').hidden=false
 const location=$('#location'),hours=$('#period'),sky=$('#weather'),slider=$('#minute')
 location.value=spawn;location.onchange=()=>teleport(anchors[location.value])
 for(const [id,label] of Object.entries(weatherModes))sky.add(new Option(label,id))
 sky.value=weather;sky.onchange=()=>{weather=sky.value;view.setClimate('local',weather)}
 function reset(at){offset=at-Date.now();life=createWorldLife();resident=null;route=[]}
 const seasons=$('#season')
 // Preview a real date so weather, the resident and the terrain agree. Preserve
 // the scrubbed time of day, and never change the shared clock.
 function previewDate(){
  const d=new Date(Date.now()+28800000)
  if(seasons.value!=='auto')d.setUTCMonth(({spring:3,summer:6,autumn:9,winter:11})[seasons.value],seasons.value==='winter'?25:3)
  if(hours.value!=='local')d.setUTCHours(0,Number(slider.value),0,0)
  reset(+d-28800000)
 }
 seasons.value='auto';seasons.onchange=previewDate
 function moveMinute(m){const d=localDate();d.setUTCHours(0,m,0,0);reset(+d-28800000);hours.value='manual'}
 hours.querySelector('[value=cycle]').remove();hours.onchange=()=>{if(hours.value==='local')previewDate();else moveMinute(({dawn:370,day:720,dusk:1060,night:1320})[hours.value]??Number(slider.value))}
 slider.oninput=()=>moveMinute(Number(slider.value))
 $('#concert').onclick=()=>{
  seasons.value='winter'
  reset(Date.UTC(localDate().getUTCFullYear(),11,25,12,0,0));hours.value='manual';teleport([-40,136,.38,.76]);goal.zoom=1.65
  if(!voices&&navigator.userActivation?.isActive)$('#listen').click()
 }
 $('#follow').onclick=()=>{if(resident)teleport([resident.x,resident.z+57,0,.71])}
 $('#fly').onclick=()=>{flying=!flying;$('#fly').setAttribute('aria-pressed',String(flying));if(!flying)teleport([me.u,me.v,goal.yaw,goal.pitch])}
 $('#lens').onclick=()=>goal.pitch=goal.pitch<.3?.705:.13
 if(query.get('concert')==='1'){$('#concert').onclick();}
}
function controls(){
 let timer
 addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(resize,120)})
 const zoom=value=>goal.zoom=clamp(value,.73,1.93)
 const resetCamera=()=>Object.assign(goal,defaults,{yaw:Math.round(camera.yaw/(2*Math.PI))*2*Math.PI})
 let changingSound=false
 async function toggleSound(){
  if(changingSound||!(globalThis.AudioContext||globalThis.webkitAudioContext))return
  changingSound=true
  try{
   voices=await music.toggle()
   if(dev)$('#listen').setAttribute('aria-pressed',String(voices))
  }catch{if(dev)status('无法播放声音，请再次点击音符',3)}
  finally{changingSound=false}
 }
 // Only an actual user gesture may start Web Audio. Never undo a manual mute.
 const unlockSound=()=>{if(!dev&&voices===undefined)void toggleSound()}
 if(dev){
  $('#plus').onclick=()=>zoom(goal.zoom*1.16);$('#minus').onclick=()=>zoom(goal.zoom/1.16)
  $('#reset').onclick=resetCamera;$('#listen').onclick=toggleSound
 }
 canvas.onwheel=e=>{e.preventDefault();zoom(goal.zoom*Math.exp(-e.deltaY*.0013))}
 addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||/INPUT|SELECT/.test(e.target.tagName))return
  if(e.code==='KeyM'){if(!e.repeat)void toggleSound();return}
  if(e.code==='KeyR'){if(!e.repeat)resetCamera();return}
  if(e.code==='Space'||e.code.startsWith('Arrow')||/^Key[AWSD]$/.test(e.code))unlockSound()
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)startPress('space')}
  else if(e.code.startsWith('Arrow')||/^Key[AWSD]$/.test(e.code)){e.preventDefault();keys.add(e.code);route=[]}
 })
 addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')release('space')})
 addEventListener('blur',()=>{keys.clear();pointers.clear();if(charge)release(charge.pointer,true)})
 let drag,pinch
 const span=()=>{const [a,b]=pointers.values();return hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
 const xy=e=>[e.clientX*canvas.width/innerWidth,e.clientY*canvas.height/innerHeight]
 canvas.onpointerdown=e=>{
  if(!me||!view.ready)return
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)
  if(pointers.size>1){drag=null;if(charge)release(charge.pointer,true);pinch={span:span(),zoom:goal.zoom};return}
  const [u,v]=xy(e),[x,y,,k=camera.zoom]=view.project(me.u,0,me.v)
  if(hypot(x-u,y-8*k-v)<max(12,14*k)){startPress(e.pointerId);return}
  drag={x:e.clientX,y:e.clientY,...goal}
 }
 canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return
  pointers.set(e.pointerId,e)
  if(pointers.size>1&&pinch){zoom(pinch.zoom*span()/max(1,pinch.span));return}
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.moved&&hypot(dx,dy)<(e.pointerType==='touch'?10:5))return
  drag.moved=true;goal.yaw=drag.yaw-dx*.006;goal.pitch=clamp(drag.pitch+dy*1.65/innerHeight,-.28,1.5)
 }
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(pointers.delete(e.pointerId)){release(e.pointerId,true);drag=pinch=null}}
 canvas.onpointerup=e=>{
  if(!pointers.delete(e.pointerId))return
  unlockSound()
  const click=drag&&!drag.moved;drag=pinch=null
  if(charge){release(e.pointerId);return}
  if(!click||!me||!view.ready)return
  const [u,v]=xy(e)
  if(view.hit(u,v)==='pat'){if(!dev)client.pat();else if(canHug(resident))view.react({kind:'pout',seq:performance.now()},performance.now()/1000);return}
  const [x,z]=view.pick(u,v);if(!Number.isFinite(x+z))return
  if(flying)teleport([x,z,camera.yaw,camera.pitch]);else route=worldRoute(me.u,me.v,x,z,body())
 }
}
function move(dt,ms,now){
 const pressed=(a,b)=>Number(keys.has(a)||keys.has(b)),x=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'),z=pressed('KeyS','ArrowDown')-pressed('KeyW','ArrowUp')
 const target=route[0],c=cos(camera.yaw),s=sin(camera.yaw)
 const dx=target?target.x-me.u:x*c+z*s,dz=target?target.z-me.v:z*c-x*s
 const d=hypot(dx,dz),step=min(target?d:Infinity,dt*(flying?370:72))
 me.moving=false
 if(d>.01&&!charge&&!me.spring.catching){
  const jump=me.action?.kind==='jump'?sampleFlight(me,now):null
  const lift=jump?max(0,(jump.lift??0)/1.25+(me.jumpOrigin??worldHeight(me.u,me.v))-worldHeight(me.u,me.v)):0
  const a=flying?{x:me.u+dx/d*step,z:me.v+dz/d*step}:worldStep(me.u,me.v,dx,dz,step,body(),lift)
  me.moving=hypot(a.x-me.u,a.z-me.v)>.01;me.heading=Math.atan2(dx,dz)
  me.u=a.x;me.v=a.z
  if(target&&!me.moving)route=[]
 }
 if(target&&hypot(target.x-me.u,target.z-me.v)<.65)route.shift()
 if(ms-sent>48){sendPosition();sent=ms}
}
function label(tag,x,z,rise){
 const [i,j,d,k=camera.zoom]=view.project(x,0,z)
 const hidden=!(i>=0&&i<canvas.width&&j>0&&j<canvas.height+80&&view.visible(i,j,d))
 if(tag.hidden!==hidden)tag.hidden=hidden
 if(!tag.hidden){tag.style.left=i*innerWidth/canvas.width+'px';tag.style.top=(j-rise*k)*innerHeight/canvas.height+'px'}
}
function tick(ms){
 requestAnimationFrame(tick)
 if(!me||document.hidden||ms-last<14)return
 const dt=min(.06,(ms-last)/1000),now=worldNow();last=ms
 if(ms>noticeUntil)status('')
 if(seasonAt(now)!==renderedSeason)resize()
 advanceCamera(camera,goal,dt)
 if(dev)resident=life.update(now,[{u:me.u,v:me.v}],me.spring.catching)
 else if(remote){
  const f=resident&&hypot(remote.x-resident.x,remote.z-resident.z)<80?1-Math.exp(-dt*13):1
  const a=resident??remote
  resident={...remote,x:a.x+(remote.x-a.x)*f,z:a.z+(remote.z-a.z)*f,turn:a.turn+Math.atan2(sin(remote.turn-a.turn),cos(remote.turn-a.turn))*f,phase:remote.phase+clamp((now-remote.received)/1000,0,.42)}
 }
 if(!resident)return
 if(resident.kind==='bath'&&dev){const p=worldFree(me.u,me.v,body());me.u=p.x;me.v=p.z}
 move(dt,ms,now)
 const players=[]
 for(const p of people.values()){
  if(!p.local){
   const dx=p.x-p.u,dz=p.z-p.v,dist=hypot(dx,dz),f=dist>100?1:1-Math.exp(-dt*21)
   p.moving=dist>.1;if(p.moving)p.heading=Math.atan2(dx,dz)
   p.u+=dx*f;p.v+=dz*f
   if(hypot(p.u-me.u,p.v-me.v)>910){if(!p.tag.hidden)p.tag.hidden=true;continue}
  }
  turnPlayer(p,dt);stepHop(p,dt)
  const animated=sampleFlight(p,now)
  const terrain=worldHeight(p.u,p.v)
  if(animated!==p&&p.action?.kind==='jump'&&p.jumpOrigin==null)p.jumpOrigin=terrain
  const arc=p.jumpOrigin==null?terrain:p.jumpOrigin+(animated.lift??0)/1.25
  if(animated===p)p.jumpOrigin=null
  // A landing on a terrace cuts the arc short. A ledge drop keeps inertia.
  if(p.altitude==null||terrain>p.altitude||Math.abs(terrain-p.altitude)<2&&animated===p){p.altitude=terrain;p.fall=0}
  else{p.fall=(p.fall??0)+dt*285;p.altitude=max(terrain,p.altitude-p.fall*dt)}
  if(p.jumpOrigin!=null){p.altitude=max(terrain,arc);p.fall=0}
  const copy=animated===p?{...p,trail:p.trail??=[]}:animated
  if(p.altitude>terrain||p.jumpOrigin!=null)copy.lift=(p.altitude-terrain)*1.25
  if(p.local&&charge)copy.squeeze=3.5*ramp((ms-charge.at)/950)
  else if(p.action?.kind==='charge'&&now<p.action.startAt+2600)copy.squeeze=3.5*ramp((now-p.action.startAt)/950)
  players.push(copy)
 }
 const nearby=hypot(resident.x-me.u,resident.z-me.v)<305
 if(voices)music.play(nearby?resident:{kind:'idle'})
 if(!view.draw(camera,ms/1000,players,0,90,(now%86400000)/1000,resident))return
 if(arrival)reveal()
 for(const p of players)if(!p.local)label(p.tag,p.u,p.v,23+(p.lift??0)/1.25)
 const message=$('#speech');message.hidden=!nearby||!resident.greeting
 if(!message.hidden){message.textContent=String(resident.greeting);label(message,resident.x,resident.z,71)}
 if(dev&&ms-lastStatus>240){lastStatus=ms;const date=localDate();$('#minute').value=date.getUTCHours()*60+date.getUTCMinutes();$('#clock').textContent=date.toISOString().slice(11,16);$('#stats').textContent=`${round(me.u)}, ${round(me.v)} · ${resident.kind}`}
}
async function main(){
 const user=await login();dev=user.dev&&query.get('dev')==='1'
 await loadContinuous();resize();controls()
 if(dev){life=createWorldLife();me=actor(1,user.name,0,0,true);teleport(anchors[spawn]);developer();status('')}
 else connect()
 addEventListener('pagehide',()=>{exiting=true;client?.close();view.dispose()},{once:true})
 requestAnimationFrame(tick)
}
main().catch(error=>{console.error('World start failed',error.name);status(error.message==='世界授权失败'?'未能获取 Discord 授权':'暂时无法进入世界',Infinity,true)})
