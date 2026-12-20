import {forest} from './expansion.js'
// Walkable surfaces are shared by server collision, picking and voxel art.
export const districts={'02':'樱花溪谷','05':'山顶云海','06':'秋日枫林','08':'夏日海岸','12':'中央小镇','19':'天空浮岛'}
export const isDistrict=map=>Object.hasOwn(districts,map)
const {sin,cos,hypot,abs,min,max}=Math
export const stream=z=>26+69*sin(z*.011)+23*sin(z*.027)
export const coast=x=>115+31*sin(x*.015)+11*cos(x*.031)
export const lane=z=>47*sin(z*.015)+13*sin(z*.029)
export const islands=[[-52,38,177,163],[230,22,106,127],[-170,-227,114,86],[263,-232,94,62],[-333,173,60,54]]
export const townHouses=[[-189,-65,146,100,0],[-34,-144,114,96,1],[168,-91,166,108,2],[219,85,136,90,3],
 [-268,173,154,96,4],[-161,333,150,104,5],[-353,-176,138,94,4],[352,-186,138,94,0],
 [-362,-403,152,102,5],[-162,-401,144,100,3],[107,-403,140,92,0],[309,-399,152,110,4],
 [126,346,144,96,5],[322,332,166,104,2],[-372,365,142,92,3]]
export const gate={x:219,z:153}
export const border={
 '02':[[ -164,-88],[155,-76],[208,60],[-172,144],[-210,-198],[165,213],[304,-132],[-295,31],[301,220],[-300,-220]],
 '06':Array.from({length:44},(_,i)=>{const z=-340+Math.floor(i/4)*67+26*sin(i*5);return [Math.round((i%2?1:-1)*(139+Math.floor(i%4/2)*122+22*cos(i*9)+(z>150?44:0))+lane(z)*.27),Math.round(z)]}),
 '08':[[-169,45],[-217,-80],[182,-64],[256,20],[-338,9],[318,-126],[-78,-180],[84,-225]],
 '05':[[-151,45],[143,38],[-218,-12],[248,52],[-276,109],[297,90],[-155,201],[181,218],[121,239]],
 '19':[[-145,115],[-159,-8],[180,73],[259,3],[-102,-40],[55,8]],'12':[[-123,106],[110,110],[54,-47],[-284,77],[-114,206],[195,231]]
}
for(let i=0;i<18;i++){
 const z=-450+i*52,x=(i%2?1:-1)*(365+Math.round(67*sin(i*7)))
 border['02'].push([x,z]);border['06'].push([-x,z]);border['08'].push([Math.round(410*cos(i*2.4)),-300+Math.round(114*sin(i*2.4))])
}
for(const trunk of border['06'])if(trunk[0]>-135&&trunk[0]<0&&trunk[1]>35&&trunk[1]<153)trunk[0]-=43
border['19'].push([-209,-205],[-128,-259],[-236,-241],[245,-61],[300,57])
border['12'].push([-431,-34],[-386,-61],[-24,-359],[407,213],[-72,429],[62,253],[-232,-190])
export const solid={}
for(const id of Object.keys(districts))solid[id]=border[id].map(([x,z])=>({x,z,r:14}))
solid['12'].push({x:25,z:21,r:38},...townHouses.map(([x,z,w,d])=>({x,z:z+4,w:w/2+12,d:d/2+16})),{x:-147,z:65,w:22,d:9})
for(let x=-483;x<=483;x+=138)solid['12'].push({x,z:-284,w:16,d:23})
for(const x of [-92,76,298])for(const z of [-63,125,189])solid['12'].push({x,z,r:10})
for(const [x,z,w,d,type] of townHouses){
 if(type===0)solid['12'].push({x:x+33,z:z+d/2+28,r:15})
 if(type===2)for(const sign of [-1,1])solid['12'].push({x:x+sign*52+2,z:z+d/2+21,r:10})
}
for(const side of [-1,1])solid['05'].push({x:side*34,z:-53,r:13},{x:side*64,z:16,r:15})
for(const x of [-46,40])solid['05'].push({x,z:238,w:9,d:27})
solid['05'].push({x:-3,z:266,w:55,d:16})
for(const x of [-82,86])solid['05'].push({x,z:-12,w:9,d:65})
for(const x of [-90,90])for(const z of [-49,39])solid['02'].push({x:x+Math.round(stream(-8)),z,r:10})
for(const z of [-203,31,197])solid['06'].push({x:Math.round(lane(z))+52,z,w:24,d:12})
solid['19'].push({x:226,z:-18,w:28,d:10})
solid['08'].push({x:26,z:166,w:8,d:110},{x:70,z:166,w:8,d:110},{x:48,z:268,w:28,d:7})
solid['08'].push({x:-253,z:73,r:20},{x:-90,z:12,r:23},{x:134,z:32,r:22})
export function surface(id,x,z){
 if(id==='02'&&abs(z+8)<21)return max(0,26*(1-((x-stream(-8))/100)**2))
 if(id==='05')return (abs(x)<86&&z>=-70&&z<48)||(abs(x+3)<44&&z>=216&&z<260)?61:60
 if(id==='08'&&abs(x-48)<22&&z>52&&z<268)return min(10,(z-52)/4)
 if(id==='19')return 66+(z<=-145?67:abs(x+122)<=21?67*min(1,max(0,(-z-100)/45)):0)+(x>78&&x<150&&abs(z-20)<16?18*sin(Math.PI*(x-78)/72):0)
 return 0
}
export function edge(id,x,z){
 if(id==='19'){
  if(z>=7&&z<=33&&x>=50&&x<=180)return {x,z}
  let best,dist=Infinity
  for(const [a,b,w,d] of islands.slice(0,3)){
   const f=hypot((x-a)/(w-11),(z-b)/(d-11))
   if(f<=1)return {x,z}
   const X=a+(x-a)/f,Z=b+(z-b)/f,r=hypot(x-X,z-Z)
   if(r<dist){best={x:X,z:Z};dist=r}
  }
  const X=max(50,min(180,x)),Z=max(7,min(33,z))
  const U=max(-133,min(-111,x)),V=max(-192,min(-57,z))
  if(hypot(U-x,V-z)<min(dist,hypot(X-x,Z-z)))return {x:U,z:V}
  return hypot(X-x,Z-z)<dist?{x:X,z:Z}:best
 }
 if(id==='05'){
  const f=max(1,hypot(x/329,(z-75)/191));return {x:x/f,z:min(249,75+(z-75)/f)}
 }
 return {x:max(-475,min(475,x)),z:max(-475,min(475,z))}
}

