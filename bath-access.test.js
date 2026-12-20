import {test,expect} from 'bun:test'
import {freePoint,destination,route,advance,canEmbrace,homeObstacle,outsideBath} from './movement.js'
import {activitySpots,rooms} from './maps.js'

const bath=rooms.bath
const [l,t,r,b]=bath
const clearR=r+12
const inBath=(x,z)=>x>=l&&x<=clearR&&z>=t&&z<=b
const obstacle={privateBath:true}

test('homeObstacle maps resident kinds to bath, sleep and body circle',()=>{
 expect(homeObstacle({kind:'bath',x:10,z:20})).toEqual({privateBath:true})
 expect(homeObstacle({kind:'sleep',x:10,z:20})).toBe(null)
 expect(homeObstacle({kind:'idle',x:10,z:20})).toEqual({x:10,z:20,r:20})
 for(const kind of ['bath','idle']){
  expect(freePoint(10,20,'25',homeObstacle({kind,x:10,z:20}))).toEqual(freePoint(10,20,'25'))
 }
})

test('outsideBath keeps outside points and places interior points safely outside',()=>{
 expect(outsideBath(35,9)).toEqual({x:35,z:9})
 const door=outsideBath(-262,0)
 expect(inBath(door.x,door.z)).toBe(false)
 expect(freePoint(door.x,door.z,'home')).toEqual(door)
 expect(door.z).toBe(14)
 const spots=[[-350,0],[-300,-40],[-275,100],[-399,105],[-300,0],...Object.values(activitySpots).filter(p=>inBath(p.x,p.z)).map(p=>[p.x,p.z])]
 for(const [x,z] of spots){
  const p=outsideBath(x,z)
  expect(inBath(p.x,p.z)).toBe(false)
  expect(freePoint(p.x,p.z,'home')).toEqual(p)
 }
})

test('freePoint and destination block the whole bathroom for clicks',()=>{
 for(const [x,z] of [[-350,0],[-300,-60],[-275,100],[-360,20]]){
  const p=freePoint(x,z,'home',obstacle)
  expect(inBath(p.x,p.z)).toBe(false)
  expect(freePoint(p.x,p.z,'home')).toEqual(p)
  const stop=destination(-250,-100,x,z,'home',obstacle)
  expect(inBath(stop.x,stop.z)).toBe(false)
  expect(freePoint(stop.x,stop.z,'home')).toEqual(stop)
 }
 const stop=destination(-250,0,-350,0,'home',obstacle)
 expect(inBath(stop.x,stop.z)).toBe(false)
 expect(stop.x).toBeGreaterThanOrEqual(clearR)
 // The old circle API is unchanged on other maps.
 expect(freePoint(-350,0,'25',obstacle)).toEqual(freePoint(-350,0,'25'))
})

test('advance cannot walk into the bathroom and route stays out without polluting cache',()=>{
 let p={x:-250,z:0}
 for(let i=0;i<200;i++){
  p=advance(p.x,p.z,-1,0,1.6,{x:-350,z:0},'home',false,obstacle)
  expect(inBath(p.x,p.z)).toBe(false)
 }
 expect(p.x).toBeGreaterThanOrEqual(clearR)
 // Static navigation cache still allows the old bath destination without a resident.
 expect(route(-250,0,-350,0,'home')).toEqual([{x:-350,z:0}])
 const path=route(-250,0,-350,0,'home',obstacle)
 expect(path.length).toBeGreaterThan(0)
 expect(inBath(path.at(-1).x,path.at(-1).z)).toBe(false)
 for(const q of path)expect(inBath(q.x,q.z)).toBe(false)
 expect(route(-250,0,-350,0,'home')).toEqual([{x:-350,z:0}])
})

test('canEmbrace rejects bath and sleep residents and privateBath',()=>{
 const base={x:35,z:9,turn:0}
 expect(canEmbrace(base.x,base.z+23,{...base,kind:'idle'})).toBe(true)
 expect(canEmbrace(base.x,base.z+23,{...base,kind:'bath'})).toBe(false)
 expect(canEmbrace(base.x,base.z+23,{...base,kind:'sleep'})).toBe(false)
 expect(canEmbrace(base.x,base.z+23,{...base,kind:'idle'},obstacle)).toBe(false)
})
