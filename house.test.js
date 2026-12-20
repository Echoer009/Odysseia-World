import {test,expect} from 'bun:test'
import {loadHouse} from './scene.js'
import {cameraRig} from './orbit.js'
import {activitySpots,furnishing,partitions,mapId} from './maps.js'
import {advance,freePoint,npc,route,springControl} from './movement.js'

await loadHouse()
import {dayPlan} from './life.js'
const schedule=dayPlan()
const hourOf=kind=>schedule.find(s=>s.kind===kind).minute/60
const room='home',entry={x:12,z:81}
test('indoor destinations are mutually reachable by walking through real doorways',()=>{
 expect(mapId(room)).toBe(room)
 const points=[entry,...Object.values(activitySpots)]
 for(const start of points)for(const finish of points){
  let p=start
  for(const b of route(start.x,start.z,finish.x,finish.z,room)){
   for(let i=0;i<400;i++){
    const dx=b.x-p.x,dz=b.z-p.z,d=Math.hypot(dx,dz)
    if(d<.01)break
    const next=advance(p.x,p.z,dx,dz,Math.min(1.6,d),b,room)
    expect(Math.hypot(next.x-p.x,next.z-p.z)).toBeLessThan(1.61)
    p=next
   }
   expect(Math.hypot(p.x-b.x,p.z-b.z)).toBeLessThan(.02)
  }
  expect(Math.hypot(p.x-finish.x,p.z-finish.z)).toBeLessThan(.02)
 }
})
test('wall and furniture targets resolve to walkable floor, with no outside exits',()=>{
 for(const [x,z] of [...Object.values(furnishing),...partitions,[400,-400],[-400,400]]){
  const p=freePoint(x,z,room)
  expect(p).not.toEqual({x,z});expect(freePoint(p.x,p.z,room)).toEqual(p)
  expect(p.x).toBeGreaterThanOrEqual(-392);expect(p.x).toBeLessThanOrEqual(262)
  expect(p.z).toBeGreaterThanOrEqual(-166);expect(p.z).toBeLessThanOrEqual(387)
 }
})
test('the rug leaves a walkable approach for the front-only catch',()=>{
 const p=freePoint(npc.x,npc.z+36,room)
 expect(p).toEqual({x:npc.x,z:npc.z+36})
 const spring=springControl(),player={u:p.x,v:p.z}
 spring.begin(1,1);spring.release(1,2,player,true)
 expect(spring.sample(player,2.7).carried).toBe(true)
})
test('indoor renderer: visible resident, depth, picking, lighting and no indoor rain',()=>{
 const width=540,height=270
 let pixels
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:im=>pixels=im.data}
 const canvas={width,height,getContext:()=>ctx},player={u:12,v:81,id:1,local:true}
 const pose={pitch:.77,yaw:0,zoom:1.25,panX:0,panY:0}
 const view=cameraRig(canvas,room,'classic',false,false,{period:'day'})
 const draw=(time=2)=>{expect(view.draw(pose,time,[player],0,90,2)).toBe(true);return Bun.hash(pixels)}
 const day=draw()
 const [x,y]=view.project(npc.x,0,npc.z)
 let hit=false
 for(let j=y-60;j<y-25;j++)if(view.hit(x,j)==='pat')hit=true
 expect(hit).toBe(true)
 const [a,b,d]=view.project(furnishing.bed[0],0,furnishing.bed[1])
 expect(view.visible(a,b,d)).toBe(false)
 view.setClimate('day','rain');expect(draw()).toBe(day)
 view.setClimate(0,'clear');expect(draw()).not.toBe(day)
 for(const yaw of [0,.42,1.5,3.14]){
  pose.yaw=yaw;draw()
  for(const point of Object.values(activitySpots)){
   const [u,v]=view.project(point.x,0,point.z),[X,Z]=view.pick(u,v)
   expect(Math.hypot(X-point.x,Z-point.z)).toBeLessThan(1.8)
  }
 }
 view.dispose()
})

