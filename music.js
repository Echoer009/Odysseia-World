// Two public-domain piano pieces share one clock contract: beat = t * bps,
// looping every loopBeats quarter-note beats. Sound, held keys and hands all
// read the same score, so callers can pick a score without changing the
// existing default (Ode to Joy).
// - Beethoven, "Ode to Joy" (Symphony No. 9, 1824), C major, 4/4, 16 bars.
// - "Silent Night" (Gruber/Mohr, 1818), C major, 3/4, 16 bars.
const GAP=.14, SUSTAIN=.7, XUNIT=1.23

// [beatInBar, midi, durInBeats]
const JOY_MELODY_BARS=[
 [[0,64,1],[1,64,1],[2,65,1],[3,67,1]],             // 1: E E F G
 [[0,67,1],[1,65,1],[2,64,1],[3,62,1]],             // 2: G F E D
 [[0,60,1],[1,60,1],[2,62,1],[3,64,1]],             // 3: C C D E
 [[0,64,1.5],[1.5,62,.5],[2,62,2]],                 // 4: E. D D
 [[0,64,1],[1,64,1],[2,65,1],[3,67,1]],             // 5
 [[0,67,1],[1,65,1],[2,64,1],[3,62,1]],             // 6
 [[0,60,1],[1,60,1],[2,62,1],[3,64,1]],             // 7
 [[0,62,1.5],[1.5,60,.5],[2,60,2]],                 // 8: D. C C
 [[0,62,1],[1,62,1],[2,64,1],[3,60,1]],             // 9: D D E C
 [[0,62,1],[1,64,.5],[1.5,65,.5],[2,64,1],[3,60,1]],// 10: D E F E C
 [[0,62,1],[1,64,.5],[1.5,65,.5],[2,64,1],[3,62,1]],// 11: D E F E D
 [[0,60,1],[1,62,1],[2,55,2]],                      // 12: C D G (low G3)
 [[0,64,1],[1,64,1],[2,65,1],[3,67,1]],             // 13
 [[0,67,1],[1,65,1],[2,64,1],[3,62,1]],             // 14
 [[0,60,1],[1,60,1],[2,62,1],[3,64,1]],             // 15
 [[0,62,1.5],[1.5,60,.5],[2,60,2]]                  // 16: D. C C
]

// Left hand: alternating bass/chord tones on beats 1 and 3 of each bar (never on beat 2,
// so every quarter-note melody onset stays a single melodic attack).
const JOY_BASS_BARS=[
 [[0,48,2],[2,55,2]], [[0,43,2],[2,50,2]], [[0,48,2],[2,55,2]], [[0,43,2],[2,50,2]],
 [[0,48,2],[2,55,2]], [[0,43,2],[2,50,2]], [[0,48,2],[2,55,2]], [[0,43,2],[2,48,2]],
 [[0,43,2],[2,50,2]], [[0,43,2],[2,50,2]], [[0,43,2],[2,50,2]], [[0,48,2],[2,43,2]],
 [[0,48,2],[2,55,2]], [[0,43,2],[2,50,2]], [[0,48,2],[2,55,2]], [[0,43,2],[2,48,2]]
]

