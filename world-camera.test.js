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
