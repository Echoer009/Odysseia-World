import {broadleaf} from './canopy.js'
import {courtStrips,pond,pondRadius,gardenPath} from './geography.js'
import {pianoKeys} from './music.js'
import {furnishing,partitions,rooms,courtWalls} from './maps.js'
const {min,max,round,floor,abs,hypot,sin,cos,PI,sqrt}=Math
const umber=0x59333a,wood=0xa95c3b,honey=0xe69a57,cream=0xffe7b7,linen=0xfff1d3,green=0x528477,rose=0xc64f4a
const bindings=[0xb54e43,0xd68c40,0x446c71,0x879353,0xe6c491,0x81434c,0x5a829a]
function tone(c,f){
 return min(255,round((c>>16)*f))<<16|min(255,round((c>>8&255)*f))<<8|min(255,round((c&255)*f))
}
const ink=c=>0xff000000|(c&255)<<16|(c&65280)|(c>>16)
const glass=0x87ceeb,cloud=0xfff1d2,hill=0x5d9284,ridge=0x86b9be
const windows=[[glass,0xff9f66,0x312d62],[cloud,0xffca97,0x545284],[hill,0x7c5260,0x242949],[ridge,0xaf7180,0x393856]]
const [skyPixel,cloudPixel,hillPixel,ridgePixel]=windows.map(([day])=>ink(day)>>>0)
function blend(a,b,t){
 const mix=n=>round(((a>>n)&255)*(1-t)+((b>>n)&255)*t)
 return mix(16)<<16|mix(8)<<8|mix(0)
}
export function light(pixels,air,width,time=0){
 const dark=air?.dark??1,warm=(air?.dusk??0)+.5*(air?.dawn??0)
 const mist=air?.fog??0,clouds=air?.cloud??0,flash=air?.flash??0,rain=air?.rain??0,snow=air?.snow??0
 const outside=windows.map(([day,sunset,night])=>ink(blend(blend(blend(blend(day,sunset,warm),night,dark),0x8095a8,.35*clouds+.33*mist),0xf5fcff,flash*.78)))
 for(let i=0;i<pixels.length;i++){
  const c=pixels[i]
  const pane=c===skyPixel?0:c===cloudPixel?1:c===hillPixel?2:c===ridgePixel?3:-1
  if(pane>=0){
   const y=floor(i/width),x=i%width
   const drop=((x+floor(y*.2))*71+floor((y+10000-time*107)/8)*29)&127
   const flake=((x+round(4*sin(time+y*.05)))*23+floor(y-time*21)*7)&127
   pixels[i]=drop<rain*5?0xfffce7d4:flake<snow*4?0xfffffbeb:outside[pane];continue
  }
  if((c&255)>246&&(c>>8&255)>166)continue
  const r=c&255,g=c>>8&255,b=c>>16&255
  pixels[i]=0xff000000|min(255,r*(1-.10*dark+.08*warm-.076*clouds+.14*flash))|(g*(1-.19*dark-.05*warm-.04*clouds+.17*flash)<<8)|min(255,b*(1-.05*warm+.19*flash)+7*dark)<<16
 }
}

