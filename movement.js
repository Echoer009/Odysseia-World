import {solid,isDistrict,edge,starrySolid,groveSolid,courtStrips,pond} from './geography.js'
import {furnishing,partitions,rooms,courtWalls} from './maps.js'
import {embrace} from './behavior.js'
import {obstacles as meadow,walkHeight} from './meadow.js'
import {obstacles as field} from './sunfield.js'
import {obstacles as town} from './town.js'
// Large enough for the widest walkable map (the lake); per-map bounds are below.
export const limits={x:900,z:900}
export const npc={x:-65,z:49,r:23}
const winter=[{x:0,z:0,r:51},npc]
// Merge the wings before insetting the perimeter. Shared room edges are
// open except for the short wall segments listed in partitions.
const outside=[]
const wings=[...Object.values(rooms),...courtStrips]
const edges=axis=>[...new Set(wings.flatMap(r=>[r[axis],r[axis+2]]))].sort((a,b)=>a-b)
const xs=edges(0),zs=edges(1)
for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
 const x=(xs[i-1]+xs[i])/2,z=(zs[j-1]+zs[j])/2
 if(!wings.some(([l,t,r,b])=>x>=l&&x<=r&&z>=t&&z<=b))outside.push([x,z,x-xs[i-1],z-zs[j-1]])
}
export const interior=[...partitions,...courtWalls,[pond.x,pond.z,pond.rx+3,pond.rz+3],...Object.values(furnishing),...outside].map(([x,z,w,d])=>({x,z,w:w+8,d:d+8}))
// Keep the walkable home box in step with the rooms (including a garden wing).
const homeMinX=Math.min(...xs)+8,homeMaxX=Math.max(...xs)-8
const homeMinZ=Math.min(...zs)+8,homeMaxZ=Math.max(...zs)-8
const inBounds=(x,z)=>x>=homeMinX&&x<=homeMaxX&&z>=homeMinZ&&z<=homeMaxZ
const inside=(a,b)=>interior.some(o=>Math.abs(a-o.x)<o.w&&Math.abs(b-o.z)<o.d)
const regions={...solid,home:interior,lake:[npc],starry:[npc,...starrySolid],'01':[...meadow,npc],'04':field,'25':[...winter,...town],grove:[...winter,...groveSolid]}
for(const id of Object.keys(solid))regions[id]=[npc,...solid[id]]
const barriers=map=>regions[map]??winter
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
function snapHome(x,z){
 // Only snap to a face which lies inside the apartment. Neighbouring
 // cabinets can overlap after allowing clearance for the player's radius.
 let best=Infinity,point
 const tryAt=(a,b)=>{
  const dist=(a-x)**2+(b-z)**2
  if(dist<best&&inBounds(a,b)&&!inside(a,b)){best=dist;point={x:a,z:b}}
 }
 for(const o of interior){
  for(const a of [o.x-o.w,o.x+o.w]){
   tryAt(a,z);tryAt(a,o.z-o.d);tryAt(a,o.z+o.d)
  }
  tryAt(x,o.z-o.d);tryAt(x,o.z+o.d)
 }
 return point??{x:0,z:80}
}
const homeCircle=(map,obstacle)=>map==='home'&&obstacle&&obstacle.r>0?obstacle:null
const privateBath=(map,obstacle)=>map==='home'&&obstacle?.privateBath===true
const [bathL,bathT,bathR,bathB]=rooms.bath
// Keep body clearance in front of the bathroom door so a visitor pressed
// against the doorway cannot visually poke into the room.
const bathPad=12,bathBlockR=bathR+bathPad,bathDoor={x:bathBlockR+.5,z:14}
const inBath=(x,z)=>x>=bathL&&x<=bathBlockR&&z>=bathT&&z<=bathB
export function homeObstacle(resident){
 if(resident?.kind==='bath')return {privateBath:true}
 if(resident?.kind==='sleep')return null
 return {x:resident.x,z:resident.z,r:20}
}
export function outsideBath(x,z){
 if(!inBath(x,z))return {x,z}
 return {x:bathDoor.x,z:bathDoor.z}
}
function bathCrosses(a,b){
 const dx=b.x-a.x,dz=b.z-a.z,e=1e-6
 let t0=0,t1=1
 const slab=(p,d,lo,hi)=>{
  lo+=e;hi-=e
  if(Math.abs(d)<1e-12)return p>lo&&p<hi
  let ta=(lo-p)/d,tb=(hi-p)/d
  if(ta>tb)[ta,tb]=[tb,ta]
  t0=Math.max(t0,ta);t1=Math.min(t1,tb)
  return t0<=t1
 }
 return slab(a.x,dx,bathL,bathBlockR)&&slab(a.z,dz,bathT,bathB)&&t1>0&&t0<1
}
function approachBath(u,v,x,z){
 const dx=x-u,dz=z-v,len=Math.hypot(dx,dz)
 let t0=0,t1=1
 const slab=(p,d,lo,hi)=>{
  if(Math.abs(d)<1e-12)return p>=lo&&p<=hi
  let ta=(lo-p)/d,tb=(hi-p)/d
  if(ta>tb)[ta,tb]=[tb,ta]
  t0=Math.max(t0,ta);t1=Math.min(t1,tb)
  return t0<=t1
 }
 if(!slab(u,dx,bathL,bathBlockR)||!slab(v,dz,bathT,bathB))return {x:u,z:v}
 const t=Math.max(0,t0-Math.max(0,len?.35/len:0))
 return {x:u+dx*t,z:v+dz*t}
}
// Per-map walkable rectangles. Districts are clipped by geography.edge,
// the lake is the widest map, and the default covers 01/04/25/grove.
export const defaultBounds={x:480,z:480},starryBounds={x:470,z:470}
const mapBounds=map=>map==='lake'?limits:map==='starry'?starryBounds:defaultBounds
const SKIN=1e-7
function pushOne(x,z,b){
 if(b.w!=null){
  const dx=x-b.x,dz=z-b.z,sx=b.w-SKIN-Math.abs(dx),sz=b.d-SKIN-Math.abs(dz)
  if(sx>0&&sz>0){
   if(sx<sz)return {x:b.x+(dx<0?-b.w:b.w),z}
   return {x,z:b.z+(dz<0?-b.d:b.d)}
  }
  return null
 }
 const dx=x-b.x,dz=z-b.z,d2=dx*dx+dz*dz,r=b.r-SKIN
 if(d2<r*r){
  const d=Math.sqrt(d2)
  return {x:b.x+(d?dx/d:0)*b.r,z:b.z+(d?dz/d:1)*b.r}
 }
 return null
}
const CELL=32,EMPTY=[]
const indexes=new Map()
function barrierIndex(map){
 let idx=indexes.get(map)
 if(idx)return idx
 const cells=new Map()
 for(const b of barriers(map)){
  const minX=b.w!=null?b.x-b.w:b.x-b.r,maxX=b.w!=null?b.x+b.w:b.x+b.r
  const minZ=b.w!=null?b.z-b.d:b.z-b.r,maxZ=b.w!=null?b.z+b.d:b.z+b.r
  for(let cx=Math.floor(minX/CELL);cx<=Math.floor(maxX/CELL);cx++)for(let cz=Math.floor(minZ/CELL);cz<=Math.floor(maxZ/CELL);cz++){
   const key=(cx+1024)*4096+(cz+1024)
   let arr=cells.get(key)
   if(!arr){arr=[];cells.set(key,arr)}
   arr.push(b)
  }
 }
 idx={cells};indexes.set(map,idx);return idx
}
function nearby(map,x,z){
 const arr=barrierIndex(map).cells.get((Math.floor(x/CELL)+1024)*4096+(Math.floor(z/CELL)+1024))
 return arr??EMPTY
}
function segmentBarriers(map,a,b){
 const x0=Math.floor((Math.min(a.x,b.x)-.002)/CELL),x1=Math.floor((Math.max(a.x,b.x)+.002)/CELL)
 const z0=Math.floor((Math.min(a.z,b.z)-.002)/CELL),z1=Math.floor((Math.max(a.z,b.z)+.002)/CELL)
 if((x1-x0+1)*(z1-z0+1)>36)return null
 const cells=barrierIndex(map).cells,out=[]
 for(let cx=x0;cx<=x1;cx++)for(let cz=z0;cz<=z1;cz++){
  const arr=cells.get((cx+1024)*4096+(cz+1024))
  if(arr)for(const o of arr)out.push(o)
 }
 return out
}
function applyDomain(map,x,z){
 if(isDistrict(map)){const p=edge(map,x,z);return {x:p.x,z:p.z}}
 const b=mapBounds(map)
 return {x:clamp(x,-b.x,b.x),z:clamp(z,-b.z,b.z)}
}
function tryResolveOutdoor(map,x,z){
 let px=x,pz=z
 for(let i=0;i<8;i++){
  const d=applyDomain(map,px,pz)
  let nx=d.x,nz=d.z,moved=false
  for(const b of nearby(map,nx,nz)){
   const q=pushOne(nx,nz,b)
   if(q&&(q.x!==nx||q.z!==nz)){nx=q.x;nz=q.z;moved=true}
  }
  if(!moved)return {x:nx,z:nz}
  if(nx===px&&nz===pz)return null
  px=nx;pz=nz
 }
 return null
}
function fallbackOutdoor(x,z,map){
 const list=barriers(map)
 let best=null,bestD=Infinity
 const consider=(cx,cz)=>{
  const q=tryResolveOutdoor(map,cx,cz)
  if(!q)return
  const d=(q.x-x)*(q.x-x)+(q.z-z)*(q.z-z)
  if(d<bestD){bestD=d;best=q}
 }
 for(const radius of [0.25,0.5,1,2,3,4,6,8,12,16,24,32,48,64,96,128,192,256])for(let i=0;i<24;i++){
  const a=i*Math.PI/12;consider(x+Math.cos(a)*radius,z+Math.sin(a)*radius)
 }
 for(const b of list){
  if(b.w!=null){
   const step=Math.max(2,Math.min(b.w,b.d)/4)
   for(let t=-b.w;t<=b.w;t+=step){consider(b.x+t,b.z-b.d-1e-4);consider(b.x+t,b.z+b.d+1e-4)}
   for(let t=-b.d;t<=b.d;t+=step){consider(b.x-b.w-1e-4,b.z+t);consider(b.x+b.w+1e-4,b.z+t)}
  }else{
   for(let i=0;i<48;i++){const a=i*Math.PI/24;consider(b.x+Math.cos(a)*(b.r+1e-4),b.z+Math.sin(a)*(b.r+1e-4))}
  }
 }
 return best??applyDomain(map,x,z)
}
function freeOutdoor(x,z,map){
 let px=x,pz=z
 for(let i=0;i<12;i++){
  const d=applyDomain(map,px,pz)
  let nx=d.x,nz=d.z,moved=false
  for(const b of nearby(map,nx,nz)){
   const q=pushOne(nx,nz,b)
   if(q&&(q.x!==nx||q.z!==nz)){nx=q.x;nz=q.z;moved=true}
  }
  if(!moved)return {x:nx,z:nz}
  if(nx===px&&nz===pz)break
  px=nx;pz=nz
 }
 return fallbackOutdoor(x,z,map)
}
export function freePoint(x,z,map,obstacle=null){
 if(map==='home'){
  x=clamp(x,homeMinX,homeMaxX);z=clamp(z,homeMinZ,homeMaxZ)
  if(privateBath(map,obstacle)&&inBath(x,z))({x,z}=outsideBath(x,z))
  if(inside(x,z))({x,z}=snapHome(x,z))
  const circle=homeCircle(map,obstacle)
  if(circle&&Math.hypot(x-circle.x,z-circle.z)<circle.r){
   // When the nearest point on the resident's rim is inside a bed or a
   // cabinet, alternating projections can bounce back and forth forever.
   const angle=Math.atan2(x-circle.x,z-circle.z)
   for(const extra of [0,8,16,32,64])for(let i=0;i<48;i++){
    const a=angle+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/24
    const X=circle.x+Math.sin(a)*(circle.r+extra),Z=circle.z+Math.cos(a)*(circle.r+extra)
    if(inBounds(X,Z)&&!inside(X,Z))return {x:X,z:Z}
   }
  }
  return {x,z}
 }
 return freeOutdoor(x,z,map)
}
// For clicks inside a rectangular block, stop on the face the ray enters.
function rectEntry(u,v,x,z,b){
 const dx=x-u,dz=z-v
 let t0=0,t1=1
 const slab=(p,d,lo,hi)=>{
  if(Math.abs(d)<1e-12)return p>=lo&&p<=hi
  let ta=(lo-p)/d,tb=(hi-p)/d
  if(ta>tb)[ta,tb]=[tb,ta]
  t0=Math.max(t0,ta);t1=Math.min(t1,tb)
  return t0<=t1
 }
 if(!slab(u,dx,b.x-b.w,b.x+b.w)||!slab(v,dz,b.z-b.d,b.z+b.d)||t1<=0)return {x,z}
 if(t0>=0&&t0<1)return {x:u+dx*t0,z:v+dz*t0}
 return {x,z}
}
// For clicks inside an obstacle stop on the approach side, not on its far side.
export function destination(u,v,x,z,map,obstacle=null){
 const circle=homeCircle(map,obstacle)
 if(privateBath(map,obstacle)&&inBath(x,z)){
  const p=inBath(u,v)?outsideBath(u,v):approachBath(u,v,x,z)
  return freePoint(p.x,p.z,map,obstacle)
 }
 if(circle&&Math.hypot(x-circle.x,z-circle.z)<circle.r){
  const a=Math.atan2(v-circle.z,u-circle.x)
  return freePoint(circle.x+Math.cos(a)*circle.r,circle.z+Math.sin(a)*circle.r,map,circle)
 }
 if(map!=='home')for(const b of barriers(map)){
  if(b.w!=null){
   if(Math.abs(x-b.x)<b.w&&Math.abs(z-b.z)<b.d){
    const p=rectEntry(u,v,x,z,b)
    return freePoint(p.x,p.z,map,obstacle)
   }
  }else if(Math.hypot(x-b.x,z-b.z)<b.r){
   const a=Math.atan2(v-b.z,u-b.x)
   return freePoint(b.x+Math.cos(a)*b.r,b.z+Math.sin(a)*b.r,map,obstacle)
  }
 }
 return freePoint(x,z,map,obstacle)
}
function slideOutdoor(u,v,x,z,step,dx,dz,length,map){
 const p=freePoint(x,z,map)
 if(Math.hypot(p.x-u,p.z-v)<=step+1e-5)return p
 // Overlapping barriers can chain projections further than one step. Chase
 // short chunks along the intended direction instead of teleporting.
 let cur={x:u,z:v},remaining=step
 const ux=dx/length,uz=dz/length
 for(let i=0;i<32&&remaining>1e-6;i++){
  const chunk=Math.min(remaining,0.4)
  const q=freePoint(cur.x+ux*chunk,cur.z+uz*chunk,map)
  const moved=Math.hypot(q.x-cur.x,q.z-cur.z)
  if(moved>chunk+1e-5||moved<1e-9)break
  cur=q;remaining-=chunk
 }
 return cur
}
export function advance(u,v,dx,dz,step,target,map,raised=false,obstacle=null){
 const length=Math.hypot(dx,dz)
 if(!length)return {x:u,z:v}
 // A step is a length along the surface, not its horizontal projection.
 if(map==='01'&&step>0){
  const rise=walkHeight(u+dx*step/length,v+dz*step/length,raised)-walkHeight(u,v,raised)
  step*=step/Math.hypot(step,rise)
 }
 const x=u+dx*step/length,z=v+dz*step/length
 if(map==='home'){
  const circle=homeCircle(map,obstacle)
  const bath=privateBath(map,obstacle)
  // Already overlapping a moving resident (join/interpolation) or the
  // private bathroom: let the step escape instead of teleporting to the rim.
  const overlap=(circle&&Math.hypot(u-circle.x,v-circle.z)<circle.r-1e-6)||(bath&&inBath(u,v))
  const p=freePoint(x,z,map,overlap?null:obstacle)
  if(Math.hypot(p.x-u,p.z-v)<=step+.0001&&clear({x:u,z:v},p,map,obstacle))return p
  return {x:u,z:v}
 }
 return slideOutdoor(u,v,x,z,step,dx,dz,length,map)
}

