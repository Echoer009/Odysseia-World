import {test,expect} from 'bun:test'
import {cameraRig} from './orbit.js'
import {loadContinuous} from './scene.js'
import {worldHeight,worldRoute,worldStep} from './world-space.js'

// Measure a rigid set of landmarks around the player, not just camera.zoom:
// changing pitch or focal length also makes the road expand beneath their feet.
test('walking through the continuous world translates the view without reframing it',async()=>{
 await loadContinuous()
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}
 const canvas={width:360,height:202,getContext:()=>ctx}
 const before=globalThis.Image
 let view
 try{
  globalThis.Image=class {} // leave the sky texture unloaded, as on a cold frame
  view=cameraRig(canvas,'world','classic',false,false,{ground:worldHeight,period:'day'})
  function measure(u,v,pitch,yaw,zoom){
   const player={local:true,u,v,id:1,facing:0}
   expect(view.draw({pitch,yaw,zoom},1,[player],0,90,1)).toBe(true)
   const at=(dx,dz)=>view.project(u+dx,worldHeight(u,v)-worldHeight(u+dx,v+dz),v+dz)
   const [x,y,,k=zoom]=at(0,0)
   const [a,b]=at(0,50),[c,d]=at(40,0)
   return {x,y,k,span:[a-x,b-y,c-x,d-y]}
  }
  // These are ground clicks, not keyboard movement. Pan across the origin
  // in both directions and verify the displayed tile is actually reachable.
  for(const [u,v,X,Z] of [[-497,-305,-509,-245],[497,305,509,245],[0,-1200,0,-1160],[0,1200,0,1240],[0,3118,0,3160]]){
   for(const pitch of [.85,.705,.49,1.35])for(let n=0;n<8;n++){
    measure(u,v,pitch,(n-2)*Math.PI/4,1.25)
    const [i,j]=view.project(X,0,Z),[x,z]=view.pick(i,j)
    expect(Math.hypot(x-X,z-Z)).toBeLessThan(3)
    if(u!==-497)continue
    const route=worldRoute(u,v,x,z)
    let a=u,b=v
    for(const q of route){
     const p=worldStep(a,b,q.x-a,q.z-b,Math.hypot(q.x-a,q.z-b))
     a=p.x;b=p.z
    }
    expect(Math.hypot(a-X,b-Z)).toBeLessThan(3)
   }
  }
  for(const [pitch,yaw] of [[.705,0],[.13,0],[.39,.65],[-.18,1.2]]){
   const ref=measure(12,122,pitch,yaw,1.25)
   for(const [x,z] of [[-65,268],[0,-1141],[104,-1506],[0,1200],[0,3118]]){
    const sample=measure(x,z,pitch,yaw,1.25)
    expect(sample.k).toBeCloseTo(ref.k,5)
    expect(Math.abs(sample.x-ref.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(sample.y-ref.y)).toBeLessThanOrEqual(1)
    sample.span.forEach((s,i)=>expect(Math.abs(s-ref.span[i])).toBeLessThanOrEqual(1))
   }
   expect(measure(12,122,pitch,yaw,1.7).k).toBeGreaterThan(ref.k)
  }
 }finally{
  view?.dispose()
  if(before===undefined)delete globalThis.Image;else globalThis.Image=before
 }
},15000)

test('walking tracks immediately inside the worker margin, without reusing a private or rotated view',async()=>{
 await loadContinuous()
 const image=globalThis.Image,WorkerClass=globalThis.Worker
 let renders=0,frame
 globalThis.Image=class {}
 globalThis.Worker=class extends WorkerClass{
  postMessage(data,transfer){renders++;super.postMessage(data,transfer)}
 }
 const width=280,height=606
 const ctx={createImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData:im=>frame=im.data}
 const canvas={width,height,dataset:{},ownerDocument:true,getContext:()=>ctx}
 let view
 try{
  const now=Date.parse('2026-12-25T02:30:00+08:00')
  view=cameraRig(canvas,'world','classic',false,false,{period:'local',weather:'clear',ground:worldHeight,worldTime:()=>now})
  const p={u:12,v:114,local:true,id:1,facing:0},camera={pitch:.705,zoom:1.25,yaw:0}
  const guest={x:-238,z:-1550,kind:'idle',posture:'stand',phase:10,turn:0}
  const draw=()=>view.draw(camera,2,[p],0,90,2,guest)
  async function settle(){
   for(let n=0;n<600;n++){
    if(draw()&&view.ready&&Math.abs(view.yaw-camera.yaw)<1e-6&&Math.abs(view.project(p.u,0,p.v)[0]-width/2)<=1)return Bun.hash(frame)
    await Bun.sleep(10)
   }
   throw Error('view never settled')
  }
  const first=await settle(),count=renders,center=view.project(p.u,0,p.v)
  for(let i=0;i<6;i++){
   p.u++;p.v++;expect(draw()).toBe(true)
   const pos=view.project(p.u,0,p.v)
   expect(Math.abs(pos[0]-center[0])).toBeLessThanOrEqual(1)
   expect(Math.abs(pos[1]-center[1])).toBeLessThanOrEqual(1)
  }
  expect(renders).toBe(count);expect(Bun.hash(frame)).not.toBe(first)
  camera.yaw=.34;camera.pitch=.22;await settle()
  const k=view.project(p.u,26,p.v)[3]
  expect(k).toBeCloseTo(camera.zoom,4)
  p.u=-202;p.v=-1514;camera.pitch=.77;camera.yaw=.15;guest.kind='bath'
  expect(draw()).toBe(false);const closed=await settle()
  guest.kind='idle';expect(draw()).toBe(false);expect(await settle()).not.toBe(closed)
  guest.kind='bath';expect(draw()).toBe(false);expect(await settle()).toBe(closed)
 }finally{
  view?.dispose();globalThis.Worker=WorkerClass
  if(image===undefined)delete globalThis.Image;else globalThis.Image=image
 }
},20000)