export function build({terrain,model,place,lamps,rnd,continuous=false,season}){
 const snowy=continuous&&(!season||season==='winter')
 // Each chunk owns its visible shell. The last detail at a cell wins,
 // as in the other scenes, without a full volume of hidden interior voxels.
 const chunks=new Map()
 // Separate instance sets: a private frame has no bathroom contents at all.
 // Record only the upper envelope of exterior props during the winter bake.
 // Furniture, indoor foliage and the plaza stage never enter this pass.
 let snowTops=null
 let bathLayer=0,stage=false
 function dot(x,y,z,c){
  if(stage)[x,z]=[-86-111-(z-131),78+1536+(x+53)]
  x=round(x);y=round(y);z=round(z)
  if(snowTops&&y>=3){
   const key=(x+512)*1024+z+512
   if(y>(snowTops.get(key)??0))snowTops.set(key,y)
  }
  const a=floor(x/48)*48+24,b=floor(z/48)*48+24,id=a*4096+b+bathLayer*10000000
  let chunk=chunks.get(id)
  if(!chunk){chunk={a,b,bathLayer,points:[]};chunks.set(id,chunk)}
  chunk.points.push(x-a,y,z-b,c)
 }
 function box(x,y,z,w,h,d,c,top=tone(c,1.18)){
  const X=x+w-1,Y=y+h-1,Z=z+d-1
  for(let i=x;i<=X;i++)for(let j=z;j<=Z;j++)dot(i,Y,j,i===x||j===z?tone(top,1.07):top)
  const side=tone(c,.74),base=tone(c,.65)
  for(let v=y;v<Y;v++){
   for(let i=x;i<=X;i++){dot(i,v,z,side);dot(i,v,Z,v===y?base:c)}
   for(let j=z;j<=Z;j++){dot(x,v,j,side);dot(X,v,j,side)}
  }
 }
 function ell(x,y,z,w,h,d,c){
  for(let j=-h;j<=h;j++)for(let k=-d;k<=d;k++){
   const f=1-(j/h)**2-(k/d)**2;if(f<0)continue
   const r=round(w*sqrt(f))
   for(let i=-r;i<=r;i++){
    if(j<h&&abs(i)<r-1&&(i/w)**2+((j+1)/h)**2+(k/d)**2<1&&abs(k)<d-1&&j>=0&&abs(k/d)<.6)continue
    dot(x+i,y+j,z+k,tone(c,.9+.24*j/h-.105*i/w+.04*k/d))
   }
  }
 }
 function line(x,y,z,X,Y,Z,c){
  const n=max(1,abs(X-x),abs(Y-y),abs(Z-z))
  for(let i=0;i<=n;i++)dot(x+(X-x)*i/n,y+(Y-y)*i/n,z+(Z-z)*i/n,c)
 }
 function pot(x,y,z,s=1,flowers=false){
  ell(x,y+5*s,z,round(6*s),round(5*s),round(6*s),0xbf6441)
  ell(x,y+9*s,z,round(7*s),2,round(7*s),0xf4b272)
  for(let i=0;i<17;i++){
   const a=i*2.4,r=s*(3+rnd()*9),X=x+cos(a)*r,Z=z+sin(a)*r,Y=y+s*(31-r/s*1.2+6*rnd())
   line(x,y+9*s,z,X,Y,Z,0x405740)
   ell(X,Y,Z,round(4*s),round(4*s),round(3*s),[0x396353,0x74994b,0xbaba53,0x50805b][i%4])
   if(flowers&&i%3===0)ell(X,Y+4,Z,3,3,2,i%2?0xffb733:0xff7967)
  }
 }
 function lamp(x,y,z,height,r){
  ell(x,y+2,z,6,2,6,umber);box(x-1,y+2,z-1,3,height,3,0xac6937)
  for(let j=0;j<=13;j++){
   const R=round(r*(1-j*.03))
   for(let i=-R;i<=R;i++)for(let k=-R;k<=R;k++)if(i*i+k*k<=R*R)
    dot(x+i,y+height+j,z+k,j===0||j===13?0xcd7538:i%4===0?0xffc767:0xffed9c)
  }
  lamps.push([x,y+height+7,z+r,0xffaa36,r*2.8])
 }
 function book(x,y,z,c){box(x,y,z,12,3,8,c);box(x+1,y+1,z+7,10,1,2,cream)}
 function legs(x,z,w,d,h){for(const i of [-1,1])for(const k of [-1,1])box(x+i*w-2,1,z+k*d-2,4,h,4,wood)}
 function rug(i,j,w,d,col,trim){
  const f=hypot(i/w,j/d)
  if(f>1)return
  const angle=Math.atan2(j/d,i/w)
  return f>.97?umber:f>.92||abs(f-.72)<.018?trim:f>.76&&abs(sin(angle*16))+abs(f-.845)*9<.92?trim:
    f<.25+.055*cos(angle*8)||abs(f-.48)<.012?trim:tone(col,.95+.04*cos(j*PI))
 }
 const openings={bedroom:[-213,31,0xd95655],living:[-12,32,0x568875],kitchen:[152,25,0xffbb54],bath:[-354,22,0x52969a]}
 const shapes=Object.values(furnishing)
 terrain.fill(ink(0x251a31))
 function powder(x,z){
  return tone(0xa6c6e5,.93+.045*sin(.066*x+.029*z)+.03*cos(.095*z)+.018*sin(17*x+19*z))
 }
 function yard(x,z){
  const d=gardenPath(x,z),n=sin(.04*x+.07*z)+.5*cos(z*.15)+.3*sin(x*17+z*19)
  const joint=(x+510+floor(z/10)*8)%17===0||z%10===0
  const stone=tone(0xe7bf91,.97+.05*cos(floor(z/10)*7+floor((x+510+floor(z/10)*8)/17)*5)+n*.024)
  if(snowy&&d>=n)return d<2+n?0x93afcc:powder(x,z)
  return d<n?(joint?0xb08c6b:stone):d<2+n?0xa49057:tone(n>1?0x9eb75e:n<0?0x578455:0x80a751,.96+.05*cos(x*12+z*13))
 }
 for(const [l,t,r,b] of Object.values(rooms))for(let z=t-6;z<=b+13;z++)for(let x=l-6;x<=r+6;x++){
  terrain[(z+512)*1024+x+512]=ink(z>b+6?0x462538:0x814539)
 }
 for(const [room,[l,t,r,b]] of Object.entries(rooms)){
  for(let z=t;z<=b;z++)for(let x=l;x<=r;x++){
   const row=floor((z+240)/10),seam=(x+820+row*27)%68
   const grain=sin(x*.18+sin(z)*3+row)+sin(z*3.7+x*.03)
   let c=z%10===0||seam===0?0x975039:tone(room==='bedroom'?0xd08952:0xda9150,.98+grain*.033+.06*sin(7*row+floor((x+420+row*27)/68))+.045*rnd())
   if(room==='kitchen'&&z< -9||room==='bath'){
    const a=x-l,b=z-t,blue=room==='bath'
    c=a%14===0||b%14===0?(blue?0x628e92:0x997860):(floor(a/14)+floor(b/14))%2?(blue?0x98c6bb:0xb8c7a5):(blue?0xd9ece0:0xffe1ae)
   }
   if(room==='balcony')c=x%8===0?umber:tone(0xaf6a45,.92+.07*sin(x*4)+.05*rnd())
   if(room==='entry'&&abs(x+108)<28&&abs(z-182)<12)c=abs(x+108)>25||abs(z-182)>9?0x784134:0xc58245
   c=rug(x+5,z-3,78,79,0xa83f3b,0xffcb81)??rug(x+186,z-38,54,30,0xe7ac79,0xffdda4)??rug(x-190,z-52,51,44,0x41766d,0xf5d29a)??rug(x+338,z-8,32,16,0x3f8084,cream)??c
   if(room==='garden')c=yard(x,z)
   let shade=room==='garden'?1:min(1,.55+(z-t)*.025)
   for(const [a,b,w,d] of shapes){
    const dx=abs(x-a-2)-w,dz=abs(z-b-3)-d
    if(dx<14&&dz<14)shade=min(shade,.52+.037*hypot(max(0,dx),max(0,dz)))
   }
   const fire=max(0,1-hypot(x-52,z+133)/70)
   const beam=z<0&&abs(x+16+(z+140)*.34)<24&&abs((x+16+(z+140)*.34)%12)>1
   terrain[(z+512)*1024+x+512]=ink(tone(c,shade*(1+.29*fire+(beam?.13:0))))
  }
  if(room==='balcony'||room==='entry'||room==='garden')continue
  bathLayer=room==='bath'?1:0
  const base={bedroom:0xe69d80,bath:0x95cbbf,living:0xeeb97a,kitchen:0x94b8a4}[room]
  const [center,radius]=openings[room]
  const left=center-radius,right=center+radius
  box(l,0,t-6,left-l,94,6,base)
  box(right+1,0,t-6,r-right,94,6,base)
  box(left,0,t-6,right-left+1,33,6,base)
  box(left,80,t-6,right-left+1,14,6,base)
  for(let i=l;i<=r;i++)for(let y=1;y<92;y++){
   if(i>=left&&i<=right&&y>=33&&y<80)continue
   const sprig=(i+440+(floor(y/10)%2)*5)%10===0&&y%10===0
   const tile=room==='bath'&&(i%10===0||y%10===0)
   dot(i,y,t,tile?0xcce1c8:y<25?(i%8===0?wood:0xb97448):sprig?tone(base,.83):tone(base,.98+.018*sin(i*.7)))
  }
  for(const y of [2,24,91])box(l-1,y,t-8,r-l+3,y===91?6:4,12,wood,honey)
  for(const x of [l,r])box(x-4,1,t-5,9,97,12,0x97533b,honey)
  for(let i=l+7;i<r-5;i++){
   const v=round(89-7*abs(sin((i-l)*PI*2/(r-l))))
   dot(i,v,t+15,umber)
   if(i%13===0){ell(i,v-2,t+16,2,2,2,0xffe897);lamps.push([i,v-2,t+19,0xffbd4d,7])}
  }
 }
 bathLayer=0
 for(const [x,z,w,d] of partitions){
  if(z===232)continue
  const h=z<0?60:z>130?7:19
  box(x-w,0,z-d,w*2+1,h,d*2+1,x<0?0xd69372:0x739b86)
  box(x-w-1,h,z-d,w*2+3,4,d*2+1,wood,honey)
  if(w<d)for(const k of [z-d,z+d])box(x-4,1,k-3,9,h+6,7,wood,honey)
 }
 for(const [x,z,d,h] of [[-400,-78,185,17],[-270,-143,65,74],[-100,-174,31,90],[100,-174,62,90],[270,-112,260,15],[-205,132,70,12],[-24,146,55,12]]){
  box(x-3,0,z,7,h,d,wood,honey);box(x-3,h,z,7,4,d,wood,cream)
 }
 // Continue the raised timber plinth around the new wing.
 for(let z=105;z<232;z++)for(let x=-406;x<=276;x++){
  if(x< -400||x>270&&z>=146)terrain[(z+512)*1024+x+512]=ink(0x814539)
 }
 for(const [l,t,r,b] of courtStrips)for(let z=t;z<b;z++)for(let x=l;x<=r;x++){
  const shade=min(1,.63+(z-t)*.035)
  terrain[(z+512)*1024+x+512]=ink(tone(yard(x,z),shade))
 }
 for(const [x,z,w,d] of courtWalls){
  if(w<d&&x!==-270)continue // taller timber returns and balcony rails below
  box(x-w,0,z-d,2*w+1,7,2*d+1,wood,honey)
 }
 for(const x of [-131,-90]){
  box(x-2,0,199,5,19,6,wood,honey);box(x-3,19,198,7,2,8,umber,honey)
  ell(x,23,202,3,3,3,cream);lamps.push([x,24,202,0xffb65c,10])
 }
 for(let j=0;j<3;j++)box(-128,0,198+j*4,36,3-j,4,wood,j===1?0xe3a365:0xc48653)
 function windowAt(x,w,col,wall){
  // Both faces of the wall share a through-opening and one deep reveal.
  for(const i of [-w,w])box(x+i-2,31,wall-9,5,52,18,wood,honey)
  for(const y of [31,79])box(x-w-3,y,wall-9,2*w+7,4,17,umber,honey)
  box(x-1,33,wall-3,3,47,5,wood,honey)
  box(x-w,56,wall-3,2*w,3,5,wood,honey)
  box(x-w-3,29,wall-12,2*w+7,4,12,wood,cream)
  for(const i of [-w+4,4])for(let j=0;j<6;j++)dot(x+i+j,68+j,wall-1,cloud)
  box(x-w-6,30,wall+4,2*w+13,4,11,wood,cream)
  box(x-w-9,83,wall+5,2*w+19,3,6,umber,honey)
  for(const side of [-1,1])for(let j=0;j<55;j++){
   const width=round(6+8*abs(j-19)/36)
   for(let i=0;i<width;i++){
    const a=x+side*(w+6-i),f=cos(i*1.6)
    dot(a,30+j,wall+12+2*f,j===19||j===20?cream:tone(col,.91+f*.14))
   }
  }
 }
 for(const [room,args] of Object.entries(openings)){
  bathLayer=room==='bath'?1:0
  windowAt(...args,rooms[room][1])
 }
 bathLayer=0
 if(snowy)snowTops=new Map()
 // Orchard beyond the north windows. The ground steps around the real footprint.
 for(let x=-400;x<=270;x++){
  const end=x< -270?-78:x< -100?-143:x<100?-174:-112
  for(let z=-323;z<end-6;z++){
   const f=sin(x*.03+z*.05)+cos(z*.1)+rnd()*.5
   terrain[(z+512)*1024+x+512]=ink(snowy?powder(x,z):f>1.35?0x99b85c:f<-.1?hill:0x79a266)
   if(rnd()<.012){
    const bud=rnd()<.5?cream:0xff9e68
    if(!snowy){line(x,0,z,x+1,5,z,green);dot(x+1,6,z,bud)}
   }
  }
 }
 function orchard(x,z,h,kind){
  broadleaf((i,j,k,c)=>dot(x+i,j,z+k,c),x*751+z*467,h,snowy?kind:season==='autumn'?'06':season==='spring'&&kind==='pear'?'02':kind,snowy)
  for(let i=-30;i<=30;i++)for(let j=-23;j<=23;j++){
   const f=1-(i/30)**2-(j/23)**2
   if(f<=0)continue
   const k=(z+j+512)*1024+x+i+512
   terrain[k]=0xff000000|tone(terrain[k]&0xffffff,1-f*(.26+.055*cos(i*.5+j*.69)))
  }
 }
 for(const [x,z,h] of [[-366,-172,42],[-279,-251,57],[-190,-214,39],[-94,-271,45],[18,-238,43],[89,-266,64],[139,-194,36],[246,-224,48]])orchard(x,z,h+9,x%3?'pear':'apple')
 for(let i=-392;i<270;i+=24){
  box(i,0,-312,5,31,6,wood,honey)
  for(let j=0;j<19;j++){
   const y=7+round(6*sin(i*.12)+6*cos(j*2.4)),x=i+12*sin(j*4.6),z=-305+7*cos(j*1.3)
   ell(x,max(4,y),z,6,7,6,[0x275943,0x397154,0x559249,0x87a756][j%4])
   if(!snowy&&j%3===1)ell(x,y+6,z+3,2,2,2,j%2?0xffdda0:0xf2a397)
  }
 }
 for(const y of [10,24])box(-400,y,-312,671,4,4,wood,honey)
 // South garden and an open gate between the two balcony rails.
 for(const key of ['apple','pear'])orchard(...furnishing[key].slice(0,2),key==='apple'?51:58,key)
 for(let x=-398;x<270;x+=14)if(!continuous||abs(x+111)>22)box(x,1,392,4,18,4,wood,honey)
 if(continuous){
  box(-400,14,391,267,4,4,wood,honey);box(-88,14,391,359,4,4,wood,honey)
  for(const x of [-135,-88]){
   box(x-3,0,390,7,29,7,wood,honey);box(x-5,28,388,11,3,11,umber,cream)
   box(x-3,31,390,7,10,7,0xffb53c,cream);box(x-5,41,388,11,3,11,umber,linen)
   lamps.push([x,36,398,0xffaf39,21])
  }
 }else box(-400,14,391,671,4,4,wood,honey)
 for(const [x,z] of [[-399,232],[266,232]])box(x,1,z,4,13,163,wood,honey)
 box(-399,1,106,4,13,127,wood,honey);box(266,1,146,4,13,87,wood,honey)
 // Low slatted seats at the ends of the two paths.
 for(const [x,z,w,d] of [furnishing.pondSeat,furnishing.gardenSeat]){
  for(const i of [-1,1])for(const j of [-1,1])box(x+i*(w-3)-1,0,z+j*(d-3)-1,3,10,3,umber)
  for(let i=-6;i<6;i+=4){
   if(w>d)box(x-w,10,z+i,w*2+1,3,3,wood,honey)
   else box(x+i,10,z-d,3,3,d*2+1,wood,honey)
  }
 }
 // A shallow lily pool under the west wall; the bank follows the same
 // irregular contour as the turf mask instead of a rectangular border.
 for(let dz=-37;dz<=37;dz++)for(let dx=-51;dx<=51;dx++){
  const x=pond.x+dx,z=pond.z+dz,r=pondRadius(x,z)
  if(r>1.1)continue
  const wave=sin(x*.18+z*.62)+cos(x*.31-z*.72)
  const water=snowy?(r>.9?0xb3d5e7:r>.65?0x89b6cd:0x638fae):r>.98?0x757a57:r>.78?0x68afa0:r>.44?0x398e89:0x2b7278
  dot(x,1,z,tone(water,.98+.07*wave+.04*cos(z*1.8)))
  if(r<.93&&wave>1.87)dot(x,1,z,0xa4dcbd)
 }
 for(let i=0;i<32;i++){
  const a=i*PI/16,dx=pond.rx*cos(a),dz=pond.rz*sin(a),f=2-pondRadius(pond.x+dx,pond.z+dz)
  const x=pond.x+dx*f,z=pond.z+dz*f
  ell(x,2,z,5+i%3,3+i%4,5,i%3===0?0x71796c:0xa2a28a)
  if(i%4===1)for(let k=0;k<7;k++)line(x,3,z,x+6*sin(k),9+k,z+4*cos(k),k%2?0x7d9c46:0x416b43)
 }
 if(!snowy)for(const [x,z] of [[-357,157],[-349,151],[-361,165],[-322,182],[-316,176]]){
  ell(x,2,z,5,1,4,0x6caa62)
  if(x%2)for(let i=0;i<6;i++)ell(x+2*cos(i),4,z+2*sin(i),2,1,2,i%2?0xff9bb1:0xffe3d9)
 }
 for(const [x,z] of [[-372,125],[-306,127],[-378,205],[-221,149],[-19,164],[15,168],[254,177],[-175,211]]){
  for(let i=0;i<10;i++){
   const X=x+10*cos(i*2.4),Z=z+6*sin(i*2.4),y=6+i%5
   ell(X,y,Z,7,7,6,[0x477a50,0x5b934c,0x8eac59][i%3])
   if(!snowy&&i%2)for(let j=0;j<7;j++)ell(X+3*cos(j),y+6+j%3,Z+3*sin(j),2,2,2,[0xbd9adf,0xffb2ab,0xffeed0][(i+j%2)%3])
  }
 }
 for(const [x,z] of [[-373,194],[-306,142]]){
  box(x-4,1,z-4,9,5,9,0x74675e);box(x-2,6,z-2,5,9,5,0x9e8b78)
  box(x-5,14,z-5,11,2,11,0x6e635f);box(x-3,16,z-3,7,7,7,0xffbf59,cream)
  for(let i=0;i<5;i++)box(x-7+i,23+i,z-7+i,15-2*i,1,15-2*i,0x655861,0x837574)
  lamps.push([x,19,z,0xffba52,17])
 }
 for(const y of [0,5,10,15])for(let i=0;i<36;i++){
  const a=(i+y*.1)*PI/18
  box(round(-24+15*cos(a))-2,y,round(345+15*sin(a))-2,5,5,5,i%3?0x886457:0xa77b62,0xd5ac83)
 }
 ell(-24,12,345,13,1,13,0x568fa4)
 for(const x of [-39,-9])box(x-1,19,343,3,28,4,wood)
 for(let i=-19;i<=19;i++)box(-46,51-round(abs(i)*.52),345+i,45,3,1,umber,i%5?rose:0x963f34)
 for(let j=0;j<3;j++){
  const z=294+j*29
  box(194,1,z,49,8,22,wood,umber)
  for(let x=199;x<=238;x+=9)pot(x,7,z+10,.41,!snowy)
 }
 function settleSnow(){
  if(!snowTops)return
  const tops=snowTops;snowTops=null
  for(const [key,y] of tops){
   const x=(key>>10)-512,z=(key&1023)-512
   const west=tops.get(key-1024)??0,east=tops.get(key+1024)??0
   const north=tops.get(key-1)??0,south=tops.get(key+1)??0
   const shade=max(west,north)-y,wind=sin(x*.29+z*.14)+cos(.23*z-.11*x)
   if(shade>6&&wind<.35)continue
   const depth=1+Number(wind>-.9)+Number(wind>.55&&min(east,south)>y-5)+Number(y>27&&wind>1.2)
   const cap=shade>3?0x809dc3:shade>0?0xa1bcdd:wind>.45?0xdfeffa:0xbcd5ec
   for(let i=1;i<=depth;i++)dot(x,y+i,z,i===depth?cap:i===1?0x90b0d2:0xc3dbef)
  }
 }
 settleSnow()
 // Bedroom: a quilt folded back over a pair of pillows.
 {
  const [x,z]=furnishing.bed
  legs(x,z,30,47,10);box(x-35,7,z-52,71,8,104,wood)
  box(x-36,5,z-52,73,36,6,wood,honey)
  box(x-32,13,z-48,65,10,97,0xffdab3,linen)
  for(const sign of [-1,1]){
   box(x+sign*33-3,3,z-52,7,44,7,wood);ell(x+sign*33,49,z-49,5,5,5,honey)
   ell(x+sign*15,25,z-33,16,6,10,linen)
  }
  for(let j=-20;j<=51;j++)for(let i=-34;i<=34;i++){
   const drop=max(0,abs(i)-29,j-45)
   const y=28-.53*drop**2+1.2*cos(i*.29)+.5*sin(j*.38+i*.12)
   const check=(floor((i+40)/9)+floor((j+40)/9))%2
   let c=j< -13||j>40&&j<44?0xffd5b5:check?0xc94f53:0xea7d69
   if(j> -12&&(abs(i)%9===0||abs(j+4)%9===0))c=0xffab81
   for(let v=0;v<=max(2,drop);v++)dot(x+i,y-v,z+j,tone(c,(1-.071*drop)*(.98+.05*cos(i*.27))))
  }
  // A soft bear between the cushions.
  for(const i of [-4,4])ell(x+17+i,43,z-23,3,3,3,0xa35430)
  ell(x+17,32,z-22,6,6,5,0xb66633);ell(x+17,39,z-23,7,6,5,0xe6984e)
  ell(x+17,38,z-18,3,2,2,cream)
  for(const i of [-3,3])box(x+17+i,40,z-19,2,2,2,umber)
 }
 {
  const [x,z]=furnishing.nightstand
  box(x-12,1,z-13,25,22,27,wood,honey)
  for(const y of [5,14]){box(x-10,y,z+13,21,6,2,0xc8854c);box(x-1,y+2,z+15,3,2,2,umber)}
  lamp(x,22,z,10,9)
 }
 {
  const [x,z]=furnishing.desk
  legs(x,z,28,10,20);box(x-34,19,z-13,69,4,27,wood,honey)
  // The screen occupies the far end of the desk, leaving room for a sketchbook.
  box(x+7,23,z,12,2,8,0x382737);box(x+12,24,z+3,3,9,3,0x382737)
  box(x-1,30,z+3,32,21,3,0x382737,0x754644);box(x+1,32,z+2,28,17,1,0x25435b)
  for(let i=0;i<22;i++)for(let j=0;j<12;j++)dot(x+4+i,34+j,z+1,j<3+2*sin(i*.52)?0x447d80:j<6+2*cos(i*.6)?0x799eb2:0xe8af7f)
  box(x+5,23,z-9,20,2,7,0x382737,0xd5bfaa)
  for(let i=0;i<6;i++)for(let j=0;j<2;j++)box(x+6+3*i,25,z-8+j*3,2,1,2,linen)
  box(x-33,23,z-11,25,2,18,wood,linen)
  for(let i=0;i<7;i++)box(x-31+3*i,25,z+6,1,2,2,0x382737)
  box(x-6,23,z+4,7,9,7,green,0x382737)
  for(let i=0;i<6;i++)line(x-3,27,z+6,x-6+i*1.3,37+sin(i)*3,z+7,bindings[i])
  for(const i of [-1,1])box(x-29,6+i*4,z-15,13,5,3,wood,honey)
  const [a,b]=furnishing.stool;legs(a,b,6,6,11);ell(a,12,b,10,4,9,green)
  pot(furnishing.fern[0],1,furnishing.fern[1],1.18)
 }
 // Share the dimensions, key positions and seat between both instruments.
 function pianoAt(x,z){
  const walnut=0x573238
  box(x-32,2,z-5,65,49,17,walnut,0x955243)
  box(x-34,50,z-7,69,4,21,0x432838,0xab6450)
  box(x-30,30,z-7,61,18,3,0x754036,honey)
  for(const side of [-1,1]){
   box(x+side*30-2,1,z-13,5,30,16,walnut)
   box(x+side*30-3,2,z-14,7,4,20,0x382737,honey)
  }
  box(x-31,24,z-16,63,4,14,0x382737,wood)
  for(let i=-27;i<=27;i++){
   box(x+i,28,z-16,1,2,10,0xd0aa87,i%2?0xfff6d5:0xe7cfb9)
   if(![1,5].includes((i+28)%7))box(x+i,30,z-11,1,2,5,0x382737,0x372131)
  }
  for(const i of [-4,0,4])box(x+i-1,4,z-12,3,2,9,honey,cream)
  for(let i=0;i<3;i++)box(x-22,9+i*4,z+12,45,1,1,0x704039)
  for(const i of [-1,1]){
   box(x+i*7-6,36,z-10,13,12,2,linen)
   for(let j=0;j<4;j++)box(x+i*7-5,38+2*j,z-11,11,1,1,0xae8067)
   for(let k=0;k<4;k++)dot(x+i*7-4+k*3,39+(k*3)%6,z-12,0x382737)
  }
  pot(x+23,54,z+4,.55,true);book(x-23,54,z,rose);book(x-20,57,z,green)
  const a=x,b=z-32
  legs(a,b,14,5,10);box(a-17,9,b-6,35,5,13,walnut,0x903c41)
  for(let i=-12;i<=12;i+=6)dot(a+i,14,b,0xd37c62)
 }
 pianoAt(...furnishing.piano)
 // A framed mountain print above the bed and a little patchwork runner.
 box(-261,39,-140,22,29,4,wood,honey);box(-259,41,-135,18,24,2,linen)
 for(let i=0;i<14;i++)for(let j=0;j<18;j++)dot(-257+i,44+j,-132,j<6+4*sin(i*.5)?0x488572:j<10+4*cos(i*.3)?0x6d8fa1:0xffc584)
 for(let i=0;i<6;i++)for(let j=0;j<3;j++)box(-237+i*10,29,-37+j*3,10,2,3,i%2===j%2?0x41827e:0x6db1a0)
 // Living room: books, an upholstered couch and a winter hearth.
 {
  const [x,z]=furnishing.shelf
  box(x-16,1,z-11,33,66,3,umber)
  for(const i of [-16,14])box(x+i,1,z-10,3,68,22,wood)
  for(let j=0;j<=4;j++){
   const y=2+16*j;box(x-17,y,z-11,35,3,24,wood,honey)
   if(j===4)break
   let i=-13
   while(i<11){
    const width=3+floor(rnd()*3),height=8+floor(rnd()*6),c=bindings[floor(rnd()*bindings.length)]
    box(x+i,y+3,z-2,width-1,height,12,c)
    box(x+i,y+height,z+10,width-1,1,1,cream);i+=width
   }
  }
  pot(x-5,69,z,.67)
 }
 {
  const [x,z]=furnishing.sofa
  legs(x,z,39,14,8);box(x-43,5,z-17,87,12,35,0x285650)
  box(x-42,11,z-19,85,28,9,0x396a58,green)
  for(const i of [-1,0,1]){
   box(x+23*i-11,12,z-9,22,6,26,green,0x94ba89)
   ell(x+i*23,29,z-10,13,13,6,0x75a37c)
   ell(x+i*23,30,z-4,2,2,1,0x48785f)
  }
  for(const i of [-1,1]){
   box(x+i*39-5,10,z-16,11,16,34,0x457558,0x91b684)
   ell(x+i*26,24,z+1,10,10,6,i<0?0xffb63b:0xf77a56)
   for(let a=-4;a<=4;a++)dot(x+i*26+a,25+4-abs(a),z+7,cream)
  }
  for(let i=0;i<=14;i++)for(let j=0;j<27;j++)dot(x-12+i,18-min(11,max(0,j-15)),z+2+min(15,j),j%9<2?linen:i%3?0xf2c894:0xd69161)
  lamp(furnishing.lamp[0],1,furnishing.lamp[1],44,12)
 }
 {
  const [x,z]=furnishing.hearth
  box(x-23,0,z-13,47,43,23,0x914638)
  for(let j=0;j<7;j++)for(let i=0;i<5;i++){
   const a=x-23+i*10-(j%2)*5
   box(max(x-23,a),1+j*6,z+10, min(x+24,a+9)-max(x-23,a),5,2,j%2?0xc2603f:0xb75938)
  }
  box(x-14,3,z+12,29,26,3,0x39222a,umber)
  box(x-26,41,z-14,53,6,30,umber,0xbf7448)
  box(x-24,1,z+11,49,3,11,wood,honey)
  for(let i=-11;i<=11;i++){
   const h=round(12-abs(i)*.6+4*cos(i*.8)+5*rnd())
   for(let j=0;j<h;j++)dot(x+i,5+j,z+16,j<h*.5?0xfff58a:j<h*.8?0xff9724:0xff4325)
  }
  lamps.push([x,13,z+18,0xff771b,34])
  // Mantel clock, paired candles and a painted landscape.
  ell(x,55,z+4,9,9,4,umber);ell(x,55,z+8,7,7,2,cream)
  for(let i=0;i<12;i++)dot(x+6*sin(i*PI/6),55+6*cos(i*PI/6),z+10,umber)
  for(const i of [-18,16]){
   box(x+i,47,z,4,10,4,cream);ell(x+i+2,59,z+2,1,3,1,0xffd555);lamps.push([x+i,59,z+3,0xffce53,8])
  }
  box(x-16,62,-173,33,25,4,umber,honey)
  for(let i=-13;i<=13;i++)for(let y=0;y<19;y++)dot(x+i,65+y,-168,y<6+4*sin(.22*i)?0x516b59:y<10+2*cos(i*.36)?0xab745d:hypot(i+5,y-12)<4?0xffdb75:0xe99d6b)
  if(!snowy)pot(77,1,-84,1.43)
  else{
   // Mantel stockings and the handmade fir, with a single spiral of warm bulbs.
   for(const i of [-18,-7,8,19]){
    box(x+i-3,32,z+17,6,12,3,rose);box(x+i-3,29,z+17,10,5,3,0xb7342e)
    box(x+i-4,41,z+16,8,4,5,linen);ell(x+i,45,z+16,3,3,2,0x196348)
   }
   box(74,0,-87,6,23,6,wood)
   for(let h=0;h<5;h++)for(let j=0;j<80;j++){
    const a=j*2.4,r=(21-3*h)*(.35+.65*((j*17)%41)/41)
    ell(77+r*sin(a),30+h*12-.52*r,-84+r*cos(a),4,6,4,[0x114738,0x185440,0x317056,0x41805b][j%4])
   }
   for(let i=0;i<205;i++){
    const a=i*.137,r=25-i*.096,y=20+i*.27,b=77+r*sin(a),d=-84+r*cos(a)
    dot(b,y,d,0xeeb656)
    if(i%7===0)ell(b,y,d,2,2,2,i%2?0xffe9ab:0xd23332)
    if(i%28===0)lamps.push([b,y,d,0xffb536,12])
   }
   for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)if(hypot(i,j)<5+2*cos(5*Math.atan2(i,j)))dot(77+i,85+j,-84,0xffdf62)
   lamps.push([77,85,-82,0xffd35a,16])
   for(const [a,b,c] of [[56,-78,rose],[74,-65,0x287460],[85,-61,rose]]){
    box(a,1,b,11,9,10,c);box(a+4,1,b-1,3,10,12,honey,cream);box(a,9,b+3,11,2,3,honey)
   }
  }
 }
 {
  const [x,z]=furnishing.table
  legs(x,z,16,8,12);ell(x,13,z,24,3,14,wood);ell(x,15,z,24,2,14,honey)
  book(x-14,17,z-4,0x3f6760)
  ell(x+9,18,z+3,6,1,5,linen);box(x+6,19,z,7,6,6,cream,umber)
  ell(x+13,22,z+3,2,2,1,cream)
  ell(62,7,61,15,7,13,0xd5813d);ell(62,12,61,12,3,10,0xffbb63)
  box(61,15,60,3,1,3,wood)
 }
 // Kitchen: mint enamel cabinets, tiled splashback, sink, range and kettle.
 {
  const [x,z]=furnishing.counter
  box(x-43,1,z-13,87,28,27,0x41675e)
  for(let i=-40;i<=24;i+=21){
   box(x+i,4,z+14,19,23,2,green,0x85b39b)
   box(x+i+5,21,z+16,8,2,2,0xfbc469)
  }
  box(x-44,29,z-14,89,4,32,wood,cream)
  box(x-11,33,z-9,28,1,16,0x426b75,0x638589)
  box(x-9,34,z-7,24,1,12,0x35545c,0x385960)
  box(x,34,z-11,3,12,3,0x78969a);box(x,45,z-10,3,2,9,0xafccbd)
  pot(x-31,33,z,.72,true)
  for(const i of [24,34]){ell(x+i,37,z,4,6,4,i===24?0xdb7b45:linen);box(x+i-3,43,z-3,7,2,7,wood)}
 }
 {
  const [x,z]=furnishing.fridge
  box(x-14,1,z-14,29,70,30,0x9dbeab,0xcce1bf)
  for(const [y,h] of [[3,42],[47,22]]){
   box(x-13,y,z+16,27,h,3,0xb9d8bd,0xe0edc8)
   box(x-10,y+4,z+19,2,11,3,umber,honey)
  }
  box(x-2,51,z+19,11,13,1,cream);box(x+1,61,z+20,4,4,2,rose)
  box(x-3,29,z+19,5,5,2,rose);box(x+6,35,z+19,5,4,2,0xffbd44)
  pot(x,71,z,.61)
  const [u,v]=furnishing.oven
  box(u-13,1,v-24,27,31,49,green,cream)
  box(u-10,5,v+25,21,16,2,umber);box(u-8,8,v+27,17,9,1,0x463843)
  for(const i of [-7,0,7])ell(u+i,26,v+25,2,2,2,0xffca75)
  for(const i of [-11,10])ell(u,33,v+i,9,1,9,0x3c4545)
  ell(u,39,v+8,8,7,7,rose);ell(u,46,v+8,6,2,5,0xef6640)
  line(u-7,39,v+8,u-13,45,v+8,rose)
  for(let i=-6;i<=6;i++)dot(u+i,42+sqrt(36-i*i)*1.9,v+8,umber)
 }
 {
  const [x,z]=furnishing.dining
  legs(x,z,20,14,21);box(x-25,21,z-19,51,4,39,wood,honey)
  for(let i=-9;i<=9;i++)for(let j=-19;j<=19;j++)dot(x+i,25,z+j,(floor(i/4)+floor(j/4))%2?0xe57b5a:0xffdeac)
  for(const i of [-17,17])ell(x+i,26,z,7,1,7,linen)
  pot(x,25,z-5,.55,true)
  for(const [a,b] of [furnishing.westSeat,furnishing.eastSeat]){
   legs(a,b,7,7,11);box(a-9,11,b-9,19,4,19,wood,green)
   const edge=a+(x>a?-9:8)
   for(const j of [-8,0,8])box(edge,14,b+j,3,17,3,wood)
   box(edge,29,b-10,3,5,21,wood,honey)
  }
  pot(246,1,113,1,true)
 }
 bathLayer=1
 // Mint-tiled bathroom. Brass tap, enamel bath and a floating duck.
 {
  const [x,z]=furnishing.tub
  for(let i=-34;i<=34;i++)for(let j=-20;j<=20;j++){
   const d=(i/34)**4+(j/20)**4
   if(d>1)continue
   if(d>.64)for(let y=4;y<=23;y++)dot(x+i,y,z+j,y>19?linen:tone(0xcfe5d8,.85+.005*y-.003*i))
   else dot(x+i,18,z+j,sin(.34*i+.8*j+.63*sin(i*.4))>.86&&cos(i*.55+j*.2)>.1?0xddfff2:0x81c8c9)
  }
  for(const i of [-26,26])for(const j of [-13,13])ell(x+i,4,z+j,4,4,4,wood)
  box(x-26,21,z-15,3,12,3,honey);box(x-26,31,z-15,3,3,11,cream)
  ell(x+9,20,z+4,6,3,4,0xffc132);ell(x+6,24,z+4,3,3,3,0xffd54d)
  dot(x+5,25,z+7,umber);box(x+1,23,z+4,4,2,3,0xf57430)
  const [a,b]=furnishing.basin
  box(a-16,2,b-13,33,24,27,green,cream);box(a-18,25,b-14,37,4,29,wood,linen)
  for(const i of [-8,8]){box(a+i-7,5,b+14,14,18,2,0x83b6a4);ell(a+i,19,b+16,2,1,1,honey)}
  ell(a,30,b,12,4,9,linen);ell(a,34,b,9,1,6,0x83b9c1)
  box(a-1,28,b-10,3,14,3,honey);box(a-1,41,b-10,3,2,7,honey)
  ell(a,57,-73,17,19,3,wood);ell(a,57,-69,14,16,2,0xb2dee3)
  for(let k=-8;k<=7;k++){dot(a+k,57+k,-66,linen);dot(a+k-3,61+k,-66,linen)}
  for(const i of [-17,17]){ell(a+i,66,-62,3,4,3,0xffdf8a);lamps.push([a+i,66,-59,0xffbd56,13])}
  const [u,v]=furnishing.toilet
  box(u-12,2,v-18,25,30,10,0xe4e4cc,linen);box(u-3,32,v-15,6,2,3,green)
  ell(u,10,v+4,10,10,13,0xc4ddd7);ell(u,18,v+4,13,4,15,linen);ell(u,21,v+5,8,2,9,0x97b8bc)
  const [m,n]=furnishing.wash
  box(m-16,1,n-15,33,36,30,0xc4d4c6,linen);ell(m,16,n+16,12,12,3,0x648b91);ell(m,16,n+19,9,9,2,0x355266)
  box(m-13,29,n+15,12,4,2,green);ell(m+10,32,n+16,2,2,2,umber)
  for(let i=0;i<3;i++)box(m-11,37+i*4,n-9,23,4,14,i%2?cream:0xd48870)
 }
 // Closed timber cornice, sage standing-seam roof and amber door light.
 bathLayer=2
 {
  const [l,t,r,b]=rooms.bath,w=r-l+1,d=b-t+1
  box(l,0,t,w,68,d,0x609388,0x456e6f)
  for(let i=l+4;i<r;i+=9)box(i,3,b+1,1,60,1,0x4a776f)
  for(const i of [l,r])for(const j of [t,b])box(i-3,0,j-3,7,70,7,wood,honey)
  for(const i of [6,59,64])box(l-3,i,t-3,w+6,3,d+6,wood,i===64?cream:honey)
  box(l-4,67,t-5,w+8,4,d+10,0x405459,0x527875)
  for(let i=-3;i<w+4;i++){
   const h=round(10*sin(PI*i/w))
   const seam=(i+3)%13===0
   box(l+i,70,t-4,1,2+h+(seam?2:0),d+8,0x425c61,seam?0x83aca0:tone(0x598480,.88+.11*cos(i*.043)))
  }
  for(const z of [-8,33])box(r,0,z,4,57,4,wood,honey)
  box(r,0,-5,3,55,38,0x8a5038)
  for(let j=0;j<5;j++)box(r+3,3,j*7-4,1,49,6,0xc1804d)
  ell(r+6,24,24,2,2,2,cream);box(r+3,56,6,4,5,14,0xffaf52,cream)
  box(l+44,26,b+1,43,20,4,wood,honey);box(l+46,28,b+5,39,16,1,0x33555b)
  for(let i=0;i<3;i++)for(let j=0;j<9;j++)dot(l+57+i*8+2*sin(j*.65),32+j,b+6,cream)
 }
 bathLayer=0
 // Balcony: a woven lounge chair, tea tray, climbing vine and flower boxes.
 {
  if(snowy)snowTops=new Map()
  for(let x=32;x<=241;x+=13)if(x<=140||x>=187)box(x-1,1,231,3,23,3,umber)
  box(31,22,229,110,4,5,wood,honey);box(187,22,229,56,4,5,wood,honey)
  for(const x of [33,240]){
   box(x-2,22,146,5,4,86,wood,honey)
   for(let z=146;z<=231;z+=12)box(x-1,1,z,3,23,3,wood)
   for(const z of [149,229]){box(x-3,0,z-3,7,32,7,wood);ell(x,34,z,5,5,5,cream);lamps.push([x,34,z,0xffaa49,16])}
  }
  const railTops=snowTops;snowTops=null
  const [x,z]=furnishing.chair
  legs(x,z,11,10,13);ell(x,13,z,17,4,15,honey);ell(x,17,z+2,15,4,13,0xf9dbac)
  for(let i=-16;i<=16;i++){
   const h=round(16+sqrt(256-i*i)*1.5),b=z-14+round(i*i/32)
   if(i%3===0)box(x+i,12,b,2,h-10,2,wood)
   for(let y=0;y<4;y++)dot(x+i,h-y,b,honey)
  }
  ell(x+3,27,z-6,10,9,5,0x519078)
  const [a,b]=furnishing.tea
  box(a-2,1,b-2,5,17,5,wood);ell(a,17,b,12,3,12,honey);book(a-7,20,b-5,0x9c403c)
  ell(a+4,25,b+4,3,4,3,linen)
  snowTops=railTops
  const [u,v]=furnishing.flowers
  box(u-14,2,v-18,28,12,37,wood,honey)
  for(let i=-1;i<=1;i++)pot(u-3,13,v+i*11,.76,!snowy)
  for(let i=0;i<55;i++){
   const a=188+round(rnd()*47),y=17+round(13*rnd())
   ell(a,y,233,5,4,3,i%2?0x639252:0x436334)
   if(!snowy&&i%3===0)ell(a,y+3,235,3,3,3,i%2?0xf99583:cream)
  }
 }
 settleSnow()
 // Entry bench, boots, scarf and coat stand.
 {
  const [x,z]=furnishing.bench
  legs(x,z,24,8,13);box(x-28,13,z-10,56,5,21,wood,honey)
  for(const i of [-15,-6,9,18]){box(x+i,2,z-1,6,7,11,umber);box(x+i,7,z-1,6,4,5,i<0?rose:green)}
  pot(x-20,18,z,.6)
  const [a,b]=furnishing.rack
  ell(a,3,b,11,3,9,umber);box(a-2,4,b-2,4,51,4,honey)
  for(const i of [-1,1])line(a,40,b,a+i*12,51,b,honey)
  box(a+4,13,b-3,8,34,7,rose);box(a+4,21,b-3,8,4,8,cream)
  ell(a,55,b,12,2,11,honey);ell(a,58,b,8,6,8,0xe9b86e)
  const [u,v]=furnishing.wardrobe
  box(u-15,1,v-28,31,61,57,wood,honey)
  for(const i of [-13,13]){box(u+16,5,v+i-12,2,53,24,0xc57e4a);ell(u+18,31,v+i,2,3,2,cream)}
  for(const y of [4,54])box(u-16,y,v-29,33,4,59,0x88412f,honey)
  box(u-11,21,v+29,22,26,2,umber);box(u-9,23,v+31,18,22,1,cream)
  for(let i=0;i<8;i++)ell(u+round(5*cos(i*PI/4)),34+round(5*sin(i*PI/4)),v+32,2,3,1,rose)
  ell(u,34,v+33,3,3,1,0xffba42)
  book(u-9,62,v+9,green);book(u-7,65,v+7,cream);pot(u,62,v-10,.7)
  const [m,n]=furnishing.record
  box(m-20,2,n-13,41,21,27,wood,honey);ell(m-4,24,n,10,2,10,0x3a2536);ell(m-4,26,n,3,1,3,rose)
  line(m+10,25,n-7,m+1,26,n+4,cream)
  for(let j=0;j<8;j++)box(m-16+j*4,5,n+14,2,12,1,umber)
  const [px,pz]=furnishing.pantry
  box(px-11,1,pz-13,23,36,27,green,cream)
  pot(px,37,pz,.74,true)
 }
 if(continuous){
  // Model coordinates are relative to the porch anchor; keep chunks small.
  stage=true; pianoAt(...furnishing.piano);stage=false
 }
 for(const {a,b,points,bathLayer} of chunks.values()){
  const sprite=model(put=>{for(let i=0;i<points.length;i+=4)put(points[i],points[i+1],points[i+2],points[i+3])})
  place(a,b,sprite,0,bathLayer)
 }
}

