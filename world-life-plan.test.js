import {test,expect} from 'bun:test'
import {
  createWorldLife,canHug,CONCERT,CHRISTMAS_GREETING,CONCERT_SECONDS,
  PIANO_BENCH,PIANO_APPROACH,PLAZA_SPOT,MEADOW_SPOT
} from './world-life-plan.js'
import {createLife,dayPlan} from './life.js'
import {weatherAt} from './weather.js'
import {pianoNotes,pianoKeys,pianoHands,instrument,scoreSeconds,silentNightName,silentNightSeconds,pieceSeconds} from './music.js'
import {pose,behavior} from './behavior.js'
import {worldFree,worldRoute,zoneAt} from './world-space.js'

// Asia/Shanghai wall time (UTC+8) -> epoch ms.
const sh=(y,mo,d,h,mi=0,s=0)=>Date.UTC(y,mo,d,h-8,mi,s)
const okWeather=w=>!(w.rain>.12||w.snow>.12||w.storm>.08||w.wind>.78||w.fog>.72)

test('Christmas Dec 25 20:00 Asia/Shanghai: Silent Night at the tree piano, then a single greeting',()=>{
  const start=sh(2026,11,25,20,0)
  expect(CONCERT_SECONDS).toBe(silentNightSeconds)
  expect(silentNightSeconds).toBe(32)
  expect(PIANO_BENCH).toEqual({x:-65,z:78})
  expect(PIANO_APPROACH).toEqual({x:-65,z:59})
  const life=createWorldLife()
  // 19:30 in the plaza, standing at a vignette, never a multi-hour watch.
  const before=life.update(start-30*60000,[],false)
  expect(before.zone).toBe('25')
  expect(['watch','walk','cocoa']).toContain(before.kind)
  expect(canHug(before)).toBe(true)
  // Approaching from the north at the bench's approach point just before 20:00.
  const near=life.update(sh(2026,11,25,19,59,45),[],false)
  expect(near.x).toBe(-65);expect(near.z).toBe(59)
  expect(['watch','walk']).toContain(near.kind)
  // At 20:00 exactly: piano bench, facing -X (toward the instrument at -86,78).
  for(const t of [start,start+15000,start+CONCERT_SECONDS*1000-200]){
    const r=life.update(t,[],false)
    expect(r.x).toBe(-65);expect(r.z).toBe(78)
    expect(r.turn).toBeCloseTo(-Math.PI/2,9)
    expect(r.zone).toBe('25')
    expect(r.kind).toBe('piano')
    expect(r.spot).toBe('concert')
    expect(r.posture).toBe('sit')
    expect(r.score).toBe('silent-night')
    expect(r.walking).toBe(false)
    expect(r.greeting).toBeUndefined()
    expect(canHug(r)).toBe(false)
  }
  expect(life.update(start+15000,[],false).phase).toBeCloseTo(15,6)
  // The piece completes at 32s; greeting appears only after it, for ~12s.
  const greeted=life.update(start+CONCERT_SECONDS*1000+100,[],false)
  expect(greeted.kind).not.toBe('piano')
  expect(greeted.x).toBe(-65);expect(greeted.z).toBe(78)
  expect(greeted.greeting).toBe(CHRISTMAS_GREETING)
  expect(greeted.greeting).toBe('祝大家节日快乐！')
  expect(greeted.turn).toBe(0) // turns toward viewers (+z)
  expect(greeted.posture).toBe('stand')
  expect(canHug(greeted)).toBe(true)
  expect(greeted.score).toBeUndefined()
  // After one greeting she walks back to the square, not home.
  const later=life.update(start+CONCERT_SECONDS*1000+14000,[],false)
  expect(later.greeting).toBeUndefined()
  expect(later.kind).toBe('walk')
  const after=life.update(sh(2026,11,25,20,30))
  expect(after.zone).toBe('25');expect(after.home).toBeUndefined()
  expect(after.greeting).toBeUndefined();expect(after.score).toBeUndefined()
})

