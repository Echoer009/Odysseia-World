import {activitySpots,rooms} from './maps.js'
import {advance,route} from './movement.js'
import {places,optionsFor,resolveActivity} from './places.js'

const pi=Math.PI, south=0,north=pi,east=pi/2
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n))
const DAY_MS=86400000
const TARGET_SLEEP=495
const BASE_DRAIN=0.00125
const EXERTION_DRAIN=0.0007
const MEAL_EMPTY=0.22

// The calendar is a pure function of the date and a short causal history:
// last night's sleep sets wake and nap, yesterday's fullness and today's
// exertion set meal times, and unmet interests plus energy choose leisure and
// allow the evening to end earlier or later. There is no per-tick lottery and
// no random offset; rebuilding a date from the same anchor gives the same day.
const ANCHOR=Date.UTC(2024,0,1)/DAY_MS
const INITIAL={sleepStart:1380,bedFullness:.45,musicNeed:.45,paintNeed:.42,pianoNeed:.38,outdoorNeed:.45,exertion:18,sleepDebt:18}

// A slot owns an intent (kind), not a piece of furniture. Posture and
// expression travel with the intent, while compatible places are looked up
// through places.js so the same activity can happen in several corners.
const POSTURE={sleep:'lie',wake:'sit',nap:'lie',read:'sit',write:'sit',paint:'sit',piano:'sit',listen:'sit',cocoa:'sit',eat:'sit',warm:'sit',idle:'sit'}
const EXPRESSION={wake:'sleepy',read:'calm',paint:'calm',piano:'hum',listen:'calm',idle:'open',cocoa:'happy',warm:'happy'}

function roomOf(spot){
 const p=places[spot]??activitySpots[spot]
 if(!p||typeof p.x!=='number')return null
 for(const [name,[l,t,r,b]] of Object.entries(rooms))
  if(p.x>=l&&p.x<=r&&p.z>=t&&p.z<=b)return name
 return null
}

// Choose one compatible place for an intent. Continuity is explicit for
// continuing the same activity (read -> daydream -> read); otherwise prefer
// the nearest alternative, with a nudge for staying in the same room.
function pickSpot(kind,from,prefer){
 const options=optionsFor(kind).filter(id=>kind!=='idle'||(id!=='bath'&&id!=='books'))
 if(prefer&&options.includes(prefer))return prefer
 let pool=options.filter(id=>id!==from)
 if(!pool.length)pool=options
 const origin=places[from]??activitySpots[from],fromRoom=roomOf(from)
 let best=pool[0],score=Infinity
 for(const id of pool){
  const p=places[id]??activitySpots[id]
  if(!p||typeof p.x!=='number')continue
  let distance=origin?Math.hypot(p.x-origin.x,p.z-origin.z):0
  if(fromRoom&&roomOf(id)===fromRoom)distance-=24
  if(distance<score){score=distance;best=id}
 }
 return best
}

function weekendForKey(key){
 const dow=(((key+4)%7)+7)%7
 return dow===0||dow===6
}

function meal(at,start,name){
 at(start,'counter','prepare',north,'备菜 · '+name)
 at(start+5,'stove','cook',east,'做'+name)
 at(start+16,'dining','eat',east,'吃'+name,'bowl')
 at(start+35,'counter','dishes',north,'收拾餐具','dish')
}