test('home: touch and projected resident follow the activity, not the old rug anchor',()=>{
 const width=810,height=456,ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}
 const view=cameraRig({width,height,getContext:()=>ctx},room,'classic',false,false,{period:'day'})
 const camera={pitch:.69,yaw:.29,zoom:1.25,panX:0,panY:0}
 const resident={...activitySpots.balcony,turn:0,stride:0,walking:false,kind:'watch',phase:1}
 view.draw(camera,1,[{u:12,v:81,local:true,id:1}],0,10,1,resident)
 function canPat(point){
  const [x,y]=view.project(point.x,0,point.z)
  for(let v=y-70;v<y;v++)if(view.hit(x,v)==='pat')return true
  return false
 }
 expect(canPat(resident)).toBe(true);expect(canPat(npc)).toBe(false)
 view.dispose()
})

test('a walk alternates feet, the book and cup differ, and the catch interrupts either pose',async()=>{
 const {behavior}=await import('./behavior.js'),{characterTile}=await import('./scene.js')
 const mind=behavior('classic',false,false,true),tile=characterTile('uniform')
 const life={x:0,z:0,turn:.8,stride:Math.PI/2,kind:'walk',phase:1.5}
 const step=mind.update(1,[],10,1,life)
 expect(step.turn).toBe(life.turn);expect(step.gait).toBeCloseTo(1)
 life.stride+=Math.PI
 expect(mind.update(1.3,[],10,1.3,life).gait).toBeCloseTo(-1)
 const seen=new Set()
 let time=2
 for(const kind of ['read','cocoa','prepare','wash','water','watch','sleep','warm','brush']){
  life.kind=kind
  mind.update(time,[],10,time,life);time+=.5
  const p=mind.update(time,[],10,time,life)
  expect(p.kind).toBe(kind);expect(p.arms.flat().every(Number.isFinite)).toBe(true)
  tile.render(0,.7,1.2,p);seen.add(Bun.hash(tile.output))
  time++
 }
 expect(seen.size).toBe(9)
 const catchPose=mind.update(time,[{cuddle:1,carried:true}],10,time,life)
 expect(catchPose.kind).toBe('cuddle');expect(catchPose.held).toBe(true)
 expect(catchPose.turn).toBe(life.turn)
})

test('home front jump interrupts a real moving resident and returns to the same plan',async()=>{
 const {createLife}=await import('./life.js')
 const {behavior}=await import('./behavior.js')
 const life=createLife(()=>.67),mind=behavior('classic',false,false,true),spring=springControl()
 const lunch=schedule.find(s=>s.goal==='备菜 · 午饭').minute/60
 let state=life.update(0,lunch-.01/60,[])
 for(let i=0;i<120;i++){
  state=life.update(.05,lunch,[])
  if(state.walking&&Math.hypot(state.x-npc.x,state.z-npc.z)>5)break
 }
 expect(state.walking).toBe(true)
 const player={u:state.x+25*Math.sin(state.turn),v:state.z+25*Math.cos(state.turn),id:9}
 spring.begin(1,1);spring.release(1,2,player,true,{...state,map:'home'})
 expect(spring.catching).toBe(true)
 for(let i=0;i<65;i++){
  const t=2+i*.05,guest=spring.sample(player,t)
  const pinned=life.update(.05,lunch,[player],spring.catching)
  expect(pinned.x).toBe(state.x);expect(pinned.z).toBe(state.z)
  expect(pinned.goal).toBe(state.goal)
  const p=mind.update(t,[guest],10,t,pinned)
  if(i===20){expect(p.held).toBe(true);expect(p.turn).toBe(state.turn)}
 }
 spring.sample(player,6);expect(spring.catching).toBe(false)
 const resumed=life.update(.05,lunch,[])
 expect(resumed.goal).toBe(state.goal)
 expect(Math.hypot(resumed.x-state.x,resumed.z-state.z)).toBeGreaterThan(0)
})

