import {activitySpots} from './maps.js'
const {PI}=Math
export const postures={stand:'站立',sit:'坐下',lean:'倚靠',lie:'躺下'}
const rest='idle read cocoa listen',seat='sit stand lean'
function place(name,turn,postures,actions){return {name,turn,postures:postures.split(' '),actions:actions.split(' ')}}
// A place advertises capabilities, not a task. Walking always targets the
// free point in front of the furniture, never the solid seat or mattress.
export const places={
 bed:place('床边',PI/2,'sit stand lean lie',rest+' wake nap sleep'),
 desk:place('书桌',0,'sit stand','idle write paint read'),
 sofa:place('沙发',0,seat,rest+' nap'),
 chair:place('阳台椅',0,seat,rest+' nap watch'),
 bench:place('玄关长凳',PI,seat,'idle read cocoa'),
 hearth:place('壁炉',PI,'stand lean','idle warm'),
 counter:place('料理台',PI,'stand','prepare dishes'),
 dining:place('餐桌',PI/2,'sit stand','eat'),
 stove:place('炉灶',PI/2,'stand','cook'),
 bath:place('浴室',PI,'stand','idle bath'),sink:place('洗漱台',PI,'stand','brush wash'),
 balcony:place('阳台',0,'stand lean','idle watch paint'),garden:place('花架',PI/2,'stand','water'),
 records:place('唱片机',0,'stand lean','listen'),books:place('书架',PI,'stand','idle'),
 piano:place('钢琴',0,'sit','piano'),entry:place('玄关',0,'stand','walk'),
 lounge:place('客厅',0,'stand','idle listen cocoa walk'),window:place('窗前',PI,'stand lean','idle watch')
}
for(const [id,p] of Object.entries(places))Object.assign(p,activitySpots[id])
export const optionsFor=kind=>Object.keys(places).filter(key=>places[key].actions.includes(kind))
export function posesFor(kind,spot){
 if(kind==='idle'&&spot==='bed')return ['sit','stand','lean','lie']
 if(kind==='sleep')return ['lie']
 if(kind==='nap')return spot==='bed'?['lie','sit']:['sit']
 if(kind==='wake')return ['sit']
 return (places[spot]?.postures??['stand']).filter(p=>p!=='lie')
}
export function resolveActivity(kind,spot,posture,expression='auto'){
 if(!places[spot]?.actions.includes(kind))spot=optionsFor(kind)[0]??'lounge'
 const {x,z,turn}=places[spot],allowed=posesFor(kind,spot)
 return {kind,spot,x,z,turn,posture:allowed.includes(posture)?posture:allowed[0],expression}
}

// A stationary outdoor resident uses the same poses as the home, with no
// furniture dependencies. Weather takes precedence over leisure, not hugs.
export function outing(map,air,clock,forced='auto'){
 if(map==='04'||map==='home')return null
 const auto=forced==='auto'
 let kind=forced,phase=clock
 if(auto){
  if(!air||air.rain>.14||air.snow>.15||map==='25'||map==='grove')return null
  const quiet=air.dark>.62||air.dusk>.6||air.dawn>.6
  const slot=Math.floor(clock/109)
  const seed=(Math.imul(slot+map.charCodeAt(0)+17*map.charCodeAt(1),0x45d9f3b)>>>0)
  phase=clock-slot*109-12-(seed%23)
  if(phase<0||phase>25+seed%27)return null
  if(quiet||air.wind>.55||map==='lake'||map==='19')kind='watch'
  else kind=['read','watch','listen','idle','cocoa'][seed%5]
 }
 return {spot:'outdoors',turn:0,posture:'stand',kind:kind==='umbrella'?'idle':kind,umbrella:kind==='umbrella',phase:kind==='stretch'?phase%5:phase,stride:0,expression:'auto'}
}