// A click across a block should take the player around it. Build walkable
// cells once per layout on a shared 8-unit lattice (x multiple of 8, z = 4 mod 8).
const grids=new Map()
function gridDomain(map){
 if(map==='home')return [homeMinX,homeMaxX,homeMinZ,homeMaxZ]
 if(isDistrict(map))return [-480,480,-480,480]
 const b=mapBounds(map);return [-b.x,b.x,-b.z,b.z]
}
function makeGrid(map){
 const [minX,maxX,minZ,maxZ]=gridDomain(map)
 const x0=Math.ceil(minX/8)*8,x1=Math.floor(maxX/8)*8
 const z0=Math.ceil((minZ-4)/8)*8+4,z1=Math.floor((maxZ-4)/8)*8+4
 const cols=x1>=x0?Math.floor((x1-x0)/8)+1:0
 const rows=z1>=z0?Math.floor((z1-z0)/8)+1:0
 const nodes=Array.from({length:cols*rows},(_,i)=>{
  const p={x:x0+(i%cols)*8,z:z0+Math.floor(i/cols)*8}
  if(map==='home')return inBounds(p.x,p.z)&&!inside(p.x,p.z)?p:null
  // A blocked cell needs no nearest-point search (terraces share walls).
  if(!inDomain(map,p.x,p.z))return null
  for(const obstacle of nearby(map,p.x,p.z))if(pushOne(p.x,p.z,obstacle))return null
  return p
 })
 return {nodes,cols,rows}
}
function segCircleDistSq(a,b,c){
 const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz
 const t=len?clamp(-((a.x-c.x)*dx+(a.z-c.z)*dz)/len,0,1):0
 const px=a.x+dx*t-c.x,pz=a.z+dz*t-c.z
 return px*px+pz*pz
}
function segHitsRect(a,b,r,tol){
 const w=Math.max(0,r.w-tol),d=Math.max(0,r.d-tol)
 const dx=b.x-a.x,dz=b.z-a.z
 let enter=0,exit=1
 if(dx){
  const mid=(r.x-a.x)/dx,rad=w/Math.abs(dx)
  enter=Math.max(enter,mid-rad);exit=Math.min(exit,mid+rad)
 }else if(Math.abs(a.x-r.x)>=w)return false
 if(dz){
  const mid=(r.z-a.z)/dz,rad=d/Math.abs(dz)
  enter=Math.max(enter,mid-rad);exit=Math.min(exit,mid+rad)
 }else if(Math.abs(a.z-r.z)>=d)return false
 return enter<exit-1e-8
}
function inDomain(map,x,z){
 if(isDistrict(map)){const p=edge(map,x,z);return Math.abs(p.x-x)<=1e-6&&Math.abs(p.z-z)<=1e-6}
 const b=mapBounds(map)
 return x>=-b.x-1e-6&&x<=b.x+1e-6&&z>=-b.z-1e-6&&z<=b.z+1e-6
}
function clear(a,b,map,obstacle=null){
 if(map==='home'){
  // Sampling at intervals misses a clipped desk corner on diagonal walks.
  const dx=b.x-a.x,dz=b.z-a.z
  for(const o of interior){
   // Shrink by the waypoint arrival tolerance so face-hugging float drift is free.
   const w=o.w-.02,d=o.d-.02
   let enter=0,exit=1
   if(dx){
    const mid=(o.x-a.x)/dx,r=w/Math.abs(dx)
    enter=Math.max(enter,mid-r);exit=Math.min(exit,mid+r)
   }else if(Math.abs(a.x-o.x)>=w)continue
   if(dz){
    const mid=(o.z-a.z)/dz,r=d/Math.abs(dz)
    enter=Math.max(enter,mid-r);exit=Math.min(exit,mid+r)
   }else if(Math.abs(a.z-o.z)>=d)continue
   if(enter<exit-1e-8)return false
  }
  if(privateBath(map,obstacle)){
   if(inBath(a.x,a.z))return true
   if(inBath(b.x,b.z)||bathCrosses(a,b))return false
  }
  if(obstacle&&obstacle.r>0){
   const r=Math.max(0,obstacle.r-1e-6),ax=a.x-obstacle.x,az=a.z-obstacle.z,ad=ax*ax+az*az
   if(ad<r*r){
    // An overlapping start may only escape away from the centre.
    const toward=ax*dx+az*dz
    const bx=b.x-obstacle.x,bz=b.z-obstacle.z
    if(!(toward>=0&&bx*bx+bz*bz>ad))return false
   }else{
    const len=dx*dx+dz*dz
    const t=len?clamp(-(ax*dx+az*dz)/len,0,1):0
    const ox=ax+dx*t,oz=az+dz*t
    if(ox*ox+oz*oz<r*r)return false
   }
  }
  return true
 }
 if(!inDomain(map,a.x,a.z)||!inDomain(map,b.x,b.z))return false
 // The sky islands are a union of ellipses and the bridge; sample that
 // non-convex edge so a straight segment cannot skip the gap between them.
 if(isDistrict(map)&&map==='19'){
  const dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(Math.hypot(dx,dz)/1.5)
  for(let i=1;i<n;i++){
   const x=a.x+dx*i/n,z=a.z+dz*i/n,p=edge(map,x,z)
   if(Math.abs(x-p.x)+Math.abs(z-p.z)>.001)return false
  }
 }
 for(const o of segmentBarriers(map,a,b)??barriers(map)){
  if(o.w!=null){if(segHitsRect(a,b,o,.001))return false}
  else{const r=Math.max(0,o.r-.001);if(segCircleDistSq(a,b,o)<r*r)return false}
 }
 return true
}
export function route(u,v,x,z,map,obstacle=null){
 const block=homeCircle(map,obstacle)??(privateBath(map,obstacle)?obstacle:null)
 const start={x:u,z:v},end=destination(u,v,x,z,map,obstacle)
 if(clear(start,end,map,block))return [end]
 let spec=grids.get(map)
 if(!spec){spec=makeGrid(map);grids.set(map,spec)}
 const {nodes:grid,cols}=spec
 function nearest(p){
  let best=Infinity,id=-1
  for(let i=0;i<grid.length;i++){
   const n=grid[i]
   if(!n)continue
   const d=(n.x-p.x)**2+(n.z-p.z)**2
   if(d<best&&d<48*48&&clear(p,n,map,block)){best=d;id=i}
  }
  return id
 }
 const source=nearest(start),goal=nearest(end)
 if(source<0||goal<0)return map==='home'?[]:[end]
 const prev=new Int32Array(grid.length).fill(-1),queue=[source]
 prev[source]=source
 for(let j=0;j<queue.length&&prev[goal]<0;j++){
  const i=queue[j]
  for(const k of [i-cols,i+cols,i-1,i+1]){
   if(k<0||k>=grid.length||!grid[k]||prev[k]>=0)continue
   if(Math.abs(grid[k].x-grid[i].x)>8)continue
   if(!clear(grid[i],grid[k],map,block))continue
   prev[k]=i;queue.push(k)
  }
 }
 if(prev[goal]<0)return map==='home'?[]:[end]
 const path=[end]
 for(let i=goal;i!==source;i=prev[i])path.push(grid[i])
 path.push(grid[source]);path.reverse()
 const result=[]
 for(let i=0;i<path.length;){
  let j=i
  while(j+1<path.length&&clear(result.at(-1)??start,path[j+1],map,block))j++
  result.push(path[j]);i=j+1
 }
 return result
}