// Silent Night, 3/4, one complete verse (16 bars, 48 quarter-note beats).
const SILENT_MELODY_BARS=[
 [[0,67,1.5],[1.5,69,.5],[2,67,1]],   // Silent night
 [[0,64,3]],                         // holy night
 [[0,67,1.5],[1.5,69,.5],[2,67,1]],   // All is calm
 [[0,64,3]],                         // all is bright
 [[0,74,2],[2,74,1]],                // Round yon
 [[0,71,3]],                         // Virgin
 [[0,72,2],[2,72,1]],                // Mother and
 [[0,67,3]],                         // Child
 [[0,69,1],[1,69,1],[2,72,1]],       // Holy infant
 [[0,71,2],[2,67,1]],                // so tender and
 [[0,69,1],[1,69,1],[2,72,1]],       // Holy infant
 [[0,71,2],[2,69,1]],                // so tender and mild
 [[0,67,1.5],[1.5,69,.5],[2,67,1]],   // Sleep in heavenly
 [[0,64,3]],                         // peace
 [[0,67,1.5],[1.5,69,.5],[2,67,1]],   // Sleep in heavenly
 [[0,64,3]]                          // peace
]
// Gentle waltz accompaniment: root then fifth below the melody.
const SILENT_BASS_BARS=[
 [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]],
 [[0,43,1.5],[1.5,50,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,45,1.5],[1.5,48,1.5]], [[0,43,1.5],[1.5,50,1.5]],
 [[0,45,1.5],[1.5,48,1.5]], [[0,43,1.5],[1.5,50,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]],
 [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]], [[0,48,1.5],[1.5,55,1.5]]
]

function flatten(bars,hand,beatsPerBar){
 const out=[]
 bars.forEach((bar,i)=>{
  for(const [b,note,dur] of bar)out.push({beat:i*beatsPerBar+b,note,dur,hand})
 })
 return out.sort((a,b)=>a.beat-b.beat)
}

function makeScore(name,{bps,beatsPerBar,loopBeats,melodyBars,bassBars}){
 const melody=flatten(melodyBars,'right',beatsPerBar)
 const bass=flatten(bassBars,'left',beatsPerBar)
 const onsets=[...new Set([...melody,...bass].map(e=>e.beat))].sort((a,b)=>a-b)
 return Object.freeze({name,bps,beatsPerBar,loopBeats,seconds:loopBeats/bps,melody,bass,onsets})
}

const JOY=makeScore('joy',{bps:1.8,beatsPerBar:4,loopBeats:64,melodyBars:JOY_MELODY_BARS,bassBars:JOY_BASS_BARS})
const SILENT_NIGHT=makeScore('silent-night',{bps:1.5,beatsPerBar:3,loopBeats:48,melodyBars:SILENT_MELODY_BARS,bassBars:SILENT_BASS_BARS})

const SCORES={joy:JOY,'silent-night':SILENT_NIGHT}
const ALIASES={
 joy:'joy','ode-to-joy':'joy',ode:'joy',beethoven:'joy',
 'silent-night':'silent-night',silentNight:'silent-night',silent_night:'silent-night',
 silent:'silent-night',christmas:'silent-night',xmas:'silent-night'
}

export function scoreName(score){
 if(score&&typeof score==='object'&&typeof score.name==='string')score=score.name
 const key=ALIASES[score??'joy']??(Object.hasOwn(SCORES,score)?score:'joy')
 return key
}
export function scoreFor(score='joy'){
 return SCORES[scoreName(score)]
}
export const scoreKeys=Object.freeze(Object.keys(SCORES))
export function scoreSeconds(score='joy'){return scoreFor(score).seconds}
export const silentNightName='silent-night'
export const silentNightSeconds=SILENT_NIGHT.seconds

export const pieceSeconds=JOY.seconds

const mod=(x,m)=>((x%m)+m)%m
const secToBeat=(t,sc)=>mod(t*sc.bps,sc.loopBeats)
const xOf=note=>(note-62)*XUNIT
function current(events,beat){
 let lo=0,hi=events.length-1
 while(lo<hi){const mid=(lo+hi+1)>>1;if(events[mid].beat<=beat)lo=mid;else hi=mid-1}
 return events[lo]
}
const ageOf=(ev,beat,bps)=>(beat-ev.beat)/bps
const held=(ev,beat)=>{const dt=beat-ev.beat;return dt>=0&&dt<ev.dur-GAP}
const pressOf=(ev,beat)=>held(ev,beat)?Math.max(0,1-SUSTAIN*(beat-ev.beat)/ev.dur):0