// A path along the river passes below the arch. Entering from a bank
// instead retains deck height until the traveller reaches the other bank.
export function bridgeLevel(player){
 const a=abs(player.u-stream(-8)),b=abs(player.v+8)
 if(b>=21){player.underBridge=a<47;return}
 if(a>=68)player.underBridge=false
}
export function bridgeMotion(me,flight){
 if(flight)return (flight>0?me.u>=149:me.u<=81)?0:flight
 if(me.u>81&&me.u<149&&abs(me.v-20)<15)return me.u<115?1:-1
 return 0
}

export const groveSolid=[...forest.map(([x,z])=>({x,z,r:10})),{x:-138,z:-93,w:65,d:49},
 ...[[-388,-58],[-414,-22],[-414,24],[-388,60],[-74,-354]].map(([x,z])=>({x,z,w:22,d:18})),
 ...[[-372,0],[388,0],[-368,-62],[-368,62],[408,-44],[76,-366],[-52,-414],[76,-390],[-66,386],[66,386],[-18,366],[18,366],[-87,-70],[-87,30],[87,-70],[87,30]].map(([x,z])=>({x,z,r:13})),
 ...[[-348,-34],[-348,34],[-66,-344],[66,-344],[-54,-408],[54,-408],[346,-26],[346,26],[140,-6],[194,-6],
  ...[-1,1].flatMap(s=>[[84*s,368],[48*s,368],[84*s,404],[48*s,404],[24*s,408],[34*s,162],[34*s,210]])].map(([x,z])=>({x,z,r:10})),
 ...Array.from({length:6},(_,i)=>({x:388+34*cos((i+.5)*Math.PI/3),z:34*sin((i+.5)*Math.PI/3),r:14}))]
