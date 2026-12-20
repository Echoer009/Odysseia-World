import {pianoHands} from './music.js'
const {sin,cos,PI,min,max,round}=Math
const clamp=t=>max(0,min(1,t))
export const embrace={catch:.48,release:2.52,end:3.12,lift:7,front:.15}
const duration={cuddle:embrace.end,tilt:3,sway:4,catch:5,warm:4,snowman:7,sleep:6,stretch:4,cocoa:5,boots:4,cheeks:4,balance:5,blow:5,pout:2.2,wave:2.4,paint:12,piano:12}
const winter=['stretch','cocoa','boots','cheeks','balance','blow']
const ambient=['tilt','warm','catch','sway','tilt','warm','catch','sway','snowman','sleep',...winter]
const reach=(t,start,end,ramp)=>ease((t-start)/ramp)*ease((end-t)/ramp)
// Key each draw to shared room seconds, not frame rate or client arrival.
// A late join needs only a bounded lookback, never a replay from room start.
function draw(second,stream){
 let x=Math.imul(second+1,0x9e3779b1)^stream
 x=Math.imul(x^(x>>>16),0x7feb352d)
 x=Math.imul(x^(x>>>15),0x846ca68b)
 return ((x^(x>>>16))>>>0)/4294967296
}
function gestureAt(second){
 if(second<12||draw(second,1)>=.04)return
 // Only the first hit in a cluster plays. Leave 14+ quiet seconds even
 // after the longest gesture, and avoid repeating nearby candidates.
 const pick=sec=>ambient[Math.floor(draw(sec,2)*ambient.length)]
 const kind=pick(second)
 for(let i=1;i<=55&&second-i>=12;i++){
  if(draw(second-i,1)<.04&&(i<=20||pick(second-i)===kind))return
 }
 return {kind,start:second+draw(second,3)}
}
function ambientAt(clock){
 const second=Math.floor(clock)
 for(let i=0;i<=7;i++){
  const event=gestureAt(second-i)
  if(event&&clock>=event.start&&clock<event.start+duration[event.kind])return event
 }
}
const ease=t=>clamp(t)**2*(3-2*clamp(t))
// Original review IDs: 01, 02, 07, 08, 10, 11, 12, 16. Blinks are transient.
export const expressions=['calm','open','shy','curious','unimpressed','sleepy','happy','hum']
function expressionAt(kind,t,glancing,shy,blink){
 if(kind==='pout')return 'unimpressed'
 if(kind==='nap')return 'blink'
 if(kind==='sleep')return t<1.1?'sleepy':'blink'
 if(glancing)return 'curious'
 if(blink)return 'blink'
 switch(kind){
  case 'cuddle':return t<.65?'open':t<2.35?'happy':'open'
  case 'stretch':case 'cheeks':return 'happy'
  case 'cocoa':return t<2.7?'calm':'happy'
  case 'balance':return 'open'
  case 'blow':return 'curious'
  case 'sway':return 'hum'
  case 'catch':return t<2.5?'curious':'open'
  case 'warm':return t<2?'calm':'happy'
  case 'snowman':return t<4?'calm':'open'
  case 'wave':return 'open'
  case 'paint':return 'calm'
  case 'piano':return 'hum'
 }
 // Weight shifts, mitten adjustments and small head tilts are not reactions.
 return shy?'shy':'calm'
}
// Keep only the last presented landmarks. A new reaction can interrupt any
// stage without restarting from the previous expression's final pose.
const landmarks={
 calm:['round','still'], open:['round','smile'], shy:['shy','smile'], curious:['wide','dot'],
 unimpressed:['flat','line'], sleepy:['sleepy','yawn'], happy:['soft','smile'],
 hum:['soft','hum'], blink:['rest','still']
}
export function faceMotion(){
 let from,current,target,start,last,lid=0
 return (mood,now,blinking=false)=>{
  const [eye,mouth]=landmarks[mood]??landmarks.open
  const end={eye,mouth,blush:mood==='shy'?1:0}
  if(!current||now<last||now-last>.5){
   from=current=end;start=now;target=mood;lid=0
  }else if(target!==mood){
   from=current;start=now;target=mood
  }
  const age=now-start
  const dt=now-(last??now)
  last=now
  lid=clamp(lid+(blinking?dt/.075:-dt/.115))
  // Look first; the mouth follows about two animation beats later. Never
  // close the eyes just to switch between two open-eyed expressions.
  let gaze=eye,lips=mouth
  if(from.eye!==eye&&age<.24){
   const closed=id=>id==='soft'||id==='rest'
   if(age<.045)gaze=from.eye
   else if(closed(from.eye)&&closed(eye))gaze='rest'
   else if(closed(from.eye))gaze=age<.14?'lid':'half'
   else if(closed(eye))gaze=age<.14?'half':'lid'
   else if(eye==='wide')gaze=age<.14?'round':'bright'
   else gaze=age<.14?'half':'relaxed'
  }
  if(from.mouth!==mouth&&age<.36){
   if(age<.09)lips=from.mouth
   else if(age<.21)lips=from.mouth==='smile'?'hint':'small'
   else lips=mouth==='smile'?'hint':mouth==='yawn'?'part':'small'
  }
  const blush=from.blush+(end.blush-from.blush)*ease(age/.42)
  current={eye:gaze,mouth:lips,blush}
  if(lid>.18&&!['rest','soft'].includes(gaze))gaze=lid>.8?'rest':lid>.5?'lid':'half'
  return {eye:gaze,mouth:lips,blush:round(blush*3)}
 }
}
export function stillFace(mood){
 const [eye,mouth]=landmarks[mood]??landmarks.open
 return {eye,mouth,blush:mood==='shy'?3:0}
}
// Posture is a property of the resident's current snapshot, never inferred
// from furniture coordinates. Actions only shape the body and handle props.
const postures=['stand','sit','lie','lean']
const legacyPosture={read:'sit',wake:'sit',nap:'sit',eat:'sit',sleep:'lie'}
const legacySpot={read:'sofa',wake:'bed',nap:'sofa',eat:'dining',sleep:'bed'}
const seatBySpot={sofa:1,bed:1.55,dining:.8,piano:.8,desk:.8,bench:1,chair:1}
function activityPosture(life){
 return postures.includes(life.posture)?life.posture:legacyPosture[life.kind]??'stand'
}
function applyPosture(p,life){
 const posture=activityPosture(life)
 const spot=life.spot??legacySpot[life.kind]??null
 p.posture=posture
 p.seat=posture==='sit'?(seatBySpot[spot]??1):0
 p.chair=posture==='sit'&&spot==='dining'?1:0
 p.inBed=posture==='lie'&&spot==='bed'
 if(p.inBed)p.turn=0
 return posture
}
function pianoPose(p,t,score){
 const raw=typeof pianoHands==='function'?pianoHands(t,score):null
 const source=Array.isArray(raw)?raw:[]
 const rest=[-14,14]
 p.pianoHands=[0,1].map(i=>{
  const h=source[i]??{}
  const x=Number.isFinite(h.x)?max(-24,min(24,h.x)):rest[i]
  const press=clamp(Number.isFinite(h.press)?h.press:0)
  return {x,press}
 })
 p.piano=true
 p.up=-.07+.03*sin(t*.8);p.dip=.2;p.look=.1*sin(t*.63);p.roll=.025*sin(t*.9);p.lean=.9+.25*sin(t*.51)
 p.arms=p.pianoHands.map((h,i)=>{
  const side=i===0?-1:1
  const elbowX=max(-26,min(26,side*18+(h.x-side*14)*.4))
  return [elbowX,43,19, h.x,59-3*h.press,31+1.5*h.press]
 })
}
function paintPose(p,t){
 const stroke=sin(t*2.2),sweep=sin(t*.9),lift=.5+.5*sin(t*3.1),dab=sin(t*4.2)
 p.up=-.2+.03*stroke;p.dip=.24;p.look=.17*sweep+.05*stroke;p.roll=.04*sweep;p.lean=1.2
 p.palette=true;p.brush=true
 p.arms=[[-19,40,16,-13+1.2*sweep,42+.8*dab,31],
  [21,44,14,14+10*stroke,48+7*sweep+3*lift,39+3*stroke]]
}
// The household owns the intention and elapsed time. Pose sampling never
// chooses a new activity, even if the renderer misses several frames.
function householdPose(p,life){
 const phase=life.phase,kind=life.kind
 const posture=applyPosture(p,life)
 const cycle=sin(phase*2.8),step=life.stride
 // Meals and reading last minutes. Break gestures up with stillness.
 const active=ease(.54+sin(phase*.41+1.35*sin(phase*.18)))
 const lift=active*(.5-.5*cos(phase*2.1))
 const both=(fn)=>{p.arms=[fn(-1),fn(1)]}
 if(kind==='walk'){
  p.gait=life.walking===false?0:sin(step);p.swingFoot=life.walking===false?0:cos(step)
  p.breath+=1.6*Math.abs(p.swingFoot);p.twist=-.09*p.gait
  p.load=.49*p.gait;p.roll=.025*p.gait;p.drape-=1.2*p.gait
  both(s=>[s*17,41,2-s*5*p.gait,s*21,29+2*Math.abs(p.gait),6-s*13*p.gait])
 }else if(kind==='read'){
  p.up=-.25;p.dip=.36;p.look=.11*sin(phase*.53);p.roll=.045
  both(s=>[s*17,37,10,s*13,44+cycle,26])
 }else if(kind==='cook'){
  p.up=-.21;p.twist=.09*cycle*active;p.lean=1.3
  both(s=>s<0?[-19,41,13,-11,49,31]:[23,49,12,7+8*cycle*active,62+lift*6,32+active*7*cos(phase*2.8)])
 }else if(kind==='eat'){
  p.up=-.16-.11*lift;p.dip=.32;p.bowl=true
  both(s=>s<0?[-18,40,13,-11,45,26]:[19,41,16,10-6*lift,46+15*lift,29-2*lift])
 }else if(kind==='brush'){
  p.up=-.08;p.roll=.035*cycle
  both(s=>s<0?[-19,39,12,-12,39,23]:[24,42,15,14+4*sin(phase*12),59+cycle,29])
 }else if(kind==='write'){
  p.up=-.32;p.look=.1*cycle*active
  both(s=>[s*19,36,11,s*10+(s>0?cycle*6*active:0),42,32+3*active*sin(phase*7)])
 }else if(kind==='listen'){
  p.roll=.06*sin(phase*3.8);p.up=.09;p.lean=2*cycle
 }else if(kind==='wake'||kind==='nap'){
  p.up=-.17;p.roll=.15+.035*cycle
  both(s=>[s*17,36,7,s*8,34,20])
 }else if(kind==='wash'){
  p.dip=.45;p.up=-.22
  both(s=>[s*20,40,15,s*9,45+17*lift,31-5*lift])
 }else if(kind==='prepare'||kind==='dishes'){
  p.up=-.21;p.dip=.32;p.twist=.09*cycle
  both(s=>[s*17,40,13,s*6+4*cycle,56+s*3*cycle,31+s*3*cos(phase*3.6)])
 }else if(kind==='water'){
  p.up=-.14;p.twist=.11;p.lean=2;p.roll=.05*cycle
  both(s=>[s*17,37,11,s*10,40+cycle*3,25])
 }else if(kind==='watch'){
  p.up=.14+.06*cycle;p.look=.35*sin(phase*.64);p.roll=.05*cycle
 }else if(kind==='sleep'){
  if(p.inBed)p.turn=0
  p.look=.16;p.up=.05;p.roll=.13
  p.lean=p.shift=p.crouch=p.twist=p.dip=0;p.breath=.75*sin(phase*1.25)
 }else if(kind==='warm'){
  both(s=>[s*17,37,8,s*10,45+s*cycle*2,28]);p.up=-.09
 }else if(kind==='paint'){
  paintPose(p,phase)
 }else if(kind==='piano'){
  pianoPose(p,phase,life.score)
 }
 if(kind==='walk'&&life.carry&&life.carry!=='cup'){
  p.bowl=life.carry!=='book';p.empty=life.carry==='dish';p.book=life.carry==='book'
  both(s=>[s*18,37,12,s*11,44,25])
 }
 if(kind==='cocoa'||life.carry==='cup'&&kind==='walk'){
  const sip=kind==='cocoa'?lift:0
  p.cup=true;p.up=-.12+.15*sip
  both(s=>[s*17,38+6*sip,13,s*10,40+18*sip,26+3*sip])
 }
 if(posture==='lean'){p.lean=(p.lean??0)+2.4;p.drape=(p.drape??0)-.6}
 p.key+=':'+kind+':'+round(step*18)+':'+(life.carry??'')+':'+posture+':'+(life.spot??'')
}
export function behavior(style='classic',reviewFaces=false,reviewMoves=false,starry=false){
 const redesign=style==='soft'||style==='bold',fps=redesign?30:24
 const animateFace=faceMotion()
 let skipThrough=-Infinity
 let reviewStart,shyUntil=-Infinity
 let clothTime,clothX,lastBeat,shoulders=0
 let action,started=0,sequence=-1,glance,previous,source,transition=0
 function react(event,now){
  if(!event||!['pout','wave'].includes(event.kind)||event.seq===sequence)return
  sequence=event.seq;started=now-(event.age||0)/1000;action=event.kind
 }
 function sync(event,now){
  glance=event?{...event,start:now-event.age/1000}:null
 }
 function update(now,players,burst,clock=now,life){
  const age=now-started
  let kind='idle',t=clock
  const privateTime=life?.kind==='bath'||life?.kind==='sleep'
  const guest=!privateTime&&players.find(p=>p.cuddle!=null)
  if(privateTime){
   action=null;glance=null;kind=life.kind;t=life.phase
  }else if(guest){
   kind='cuddle';t=guest.cuddle
   skipThrough=clock+embrace.end-t
  }else if(reviewMoves&&!reviewFaces){
   reviewStart??=now
   const elapsed=now-reviewStart
   const preview=winter[Math.floor(elapsed/6)%winter.length]
   if(elapsed%6<duration[preview]){kind=preview;t=elapsed%6}
  }else if(action&&age>=0&&age<duration[action]){
   kind=action;t=age
   skipThrough=clock+duration[action]-age
  }else if(life&&!reviewFaces){
   kind=life.kind;t=life.phase
  }else if(!reviewFaces){
   const event=ambientAt(clock)
   if(event&&event.start>skipThrough){
    const seasonal=starry&&['snowman','blow','boots','catch'].includes(event.kind)
    if(!seasonal){kind=event.kind;t=clock-event.start}
   }
  }
  if(reviewFaces){reviewStart??=now;kind='idle';t=now}
  const g=!reviewMoves&&glance&&kind==='idle'?(now-glance.start)/glance.duration:-1
  // Only a glance actually shown while idle can start the short reaction.
  // Snapshots can clear the glance before its after-effect finishes.
  const glancing=g>=0&&g<1
  if(glancing)shyUntil=glance.start+glance.duration+1.35
  if(kind!=='idle')shyUntil=-Infinity
  const shy=!glancing&&now<shyUntil
  const look=g>=0&&g<1?glance.angle*ease(g*4)*ease((1-g)*3):0
  // Space blinks on one shared timeline so two timers never fire back to back.
  const blinkPhase=clock%15.2
  const blink=blinkPhase<.15||(blinkPhase>=4.7&&blinkPhase<4.84)||(blinkPhase>=10.8&&blinkPhase<10.95)
  const frame=Math.floor(t*fps)/fps
  const result=pose(kind,frame,0,round(look*24)/24,blink,kind==='piano'?life?.score:undefined)
  const living=privateTime||life&&kind===life.kind&&!guest&&!reviewFaces&&!reviewMoves
  const wanted=life?.expression
  const chosen=!reviewFaces&&wanted&&wanted!=='auto'&&expressions.includes(wanted)?wanted:null
  if(life){result.turn=life.turn;result.key+=':'+round(life.turn*80)}
  if(living)result.kind=kind
  const beat=Math.floor(clock*fps)/fps
  result.breath=1.1*sin(beat*1.8)+(result.rise??0)
  result.shift=1.6*sin(beat*.82)+.55*sin(beat*1.23)
  result.drape+=.88*sin(beat*1.32)+.47*sin(beat*2.03)
  if(!redesign){
   const idle=kind==='idle'
   // Gaze leads the shoulders. Pause between glances instead of constantly
   // rocking the head; never interrupt the room's scripted gestures.
   const hold=(at,length,ramp)=>ease(at/ramp)*ease((length-at)/ramp)
   // Stagger small gestures independently. Leave room for a full return
   // to neutral on either side of a window, including skipped windows.
   const slot=Math.floor(beat/9)
   const local=beat-slot*9-draw(slot,4)*4
   const glanceSide=draw(slot,5),hands=draw(slot,6)
   const trail=glanceSide<.4?0:(glanceSide<.7?-1:1)*hold(local,3.3,.8)
   const nest=hands<.32?hold(local-.4,3.8,.92):0
   const adjust=hands>.82?hold(local-.5,3.1,.78):0
   const weight=Math.tanh(1.55*sin(beat*1.09+.32*sin(beat*1.55)))
   const settle=sin(beat*1.09-.48)
   result.wind=1.03*sin(beat*1.47-.3)+.58*sin(beat*2.21)
   result.twist=0
   // Settle over one boot before releasing the other heel. The intervals
   // share the existing room clock, so they cannot drift between clients.
   const phase=beat%23
   const transfer=hold(phase-.35,4.85,1.06)-hold(phase-5.55,5.76,1.28)
    +.77*hold(phase-12.4,3.55,1.12)-.88*hold(phase-17.4,4.46,1.05)
   const load=result.support??(idle?transfer*.9+.10*weight:
    kind==='sway'?result.lean/6:kind==='catch'?-.74:kind==='tilt'?.64:kind==='pout'?-.55:0)
   result.load=load
   if(idle){
    // The room makes the only random draw on arrival. No proximity scan:
    // a missed approach must be indistinguishable from an empty square.
    const dt=lastBeat==null?0:max(0,min(.2,beat-lastBeat))
    const focus=g>=0&&g<=1?ease(g*4)*ease((1-g)*3):0
    const gaze=.255*trail+.042*sin(beat*1.56)
    result.look=look+gaze*(1-focus)
    const shoulderTarget=(.076*settle+.27*gaze)*(1-focus)+.41*look
    shoulders+=(shoulderTarget-shoulders)*(1-Math.exp(-dt*4.2))
    result.roll=.024+.028*settle+.038*load-.09*result.look+.065*adjust
    result.up=.05*sin(beat*1.76)+.1*nest-.16*adjust
    result.twist=shoulders
    result.shift=2.65*load+.32*weight
    result.lean=.48*settle-.52*load
    result.breath=.68*sin(beat*1.8)-1.12*(1-load*load)
    result.drape-=.74*settle+.64*load
    // The mittens come together loosely, then one reaches for the clasp.
    for(const [i,side] of [-1,1].entries()){
     const reach=side<0?adjust:0
     const swing=sin(beat*1.76+side*.75)
     result.arms[i]=[side*(13.2+.62*swing+reach),40+.48*side*weight+3*reach,12+2*nest,
      side*(3.2+.75*nest+1.4*reach)+.55*settle,33-side*1.35+.54*swing+5*nest+12*reach,19-side*1.55+3*nest+5*reach]
    }

   }
   if(!idle){
    // Reach over the supporting leg. Sway already drives its own lean.
    result.shift=kind==='sway'?0:2.3*load+.28*settle
   }
   if(living)householdPose(result,life)
   result.mood=chosen??expressionAt(kind,frame,glancing,shy,blink)
   if(reviewFaces){
    result.mood=expressions[Math.floor((now-reviewStart)/2.5)%expressions.length]
    result.look=0;result.roll=0;result.up=0;result.twist=0
   }
   const naturalBlink=!reviewFaces&&blink&&kind!=='sleep'
   const emotion=naturalBlink?(chosen??expressionAt(kind,frame,glancing,shy,false)):result.mood
   result.face=animateFace(emotion,now,naturalBlink)
   lastBeat=beat
  }
  if(redesign){
   const soft=style==='soft',wave=kind==='wave',idle=kind==='idle'
   result.phase=beat
   const lid=Math.min(beat%4.7,beat%7.9)
   result.lid=ease(lid/.09)*ease((.24-lid)/.09)
   if(idle)result.mood='open'
   const drift=sin(beat*1.7),sway=sin(beat*.82)
   result.roll+=idle?(.043*drift+.048*sway):.02*drift
   result.breath+=.42*sin(beat*3.4-.7)
   result.look+=.06*sin(beat*.91)
   result.lean+=idle?1.55*sin(beat*.82-.48):0
   if(wave){
    const h=clamp((frame-.13)/1.38)*2
    result.jump=h>=2?0:(soft?10:7)*sin(PI*h)**2
    result.dip+=.53*Math.exp(-(((frame-.12)/.095)**2))+.4*Math.exp(-(((frame-1.53)/.12)**2))
   }
   if(kind==='snowman')result.crouch=ease(result.crouch)
   const rest=idle?1:1-ease(frame/.42)*ease((duration[kind]-frame)/.45)
   // Arms ease in after the bag lowers, and lead on the way back.
   result.carry=idle?1:1-ease(frame/.24)*ease((duration[kind]-frame)/.26)
   if(!soft&&!idle){
    const reach=ease((frame-.15)/.28)*ease((duration[kind]-frame-.14)/.32)
    const arm=result.arms[0],restArm=[-22,42,2,-27,30,4]
    result.arms[0]=arm.map((v,j)=>restArm[j]+(v-restArm[j])*reach)
   }
   if(idle||rest>0)for(const [i,side] of [-1,1].entries()){
    const a=result.arms[i]
    const amount=soft?.5+.5*sin(beat*.79-.6):0
    a[0]+=side*rest*(1.2*drift-amount*3)
    a[3]+=side*rest*(soft?-18*amount:side<0?3:4+2*sway)
    a[4]+=rest*(soft?11*amount+1.25*drift:.9*drift)
    a[5]+=rest*(soft?amount*13:side<0?-3:1.5*sway)
   }
  }
  if(redesign){result.twist=0;result.load=0}
  if(chosen)result.mood=chosen
  result.chair??=0
  result.seat??=0;result.inBed??=false;result.gait??=0;result.swingFoot??=0
  if(guest){
   result.held=guest.carried
   result.breath*=.22
   result.key+=':'+Number(guest.carried)
  }
  if(previous&&previous.kind!==kind){source=previous;transition=now}
  if(source){
   const mix=ease((now-transition)/(redesign?.38:.43))
   if(mix>=1)source=null
   else{
    for(const key of ['roll','lean','up','jump','crouch','dip','look','shift','drape','twist','load','kick','gait','swingFoot','seat','chair'])result[key]=source[key]*(1-mix)+result[key]*mix
    if(redesign)result.carry=source.carry*(1-mix)+result.carry*mix
    result.arms=result.arms.map((arm,i)=>arm.map((v,j)=>source.arms[i][j]*(1-mix)+v*mix))
   }
  }
  // The shoes are quiet during weight transfer. A free heel settles back
  // before the support side can change, including interrupted gestures.
  result.release=Math.sign(result.load)*ease((Math.abs(result.load)-.43)/.56)
  // The waist leads and the fabric settles after a change of direction.
  // Advance only on animation beats, independent of display refresh rate.
  const hip=result.lean+result.shift
  if(clothTime==null||beat<clothTime||beat-clothTime>.5)clothX=hip
  else clothX+=(hip-clothX)*(1-Math.exp(-8*(beat-clothTime)))
  clothTime=beat
  result.drape+=max(-2.5,min(2.5,clothX-hip))
  result.key+=':'+result.mood+':'+beat+':'+(source?round((now-transition)*60):'')
  if(result.face)result.key+=`:${result.face.eye}:${result.face.mouth}:${result.face.blush}`
  previous=result
  return result
 }
 return {update,react,sync}
}
export function pose(kind,t,turn=0,look=0,blink=false,score){
 if(!Object.hasOwn(duration,kind))kind='idle'
 const weight=kind==='idle'?0:ease(t/.32)*ease((duration[kind]-t)/.48)
 const wave=kind==='wave',sleep=kind==='sleep'
 const jump=wave&&t<1.4?Math.abs(sin(t*PI/.7))*10:0
 const crouch=kind==='snowman'?clamp(min(t,7-t)*2):0
 const dip=0
 const roll=kind==='tilt'?.24*sin(t*PI/3):sleep?.2:kind==='pout'?-.13:wave?.1*sin(t*5):0
 const lean=kind==='sway'?sin(t*PI/2)*6:0
 const up=kind==='catch'?.29:kind==='snowman'?-.22*crouch:sleep?-.19:0
 const breath=1.1*sin(t*(sleep?1.4:1.8))
 const mood=expressionAt(kind,t,false,false,blink)
 const drape=weight*((kind==='sway'? -3*cos(t*PI/2):0)+roll*5)+jump*.16
 const frame={kind,t,turn,look,jump,crouch,dip,kick:0,shift:0,drape,roll:roll*weight,lean:lean*weight,up:up*weight,breath,mood,arms:armPose(kind,t,weight),posture:'stand',seat:0,chair:0,inBed:false,key:[kind,t,turn,look,mood].join(':')}
 if(winter.includes(kind))winterPose(frame)
 if(kind==='cuddle'){
  // Left mitten cups the base; the right palm presses the crown twice.
  const hold=reach(t,.46,2.54,.40)
  const pat=reach(t,.91,1.46,.25)+reach(t,1.58,2.13,.25)
  const stretch=reach(t,0,embrace.end,.4)
  frame.pat=pat
  frame.cradle=35+6*hold-2.4*pat
  frame.roll=.085*hold+.034*pat
  frame.up=-.14*stretch-.055*pat
  frame.dip=.48*(stretch-hold)+.14*pat
  const hands=[[-21,32,20,-7,frame.cradle-14+4*pat,45],
   [22,43,17,16-12*hold+3*sin(t*10)*pat,frame.cradle+16-5*pat,40]]
  frame.arms=frame.arms.map((arm,i)=>arm.map((v,j)=>v+(hands[i][j]-v)*stretch))
 }
 if(kind==='paint')paintPose(frame,t)
 else if(kind==='piano')pianoPose(frame,t,score)
 if(kind==='piano'&&score)frame.key+=':'+score
 return frame

}

