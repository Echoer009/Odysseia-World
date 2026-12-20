// One shared resident for the continuous world (home -> plaza -> meadow).
//
// The existing life.js model stays authoritative while the resident is at
// home. Around it, this module layers a deterministic world schedule:
//   * sunny/cloudy afternoons: a meadow visit for flowers, clouds or breeze
//   * December / New Year: plaza visits between household commitments
//   * December 25 20:00 Asia/Shanghai: Silent Night on the plaza piano,
//     followed by the single greeting 节日快乐！ (mandatory, ignores weather)
//
// update(nowMs, players, paused) is pure with respect to nowMs; no per-tick
// randomness. Coordinates are global world coordinates.
import {createLife,dayPlan} from './life.js'
import {weatherAt,seasonAt} from './weather.js'
import {worldFree,worldRoute,zoneAt,HOME,readingSpot} from './world-space.js'
import {scoreSeconds,silentNightName} from './music.js'

const {hypot,atan2,min,max,floor,abs}=Math
const TAU=Math.PI*2
const SH_OFFSET=8*3600000
const DAY_MS=86400000
// The home model is local to the apartment; the continuous world translates it.
export const HOME_OFFSET=Object.freeze(HOME)
export const WORLD_SPEED=36

export const CHRISTMAS_GREETING='祝大家节日快乐！'
export const CHRISTMAS_SCORE=silentNightName
export const CONCERT_MINUTE=20*60
export const CONCERT_SECONDS=scoreSeconds(CHRISTMAS_SCORE)
export const CONCERT_TURN=-Math.PI/2
export const PIANO_BENCH=Object.freeze({x:-65,z:78})
export const PIANO_APPROACH=Object.freeze({x:-65,z:59})
export const CONCERT=Object.freeze({
  x:PIANO_BENCH.x,z:PIANO_BENCH.z,turn:CONCERT_TURN,spot:'concert',kind:'piano',
  score:CHRISTMAS_SCORE,approachX:PIANO_APPROACH.x,approachZ:PIANO_APPROACH.z,
  minute:CONCERT_MINUTE,seconds:CONCERT_SECONDS,greeting:CHRISTMAS_GREETING
})
export const MEADOW_SPOT=Object.freeze(worldFree(0,3072))
export const MEADOW_READ_SPOT=readingSpot
export const PLAZA_SPOT=Object.freeze({x:66,z:62})
export const PLAZA_VANTAGES=Object.freeze([
  PLAZA_SPOT,
  Object.freeze({x:0,z:170}),
  Object.freeze({x:90,z:-90})
])

const HOLIDAY_GREETING=CHRISTMAS_GREETING
const HUG_KINDS=new Set(['idle','watch','wake'])

const mod=(x,m)=>((x%m)+m)%m
const copy=value=>{
  if(!value)return null
  const out={...value}
  if(value.needs)out.needs={...value.needs}
  return out
}

// Asia/Shanghai wall clock without depending on the host timezone.
function shanghai(nowMs){
  const d=new Date(nowMs+SH_OFFSET)
  const y=d.getUTCFullYear(),mo=d.getUTCMonth(),day=d.getUTCDate()
  const hour=d.getUTCHours()
  const minute=hour*60+d.getUTCMinutes()+d.getUTCSeconds()/60+d.getUTCMilliseconds()/60000
  const dayKey=floor(Date.UTC(y,mo,day)/DAY_MS)
  const dayStart=Date.UTC(y,mo,day)-SH_OFFSET
  return {y,mo,day,hour,minute,dayKey,dayStart,weekday:d.getUTCDay()}
}

function isHoliday({mo,day}){
  return (mo===11&&day>=1)||(mo===0&&day<=3)
}

function meadowSuitable(w){
  return !(w.rain>.12||w.snow>.12||w.storm>.08||w.wind>.78||w.fog>.72)
}

function meadowInterest(w){
  if(w.wind>.55)return {interest:'clouds',goal:'在草甸看云'}
  if(w.cloud<.35)return {interest:'flowers',goal:'在草甸看花'}
  if(w.fog>.3)return {interest:'dew',goal:'在草甸看晨雾'}
  return {interest:'breeze',goal:'在草甸吹风'}
}