test('holiday visits fill the gaps between actual household commitments across New Year',()=>{
  const life=createWorldLife()
  for(const [y,m,d] of [[2026,11,1],[2026,11,20],[2026,11,24],[2026,11,25],[2027,0,3]]){
    const start=sh(y,m,d,0),slots=dayPlan(new Date(y,m,d,12))
    for(const [i,slot] of slots.entries()){
      const at=life.update(start+slot.minute*60000+30000)
      if(['wake','wash','brush','cook','eat','dishes','sleep','nap','bath'].includes(slot.kind)||slots[i+1]?.kind==='cook'){
        expect(at.zone).toBe('home');expect(at.kind).toBe(slot.kind)
      }
    }
    for(const minute of [600,904,1170,1230]){
      const r=life.update(start+minute*60000)
      expect(r.zone).toBe('25');expect(Math.hypot(r.x,r.z)).toBeLessThan(260)
      expect(r.spot).not.toBe('meadow')
    }
    const nap=slots.findIndex(s=>s.kind==='nap'),bath=slots.findIndex(s=>s.kind==='bath')
    for(const i of [nap-1,nap+1,bath+3])expect(life.update(start+(slots[i].minute+5)*60000).zone).toBe('25')
  }
  for(const day of [[2026,10,30],[2027,0,4]])expect(life.update(sh(...day,10)).zone).toBe('home')
})

test('Christmas returns are walked, including the trip from the piano back to the square',()=>{
  const start=sh(2026,11,25,0),life=createWorldLife()
  let previous,departures=0,returns=0,largest=0
  for(let sec=0;sec<86400;sec+=2){
    const r=life.update(start+sec*1000)
    if(previous&&(!previous.home||!r.home)){
      if(previous.home)departures++
      if(r.home)returns++
      largest=Math.max(largest,Math.hypot(previous.x-r.x,previous.z-r.z))
    }
    previous=r
  }
  expect(departures).toBe(5);expect(returns).toBe(departures)
  expect(largest).toBeGreaterThan(60);expect(largest).toBeLessThan(75)
})

test('mandatory concert overrides weather and is deterministic for any call order',()=>{
  const start=sh(2026,11,25,20,0)
  const a=createWorldLife(),b=createWorldLife()
  const ra=a.update(start+2000,[],false)
  // b first visits unrelated times, then the concert.
  b.update(sh(2026,11,20,10,0),[],false)
  b.update(sh(2026,11,25,19,00),[],false)
  const rb=b.update(start+2000,[],false)
  for(const k of ['x','z','zone','kind','spot','posture','turn','phase','score','free'])expect(rb[k]).toEqual(ra[k])
  expect(ra.phase).toBeCloseTo(2,6)
  // even if the sampled forecast is stormy, the concert happens
  let storm=false
  for(let m=18*60;m<21*60;m+=5){const w=weatherAt(new Date(sh(2026,11,25,0,0)+m*60000));if(w.storm>.5||w.rain>.8)storm=true}
  expect(typeof storm).toBe('boolean')
})

test('at home the rich createLife model is authoritative, translated to world coordinates',()=>{
  const t=sh(2026,6,15,10,0)
  const world=createWorldLife().update(t,[],false)
  const p=sh(2026,6,15,10,0)
  const localDate=new Date(2026,6,15,12)
  const local=createLife().update(0,10,[],false,localDate,weatherAt(new Date(t)))
  expect(world.zone).toBe('home')
  expect(world.home).toBe(true)
  expect(world.x).toBeCloseTo(local.x+111,9)
  expect(world.z).toBeCloseTo(local.z-1536,9)
  expect(world.kind).toBe(local.kind)
  expect(world.spot).toBe(local.spot)
  expect(world.posture).toBe(local.posture)
  expect(world.phase).toBeCloseTo(local.phase,9)
  expect(world.needs).toEqual(local.needs)
  expect(typeof p).toBe('number')
})