function buildDay(key,prev){
 const weekend=weekendForKey(key)
 const slots=[]
 const at=(minute,spot,kind,turn,goal,carry)=>{
  const wanted=kind==='watch'||kind==='idle'&&['balcony','window'].includes(spot)?'lean':POSTURE[kind]
  const activity=resolveActivity(kind,spot,wanted,EXPRESSION[kind]??'auto')
  slots.push({minute,kind:activity.kind,spot:activity.spot,turn:activity.turn,goal,carry,posture:activity.posture,expression:activity.expression})
 }

 // Last night's length moves wake-up: a short or late night wakes a little
 // later; a long night wakes earlier. Yesterday's strain and carried sleep
 // debt also keep the body asleep a little longer.
 const recovery=prev.sleepDebt*.26+(prev.sleepStart-1380)*.65+(prev.exertion-16)*.55
 const wake=430+Math.round(clamp(recovery,-12,22)+(weekend?clamp(22+prev.sleepDebt*.35,22,34):0))
 const lastNightSleep=1440-prev.sleepStart+wake

 // Energy is what remains after last night's recovery and yesterday's strain.
 const energy=clamp(.58+(lastNightSleep-TARGET_SLEEP)/120-Math.max(0,prev.exertion-14)*.011,.18,.92)

 // Unmet interests grow quietly each day. Doing one activity satisfies only
 // its own interest, so painting, piano and music each keep their own pull.
 const musicWant=clamp((prev.musicNeed??.45)+.24)
 const paintWant=clamp((prev.paintNeed??.42)+.20)
 const pianoWant=clamp((prev.pianoNeed??.38)+.18)
 const outdoorWant=clamp(prev.outdoorNeed+.22)
 let musicLeft=musicWant
 let paintLeft=paintWant
 let pianoLeft=pianoWant
 let outdoorLeft=outdoorWant

 // Morning: wake, hygiene, breakfast (overnight fullness shifts it slightly).
 at(0,'bed','sleep',east,'睡觉')
 at(wake,'bed','wake',east,'慢慢醒来')
 const brush=wake+5, wash=wake+8
 at(brush,'sink','brush',north,'刷牙')
 at(wash,'sink','wash',north,'洗脸')
 const breakfastStart=wash+7+Math.round(Math.max(-3,Math.min(4,(prev.bedFullness-.46)*40)))
 meal(at,breakfastStart,'早餐')

 // Morning garden is the main physical chore; more energy means longer work.
 const gardenStart=breakfastStart+43
 const gardenDur=Math.round(Math.max(4,Math.min(18,4+12*energy+(weekend?2:0))))
 at(gardenStart,'garden','water',east,'浇花')
 const balcony1Start=gardenStart+gardenDur
 at(balcony1Start,'balcony','watch',south,'吹一会儿风')
 const booksStart=balcony1Start+23
 at(booksStart,'books','idle',north,'选书')
 const read1Start=booksStart+2
 const morningReadSpot=pickSpot('read','books',energy<.45?'bed':weekend?'chair':null)
 // Morning work yields to the fixed mid-morning rest, but reading keeps a
 // proper long block before it.
 const delayedWork=Math.round(Math.max(0,Math.min(8,(.55-energy)*10)))
 const morningWorkStart=Math.min(655,Math.max(read1Start+30,breakfastStart+(weekend?170:122)+delayedWork))
 // Read at the chosen place, daydream without moving, then pick the book
 // back up in the same place. The block stays a proper long read.
 const morningBudget=morningWorkStart-read1Start
 const morningIdleDur=10
 const morningReadA=Math.max(10,Math.min(22,Math.floor((morningBudget-morningIdleDur)/2)))
 at(read1Start,morningReadSpot,'read',south,'读书','book')
 at(read1Start+morningReadA,morningReadSpot,'idle',south,'发会儿呆')
 at(read1Start+morningReadA+morningIdleDur,morningReadSpot,'read',south,'接着读书','book')
 const morningExert=gardenDur
 at(morningWorkStart,'desk','write',south,weekend?'写手帐':'伏案工作')

 // Satiety drains faster with physical exertion. Each meal refills it, and the
 // next meal is placed where the level reaches the hunger threshold.
 const lunchGap=Math.round(((.515-MEAL_EMPTY)-EXERTION_DRAIN*morningExert)/BASE_DRAIN)
 const lunchStart=breakfastStart+35+lunchGap
 at(Math.min(678,lunchStart-12),'window','watch',north,'休息一下')
 meal(at,lunchStart,'午饭')

 // A short night produces a longer nap; exertion adds a little sleep pressure.
 const napStart=lunchStart+77
 at(lunchStart+45,morningReadSpot,'read',south,'接着读上午的书','book')
 const napSpot=pickSpot('nap',morningReadSpot,morningReadSpot)
 const napDur=Math.round(Math.max(12,Math.min(48,22+(TARGET_SLEEP-lastNightSleep)*.45+morningExert*.5+(weekend?4:0))))
 at(napStart,napSpot,'nap',south,'午休')
 const napEnd=napStart+napDur

 // Afternoon leisure: unmet interests compete with energy and the season.
 // Leave enough room for the chosen shape (painting is two sittings around a
 // break; piano practice includes a rest).
 const teaPrep=913+Math.round(clamp((.72-energy)*18,-3,8))
 const gap=teaPrep-napEnd
 const scores=[
  ['garden',gap>=12?outdoorWant+(energy>=.52?.12:-.35)+(weekend?.06:0):-Infinity],
  ['paint',gap>=30?paintWant+(energy>=.35?.04:-.15)+(weekend?.02:0):-Infinity],
  ['piano',gap>=20?pianoWant+(energy>=.3?.05:-.2):-Infinity],
  ['listen',gap>=10?musicWant+(energy>=.38?.08:-.12)+(weekend?.04:0):-Infinity],
  ['read',(energy<.45?.58:.25)+(1-energy)*.15],
  ['write',(energy>=.58?.34:.14)+energy*.1],
 ]
 let afternoonMode='write',top=-Infinity
 for(const [mode,score] of scores)if(score>top){top=score;afternoonMode=mode}
 let waterDur=0,preTeaSpot
 if(afternoonMode==='garden'){
  waterDur=Math.max(1,Math.min(gap-5,Math.round(10+20*energy)))
  at(napEnd,'garden','water',east,'浇花')
  at(napEnd+waterDur,'balcony','watch',south,'吹一会儿风')
  outdoorLeft=clamp(outdoorLeft-.55);preTeaSpot='balcony'
 }else if(afternoonMode==='listen'){
  const spot=pickSpot('listen',napSpot)
  at(napEnd,spot,'listen',0,'听唱片')
  musicLeft=clamp(musicLeft-.55);preTeaSpot=spot
 }else if(afternoonMode==='paint'){
  const spot=pickSpot('paint',napSpot)
  let firstDur=Math.max(10,Math.min(22,Math.round(12+8*energy),gap-20))
  const breakDur=Math.min(12,Math.max(10,gap-firstDur-10))
  const breakStart=napEnd+firstDur,continueStart=breakStart+breakDur
  at(napEnd,spot,'paint',0,'画画')
  at(breakStart,spot,'idle',0,'放下笔歇一歇')
  at(continueStart,spot,'paint',0,'回来继续画')
  paintLeft=clamp(paintLeft-.55);preTeaSpot=spot
 }else if(afternoonMode==='piano'){
  const firstDur=Math.max(10,Math.min(20,Math.round(12+8*energy),gap-10))
  const restStart=napEnd+firstDur
  const restSpot=pickSpot('idle','piano')
  at(napEnd,'piano','piano',0,'练琴')
  at(restStart,restSpot,'idle',0,'歇一会儿')
  pianoLeft=clamp(pianoLeft-.55);preTeaSpot=restSpot
 }else if(afternoonMode==='read'){
  const spot=pickSpot('read',napSpot,napSpot)
  if(gap>=30){
   const readA=Math.max(10,Math.min(24,Math.floor((gap-10)/2)))
   const idleDur=10
   at(napEnd,spot,'read',south,'接着读上午的书','book')
   at(napEnd+readA,spot,'idle',south,'发会儿呆')
   at(napEnd+readA+idleDur,spot,'read',south,'接着读书','book')
  }else at(napEnd,spot,'read',south,'接着读上午的书','book')
  preTeaSpot=spot
 }else{
  at(napEnd,'desk','write',south,weekend?'写手帐':'伏案工作')
  preTeaSpot='desk'
 }

 // A longer morning pushes back tea; after tending plants, sit down sooner.
 // The cup follows the afternoon she just had: nearby and continuous with
 // where she was, not a fixed living-room anchor.
 at(teaPrep,'counter','prepare',north,'泡杯茶')
 const cocoaSpot=pickSpot('cocoa',preTeaSpot)
 at(teaPrep+12,cocoaSpot,'cocoa',south,'喝茶','cup')
 const teaIdleStart=teaPrep+30-Math.round(waterDur/5)
 at(teaIdleStart,cocoaSpot,'idle',south,'发会儿呆')
 const postStart=teaIdleStart+8 // always before 16:00, so no fixed lounge anchor
 if(outdoorLeft>=.52&&energy>=.45){
  at(postStart,'balcony','watch',south,'看天色')
  outdoorLeft=clamp(outdoorLeft-.35)
 }else if(energy<.48){
  const readSpot=pickSpot('read',cocoaSpot,cocoaSpot)
  at(postStart,readSpot,'read',south,'读书','book')
 }else{
  at(postStart,'desk','write',south,'写手帐')
 }

 // Lunch fullness plus afternoon exertion (garden watering, plus walking)
 // places dinner. The next leisure block fills the gap up to dinner.
 const afternoonExert=waterDur+4
 const dinnerGap=Math.round(((.63-MEAL_EMPTY)-EXERTION_DRAIN*afternoonExert)/BASE_DRAIN)
 const dinnerStart=lunchStart+35+dinnerGap
 meal(at,dinnerStart,'晚饭')

 // Evening wind-down: brightness fades, then music or reading/writing fills
 // the block before the diary. Bath length and bedtime follow energy, effort,
 // and how strongly music is still pulling.
 const totalExert=morningExert+waterDur
 const bathStart=1290+Math.round(clamp((energy-.55)*40-(totalExert-16)*.58,-19,14))
 const bathDur=Math.round(Math.max(18,Math.min(30,20+8*energy+totalExert*.08)))
 const bathEnd=bathStart+bathDur
 const bedtime=1380+Math.round(Math.max(-24,Math.min(22,(energy-.55)*50+(musicWant-.5)*14+(outdoorWant-.5)*6)))
 const balcony2Start=dinnerStart+46
 const balcony2Dur=Math.round(Math.max(16,Math.min(30,18+14*energy)))
 at(balcony2Start,'balcony','watch',south,'晚风')
 const eveningLeisureStart=balcony2Start+balcony2Dur
 const diaryStart=bathStart-15
 if(musicLeft>=.55){
  const listenDur=Math.round(Math.max(24,Math.min(56,26+36*musicLeft+10*energy)))
  const listenSpot=pickSpot('listen','balcony')
  at(eveningLeisureStart,listenSpot,'listen',0,'听唱片')
  musicLeft=clamp(musicLeft-.55)
  const readSpot=pickSpot('read',listenSpot,listenSpot)
  at(eveningLeisureStart+listenDur,readSpot,'read',south,'读书','book')
 }else if(energy<.5){
  const readSpot=pickSpot('read','balcony')
  at(eveningLeisureStart,readSpot,'read',south,'读书','book')
 }else{
  at(eveningLeisureStart,'desk','write',south,'写点东西')
 }
 at(diaryStart,'desk','write',south,'写日记')
 at(bathStart-2,'bath','idle',north,'准备洗澡')
 at(bathStart,'bath','bath',north,'洗澡')
 at(bathEnd,'sink','brush',north,'刷牙')
 at(bathEnd+3,'sink','wash',north,'洗脸')
 const hearthStart=bathEnd+9
 const hearthDur=Math.round(Math.max(18,Math.min(28,22+8*energy)))
 at(hearthStart,'hearth','warm',north,'烤火')
 const preSleepRead=Math.min(hearthStart+hearthDur,bedtime-16)
 const preSleepSpot=pickSpot('read','hearth')
 at(preSleepRead,preSleepSpot,'read',south,'睡前阅读','book')
 at(bedtime-3,'bed','idle',east,'准备睡觉')
 at(bedtime,'bed','sleep',east,'睡觉')

 const next={
  sleepStart:bedtime,
  bedFullness:clamp(.82-BASE_DRAIN*Math.max(0,bedtime-(dinnerStart+35)),0,1),
  musicNeed:clamp(musicLeft-.06),
  paintNeed:clamp(paintLeft-.06),
  pianoNeed:clamp(pianoLeft-.06),
  outdoorNeed:clamp(outdoorLeft-.05),
  exertion:totalExert,
  sleepDebt:clamp(prev.sleepDebt+(TARGET_SLEEP-lastNightSleep)*.65-napDur*.25+Math.max(0,totalExert-26)*.2,0,80),
 }
 return {slots,next}
}