// A fresh deterministic snapshot of the home model at an absolute time.
// Used only to know where the resident leaves from / returns to; createLife
// itself is cheap and its day plan is cached module-wide.
function probeHomeWorld(nowMs){
  const p=shanghai(nowMs)
  const life=createLife()
  const date=new Date(p.y,p.mo,p.day,12)
  const snap=life.update(0,p.minute/60,[],false,date,weatherAt(new Date(nowMs)))
  return {x:snap.x+HOME_OFFSET.x,z:snap.z+HOME_OFFSET.z}
}

function makeLeg(from,to){
  const route=worldRoute(from.x,from.z,to.x,to.z)
  const points=[{x:from.x,z:from.z}]
  if(Array.isArray(route)){
    for(const q of route){
      const last=points.at(-1)
      if(hypot(q.x-last.x,q.z-last.z)>1e-6)points.push({x:q.x,z:q.z})
    }
  }
  // Never cut through a wall because a path was unavailable.
  if(!route.length)throw new Error('No walkable path between resident activities')
  const cum=[0]
  for(let i=1;i<points.length;i++)cum.push(cum[i-1]+hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z))
  const total=cum.at(-1)
  const segment=(dist)=>{
    if(points.length<2)return 0
    let i=1
    while(i<cum.length-1&&cum[i]<dist)i++
    return i
  }
  return {
    points,cum,total,
    at(dist){
      const a=points[0],b=points.at(-1)
      if(total<=0||dist<=0)return {x:a.x,z:a.z}
      if(dist>=total)return {x:b.x,z:b.z}
      const i=segment(dist),p=points[i-1],q=points[i],seg=cum[i]-cum[i-1]||1,f=(dist-cum[i-1])/seg
      return {x:p.x+(q.x-p.x)*f,z:p.z+(q.z-p.z)*f}
    },
    heading(dist){
      if(points.length<2)return 0
      const i=segment(min(dist,total-1e-6))
      const p=points[i-1],q=points[i],dx=q.x-p.x,dz=q.z-p.z
      return dx===0&&dz===0?0:atan2(dx,dz)
    }
  }
}

const legMs=leg=>Math.max(1,leg.total/WORLD_SPEED*1000)

function returnLegFor(departMs,from){
  let guess=departMs+45000,leg,home,arrive
  for(let i=0;i<3;i++){
    home=probeHomeWorld(guess)
    leg=makeLeg(from,home)
    arrive=departMs+legMs(leg)
    if(abs(arrive-guess)<400)break
    guess=arrive
  }
  return {departMs,arriveMs:arrive,leg}
}

const faceTree=(x,z)=>atan2(-x,-z)

// Return trips must finish at the next household appointment. Reserve time
// for the walk from the final viewpoint, rather than snapping home at mealtime.
function plazaStroll(phases,start,end,from,home,legs){
  let t=start,pos=from,index=PLAZA_VANTAGES.indexOf(from),stop=0
  const homeward=p=>{
    if(!legs.has(p))legs.set(p,makeLeg(p,home))
    return legs.get(p)
  }
  while(t<end){
    const deadline=end-(home?legMs(homeward(pos)):0)
    const minute=floor((t+SH_OFFSET)/60000),evening=minute%1440>=1020
    const pause=stop%5===2,drink=stop%7===4
    const kind=drink?'cocoa':pause?'idle':'watch'
    const next=PLAZA_VANTAGES[(index+1)%PLAZA_VANTAGES.length]
    const leg=plazaLeg(pos,next),duration=legMs(leg)
    let until=t+((drink?3:4)+mod(minute*17+stop*5,4))*60000
    if(until+duration+30000>end-(home?legMs(homeward(next)):0))until=deadline
    phases.push({type:'stay',startMs:t,endMs:until,x:pos.x,z:pos.z,
      kind,spot:kind==='watch'?'tree':'plaza',posture:'stand',expression:pause?'calm':'happy',
      turn:faceTree(pos.x,pos.z)+(pause?.65:drink?.3:0),free:!drink,
      goal:drink?'在广场歇脚喝热可可':pause?'在广场发呆':evening?'在广场看灯':'在圣诞树下看雪景',
      interest:'holiday-lights'})
    if(until>=deadline)return {endPos:pos,endMs:deadline,leg:home?homeward(pos):null}
    phases.push({type:'walk',startMs:until,endMs:until+duration,leg,from:pos,to:next,spot:'tree',goal:'在广场散步',plan:'holiday-plaza'})
    t=until+duration;pos=next;index=(index+1)%PLAZA_VANTAGES.length;stop++
  }
}