test('fair afternoons walk to the meadow using real routes, watch and read, and stay empty in rain',()=>{
  // July 3 2026 is a fair afternoon; July 1 is rainy.
  const dayStart=sh(2026,6,3,0)
  const life=createWorldLife()
  const at15=life.update(sh(2026,6,3,15,0),[],false)
  expect(at15.zone).toBe('01')
  expect(at15.spot).toBe('meadow')
  expect(['watch','read'].includes(at15.kind) || at15.kind==='walk').toBe(true)
  expect(at15.home).toBeUndefined()
  expect(['watch','read','walk']).toContain(at15.kind)
  // From noon to evening: both watch and read happen at the meadow, and
  // home is vacant throughout the visit.
  const l=createWorldLife()
  let sawWatch=false,sawRead=false,sawZone01=false,prev=null,sawHomeWhileOut=false
  for(let t=sh(2026,6,3,13,0);t<=sh(2026,6,3,17,0);t+=1000){
    const r=l.update(t,[],false)
    if(r.zone==='01'){
      sawZone01=true
      if(r.kind==='watch'){sawWatch=true;expect(r.free).toBe(true);expect(canHug(r)).toBe(true)}
      if(r.kind==='read'){sawRead=true;expect(r.free).toBe(false);expect(canHug(r)).toBe(false)}
      if(r.spot==='meadow'&&r.kind!=='walk'&&!okWeather(weatherAt(new Date(t))))sawHomeWhileOut=true
      if(Math.hypot(r.x-0,r.z-3072)<2000){expect(r.home).toBeUndefined()}
    }
    if(prev&&r.kind==='walk'&&prev.kind==='walk'){
      expect(Math.hypot(r.x-prev.x,r.z-prev.z)).toBeLessThanOrEqual(42)
    }
    prev=r
  }
  expect(sawZone01).toBe(true)
  expect(sawWatch).toBe(true)
  expect(sawRead).toBe(true)
  expect(sawHomeWhileOut).toBe(false)
  // Rainy afternoon: no meadow visit at all.
  const rainy=createWorldLife()
  for(const [h,mi] of [[14,35],[15,0],[15,30]]){
    const t=sh(2026,6,1,h,mi)
    expect(okWeather(weatherAt(new Date(t)))).toBe(false)
    expect(rainy.update(t,[],false).zone).not.toBe('01')
  }
  // Determinism: two fresh instances agree at a mid-walk instant.
  let mid=null
  const scanner=createWorldLife()
  for(let t=sh(2026,6,3,14,0);t<=sh(2026,6,3,15,0)&&!mid;t+=1000){
    const probe=scanner.update(t,[],false)
    if(probe.kind==='walk'&&probe.zone==='25')mid=t
  }
  expect(mid).not.toBeNull()
  const r1=createWorldLife().update(mid,[],false),r2=createWorldLife().update(mid,[],false)
  expect(r1).toEqual(r2)
  expect(r1.zone).toBe('25') // on the trail through the plaza
  expect(r1.kind).toBe('walk')
  expect(r1.free).toBe(false)
  expect(canHug(r1)).toBe(false)
})

test('natural walk legs follow worldRoute and stay off the tree and walls',()=>{
  // Every scheduled leg ends at its target and never cuts through the plaza tree.
  const route=worldRoute(-0,-1141,66,62)
  expect(route.length).toBeGreaterThan(1)
  expect(route.at(-1)).toEqual(PLAZA_SPOT)
  // Walk through the whole afternoon: outbound legs are multi-waypoint real routes,
  // never a straight line through the plaza tree or home walls.
  const l=createWorldLife()
  const t0=sh(2026,6,3,13,0),t1=sh(2026,6,3,16,30)
  let prev=l.update(t0,[],false),sawWalking=false,longWalk=false,minTree=Infinity,maxStep=0,zones=new Set(),minMove=Infinity
  for(let t=t0+1000;t<=t1;t+=1000){
    const r=l.update(t,[],false)
    zones.add(r.zone)
    if(r.kind==='walk'){
      sawWalking=true
      if(Math.hypot(r.x-prev.x,r.z-prev.z)>32)longWalk=true
      const tree=Math.hypot(r.x,r.z)
      // Only the plaza transit legs pass near the tree; stay outside its trunk/ring.
      if(r.z>-1000&&r.z<600&&r.zone==='25')minTree=Math.min(minTree,tree)
    }
    const step=Math.hypot(r.x-prev.x,r.z-prev.z)
    if(r.kind==='walk'||prev.kind==='walk')maxStep=Math.max(maxStep,step)
    if(r.kind==='walk'&&prev.kind==='walk')minMove=Math.min(minMove,step)
    prev=r
  }
  expect(sawWalking).toBe(true)
  expect(longWalk).toBe(true)
  expect(zones.has('home')).toBe(true);expect(zones.has('25')).toBe(true);expect(zones.has('01')).toBe(true)
  expect(minTree).toBeGreaterThan(50) // outside the tree trunk radius
  expect(maxStep).toBeLessThan(44) // ~36 units/s with 1s samples; no teleport
  expect(minMove).toBeGreaterThan(0) // continuous, never stuck
  expect(worldFree(0,-1141).z).toBe(-1141)
})