// Retain only the recent plans and a rolling state. Seeking backwards must
// reconstruct the same history, never inherit a later day's sleep debt.
const planCache=new Map()
let cursor=ANCHOR,state=INITIAL
function planFor(key){
 const cached=planCache.get(key)
 if(cached)return cached
 if(key<cursor||cursor<ANCHOR){cursor=ANCHOR;state=INITIAL}
 // For clocks outside the simulation era, preserve weekday alignment and
 // bound cold-start work even for a severely misconfigured device clock.
 if(key<ANCHOR||key-ANCHOR>36525){
  const era=364*20
  cursor=key-364-((key-ANCHOR)%era+era)%era
  state=INITIAL
 }
 while(cursor<key)state=buildDay(cursor++,state).next
 const lastBed=state.sleepStart
 const {slots,next}=buildDay(key,state)
 state=next;cursor=key+1
 const plan={slots,lastBed}
 if(planCache.size>=16)planCache.delete(planCache.keys().next().value)
 planCache.set(key,plan)
 return plan
}

function keyOf(date){
 return Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/DAY_MS)
}

export function dayPlan(date=new Date()){
 const key=keyOf(date)
 return planFor(key).slots.map(s=>({...s}))
}

function dailyNeeds(m,slots,lastBed){
 // Recover slow states on a clock seek, not by replaying thousands of ticks.
 const since=(kind,duration)=>{
  let elapsed=1440
  for(const s of slots)if(s.kind===kind)elapsed=Math.min(elapsed,(m-s.minute+1440)%1440)
  return clamp(elapsed/duration)
 }
 const wake=slots.find(s=>s.spot==='bed'&&s.kind==='wake'&&s.minute>60&&s.minute<720)?.minute??430
 const bed=slots.find(s=>s.kind==='sleep'&&s.minute>720)?.minute??1380
 const nap=slots.find(s=>s.kind==='nap')?.minute??787
 const napEnd=slots.find(s=>s.minute>nap)?.minute??nap+33
 const napDur=Math.max(1,napEnd-nap)
 let energy
 if(m<wake)energy=clamp(.14+.86*(1440-lastBed+m)/(1440-lastBed+wake))
 else if(m<bed)energy=clamp(1-(m-wake)/(bed-wake)+.13*clamp((m-nap)/napDur))
 else energy=clamp(.14+.86*(m-bed)/(1440-bed+wake))
 return {energy,
  hunger:1-since('eat',430),
  comfort:1-.6*since('wash',1000),
  curiosity:1-since('read',480),
  interest:1-since('listen',1440),
  social:1-since('idle',1440)}
}