// Only fixed plaza points are cached. Date-dependent home paths stay in the day plan.
const plazaPaths=new Map()
function plazaLeg(from,to){
  if(!plazaPaths.has(from))plazaPaths.set(from,makeLeg(from,to))
  return plazaPaths.get(from)
}

function concertPhases(dayStart,arriveMs,phases){
  const concertStart=dayStart+CONCERT_MINUTE*60000
  const concertEnd=concertStart+CONCERT_SECONDS*1000
  const greetingEnd=concertEnd+12000
  const approachMs=dayStart+(19*60+59)*60000+50000 // 19:59:50
  const vignetteEnd=dayStart+(19*60+57)*60000 // 19:57:00
  const prior=plazaStroll(phases,arriveMs,vignetteEnd,PLAZA_SPOT,null)
  let t=prior.endMs,pos=prior.endPos
  const approach={x:PIANO_APPROACH.x,z:PIANO_APPROACH.z}
  const toApproach=makeLeg(pos,approach)
  const approachArrive=t+legMs(toApproach)
  phases.push({type:'walk',startMs:t,endMs:approachArrive,leg:toApproach,from:pos,to:approach,
    spot:'tree',goal:'走向圣诞树旁的钢琴',plan:'christmas-concert'})
  phases.push({type:'stay',startMs:approachArrive,endMs:approachMs,x:approach.x,z:approach.z,
    kind:'watch',spot:'tree',posture:'stand',expression:'happy',turn:faceTree(approach.x,approach.z),
    goal:'在圣诞树下等演出',free:true,interest:'christmas-tree'})
  const benchLeg=makeLeg(approach,PIANO_BENCH)
  const benchMs=approachMs+legMs(benchLeg)
  const benchTurn=CONCERT_TURN
  phases.push({type:'walk',startMs:approachMs,endMs:benchMs,leg:benchLeg,from:approach,to:PIANO_BENCH,
    spot:'concert',goal:'走向钢琴',plan:'christmas-concert'})
  phases.push({type:'stay',startMs:benchMs,endMs:concertStart,x:PIANO_BENCH.x,z:PIANO_BENCH.z,
    kind:'idle',spot:'concert',posture:'sit',expression:'calm',turn:benchTurn,
    goal:'准备弹奏《平安夜》',free:false,interest:'christmas-tree'})
  phases.push({type:'stay',startMs:concertStart,endMs:concertEnd,x:PIANO_BENCH.x,z:PIANO_BENCH.z,
    kind:'piano',spot:'concert',posture:'sit',expression:'hum',turn:benchTurn,
    goal:'在圣诞树下弹奏《平安夜》',free:false,score:CHRISTMAS_SCORE,interest:'silent-night'})
  phases.push({type:'stay',startMs:concertEnd,endMs:greetingEnd,x:PIANO_BENCH.x,z:PIANO_BENCH.z,
    kind:'idle',spot:'concert',posture:'stand',expression:'happy',turn:0,
    goal:'互道节日快乐',free:true,greeting:HOLIDAY_GREETING,interest:'christmas-tree'})
  const back=makeLeg(PIANO_BENCH,PLAZA_SPOT)
  const backAt=greetingEnd+legMs(back)
  phases.push({type:'walk',startMs:greetingEnd,endMs:backAt,leg:back,from:PIANO_BENCH,to:PLAZA_SPOT,
    spot:'tree',goal:'回到圣诞树旁',plan:'holiday-plaza'})
  return backAt
}