export function pianoNotes(t,score='joy'){
 const sc=scoreFor(score),beat=secToBeat(t,sc),left=current(sc.bass,beat),right=current(sc.melody,beat)
 return [{note:left.note,age:ageOf(left,beat,sc.bps)},{note:right.note,age:ageOf(right,beat,sc.bps)}]
}
export function pianoKeys(t,score='joy'){
 const sc=scoreFor(score),beat=secToBeat(t,sc),xs=[]
 for(const ev of [current(sc.bass,beat),current(sc.melody,beat)])if(held(ev,beat))xs.push(xOf(ev.note))
 return [...new Set(xs)].sort((a,b)=>a-b)
}
export function pianoHands(t,score='joy'){
 const sc=scoreFor(score),beat=secToBeat(t,sc),left=current(sc.bass,beat),right=current(sc.melody,beat)
 const pose=ev=>{
  const press=pressOf(ev,beat),x=xOf(ev.note)
  if(press)return {x,press}
  const next=current(ev.hand==='left'?sc.bass:sc.melody,mod(ev.beat+ev.dur,sc.loopBeats))
  const f=Math.min(1,Math.max(0,1-(ev.beat+ev.dur-beat)/GAP))
  return {x:x+(xOf(next.note)-x)*f*f*(3-2*f),press}
 }
 return [pose(left),pose(right)]
}

export function instrument(){
 let ctx,bus,enabled=false,lastBucket=null,lastKind='',lastPhase=-1,lastScore='joy'
 function synth(midi,level,ring){
  const start=ctx.currentTime,freq=440*2**((midi-69)/12)
  for(const [ratio,power,scale] of [[1,1,1],[2.002,.27,.46],[3.006,.08,.24]]){
   const decay=ring*scale,o=ctx.createOscillator(),g=ctx.createGain()
   o.frequency.value=freq*ratio
   g.gain.setValueAtTime(0,start)
   g.gain.linearRampToValueAtTime(level*power,start+.008)
   g.gain.exponentialRampToValueAtTime(.0001,start+decay)
   o.connect(g);g.connect(bus);o.start(start);o.stop(start+decay+.02)
  }
 }
 function strike(onset,listen,sc){
  const events=[...sc.melody.filter(e=>e.beat===onset),...sc.bass.filter(e=>e.beat===onset)]
  for(const ev of events){
   const downbeat=onset%sc.beatsPerBar===0
   const base=ev.hand==='right'
    ?(downbeat?1.08:ev.dur===.5?.92:1)
    :(downbeat?1.04:.95)
   const level=(ev.hand==='right'?.105:.078)*base*(listen?.55:1)
   const ring=Math.min(1.35,.72+.32*ev.dur)
   synth(ev.note+(listen?-5:0),level,ring)
  }
 }
 function bucketOf(beat,sc){
  let b=sc.onsets[0]
  for(const o of sc.onsets){if(o<=beat)b=o;else break}
  return b
 }
 function reset(){lastBucket=null;lastKind='';lastPhase=-1;lastScore='joy'}
 return {async toggle(){
  if(!ctx){const AC=globalThis.AudioContext||globalThis.webkitAudioContext;ctx=new AC();bus=ctx.createGain();bus.connect(ctx.destination)}
  await ctx.resume();enabled=!enabled;bus.gain.setTargetAtTime(enabled?.52:0,ctx.currentTime,.025);reset();return enabled
 },play(s){
  if(!enabled||!s)return
  if(!['piano','listen'].includes(s.kind)){reset();return}
  const sc=scoreFor(s.score??s.piece??'joy'),key=scoreName(sc)
  const listen=s.kind==='listen',phase=Number.isFinite(s.phase)?s.phase:0
  const beat=secToBeat(phase*(listen?.72:1),sc),bucket=bucketOf(beat,sc)
  // A seek/restart is not a loop: never fire every intervening note at once.
  if(lastBucket===null||lastKind!==s.kind||lastScore!==key||bucket!==lastBucket||phase<lastPhase||phase-lastPhase>1)strike(bucket,listen,sc)
  lastKind=s.kind;lastPhase=phase;lastBucket=bucket;lastScore=key
 }}
}