// Play the movement through the hips and head, then lead with the mittens.
function winterPose(p){
 const {kind,t}=p
 const f=reach(t,0,duration[kind],.76)
 const arm=(index,goal)=>{p.arms[index]=p.arms[index].map((v,j)=>v+(goal[j]-v)*f)}
 const rock=sin(2.2*t)*f
 switch(kind){
  case 'stretch':{
   const lift=reach(t,.25,3.75,1.02)
   p.rise=2.2*lift;p.up=.17*lift;p.roll=.1*rock;p.support=.62*rock
   for(const [i,s] of [-1,1].entries())arm(i,[s*30,46+11*lift,14,s*(38+5*lift),50+25*lift+s*3*rock,20])
   break
  }
  case 'cocoa':{
   const sip=reach(t,.85,3.55,.95)
   p.up=-.14*f+.13*sip;p.dip=.28*sip;p.support=.35*rock
   for(const [i,s] of [-1,1].entries())arm(i,[s*18,39+8*sip,15,s*10,40+19*sip,27+3*sip])
   break
  }
  case 'boots':{
   p.support=-.96*f;p.look=.19*f;p.up=-.29*f;p.lean=-2*f
   p.kick=reach(t,.75,1.68,.43)+.83*reach(t,2,2.93,.43)
   p.dip=.22*p.kick
   arm(0,[-23,40,8,-34,39+5*p.kick,12]);arm(1,[19,40,11,20,32,20]);break
  }
  case 'cheeks':{
   p.roll=.14*rock;p.support=.48*rock;p.dip=.48*f
   for(const [i,s] of [-1,1].entries())arm(i,[s*19,44,18,s*(14-2*rock),61+s*2*rock,27])
   break
  }
  case 'balance':{
   p.support=.96*rock;p.roll=-.17*rock;p.lean=3*rock;p.drape=-4*rock;p.look=.2*rock
   for(const [i,s] of [-1,1].entries())arm(i,[s*28,49-s*4*rock,8,s*44,48-s*9*rock,11]);break
  }
  case 'blow':{
   const send=reach(t,1.65,4.6,.72)
   p.look=-.33*f;p.up=-.12*f+.21*send;p.support=-.7*f;p.lean=-1.5*send
   arm(0,[-23,42,16,-14-19*send,54+3*send,32]);arm(1,[16,38,14,4,36,22]);break
  }
 }
}