function holidayVisits({y,mo,day,dayStart,dayKey}){
  const slots=dayPlan(new Date(y,mo,day,12)),visits=[]
  // Meals include prep and washing up. Stay through morning hygiene and
  // breakfast, and group the bath with its preparation and evening wash.
  let leave=null
  for(const [i,s] of slots.entries()){
    const next=slots[i+1]
    if(s.kind==='dishes'||(s.kind==='wash'&&s.minute>720)){
      leave=next.minute;continue
    }
    if(leave==null)continue
    const required=next?.kind==='cook'||s.kind==='nap'||next?.kind==='bath'||next?.kind==='sleep'
    if(!required)continue
    const departMs=dayStart+leave*60000,returnArriveMs=dayStart+s.minute*60000
    leave=s.kind==='nap'?next.minute:null
    if(returnArriveMs-departMs<4*60000)continue
    const outLeg=makeLeg(probeHomeWorld(departMs-1),PLAZA_SPOT)
    const arriveMs=departMs+legMs(outLeg),phases=[]
    const concert=mo===11&&day===25&&departMs<dayStart+CONCERT_MINUTE*60000&&s.minute>CONCERT_MINUTE
    const start=concert?concertPhases(dayStart,arriveMs,phases):arriveMs
    const ret=plazaStroll(phases,start,returnArriveMs,PLAZA_SPOT,probeHomeWorld(returnArriveMs),new Map())
    visits.push({id:`holiday-${dayKey}-${i}`,type:concert?'christmas':'holiday',dayKey,
      plan:concert?'christmas-concert':'holiday-plaza',interest:'holiday-lights',target:PLAZA_SPOT,
      departMs,arriveMs,outLeg,phases,stayEndMs:ret.endMs,returnDepartMs:ret.endMs,returnLeg:ret.leg,returnArriveMs})
  }
  return visits
}

function meadowOuting(day,dayStart,run,dayKey){
  const season=seasonAt(dayStart),winter=season==='winter'
  const interest=winter?{interest:'snow',goal:'在原野赏雪'}:
    season==='autumn'?{interest:'grass',goal:'看秋风吹过草甸'}:meadowInterest(run.weather)
  const departMs=dayStart+run.departMinute*60000
  const start=probeHomeWorld(departMs)
  const outLeg=makeLeg(start,MEADOW_SPOT)
  const arriveMs=departMs+legMs(outLeg)
  const returnDepartMs=max(dayStart+run.returnMinute*60000,arriveMs+120000)
  const second={x:MEADOW_READ_SPOT.x,z:MEADOW_READ_SPOT.z}
  const spot={x:MEADOW_SPOT.x,z:MEADOW_SPOT.z}
  const local=makeLeg(spot,second)
  const localMs=legMs(local)
  const watchEnd=max(arriveMs+30000,arriveMs+(returnDepartMs-arriveMs-localMs)*.5)
  const phases=[
    {type:'stay',startMs:arriveMs,endMs:watchEnd,x:spot.x,z:spot.z,
      kind:'watch',spot:'meadow',posture:'stand',expression:run.weather.cloud<.35?'happy':'calm',
      turn:faceTree(spot.x,spot.z)+.35,free:true,goal:interest.goal,interest:interest.interest,
      weather:{cloud:run.weather.cloud,rain:run.weather.rain,snow:run.weather.snow,wind:run.weather.wind,fog:run.weather.fog,mode:weatherMode(run.weather)}},
    {type:'walk',startMs:watchEnd,endMs:watchEnd+localMs,leg:local,from:spot,to:second,
      spot:'meadow',goal:winter?'沿着雪径踩雪':'在草甸散步',plan:'meadow'},
    {type:'stay',startMs:watchEnd+localMs,endMs:max(returnDepartMs,watchEnd+localMs+30000),
      x:second.x,z:second.z,kind:winter?'cocoa':'read',spot:'meadow',posture:winter?'stand':'sit',expression:'calm',
      turn:.3,free:false,goal:winter?'在雪地里捧着热可可':'在草甸读书',interest:interest.interest,
      weather:{cloud:run.weather.cloud,rain:run.weather.rain,snow:run.weather.snow,wind:run.weather.wind,fog:run.weather.fog,mode:weatherMode(run.weather)}}
  ]
  const ret=returnLegFor(returnDepartMs,second)
  return {
    id:`meadow-${dayKey}`,type:'meadow',plan:'meadow',dayKey,interest:interest.interest,
    target:spot,departMs,arriveMs,outLeg,
    stayEndMs:returnDepartMs,returnDepartMs,returnLeg:ret.leg,returnArriveMs:ret.arriveMs,phases
  }
}

