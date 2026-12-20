import {interior,clamp,route as roomRoute} from './movement.js'
import {obstacles as town,refuge} from './town.js'
import {bridgeX,bridgeZ,walkHeight,obstacles as rocks} from './meadow.js'
const {abs,min,max,cos,sin,hypot,round,floor}=Math
export const HOME={x:111,z:-1536}, FIELD=3072
export const gateZ=HOME.z+395
export const atHome=(x,z)=>x>=-289&&x<=381&&z>=-1710&&z<=gateZ
export const indoors=(x,z)=>atHome(x,z)&&z< -1390
export const zoneAt=(x,z)=>atHome(x,z)?'home':z>2048?'01':'25'
export const ramp=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
export const thaw=z=>ramp((z-1180)/960)
export const crossing=FIELD+bridgeZ
export const pathEnd=FIELD+261
export const readingSpot=Object.freeze({x:-17,z:pathEnd+8})
// One surveyed centre line for paving, footsteps, grass clearance and NPCs.
// Both abutments follow the rotation of the existing footbridge.
export function trail(z){
 if(z<gateZ)return 0
 if(z< -480)return 10*sin((z-gateZ)*.011)*ramp((-480-z)/140)
 if(z<510)return 68*ramp((165-abs(z))/104)
 const bend=ramp((z-510)/340)*(58*sin(z*.0058)+21*cos(z*.011))
 if(z<2410)return bend
 if(z<2710){const f=ramp((z-2410)/250);return bend*(1-f)-45*f}
 const t=z-crossing,deck=bridgeX-t*.435/.9
 if(t< -32){
  const approach=-45+88*ramp((z-2710)/168)
  return approach+(deck-approach)*ramp((t+64)/32)
 }
 if(t<=32)return deck
 const bank=21-42*ramp((t-60)/115)+54*ramp((t-175)/118)-50*ramp((t-293)/86)
 return deck+(bank-deck)*ramp((t-32)/44)
}
export function trailWidth(z){
 const road=15+20*ramp((z-gateZ)/165)-13*ramp((z+830)/300)+16*ramp((z+560)/110)
 const track=38-12*ramp((z-460)/235)-10*ramp((z-1380)/910)-4*ramp((z-2440)/360)
 return z<0?road:track+6*ramp((z-pathEnd+52)/50)
}
export function trackDistance(x,z){
 const d=abs(x-trail(z))-trailWidth(z)
 // Rounded grassy stopping place just before the southern outcrop.
 return z>pathEnd?hypot(x-trail(pathEnd),z-pathEnd)-trailWidth(pathEnd):d
}
export function meltAt(x,z){
 if(z<=1260)return 0
 if(z>=2050)return 1
 const drift=.17*sin(x*.021+z*.013)+.11*cos(x*.035-z*.031)+.09*sin(x*.071+cos(z*.047)*2)
 return ramp((thaw(z)-.5)*1.75+.5+drift)
}
export function fieldGrowth(x,z){
 const fringe=sin(x*.025+z*.02)*78+cos(x*.054-z*.028)*42
 const density=ramp((z-1580+fringe)/935)*meltAt(x,z)
 if(abs(x-readingSpot.x)<36&&abs(z-readingSpot.z)<24)return 0
 return density*ramp((trackDistance(x,z)+1)/6)
}
export const ringX=509
export const worldWidth=548
// The three east/west streets return behind the last row of houses.
export function sideStreet(x,z){
 const a=abs(x),b=abs(z)
 const corner=hypot(max(0,a-(ringX-38)),max(0,b-255))-38
 return min(max(b-255,abs(a-ringX))-15,max(255-b,abs(corner))-15,max(a-ringX,b)-18)
}
// An overlook above the trail, a saddle and a long descent into the flat pasture.
export const steps=Array.from({length:5},(_,i)=>({x:113+32*i,z:1070,w:i===4?46:16,d:44,h:(i+1)*8}));steps[4].x+=30
export function hill(x,z){
 if(z<=512||z>=2464)return 0
 const blend=ramp((z-512)/315)*ramp((2464-z)/325)
 const side=ramp((abs(x)-85)/345)
 const valley=16+16*cos((z-1280)*.005)
 const peaks=(.61+.23*sin(x*.022+z*.009)+.16*cos(z*.025-x*.007))*84
 return blend*(valley+side*peaks)*(1-ramp((100-abs(z-1070))/48)*ramp((x-22)/72))
}
export function worldHeight(x,z){
 if(z>=2560&&z<3584&&abs(x)<512)return walkHeight(x,z-FIELD,false)
 if(abs(z-1070)<=44)for(const p of steps)if(abs(x-p.x)<=p.w)return p.h+(p.h===40?round((44-abs(z-1070))*.34):0)
 return hill(x,z)
}
export const woods=[]
let seed=775
const rand=()=> (seed=seed*16807%2147483647)/2147483647
for(let z=-2050;z<3900;z+=46)for(let x=-800;x<=800;x+=52){
 const a=round(x+rand()*47),b=round(z+rand()*41)
 if(b>2390&&abs(a)<610||b> -1800&&b< -1100&&a> -358&&a<448||abs(b)<526&&abs(a)<548)continue
 if(abs(a)<104||abs(a-trail(b))<83||abs(b-1070)<99&&a>0&&a<490||rand()<.31+.61*thaw(b))continue
 woods.push({x:a,z:b,type:floor(rand()*5),r:11})
}
export const lights=[]
for(const [start,end] of [[-1080,-490],[550,1920]])for(let z=start,i=0;z<end;z+=149,i++)lights.push({x:round(trail(z))+(i%2?-48:48),z,r:11})
const cells=new Map(),key=(x,z)=>floor(z/80)*256+floor(x/80)
function index(o){
 const w=o.w??o.r,d=o.d??o.r
 for(let x=o.x-w;x<o.x+w+80;x+=80)for(let z=o.z-d;z<o.z+d+80;z+=80){const k=key(x,z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(o)}
}
for(const o of [...town,{x:refuge.x,z:refuge.z,w:refuge.size.d+10,d:refuge.size.w+10},{x:0,z:0,r:52},...woods,...lights,{x:readingSpot.x-24,z:readingSpot.z-6,r:12},...rocks.map(o=>({...o,z:o.z+FIELD})),
 {x:-86,z:78,w:19,d:40},
 ...interior.map(o=>({...o,x:o.x+111,z:o.z-1536})),
 {x:-289,z:-1424,w:9,d:292},{x:381,z:-1424,w:9,d:292},
 {x:46,z:-1710,w:343,d:8},{x:-157,z:gateZ,w:144,d:10},{x:203,z:gateZ,w:190,d:10}])index(o)
const empty=[]
function push(p,o){
 const a=p.x-o.x,b=p.z-o.z
 if(o.r){const d=hypot(a,b);if(d>=o.r-1e-6)return;p.x=o.x+(d?a/d:1)*o.r;p.z=o.z+(d?b/d:0)*o.r;return}
 const X=o.w-abs(a),Z=o.d-abs(b)
 if(X<=1e-6||Z<=1e-6)return
 if(X<Z)p.x=o.x+(a<0?-o.w:o.w);else p.z=o.z+(b<0?-o.d:o.d)
}
export function worldFree(x,z,obstacle=null){
 const p={x:clamp(x,-worldWidth,worldWidth),z:clamp(z,-1698,3552)}
 for(let i=0;i<5;i++){
  const a=p.x,b=p.z
  if(obstacle?.privateBath&&p.x< -147&&p.x> -300&&p.z> -1620&&p.z< -1428){p.x=-146;p.z=-1522}
  for(const o of cells.get(key(p.x,p.z))??empty)push(p,o)
  if(obstacle?.r)push(p,obstacle)
  p.x=clamp(p.x,-worldWidth,worldWidth);p.z=clamp(p.z,-1698,3552)
  if(p.x===a&&p.z===b)break
 }
 return p
}
export function worldStep(u,v,dx,dz,step,obstacle=null,lift=0){
 const len=hypot(dx,dz);let p={x:u,z:v}
 if(!len||step<=0||!Number.isFinite(step))return p
 const count=min(1024,Math.ceil(step/3)),stride=step/count
 const base=worldHeight(u,v)+lift
 for(let i=0;i<count;i++){
  const a=dx/len*stride,b=dz/len*stride
  const up=worldHeight(p.x,p.z)
  const q=worldFree(p.x+a,p.z+b,obstacle)
  if(hypot(q.x-p.x,q.z-p.z)>stride+.001||worldHeight(q.x,q.z)>max(up+3,base+.01))break
  p=q
 }
 return p
}
function clear(a,b,obstacle){
 // A diagonal can clip a door jamb for less than one sampling interval.
 // Intersect the full segment with every room slab before simplifying it.
 if(min(a.z,b.z)<gateZ){
  const dx=b.x-a.x,dz=b.z-a.z
  for(const o of interior){
   const x=o.x+HOME.x-a.x,z=o.z+HOME.z-a.z,w=o.w-1e-6,d=o.d-1e-6
   if(!dx&&abs(x)>=w||!dz&&abs(z)>=d)continue
   const l=dx?(x-w)/dx:-Infinity,r=dx?(x+w)/dx:Infinity
   const t=dz?(z-d)/dz:-Infinity,u=dz?(z+d)/dz:Infinity
   if(max(0,min(l,r),min(t,u))<min(1,max(l,r),max(t,u)))return false
  }
 }
 const n=Math.ceil(hypot(b.x-a.x,b.z-a.z)/2)
 let h=worldHeight(a.x,a.z)
 for(let i=1;i<=n;i++){
  const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n,q=worldFree(x,z,obstacle),y=worldHeight(x,z)
  if(abs(q.x-x)+abs(q.z-z)>.01||y>h+3)return false
  h=y
 }
 return true
}
// Shortcuts cover open paths. Only build a local navigation search around obstructions.
function leg(start,end,obstacle){
 if(clear(start,end,obstacle))return [end]
 // The apartment has tighter passages than the outdoor grid. Reuse its
 // furniture-aware visibility graph up to the last paving stone at the gate.
 if(atHome(start.x,start.z)&&atHome(end.x,end.z)){
  const local=obstacle?.r?{...obstacle,x:obstacle.x-HOME.x,z:obstacle.z-HOME.z}:obstacle
  const path=roomRoute(start.x-HOME.x,start.z-HOME.z,end.x-HOME.x,end.z-HOME.z,'home',local)
   .map(q=>({x:q.x+HOME.x,z:q.z+HOME.z}))
  if(path.length&&hypot(end.x-path.at(-1).x,end.z-path.at(-1).z)<.01&&path.every((q,i)=>clear(i?path[i-1]:start,q,obstacle)))return path
 }
 const grid=8,seen=new Set(),queue=[start],prev=[-1],dirs=[[0,1],[0,-1],[-1,0],[1,0]]
 for(let i=0;i<queue.length&&i<16000;i++){
  const a=queue[i]
  if(i&&hypot(a.x-end.x,a.z-end.z)<135&&clear(a,end,obstacle)){
   const path=[end];let j=i
   while(j>0){path.push(queue[j]);j=prev[j];while(prev[j]>=0&&clear(queue[prev[j]],path.at(-1),obstacle))j=prev[j]}
   return path.reverse()
  }
  for(const [u,v] of dirs){
   const x=a.x+u*grid,z=a.z+v*grid,k=round(x)*8192+round(z)
   if(seen.has(k)||abs(x-start.x)>max(215,abs(end.x-start.x)+160)||abs(z-start.z)>max(215,abs(end.z-start.z)+160))continue
   const p={x,z};if(!clear(a,p,obstacle))continue
   seen.add(k);queue.push(p);prev.push(i)
  }
 }
 return []
}
const routeMarks=[gateZ-20,gateZ+32,-920,-720,-490,-166,-114,-61,61,114,166,485]
for(let z=600;z<2730;z+=72)routeMarks.push(z)
routeMarks.push(2760,2810,2860,crossing-65,crossing-44,crossing-32,crossing+32,crossing+65,3080,3130,3180,3240,3290,pathEnd)
export function worldRoute(x,z,X,Z,obstacle=null){
 const end=worldFree(X,Z,obstacle),path=[],a={x,z}
 const way=[]
 const localStreet=abs(x)>420&&abs(end.x)>420&&x*end.x>0&&max(abs(z),abs(end.z))<=320
 const acrossBridge=min(z,end.z)<crossing-32&&max(z,end.z)>crossing+32&&max(abs(x),abs(end.x))<150
 const through=!localStreet&&(abs(end.z-z)>=280||acrossBridge||atHome(x,z)!==atHome(end.x,end.z)||
  (min(z,end.z)>crossing&&abs(end.z-z)>85&&max(abs(x),abs(end.x))<105))
 if(localStreet){
  for(const k of [-255,0,255])if(k>min(z,end.z)&&k<max(z,end.z))way.push({x:Math.sign(x)*ringX,z:k})
 }else if(through){
  for(const k of routeMarks)if(k>min(z,end.z)&&k<max(z,end.z))way.push({x:trail(k),z:k})
 }
 if(z>end.z)way.reverse()
 for(const b of [...way,end]){const segment=leg(path.at(-1)??a,b,obstacle);if(!segment.length)return [];path.push(...segment)}
 return path
}
export function canReach(x,z,resident){
 return !!resident&&hypot(resident.x-x,resident.z-z)<=72&&clear({x,z},resident,null)
}
