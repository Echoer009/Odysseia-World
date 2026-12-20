import {test,expect} from 'bun:test'
import {worldFree,worldStep,worldHeight,worldRoute,gateZ} from './world-space.js'
import {springControl} from './movement.js'
import {climate} from './weather.js'
import {createWorldAuth} from './world-auth.js'
import {startWorld} from './world-server.js'
import {createWorldClient} from './world-client.js'

test('walk from inside the home out the gate, around the plaza to the meadow, then back',()=>{
 let x=104,z=-1506
 for(const [X,Z] of [[12,122],[0,3072],[104,-1506]]){
  const path=worldRoute(x,z,X,Z)
  expect(path.length).toBeGreaterThan(1)
  for(const step of path){
   const p=worldStep(x,z,step.x-x,step.z-z,Math.hypot(step.x-x,step.z-z))
   expect(Math.hypot(p.x-step.x,p.z-step.z)).toBeLessThan(.01)
   x=p.x;z=p.z
  }
  expect(Math.hypot(x-X,z-Z)).toBeLessThan(.01)
 }
 expect(worldStep(0,gateZ-18,0,1,36).z).toBeCloseTo(gateZ+18)
 expect(worldStep(45,gateZ-18,0,1,36).z).toBeLessThan(gateZ)
 expect(worldHeight(0,1200)).toBeGreaterThan(20)
 expect(worldHeight(0,3100)).toBe(0)
})
test('the resident can leave the narrow desk corner without crossing a partition',()=>{
 let x=-71,z=-1485
 const path=worldRoute(x,z,66,62)
 expect(path.length).toBeGreaterThan(1)
 for(const q of path){
  const p=worldStep(x,z,q.x-x,q.z-z,Math.hypot(q.x-x,q.z-z))
  expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeLessThan(.01)
  x=q.x;z=q.z
 }
})
test('a step blocks a walker; jumping reaches the real roof; falling cannot tunnel through a wall',()=>{
 let x=95,z=1070
 expect(worldStep(x,z,1,0,10).x).toBeLessThan(97)
 for(const target of [112,144,176,208,242]){
  const p=worldStep(x,z,1,0,target-x,null,35)
  expect(p.x).toBeCloseTo(target);x=p.x
 }
 expect(worldHeight(x,z)).toBe(55)
 const land=worldStep(x,z,0,1,58)
 expect(land.z).toBeCloseTo(1128);expect(worldHeight(x,land.z)).toBeLessThan(55)
 expect(worldStep(0,90,0,-1,180,null,42).z).toBeGreaterThan(51)
 const bath=worldFree(-224,-1541,{privateBath:true});expect(bath.x).toBeGreaterThan(-147)
})
test('a late join samples the shared airborne arc, contact, release and landing',()=>{
 const a=springControl(),p={u:10,v:47},npc={x:10,z:7,turn:0}
 a.replay(555,1,true,npc)
 expect(a.sample(p,555).v).toBeCloseTo(47)
 const approach=a.sample(p,555.24);expect(approach.v).toBeCloseTo(27.075);expect(approach.lift).toBeGreaterThan(20)
 expect(a.sample(p,556).carried).toBe(true)
 expect(a.sample(p,557.9).v).toBeGreaterThan(12)
 expect(a.sample(p,559)).toBe(p)
})
test('world lighting uses the same Shanghai clock as the score',()=>{
 const date=new Date('2026-12-25T12:00:00Z'),air=climate('local','auto',true).update(0,0,date)
 expect(air.hour).toBeCloseTo(20);expect(air.dark).toBe(1)
})
test('real world entry serves module graph, denies unauthenticated socket, admits a member to concert and sends greeting',async()=>{
 let now=Date.parse('2026-12-25T12:00:04Z')
 const auth=createWorldAuth({dev:true,env:{}}),srv=startWorld({port:0,auth,net:{clock:()=>now,residentMs:60}})
 const base=srv.server.url.origin,url=base.replace('http','ws')+'/ws'
 let client
 try{
  const page=await fetch(base),html=await page.text()
  expect(html).toContain('world-game.js')
  expect(html).toMatch(/<aside[^>]*id="cameraTools"[^>]* hidden>/)
  const entry=html.match(/<script type="module" src="(world-game\.js\?v=[a-f0-9]{12})"/ )?.[1]
  expect(entry).toBeDefined()
  const imports=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports
  const renderer=imports['./scene.js']
  const rendererSource=await (await fetch(new URL(renderer,base))).text()
  expect(renderer).toBe('./scene.js?v='+new Bun.CryptoHasher('sha256').update(rendererSource).digest('hex').slice(0,12))
  const modules=new Set([entry,'gpu.js'])
  for(const name of modules){
   const resp=await fetch(base+'/'+name);expect([name,resp.status]).toEqual([name,200]);const body=await resp.text()
   if(/^world-(game|client)\.js/.test(name)){
    const hash=new Bun.CryptoHasher('sha256').update(body).digest('hex').slice(0,12)
    expect(name).toEndWith('?v='+hash)
   }
   for(const m of body.matchAll(/(?:from\s*|import\()['"]\.\/([^'"/]+\.js(?:\?v=[a-f0-9]+)?)['"]/g))if(m[1]!=='susuki-client.js')modules.add(m[1])
  }
  expect([...modules].some(name=>name.startsWith('world-client.js?v='))).toBe(true)
  expect(modules.size).toBeGreaterThan(24)
  for(const secret of ['world-auth.js','world-net.js','world-server.js','game.js','server.js','index.html'])expect((await fetch(base+'/'+secret)).status).toBe(404)
  const denied=await new Promise(resolve=>{const ws=new WebSocket(url,{headers:{Origin:base}});ws.onopen=()=>{resolve(false);ws.close()};ws.onerror=()=>resolve(true);ws.onclose=()=>resolve(true)})
  expect(denied).toBe(true)
  const login=await fetch(base+'/api/auth/dev-login?next=/',{redirect:'manual'})
  const cookie=login.headers.get('set-cookie').split(';')[0]
  class Signed extends WebSocket{constructor(url){super(url,{headers:{Origin:base,Cookie:cookie}})}}
  client=createWorldClient({url,WebSocket:Signed})
  const welcome=await client.ready;expect(welcome.resident.kind).toBe('piano');expect(welcome.resident.score).toBe('silent-night')
  expect(welcome.resident.phase).toBeCloseTo(4)
  expect(Math.hypot(welcome.x-welcome.resident.x,welcome.z-welcome.resident.z)).toBeLessThan(73)
  expect(await (await fetch(base+'/internal/location')).json()).toEqual({location:'plaza'})
  now+=30000;await Bun.sleep(200);expect(client.resident.greeting).toBe('祝大家节日快乐！')
  now+=15000;await Bun.sleep(200);expect(client.resident.greeting).toBeFalsy()
 }finally{client?.close();srv.stop()}
})

test('empty server advances to the current resident for the card and again on first connection',async()=>{
 let now=Date.parse('2026-12-25T04:00:00Z') // lunch, at home
 const auth=createWorldAuth({dev:true,env:{}}),srv=startWorld({port:0,auth,net:{clock:()=>now,tickMs:1e8}})
 const base=srv.server.url.origin
 let client
 try{
  const card=async()=>await (await fetch(base+'/internal/location')).json()
  expect(await card()).toEqual({location:'home'})
  now=Date.parse('2026-12-25T07:04:00Z')
  expect(await card()).toEqual({location:'plaza'})
  now=Date.parse('2026-12-25T13:40:00Z')
  const login=await fetch(base+'/api/auth/dev-login?next=/',{redirect:'manual'})
  const cookie=login.headers.get('set-cookie').split(';')[0]
  class Signed extends WebSocket{constructor(url){super(url,{headers:{Origin:base,Cookie:cookie}})}}
  client=createWorldClient({url:base.replace('http','ws')+'/ws',WebSocket:Signed})
  const first=await client.ready
  expect(first.resident.kind).toBe('bath');expect(first.world).toBe('home')
  expect(first.x).toBeGreaterThanOrEqual(-147)
  expect(await card()).toEqual({location:'home'})
 }finally{client?.close();srv.stop()}
})