// Small moving details use the same world projection and depth as the furniture.
export function animate(time,hour,project,paint,resident){
 function dot(x,y,z,color){
  const [u,v,d]=project(x,y,z)
  paint(u,v,d,ink(color))
 }
 for(let i=0;i<3;i++){
  const a=time*(.38+i*.07)+i*2.2
  for(let k=0;k<10;k++){
   const t=a-k*.065,x=pond.x+(15+3*i)*cos(t),z=pond.z+(9+2*i)*sin(t)
   dot(x,2,z,k===3||k===8?cream:i===1?0xffb63f:0xf57642)
  }
 }
 if(resident?.kind==='piano')for(const key of pianoKeys(resident.phase,resident.score)){
  const [x,z]=furnishing.piano
  for(let j=0;j<5;j++){
   if(resident.spot==='concert')dot(-86-111+16-j,30,78+1536+round(key*.455),0xc19b78)
   else dot(x+round(key*.455),30,z-16+j,0xc19b78)
  }
 }
 if(resident?.kind==='paint'||resident?.sketch!=null){
  const terrace=resident.spot==='balcony',x=terrace?151:-180,z=terrace?224:93
  const progress=resident.sketch??min(1,.15+resident.phase/8)
  for(let i=-13;i<=13;i++)for(let j=0;j<=18;j++){
   let c=abs(i)===13||!j||j===18?0xa46742:0xffe4bb
   if(c===0xffe4bb&&(j+2*sin(i*.7))/16<progress)c=j<4+2*cos(i*.35)?0x3f7662:j<8+3*sin(i*.32)?0x6a90b8:(i-5)**2+(j-12)**2<8?0xffd54d:0xed8d70
   dot(x+i,22+j,z+j*.24,c)
  }
  if(terrace)for(let j=0;j<24;j++)for(const s of [-1,1])dot(x+s*(12-j*.24),j,z,wood)
 }
 if(resident?.posture==='lie'||resident?.kind==='sleep'){
  const [x,z]=furnishing.bed
  const rise=11+.7*sin(resident.phase*1.25)
  for(let i=-28;i<=17;i++)for(let j=-13;j<39;j++){
   const f=max(0,1-((i+10)/19)**2-((j-5)/35)**2)
   if(!f)continue
   const y=28+rise*sqrt(f)+cos(i*.29)
   const check=(floor((i+40)/9)+floor((j+40)/9))%2
   for(let k=j===-13?28:y-2;k<=y;k++)dot(x+i,k,z+j,j< -8?0xffd9bb:check?0xc3484c:0xe77866)
  }
 }
 if(resident?.kind==='eat'){
  const [tx,tz]=furnishing.dining
  const left=max(0,1-resident.phase/(19*60))
  for(let i=-6;i<=6;i++)for(let j=-5;j<=5;j++)if(i*i+j*j<35*left)
   dot(tx-17+i,28+round(left*2),tz+j,(i+j)%5?0xf5af52:0x73984f)
 }
 if(resident?.kind==='cook'){
  const [u,v]=furnishing.oven
  for(let i=-12;i<=12;i++)for(let j=-12;j<=12;j++){
   const r=hypot(i,j)
   if(r>12)continue
   const food=sin(i*.73+time*.8)+cos(j*.52)
   dot(u+i,35+round(r*.42),v-11+j,r>10?0x30344a:food>.9?0x7fb551:food<-.75?0xd85630:0xffba51)
   if(r>10)dot(u+i,34,v-11+j,0xff813f)
  }
  for(let k=0;k<3;k++)for(let j=0;j<7;j++){
   const f=(time*.52+k*.32)%1
   dot(u+round(4*sin(f*7+j*.34)+k*4)-5,42+27*f+j,v-10,f<.5?0xffedc3:0xf4d4b4)
  }
 }
 if(resident?.kind==='write'||hour>=21.25||hour<7)for(let i=-9;i<=9;i++)for(let j=-6;j<=6;j++)
  dot(-179+i,26,91+j,j%3===0&&abs(i)<7&&(resident?.kind!=='write'||j+6<resident.phase/38)?0x8a7763:0xffe7b5)
 const [x,z]=furnishing.hearth
 for(const [a,r] of [[hour*PI/6,4],[hour*2*PI,6]]){
  for(let i=0;i<=r*2;i++)dot(x+sin(a)*i/2,55+cos(a)*i/2,z+11,0x4f2631)
 }
 for(let i=-10;i<=10;i++){
  const height=7+4*sin(5*time+.61*i)+2*sin(11*time+i)-.24*abs(i)
  for(let j=0;j<height;j++)dot(x+i,j+5,z+17,j<height*.6?0xffed8f:0xff9a22)
 }
 const [a,b]=furnishing.table
 for(let i=0;i<3;i++){
  const t=(time*.56+i*.34)%1
  for(let j=0;j<3;j++)dot(a+9+2*sin(t*7+j*.23),26+11*t+j,b+3,t<.6?0xffefce:0xdcb593)
 }
}