test('bath closes the cutaway with the same camera and never draws or hit-tests the bather',async()=>{
 const {createLife}=await import('./life.js')
 const width=680,height=380
 let pixels
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:im=>pixels=im.data}
 const view=cameraRig({width,height,getContext:()=>ctx},room,'classic',false,false,{period:1300})
 const camera={pitch:.81,yaw:.29,zoom:1.8,panX:0,panY:0},player={u:-246,v:9,id:1,local:true}
 const state=createLife(),closed=state.update(0,hourOf('bath')),open=state.update(0,hourOf('wash'))
 const draw=s=>{expect(view.draw(camera,2,[player],0,90,2,s)).toBe(true);return Bun.hash(pixels)}
 for(const yaw of [.29,1.55,3.2,4.7]){
  camera.yaw=yaw
  const first=draw(open),hidden=draw(closed)
  expect(hidden).not.toEqual(first)
  expect(draw({...closed,x:-300,z:64})).toEqual(hidden)
  const [x,y,d]=view.project(-355,20,-44)
  if(x>0&&x<width&&y>0&&y<height)expect(view.visible(x,y,d)).toBe(false)
  for(let i=0;i<width;i+=7)for(let j=0;j<height;j+=5)expect(view.hit(i,j)).not.toBe('pat')
  expect(draw(open)).toEqual(first)
 }
 view.dispose()
})

test('dinner, morning brush and an overnight stay use distinct props and poses',async()=>{
 const {createLife}=await import('./life.js'),{behavior}=await import('./behavior.js')
 const hashes=new Set(),{characterTile}=await import('./scene.js'),tile=characterTile('uniform')
 for(const kind of ['brush','wash','prepare','cook','eat','dishes','sleep']){
  const s=createLife().update(0,hourOf(kind)),p=behavior('classic',false,false,true).update(2,[],90,2,s)
  if(kind==='sleep')expect(p.inBed).toBe(true)
  if(kind==='eat'){expect(p.bowl).toBe(true);expect(p.seat).toBeGreaterThan(0)}
  tile.render(.8,.75,1.2,p);expect(tile.output.some(v=>v!==0)).toBe(true);hashes.add(Bun.hash(tile.output))
 }
 expect(hashes.size).toBe(7)
})

test('bedtime fades out home lamps, not the garden; wake restores light and a nap leaves it on',()=>{
 const width=640,height=400
 let frame
 const ctx={createImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData:im=>frame=im.data}
 const view=cameraRig({width,height,getContext:()=>ctx},'home','classic',false,false,{period:0,weather:'clear'})
 const camera={pitch:.83,yaw:0,zoom:1.25,panX:0,panY:0}
 const draw=(time,kind)=>{
  const resident={...activitySpots.bed,turn:0,walking:false,stride:0,phase:2,kind,spot:'bed',posture:'lie'}
  expect(view.draw(camera,time,[{u:0,v:40,local:true,id:1}],0,90,0,resident)).toBe(true)
  const brightness=(x,y,z)=>{
   const [u,v]=view.project(x,y,z);let sum=0
   expect(u).toBeGreaterThan(5);expect(v).toBeLessThan(height-5)
   for(let j=v-4;j<=v+4;j++)for(let i=u-4;i<=u+4;i++)sum+=frame[(j*width+i)*4]
   return sum/81
  }
  return [brightness(-149,39,-86),brightness(-83,52,-71),brightness(-120,0,249)]
 }
 try{
  const on=draw(1,'nap'),half=draw(1.42,'sleep'),off=draw(2,'sleep'),awake=draw(3.3,'wake')
  for(const i of [0,1]){
   expect(half[i]).toBeLessThan(on[i]-10);expect(half[i]).toBeGreaterThan(off[i]+10)
   expect(off[i]).toBeLessThan(on[i]*.6);expect(awake[i]).toBeGreaterThan(on[i]*.9)
  }
  expect(off[2]).toBeCloseTo(on[2],0)
 }finally{view.dispose()}
})