export const paintedPath=z=>-27-47*sin(z*.015)+38*cos(z*.009)+24*sin(z*.024)
export const paintedWidth=z=>70+7*cos(z*.021)
export function habitat(id,x,z){
 if(id==='starry')return min(1,max(0,(abs(x-paintedPath(z))-paintedWidth(z))/14))
 if(id==='12'){
  const lane=min(abs(x+sin(z*.02)*20),abs(z-28),abs(z-148),abs(x-224))
  if(lane<42||hypot(x-25,z-21)<99||abs(z+284)<22||townHouses.some(([a,b,w,d])=>abs(x-a)<w/2+9&&abs(z-b-7)<d/2+17))return 0
  return min(.85,(lane-42)/40)
 }
 if(id==='home'){
  if(x<=-394||x>=265||z<=111||z>=389||z<232&&!courtAt(x,z))return 0
  if(gardenPath(x,z)<2||hypot(x+24,z-345)<27||x>187&&abs(z-329)<48)return 0
  if(z<232&&(pondRadius(x,z)<1.18||x>=-205&&x<=-24&&z<210))return 0
  return .75
 }
 if(id==='02')return abs(x-stream(z))>69&&abs(z+9+sin(x*.04)*4)>22?1:0
 if(id==='06')return min(1,max(0,(abs(x-lane(z))-40)/42))
 if(id==='08')return min(1,max(0,(coast(x)-z-204)/48))
 if(id==='05'&&abs(x+3)<48&&z>211)return 0
 if(id==='05')return hypot(x/330,(z-75)/191)<1&&!(abs(x)<93&&z<51&&z> -80)&&!(abs(x-14*sin(z*.025))<20&&z>=45)?1:0
 if(id==='19'&&islandTrail(x,z)<0)return 0
 if(id==='19')return islands.slice(0,3).some(([a,b,w,d])=>hypot((x-a)/(w-8),(z-b)/(d-8))<1)&&!(abs(x+122)<20&&z< -56&&z> -193)&&!(abs(z-20)<20&&x>74&&x<155)?1:0
 return 0
}

export const cypresses=[[-212,-111],[201,-146],[-408,130],[415,40],[-310,331],[224,393]]
export const starrySolid=cypresses.flatMap(([x,z])=>[0,1,2].map(j=>({x:x+j*17,z:z+j*10,r:14})))

// The yard follows the stepped rear walls. These strips join the south garden.
export const courtStrips=[[-400,106,-270,232],[-270,132,-205,232],[-205,201,-24,232],[-24,146,32,232],[241,146,270,232]]
export const pond={x:-339,z:169,rx:40,rz:28}
export function pondRadius(x,z){
 const u=(x-pond.x)/pond.rx,v=(z-pond.z)/pond.rz
 return hypot(u,v)+.085*sin(u*4+v*2)+.066*cos(v*5-u)
}
export function gardenPath(x,z){
 const main=hypot(max(0,-355-x,x-161),z-307-22*sin(x*.018))-18
 const balcony=z<322?abs(x-161)-18:Infinity
 const doorstep=z<298?abs(x+111-7*sin((z-200)*.06))-16:Infinity
 const bend=hypot(max(0,-283-x,x+115),z-231-9*cos((x+252)*.032))-13
 const shore=hypot(x+269-15*cos((z-170)*.035),max(0,166-z,z-329))-13
 return min(main,balcony,doorstep,bend,shore)
}
export function courtAt(x,z){
 return z<232&&courtStrips.some(([l,t,r,b])=>x>=l&&x<=r&&z>=t&&z<=b)
}

export const islandPool=(x,z)=>hypot(x+172,z+175)<26||(x>=-179&&x<=-158&&z>=-164&&z<=-141)
export function islandTrail(x,z){
 if(z< -145)return hypot(x+172,z+175)-26
 if(x>149)return abs(z-20-9*sin((x-150)*.032))-10
 return min(abs(z-20-10*sin((x-78)*.023))-11,x< -80&&z<24?abs(x+122+6*sin(z*.06))-11:Infinity)
}