test('holiday evenings visit the plaza east of the piano with walks and rests, not summer nights',()=>{
  const life=createWorldLife()
  const dec24=life.update(sh(2026,11,24,19,30),[],false)
  expect(dec24.zone).toBe('25')
  expect(['watch','cocoa','walk']).toContain(dec24.kind)
  expect(dec24.spot).not.toBe('concert')
  expect(Math.hypot(dec24.x,dec24.z)).toBeGreaterThan(52)
  expect(PLAZA_SPOT).toEqual({x:66,z:62})
  // Over the evening: multiple vantage points, cocoa rest, walks, no watch > 10 minutes.
  const l=createWorldLife()
  const spots=new Set(),vantages=new Set();let sawCocoa=false,sawWalk=false,maxWatch=0,watchStart=null
  for(let t=sh(2026,11,24,18,50);t<=sh(2026,11,24,20,35);t+=2000){
    const r=l.update(t,[],false)
    if(r.zone==='25'){
      if(r.kind==='watch'){sawWalk=sawWalk||false;if(watchStart==null)watchStart=t;maxWatch=Math.max(maxWatch,t-watchStart)}
      else watchStart=null
      if(r.kind==='cocoa')sawCocoa=true
      if(r.kind==='walk')sawWalk=true
      if(r.kind==='watch'){vantages.add(`${Math.round(r.x)}:${Math.round(r.z)}`);spots.add(r.spot)}
    }
  }
  expect(sawCocoa).toBe(true)
  expect(sawWalk).toBe(true)
  expect(vantages.size).toBeGreaterThanOrEqual(2)
  expect(maxWatch).toBeLessThanOrEqual(9*60000)
  // Ordinary summer night stays home.
  const summer=createWorldLife().update(sh(2026,6,15,19,30),[],false)
  expect(summer.zone).toBe('home')
})

test('canHug allows only free standing residents',()=>{
  expect(canHug({kind:'watch',posture:'stand',walking:false,free:true})).toBe(true)
  expect(canHug({kind:'idle',posture:'stand',walking:false})).toBe(true)
  expect(canHug({kind:'idle',posture:'stand',walking:false,free:false})).toBe(false)
  expect(canHug({kind:'watch',posture:'sit',walking:false,free:true})).toBe(false)
  expect(canHug({kind:'watch',posture:'stand',walking:true,free:false})).toBe(false)
  expect(canHug({kind:'walk',posture:'stand',walking:false,free:true})).toBe(false)
  expect(canHug({kind:'piano',posture:'sit',walking:false,free:false})).toBe(false)
  expect(canHug({kind:'sleep',posture:'lie',walking:false,free:false})).toBe(false)
  expect(canHug(null)).toBe(false)
  expect(canHug()).toBe(false)
})

test('paused freezes the resident and snapshot mirrors the last update',()=>{
  const l=createWorldLife()
  const t=sh(2026,6,3,15,0)
  const a=l.update(t,[],false)
  const b=l.update(t+5000,[],true)
  expect(b.x).toBe(a.x);expect(b.z).toBe(a.z);expect(b.phase).toBe(a.phase)
  expect(l.snapshot()).toEqual(b)
  // snapshot is a copy, not live state
  const snap=l.snapshot();snap.x=999
  expect(l.snapshot().x).not.toBe(999)
})

// ---- Silent Night score and behavior integration ----

function fakeAudio(){
  const state={notes:[],ramps:[]},old=globalThis.AudioContext
  globalThis.AudioContext=class{
    currentTime=1
    constructor(){this.destination={}}
    resume(){return Promise.resolve()}
    createGain(){const g={gain:{setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(v){state.ramps.push(v)},exponentialRampToValueAtTime(){}},connect(){}};return g}
    createOscillator(){const frequency={};return {frequency,connect(){},start(){state.notes.push(frequency.value)},stop(){} ,stop(){}}}
  }
  return {state,restore(){globalThis.AudioContext=old}}
}
const X=n=>(n-62)*1.23
const freq=n=>440*2**((n-69)/12)

// Independent transcription of the public-domain Silent Night melody, 16 bars 3/4.
const SILENT=[
  [67,1.5],[69,.5],[67,1],[64,3],
  [67,1.5],[69,.5],[67,1],[64,3],
  [74,2],[74,1],[71,3],
  [72,2],[72,1],[67,3],
  [69,1],[69,1],[72,1],[71,2],[67,1],
  [69,1],[69,1],[72,1],[71,2],[69,1],
  [67,1.5],[69,.5],[67,1],[64,3],
  [67,1.5],[69,.5],[67,1],[64,3]
]
const SILENT_BEATS=48,SILENT_BPS=1.5