// Animate a render copy only. A charge never moves the network position,
// and dropping pointer capture cannot leave the local player flattened.
// Front is the resident's facing: 0 looks along +Z, atan2(dx,dz) points at (dx,dz).
function inCone(u,v,resident){
 const turn=resident?.turn??0,sin=Math.sin(turn),cos=Math.cos(turn)
 const dx=u-resident.x,dz=v-resident.z
 const front=dx*sin+dz*cos,side=dx*cos-dz*sin
 return front>0&&Math.abs(side)<=front+1e-9&&Math.hypot(dx,dz)<=62
}
export function canEmbrace(u,v,resident=npc,map=resident?.map){
 if(resident?.kind==='bath'||resident?.kind==='sleep'||resident?.privateBath)return false
 if(map&&typeof map==='object'&&map.privateBath)return false
 if(!inCone(u,v,resident))return false
 if((map??(resident?.home?'home':null))==='home'&&!clear({x:u,z:v},resident,'home'))return false
 return true
}
export function springControl(){
 let press,flight
 const ease=x=>{const f=clamp(x,0,1);return f*f*(3-2*f)}
 function begin(pointer,time){if(!flight&&!press)press={pointer,time}}
 function release(pointer,time,player,canCatch,resident=npc){
  if(!press||press.pointer!==pointer)return false
  const held=time-press.time
  press=null
  if(!player||held<.18)return false
  const res=resident??npc,turn=res.turn??0
  const power=ease(held/.95),near=canCatch&&canEmbrace(player.u,player.v,res)
  flight={time,power,near,end:near?embrace.end:.48+.34*power,
   anchorU:res.x+Math.sin(turn)*embrace.front,anchorV:res.z+Math.cos(turn)*embrace.front}
  return true
 }
 // Network events already carry an authoritative power and outcome. Do not
 // re-decide the catch from an interpolated player or a locally elapsed press.
 function replay(time,power,near,resident){
  press=null
  const a=resident?.turn??0
  flight={time,power,near,end:near?embrace.end:.48+.34*power,
   anchorU:(resident?.x??0)+Math.sin(a)*embrace.front,anchorV:(resident?.z??0)+Math.cos(a)*embrace.front}
 }
 function sample(player,time){
  if(!press&&!flight)return player
  const p={...player,moving:false,hop:0,squeeze:0,lift:0}
  if(press){p.squeeze=3.5*ease((time-press.time)/.95);return p}
  const {power,near,end,anchorU,anchorV}=flight,t=Math.max(0,time-flight.time)
  if(t>=end){
   const rest=(t-end)/.24
   if(rest>=1){flight=null;return player}
   p.landed=!flight.landed;flight.landed=true
   p.squeeze=2.65*Math.sin(Math.PI*rest)*(1-rest)**.5
   return p
  }
  if(!near){
   const f=t/end
   p.lift=Math.round((16+33*power)*4*f*(1-f));p.squeeze=-.78*Math.sin(Math.PI*f)
   return p
  }
  const ascent=clamp(t/embrace.catch,0,1)
  const down=clamp((t-embrace.release)/(end-embrace.release),0,1)
  const mix=ease(ascent)*(1-ease(down))
  p.anchorU=player.u;p.anchorV=player.v;p.cuddle=t;p.approach=mix
  p.carried=t>=embrace.catch&&t<embrace.release
  p.u+=(anchorU-player.u)*mix;p.v+=(anchorV-player.v)*mix
  p.lift=Math.round((19+13*power)*4*ascent*(1-ascent)+embrace.lift*mix+5*Math.sin(Math.PI*down))
  p.facing=Math.atan2(Math.sin(player.facing??0),Math.cos(player.facing??0))*(1-mix)
  return p
 }
 return {begin,release,replay,sample,get busy(){return !!(press||flight)},get catching(){return !!(flight&&flight.near)},get pointer(){return press?.pointer},
  cancel(){press=null},reset(){press=null;flight=null}}
}