function buildDayPlan(day){
  if(isHoliday(day))return holidayVisits(day)
  const run=meadowWindow(day.dayStart)
  return run?[meadowOuting(day,day.dayStart,run,day.dayKey)]:[]
}

function meadowWindow(dayStart){
  const runs=[]
  let cur=null
  for(let m=13*60;m<=18*60;m+=5){
    const w=weatherAt(new Date(dayStart+m*60000))
    if(meadowSuitable(w)){
      if(!cur)cur={start:m,end:m+5,samples:[{m,w}]}
      else{cur.end=m+5;cur.samples.push({m,w})}
    }else if(cur){runs.push(cur);cur=null}
  }
  if(cur)runs.push(cur)
  const usable=runs.filter(r=>r.end-r.start>=12)
  if(!usable.length)return null
  const noon=15*60
  let pick=usable.find(r=>noon>=r.start&&noon<=r.end)
  if(!pick)pick=usable.slice().sort((a,b)=>(b.end-b.start)-(a.end-a.start)||a.start-b.start)[0]
  const mid=pick.samples[floor(pick.samples.length/2)]??pick.samples[0]
  const departMinute=pick.start-1
  const returnMinute=max(departMinute+10,pick.end-4)
  return {departMinute,returnMinute,weather:mid.w,start:pick.start,end:pick.end}
}

function weatherMode(w){
  if(!w)return 'clear'
  if(w.storm>.5)return 'storm'
  if(w.snow>.4)return 'snow'
  if(w.rain>.7)return 'rain'
  if(w.rain>.15)return 'drizzle'
  if(w.fog>.5)return 'fog'
  if(w.wind>.65)return 'wind'
  if(w.cloud>.45)return 'cloudy'
  return 'clear'
}

function walkResident(leg,startMs,endMs,nowMs,meta){
  const elapsed=max(0,nowMs-startMs)/1000
  const span=max(1,endMs-startMs)
  const frac=Math.max(0,Math.min(1,(nowMs-startMs)/span))
  const dist=leg.total*frac
  const pos=leg.at(dist)
  return {
    x:pos.x,z:pos.z,turn:leg.heading(dist),phase:elapsed,stride:mod(dist*.17,TAU),
    kind:'walk',spot:meta.spot??'home',posture:'stand',expression:'auto',
    walking:true,free:false,goal:meta.goal??'散步',plan:meta.plan,
    interest:meta.interest,destination:meta.destination
  }
}

function phaseResident(phase,nowMs,outing){
  const elapsed=max(0,nowMs-phase.startMs)/1000
  const res={
    x:phase.x,z:phase.z,turn:phase.turn??0,phase:elapsed,stride:0,
    kind:phase.kind,spot:phase.spot,posture:phase.posture??'stand',
    expression:phase.expression??'auto',walking:false,
    goal:phase.goal??'散步',plan:outing.plan,interest:phase.interest??outing.interest,
    free:phase.free===true
  }
  if(phase.score)res.score=phase.score
  if(phase.greeting)res.greeting=phase.greeting
  if(phase.weather)res.weather={...phase.weather}
  return res
}

function outingResident(outing,nowMs,outLeg=outing.outLeg){
  if(nowMs<outing.arriveMs){
    return walkResident(outLeg,outing.departMs,outing.arriveMs,nowMs,{
      spot:outing.type==='meadow'?'meadow':outing.type==='holiday'?'tree':outing.plan==='christmas-concert'?'tree':outing.plan,
      goal:'出门散步',plan:outing.plan,interest:outing.interest,destination:outing.plan
    })
  }
  if(nowMs>=outing.returnDepartMs){
    return walkResident(outing.returnLeg,outing.returnDepartMs,outing.returnArriveMs,nowMs,{
      spot:'home',goal:'回家',plan:'home',interest:null,destination:'home'
    })
  }
  for(const phase of outing.phases){
    if(nowMs>=phase.startMs&&nowMs<phase.endMs){
      if(phase.type==='walk'){
        return walkResident(phase.leg,phase.startMs,phase.endMs,nowMs,{
          spot:phase.spot,goal:phase.goal,plan:phase.plan??outing.plan,interest:outing.interest,destination:phase.spot==='concert'?'concert':phase.spot
        })
      }
      return phaseResident(phase,nowMs,outing)
    }
  }
  const last=outing.phases.at(-1)
  return phaseResident(last,nowMs,outing)
}