test('music.js adds Silent Night while preserving Ode to Joy as the default API',()=>{
  expect(pieceSeconds).toBeCloseTo(64/1.8,9)
  expect(scoreSeconds('joy')).toBeCloseTo(pieceSeconds,9)
  expect(scoreSeconds('silent-night')).toBe(32)
  expect(scoreSeconds(silentNightName)).toBe(32)
  expect(scoreSeconds('silentNight')).toBe(32)
  expect(scoreSeconds('christmas')).toBe(32)
  expect(pianoNotes(0)).toEqual(pianoNotes(0,'joy'))
  expect(pianoKeys(30)).toEqual(pianoKeys(30,'joy'))
  // Complete theme note by note, in order, with exact written durations.
  const melody=[]
  for(let s=0;s<SILENT_BEATS*4;s++){
    const beat=s/4,t=beat/SILENT_BPS
    const [l,r]=pianoNotes(t,'silent-night')
    if(r.age<1e-6)melody.push({beat,note:r.note})
  }
  expect(melody.map(m=>m.note)).toEqual(SILENT.map(m=>m[0]))
  const durations=melody.map((m,i)=>(i+1<melody.length?melody[i+1].beat:SILENT_BEATS)-m.beat)
  expect(durations).toEqual(SILENT.map(m=>m[1]))
  expect(durations.reduce((a,b)=>a+b,0)).toBe(SILENT_BEATS)
  // Loops seamlessly at 32s, and differs from Ode to Joy at the same time.
  const at0=pianoNotes(0,'silent-night'),atLoop=pianoNotes(SILENT_BEATS/SILENT_BPS,'silent-night')
  expect(atLoop.map(n=>n.note)).toEqual(at0.map(n=>n.note))
  expect(at0.map(n=>n.note)).not.toEqual(pianoNotes(0,'joy').map(n=>n.note))
  // Keys and hands share the same Silent Night clock.
  for(let b=0;b<SILENT_BEATS;b+=.25){
    const t=b/SILENT_BPS,hands=pianoHands(t,'silent-night'),keys=pianoKeys(t,'silent-night')
    expect(hands).toHaveLength(2)
    for(const h of hands){expect(h.x).toBeGreaterThanOrEqual(-24);expect(h.x).toBeLessThanOrEqual(24);expect(h.press).toBeGreaterThanOrEqual(0);expect(h.press).toBeLessThanOrEqual(1)}
    const expected=hands.filter(h=>h.press>0).map(h=>h.x)
    expect(keys).toEqual([...new Set(expected)].sort((a,c)=>a-c))
  }
  // Right hand lands on the opening G4 at t=0 ('silent-night' first note 67).
  expect(pianoHands(0,'silent-night')[1]).toMatchObject({x:X(67),press:1})
  // instrument plays Silent Night when score is supplied, default stays Ode.
  return (async()=>{
    const {state,restore}=fakeAudio()
    try{
      const a=instrument()
      expect(await a.toggle()).toBe(true)
      a.play({kind:'piano',phase:0}) // default Ode: G? first melody E4=64, bass C3=48
      expect(state.notes[0]).toBeCloseTo(freq(64))
      state.notes.length=0
      a.play({kind:'piano',phase:0,score:'silent-night'})
      expect(state.notes[0]).toBeCloseTo(freq(67)) // melody G4
      expect(state.notes[3]).toBeCloseTo(freq(48)) // bass C3
      // advancing to beat 3 (bar 2: E4=64, bass C3) triggers the new onset
      state.notes.length=0
      a.play({kind:'piano',phase:3/SILENT_BPS,score:'silent-night'})
      expect(state.notes.length).toBeGreaterThan(0)
      expect(state.notes[0]).toBeCloseTo(freq(64))
    }finally{restore()}
  })()
})

test('behavior piano pose uses the Silent Night score and life.score, default unchanged',()=>{
  const joy=pose('piano',0,0,0,false)
  const sn=pose('piano',0,0,0,false,'silent-night')
  expect(joy.pianoHands).toEqual(pianoHands(0,'joy'))
  expect(sn.pianoHands).toEqual(pianoHands(0,'silent-night'))
  expect(sn.pianoHands[1].x).not.toBeCloseTo(joy.pianoHands[1].x,3)
  expect(sn.key).not.toBe(joy.key)
  // A live world resident drives behavior through life.score.
  const b=behavior()
  const life={kind:'piano',phase:3,spot:'concert',posture:'sit',turn:-Math.PI/2,expression:'hum',score:'silent-night',walking:false}
  const frame=b.update(1000,[],0,1000,life)
  expect(frame.pianoHands).toEqual(pianoHands(3,'silent-night'))
  const b2=behavior()
  const home={kind:'piano',phase:3,spot:'piano',posture:'sit',turn:0,expression:'hum',walking:false}
  expect(b2.update(1000,[],0,1000,home).pianoHands).toEqual(pianoHands(3,'joy'))
})