// A change of weather can move the current task, but clearing a shower
// cannot bounce a reader back outside halfway through the same chapter.
function seekShelter(slot,air){
 if(!air||!['balcony','garden','chair'].includes(slot.spot))return slot
 if(!(air.rain>.2||air.snow>.2||air.wind>.8))return slot
 const kind=slot.kind==='water'?'watch':slot.kind
 const spot=kind==='watch'?'window':kind==='paint'?'desk':'sofa'
 const activity=resolveActivity(kind,spot,kind==='watch'?'lean':'sit',slot.expression)
 return {...slot,...activity,goal:kind==='watch'?'在窗边看天':slot.goal}
}
export function createLife(){
 let day,slots,lastBed,current,planned,previous,minute,needs,path=[],retry=0,elapsed=0
 const s={x:35,z:9,turn:0,phase:0,stride:0,kind:'idle',spot:'lounge',posture:'stand',expression:'auto',walking:false,goal:'休息'}
 function snapshot(){
  const out={...s,needs:{...needs}}
  if(s.kind==='paint'||s.kind==='idle'&&['desk','balcony'].includes(s.spot)){
   const i=slots.indexOf(planned)
   if(s.kind==='paint'){
    const resumed=slots[i-2]?.kind==='paint'&&slots[i-2].spot===planned.spot
    const duration=Math.max(1,slots[i+1].minute-current.minute)*60
    out.sketch=(resumed?.55:.07)+clamp(s.phase/duration)*(resumed?.45:.48)
   }else if(slots[i-1]?.kind==='paint'&&slots[i+1]?.kind==='paint')out.sketch=.55
  }
  return out
 }
 function arrive(){
  path=[];s.walking=false;s.kind=current.kind;s.turn=current.turn;s.phase=0
  s.spot=current.spot;s.posture=current.posture;s.expression=current.expression
  delete s.carry
 }
 function update(dt,hour,players=[],paused=false,date=new Date(),air){
  const key=keyOf(date)
  const m=((hour*60+1e-8)%1440+1440)%1440
  const seek=!current||Math.abs(m-previous)>.98||key!==day||dt===0&&m!==previous
  if(day!==key){day=key;({slots,lastBed}=planFor(key))}
  const appointment=slots.findLast(k=>k.minute<=m)
  const slot=seekShelter(!seek&&planned===appointment?current:appointment,air)
  if(paused&&!seek&&slot.kind!=='bath'&&slot.kind!=='sleep')return snapshot()
  previous=m
  if(minute!==Math.floor(m)||seek){minute=Math.floor(m);needs=dailyNeeds(m,slots,lastBed)}
  dt=Math.max(0,Math.min(.12,dt))
  const target=activitySpots[slot.spot]
  if(slot!==current||seek){
   planned=appointment;current=slot;s.goal=slot.goal;elapsed=retry=0;path=[];delete s.carry
   if(seek||slot.kind==='bath'||slot.kind==='sleep'){
    Object.assign(s,target);arrive();s.phase=(m-slot.minute)*60
    if(slot.minute===0)s.phase+=(1440-lastBed)*60
    return snapshot()
   }
   if(Math.hypot(s.x-target.x,s.z-target.z)<.2){arrive();return snapshot()}
   s.kind='walk';s.phase=0;s.spot=slot.spot;s.posture='stand';s.expression='auto'
   if(slot.carry)s.carry=slot.carry
  }
  s.phase+=dt
  if(s.kind!=='walk')return snapshot()
  s.walking=false;elapsed+=dt;retry-=dt
  if(retry>0)return snapshot()
  // Visitors can interrupt, not choose the destination. If a doorway is
  // occupied, wait and try again rather than pulling another random task.
  let obstacle,nearest=Infinity
  for(const p of players){
   const d=Math.hypot(p.u-s.x,p.v-s.z)
   if(d<nearest){nearest=d;obstacle={x:p.u,z:p.v,r:20}}
  }
  if(obstacle&&Math.hypot(target.x-obstacle.x,target.z-obstacle.z)<20&&Math.hypot(target.x-s.x,target.z-s.z)<42){
   path=[];retry=1;return snapshot()
  }
  if(!path.length)path=route(s.x,s.z,target.x,target.z,'home',obstacle)
  while(path.length&&Math.hypot(path[0].x-s.x,path[0].z-s.z)<.02)path.shift()
  if(!path.length){retry=elapsed>5?2:.45;return snapshot()}
  const point=path[0],dx=point.x-s.x,dz=point.z-s.z
  const next=advance(s.x,s.z,dx,dz,Math.min(36*dt,Math.hypot(dx,dz)),point,'home',false,obstacle)
  const distance=Math.hypot(next.x-s.x,next.z-s.z)
  if(distance<.001){path=[];retry=.5;return snapshot()}
  const a=Math.atan2(dx,dz)-s.turn
  s.turn+=Math.max(-10*dt,Math.min(10*dt,Math.atan2(Math.sin(a),Math.cos(a))))
  s.x=next.x;s.z=next.z;s.walking=true;s.stride=(s.stride+distance*.17)%(2*pi)
  if(Math.hypot(s.x-target.x,s.z-target.z)<.2)arrive()
  return snapshot()
 }
 const now=new Date()
 update(0,now.getHours()+now.getMinutes()/60,[],false,now)
 return {update,snapshot}
}