function freeOf(resident){
  return resident.walking!==true&&resident.posture==='stand'&&HUG_KINDS.has(resident.kind)
}

export function canHug(resident){
  if(!resident||typeof resident!=='object')return false
  if(resident.free===false)return false
  if(resident.walking===true)return false
  if(resident.posture!=='stand')return false
  return HUG_KINDS.has(resident.kind)
}

export function createWorldLife(){
  const homeLife=createLife()
  const dayCache=new Map()
  let last=null,lastNow=null,lastHomeMs=null
  const outLegs=new Map()

  function scheduleFor(parts){
    let plan=dayCache.get(parts.dayKey)
    if(plan)return plan
    try{plan=buildDayPlan(parts)}catch(error){
      if(error.message!=='No walkable path between resident activities')throw error
      console.warn('Staying home: missing outing path',parts.dayKey);plan=[]
    }
    if(dayCache.size>=12)dayCache.delete(dayCache.keys().next().value)
    dayCache.set(parts.dayKey,plan)
    return plan
  }

  function homeResident(nowMs,parts,players,paused){
    const date=new Date(parts.y,parts.mo,parts.day,12)
    const continuous=lastHomeMs!=null&&nowMs>=lastHomeMs&&nowMs-lastHomeMs<=10000&&shanghai(lastHomeMs).dayKey===parts.dayKey
    const dt=continuous?(nowMs-lastHomeMs)/1000:0
    // World players carry global x/z; the home model expects local u/v.
    const homePlayers=(Array.isArray(players)?players:[]).map(p=>{
      const x=p.x??p.u??0,z=p.z??p.v??0
      return {...p,u:x-HOME_OFFSET.x,v:z-HOME_OFFSET.z}
    })
    const snap=homeLife.update(dt,parts.minute/60,homePlayers,paused,date,weatherAt(new Date(nowMs)))
    lastHomeMs=nowMs
    return {
      ...snap,
      ...(snap.needs?{needs:{...snap.needs}}:{}),
      x:snap.x+HOME_OFFSET.x,z:snap.z+HOME_OFFSET.z,zone:'home',plan:'home',
      home:true
    }
  }

  function update(nowMs,players=[],paused=false){
    if(!Number.isFinite(nowMs))nowMs=Date.now()
    if(paused&&last)return copy(last)
    const parts=shanghai(nowMs)
    const outings=scheduleFor(parts)
    let active=null
    for(const outing of outings)if(nowMs>=outing.departMs&&nowMs<outing.returnArriveMs){active=outing;break}
    let resident
    if(active){
      let outLeg=null
      if(nowMs<active.arriveMs){
        outLeg=outLegs.get(active.id)
        if(!outLeg){
          // Leaving from a known home pose: walk from where she actually is,
          // never teleporting to the probe's slot target. Fresh lookups keep
          // the deterministic probe start.
          const near=last&&last.home===true&&lastNow!=null&&nowMs>=lastNow&&nowMs-lastNow<=5000
          try{outLeg=near?makeLeg({x:last.x,z:last.z},active.target):active.outLeg}
          catch(error){
            if(error.message!=='No walkable path between resident activities')throw error
            console.warn('Staying home: cannot leave current seat',parts.dayKey)
            dayCache.set(parts.dayKey,outings.filter(o=>o!==active));return copy(last)
          }
          outLegs.set(active.id,outLeg)
          if(outLegs.size>24)outLegs.delete(outLegs.keys().next().value)
        }
      }
      lastHomeMs=null
      resident=outingResident(active,nowMs,outLeg??active.outLeg)
      resident.zone=zoneAt(resident.x,resident.z)
      resident.plan=resident.plan??active.plan
    }else{
      resident=homeResident(nowMs,parts,players,paused)
    }
    resident.free=freeOf(resident)
    if(!active&&!resident.plan)resident.plan='home'
    last=resident;lastNow=nowMs
    return copy(resident)
  }

  function snapshot(){return copy(last)}

  return {update,snapshot}
}
