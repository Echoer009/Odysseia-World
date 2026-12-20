import {test,expect} from 'bun:test'
import {houses,refuge,winterHouses} from './town.js'
import {openWater,bridgeX,bridgeZ} from './meadow.js'
import {climate,weatherAt,seasonAt} from './weather.js'
import {crossing,fieldGrowth,gateZ,pathEnd,readingSpot,ringX,sideStreet,trackDistance,trail,worldFree,worldHeight,worldRoute,worldStep} from './world-space.js'
import {createWorldLife} from './world-life-plan.js'
const {abs,hypot}=Math
const sh=(month,day,minute)=>new Date(Date.UTC(2026,month-1,day,-8,minute))

test('winter precipitation is snow, including when leaving a forced storm; summer still gets rain',()=>{
 const live=climate('local','storm',true)
 expect(live.update(0,0,sh(7,1,0)).rain).toBeGreaterThan(0)
 live.set('local','auto')
 for(const month of [12,1,2]){
  let flakes=0,clear=0,rain=0
  for(let m=0;m<1440;m++){
   const date=sh(month,25,m),forecast=weatherAt(date),air=live.update(m+1,0,date)
   rain+=forecast.rain+forecast.storm+air.rain+air.wet+air.flash+air.storm
   if(air.snow>.3&&forecast.snow>.3)flakes++
   if(air.snow===0&&air.cloud<.3)clear++
  }
  expect(rain).toBe(0);expect(flakes).toBeGreaterThan(0);expect(clear).toBeGreaterThan(0)
 }
 expect(Array.from({length:1440},(_,i)=>weatherAt(sh(7,2,i))).some(w=>w.rain>.6)).toBe(true)
})

test('the gate-to-blanket trail is clear on both shoulders, with no tall grass on its centre',()=>{
 const errors=[]
 for(let z=gateZ;z<=pathEnd;z++)for(const dx of [-6,0,6]){
  const x=trail(z)+dx,p=worldFree(x,z)
  if(hypot(p.x-x,p.z-z)>.01||fieldGrowth(x,z)>0)errors.push({x,z})
 }
 expect(errors.slice(0,4)).toEqual([])
 expect(worldHeight(trail(crossing),crossing)).toBe(4)
 expect(fieldGrowth(160,1960)).toBeGreaterThan(0)
 expect(fieldGrowth(160,1960)).toBeLessThan(fieldGrowth(160,2660))
 expect(fieldGrowth(160,2660)).toBeGreaterThan(.9)
})

test('navigation follows both abutments and the trail to the reading spot in both directions',()=>{
 let x=0,z=490
 for(const end of [readingSpot,{x:0,z:490}]){
  const route=worldRoute(x,z,end.x,end.z)
  expect(route.at(-1)).toEqual(end)
  let deck=false,maxOutside=0
  for(const q of route){
   const dx=q.x-x,dz=q.z-z,d=hypot(dx,dz),p=worldStep(x,z,dx,dz,d)
   expect(hypot(p.x-q.x,p.z-q.z)).toBeLessThan(.01)
   for(let i=0;i<d;i++){
    const a=x+dx*i/d,b=z+dz*i/d
    if(abs(b-crossing)<1&&worldHeight(a,b)>3.9)deck=true
    maxOutside=Math.max(maxOutside,trackDistance(a,b))
   }
   x=q.x;z=q.z
  }
  expect(deck).toBe(true);expect(maxOutside).toBe(0)
 }
 const visitor=createWorldLife().update(Date.UTC(2027,0,4,-8,805))
 expect(visitor.kind).toBe('cocoa');expect(visitor.posture).toBe('stand');expect([visitor.x,visitor.z]).toEqual([readingSpot.x,readingSpot.z])
})

test('the three side streets on both sides join a traversable curved return lane',()=>{
 for(const sign of [-1,1]){
  const points=[]
  for(const z of [-293,0,293])for(let x=430;x<=471;x++)points.push([x*sign,z])
  for(let z=-255;z<=255;z++)points.push([ringX*sign,z])
  for(let i=0;i<=90;i++)for(const s of [-1,1]){
   const angle=i*Math.PI/180
   points.push([(471+38*Math.cos(angle))*sign,(255+38*Math.sin(angle))*s])
  }
  expect(points.every(([x,z])=>{const q=worldFree(x,z);return sideStreet(x,z)<0&&hypot(x-q.x,z-q.z)<.01})).toBe(true)
  const route=worldRoute(sign*ringX,-255,sign*ringX,255)
  expect(route.length).toBeGreaterThan(0);expect(route.every(q=>abs(q.x)>480)).toBe(true)
 }
})


test('both promenades and every front step stay accessible around the rebuilt blocks',()=>{
 const blocked=[]
 for(const x of [-320,320])for(let z=-293;z<=293;z++){
  const p=worldFree(x,z)
  if(p.x!==x||p.z!==z)blocked.push([x,z])
 }
 expect(blocked).toEqual([])
 for(const [i,[x,z,w,d]] of winterHouses.entries()){
  expect(worldFree(x,z)).not.toEqual({x,z})
  for(const [u,v,a,b] of winterHouses.slice(i+1)){
   expect(abs(x-u)>=(w+a)*.5+16||abs(z-v)>=(d+b)*.5+18).toBe(true)
  }
 }
 for(const l of houses){
  const u=l.size.door,v=l.size.d+30,x=l.x+u*l.fz+v*l.fx,z=l.z-u*l.fx+v*l.fz
  expect(worldFree(x,z)).toEqual({x,z})
  expect(worldFree(x-15*l.fx,z-15*l.fz)).not.toEqual({x:x-15*l.fx,z:z-15*l.fz})
 }
 expect(worldFree(refuge.x,refuge.z)).not.toEqual({x:refuge.x,z:refuge.z})
})


test('season boundaries use Shanghai midnight and automatic summer never snows',()=>{
 for(const [month,previous,current] of [[3,'winter','spring'],[6,'spring','summer'],[9,'summer','autumn'],[12,'autumn','winter']]){
  const midnight=+sh(month,1,0)
  expect(seasonAt(midnight-1)).toBe(previous)
  expect(seasonAt(midnight)).toBe(current)
 }
 const noon=m=>climate('local','clear',true).update(0,0,sh(m,3,720)).sun.y
 expect(noon(12)).toBeLessThan(noon(4));expect(noon(4)).toBeLessThan(noon(7))
 for(let i=0;i<1440;i+=5)expect(weatherAt(sh(7,3,i)).snow).toBe(0)
})

test('winter ice removes both margins from the live stream but not the channel',()=>{
 expect(openWater(bridgeX,bridgeZ,true)).toBe(true)
 for(const side of [-1,1]){
  const water=Array.from({length:55},(_,i)=>bridgeZ+i*side).filter(z=>openWater(bridgeX,z,false))
  expect(water.length).toBeGreaterThan(9)
  expect(water.filter(z=>!openWater(bridgeX,z,true)).length).toBeGreaterThan(2)
 }
})

test('a fair post-holiday winter outing follows the shared snowy walk and stops for cocoa, not a picnic',()=>{
 const life=createWorldLife(),actions=new Set()
 for(let s=47860;s<47948;s+=2){
  const r=life.update(Date.UTC(2027,0,4,-8,0,s))
  expect(r.zone).toBe('01');expect(r.interest).toBe('snow');expect(r.posture).toBe('stand')
  actions.add(r.kind)
 }
 expect([...actions]).toEqual(['watch','walk','cocoa'])
})