// Arms and props use the same local 3D axes and z buffer as the original B model.
export function accessories(pose,put,uniform=false){
 const {kind,t,crouch}=pose
 const ivory=0xfff4df,shade=0xc2acac,skin=0x1d5545,rose=0xf63f61
 function orb(x,y,z,r,col){
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
   const a=r*r-i*i-j*j
   if(a<0)continue
   const d=round(Math.sqrt(a))
   put(x+i,y+j,z+d,col===ivory&&i-j>r*.6?shade:col)
   put(x+i,y+j,z-d,col===ivory?shade:col)
   if(!d)continue
   put(x+d,y+j,z+i,col);put(x-d,y+j,z+i,col)
  }
 }
 // Sculpt the cloth around each bent arm, not a stack of white spheres.
 function tube(a,b,radius,cuff=false){
  const [dx,dy,dz]=b.map((v,k)=>v-a[k]),length=Math.hypot(dx,dy,dz)||1
  const ux=dx/length,uy=dy/length,uz=dz/length
  const xy=Math.hypot(ux,uy),vx=xy?-uy/xy:1,vy=xy?ux/xy:0
  const rows=Math.ceil(length*1.4)
  for(let j=0;j<=rows;j++){
   const t=j/rows,r=radius(t)
   for(let k=0;k<36;k++){
    const c=cos(k*PI/18),s=sin(k*PI/18)
    const x=vx*c-uz*vy*s,y=vy*c+uz*vx*s,z=xy*s
    const light=.6*y+.55*z-.47*x+.14*cos(k*PI/4.5+t)
    const col=cuff?(light>.1?0xfff5d9:0xdec1b2):
     light>.55?0xfffdf3:light>.02?0xf4e8dc:light>-.57?0xdccdd1:0xbda9b4
    put(a[0]+t*dx+r*x,a[1]+t*dy+r*y,a[2]+t*dz+r*z,col)
   }
  }
 }
 function palm(x,y,z,r,near){
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
   const d=Math.sqrt(r*r-i*i-j*j)
   if(!Number.isFinite(d))continue
   if(i*i+j*j>r*r-.5)continue
   const color=uniform?(j<-.48*r?0xd68e75:i-j>r*.5?0xf3ad8e:0xffd6b5):j<-.48*r?0x143831:i-j>r*.5?0x205844:near?0x429474:0x20654e
   put(x+i,y+j,z+d,color);put(x+i,y+j,z-d,j<0?0x153c32:skin)
   put(x+d,y+j,z+i,j<0?0x153c32:skin);put(x-d,y+j,z+i,color)
  }
 }
 for(const [i,side] of [-1,1].entries()){
  const arm=pose.arms[i],elbow=arm.slice(0,3),hand=arm.slice(3)
  const length=Math.hypot(...hand.map((v,j)=>v-elbow[j]))||1
  const joint=d=>hand.map((v,j)=>v+(elbow[j]-v)*min(.92,d/length))
  const shoulder=[side*12,51,2],wrist=joint(3.1),seam=joint(7.3)
  orb(...shoulder,5,0xf6ede1)
  tube(shoulder,elbow,t=>5.05+.76*sin(PI*t))
  orb(...elbow,4,0xe8dbd7)
  tube(elbow,seam,t=>5.05+.78*sin(t*PI)-.52*t*t)
  tube(seam,wrist,t=>5.3-.38*t,true)
  palm(...hand,4,side<0)
  palm(hand[0]-side*3.2,hand[1]+.65,hand[2]+2.8,2,side<0)
 }
 if(kind==='cocoa'||pose.cup){
  const [a,b]=pose.arms
  const y=(a[4]+b[4])/2,z=(a[5]+b[5])/2
  const scale=pose.cup?1:reach(t,.15,4.85,.55)
  if(scale>.05){
   for(let h=-6;h<=6;h++)for(let j=0;j<52;j++){
    const theta=j*PI/26,r=scale*(7+h*.09)
    const col=h===6||h===-5?ivory:cos(theta)>.52?0xe4523b:0xa32830
    put(r*sin(theta),y+h*scale,z+r*cos(theta),col)
   }
   for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++)if(i*i+j*j<=49)put(i*scale,y+5*scale,z+j*scale,0x693722)
   for(let j=0;j<6;j++)for(let i=-3;i<=3;i++){
    if(Math.abs(i)<=j&&(j<4||Math.abs(i)>j-4))put(i*scale,y+(j-2)*scale,z+7.6*scale,ivory)
   }
   for(let i=0;i<12;i++){
    const u=(t*.78+i/12)%1
    put((-4+2*sin(8*u+t))*scale,y+(7+u*13)*scale,z,0xfff0da)
   }
  }
 }
 if(pose.bowl||kind==='dishes'){
  const [, , , ,y,z]=pose.arms[0]
  for(let k=-5;k<=4;k++)for(let j=0;j<64;j++){
   const a=j*PI/32,r=10+k*.56
   put(r*cos(a),y+k,z+r*sin(a),k===3?0x428286:k===4?0xfff6da:0xc3e4d5)
  }
  if(!pose.empty&&kind!=='dishes')for(let i=-10;i<=10;i++)for(let j=-10;j<=10;j++)if(i*i+j*j<105)
   put(i,y+3,z+j,i*i+(j+4)**2<13?0xfda632:(i+j)%7===0?0x6e9f54:0xffe7b4)
 }
 if(['cook','eat','brush','write'].includes(kind)){
  const [,,,x,y,z]=pose.arms[1]
  const brush=kind==='brush',cook=kind==='cook',writing=kind==='write'
  for(let i=-3;i<=16;i++)for(let j=0;j<3;j++){
   const c=brush?i>10?0xfff6dc:0x50cbbf:writing?0xf0ae46:cook?0xa66938:0xffefc7
   put(x+j-(brush||kind==='eat'?i:0),y+(cook?-1:writing?1:.2)*i,z+(cook?i:0),c)
  }
  if(cook)orb(x,y-15,z+16,4,0x784433)
  if(brush)orb(x-13,y+3,z,3,0xfff8e6)
 }
 if(kind==='read'||pose.book){
  const y=pose.arms[0][4]
  for(let i=-14;i<=14;i++)for(let j=-8;j<=8;j++){
   const h=y+j+.16*Math.abs(i),z=30-j*.35-.25*Math.abs(i)
   put(i,h,z,Math.abs(i)<2?0xd19d4c:Math.abs(j)===8?0xffdb98:0x2e695f)
   if(j===5&&Math.abs(i)>2)put(i,h,z+1,0xffcf73)
   put(i,h,z-1,ivory)
  }
 }
 if(kind==='water'){
  const y=pose.arms[0][4]
  orb(0,y-2,28,9,0x478884)
  for(let i=0;i<19;i++)for(let j=-1;j<=1;j++)put(j,y-2+i*.38,33+i,0x84c4bc)
  for(let i=0;i<8;i++){
   const f=(t*1.6+i/8)%1
   put(i%3-1,y+4-32*f*f,51+10*f,0xbdf7ff)
  }
 }
 if(kind==='wash'||kind==='dishes')for(let i=0;i<9;i++){
  const f=(t+i*.27)%1
  put(6*sin(i*2),43+9*f,32+3*cos(i),i%2?0xd7fcff:0xfffcf0)
 }
 if(kind==='boots'||kind==='blow'){
  const blowing=kind==='blow',hand=pose.arms[0]
  for(let i=0;i<18;i++){
   const time=blowing?t-1.83:t-(i<9?1.19:2.42)
   if(t<.68||time>1.55||(!blowing&&time<0))continue
   const u=clamp((time-i*.016)/(blowing?1.22:.65))
   if(u>=1)continue
   const x=blowing?hand[3]-u*(20+i%6*4):9+u*(6+i%5*3)
   const y=blowing?hand[4]+4+u*(i%7*4+4):6+18*u*(1-u)-6*u
   put(x+sin(i*9)*3,y+cos(i*3)*1.5,(blowing?hand[5]:18)+sin(i*4)*(3+12*u),i%3?0xe3faff:0xadd4ff)
  }
 }
 if(kind==='snowman'){
  // Counteract the squat so the snowman stays planted on the snow.
  const y=18*crouch
  orb(-22,y+8,32,round(3+7*clamp(t/2)),0xd3ecff)
  if(t>2){orb(-22,y+21,32,7,ivory);for(const i of [-3,3])orb(i-22,y+22,39,1,0x251638);orb(-22,y+20,40,1,0xff912e)}
  if(t>4)for(let x=-7;x<=7;x++)orb(x-22,y+15,38,1,rose)
 }
 if(kind==='paint'||pose.palette){
  const [lx,ly,lz]=pose.arms[0].slice(3)
  const px=round(lx-2),py=round(ly+2),pz=round(lz+3)
  for(let i=-8;i<=8;i++)for(let j=-5;j<=5;j++){
   const r=(i/8)**2+(j/5)**2
   if(r>1)continue
   put(px+i,py,pz+j,r>.72?0xb07a48:0xd9a96a)
   put(px+i,py-1,pz+j,(i+j)%3?0xc08e55:0xe8c186)
  }
  for(const [dx,dz,col] of [[-4,-2,0xe4574d],[-1,1,0xf2c14e],[3,-2,0x5aa7d8],[4,2,0x6dbb6d],[-4,2,0xfff8e6]])
   orb(px+dx,py+1,pz+dz,1,col)
 }
 if(kind==='paint'||pose.brush){
  const [hx,hy,hz]=pose.arms[1].slice(3)
  const palette=[0xe4574d,0xf2c14e,0x5aa7d8,0x6dbb6d,0xfff8e6]
  const tip=palette[Math.floor((t*.6)%palette.length)]
  for(let i=0;i<=14;i++){
   const u=i/14
   put(round(hx+u*.8),round(hy+u*1.5),round(hz+2+u*10),i<2?0xe9d7b4:i<12?0x9a6237:0xc7ccd2)
  }
  for(let i=0;i<5;i++)put(round(hx+.8+(i%2?1:0)),round(hy+1.5+(i-2)*.4),round(hz+12+Math.floor(i/2)),tip)
 }
 if(kind==='piano'||pose.piano){
  const fingers=pose.pianoHands??[{x:pose.arms[0][3],press:0},{x:pose.arms[1][3],press:0}]
  for(const [i,side] of [-1,1].entries()){
   const [hx,hy,hz]=pose.arms[i].slice(3)
   const press=clamp(fingers[i]?.press??0)
   for(let f=0;f<4;f++){
    const spread=(f-1.5)*1.7,reach=6+f*.15
    for(let s=0;s<=reach;s++){
     const u=s/reach
     const x=round(hx+spread*(1-.35*u))
     const y=round(hy-.6-u*(.5+1.8*press))
     const z=round(hz+2+u*6)
     const col=u>.7?(uniform?0xffd6b5:0x429474):u>.2?(uniform?0xf3ad8e:0x2f735d):(side<0?0x20654e:0x205844)
     put(x,y,z,col)
     if(s%2===0)put(x,y,z+1,uniform?0xf3ad8e:0x429474)
    }
   }
  }
 }
}

function armPose(kind,t,weight){
 return [-1,1].map(side=>{
  const rest=[side*13.2,40,12,side*3.2,33-side*1.35,19-side*1.55]
  let elbow=rest.slice(0,3),hand=rest.slice(3)
  if(kind==='wave'&&side<0){elbow=[-29,48,15];hand=[-36+sin(t*13)*7,65,18]}
  if(kind==='warm'){elbow=[side*17,40,16];hand=[side*3,49+side*sin(16*t)*3,23]}
  if(kind==='sway'||kind==='sleep'){elbow=[side*19,41,-7];hand=[side*7,36,-16]}
  if(kind==='catch'&&side<0){elbow=[-27,42,12];hand=[-38,51+sin(3*t)*2,19]}
  if(kind==='pout'){elbow=[side*21,40,6];hand=[-side*6,44,18]}
  if(kind==='snowman'){elbow=[side*18,39,12];hand=[side*8-15,31+sin(6*t+side)*4,25]}
  return [...elbow,...hand].map((v,j)=>rest[j]+(v-rest[j])*weight)
 })
}
