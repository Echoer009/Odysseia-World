import {cover} from './sunfield.js'
import {stream,coast,border,islandPool} from './geography.js'
const {sin,cos,floor,round,abs,min,max,sqrt,hypot,PI}=Math
const fract=n=>n-floor(n)
export const tide=(x,t)=>coast(x)+8*sin(t*.7+x*.025)+2*sin(x*.16+t)
export function wetFeet(map,x,z,t){
 if(map==='19'&&islandPool(x,z))return 3
 if(map==='02')return abs(z+8)>21&&abs(x-stream(z))<57?3:0
 if(map!=='08'||abs(x-48)<23&&z<269)return 0
 const f=max(0,min(1,(z-tide(x,t))/65))
 return f*(7+1.4*sin(t*3+x*.16))
}
export function worldDetails(map){
 const steps=[],leaves=[]
 let last=-10,prev=0
 return function draw(time,players,air,project,paint,lights=[]){
  const dt=min(.12,max(0,time-prev));prev=time
  const breeze=1+1.5*(air?.gust??0)
  const dot=(x,y,z,c,r=1)=>{
   const [u,v,d,k]=project(x,y,z)
   if(k<=0||k>5)return
   paint(u,v,d,c,r,k)
  }
  function ring(x,z,t){
   if(t<0||t>1)return
   for(let i=0;i<38;i++)if(sin(i*19)>t*1.7-1){
    const a=x+(3+23*t)*cos(i*1.65),b=z+(3+23*t)*sin(i*1.65)
    if(map!=='19'||islandPool(a,b))dot(a,map==='19'?135:1,b,0xcafafa)
   }
  }
  if(map==='01'||map==='04'){
   if(air.rain>.2||air.snow>.2||air.dark>.72)return
   for(let i=0;i<100;i++){
    const x=365*sin(i*19.18),z=292*cos(i*13.31)
    if(map==='04'){
     if(cover(x,z)<.22)continue
     const u=x+12*cos(time*2+i),v=z+7*sin(time*2.4+i),y=40+6*sin(i+time*4)
     dot(u,y,v,0x503829,2);dot(u+2,y,v,0xffc021,2);dot(u,y+1+abs(sin(time*24))*2,v,0xfffaea,1)
    }else{
     const f=fract(i*.432+time*.067),a=x+f*112*breeze,y=14+63*f+5*cos(time*3+i)
     dot(a,y,z,0xf5f9cb,1);dot(a+1,y+1,z,0xffffed,1)
    }
   }
   return
  }
  if(time-last>.16){
   for(const p of players)if(p.moving||p.landed){
    const {u:x,v:z}=p
    if(map==='06'&&leaves.length<150)for(let i=0;i<5;i++)leaves.push({x,z,t:time,i:i+time})
    if(steps.length<120)steps.push({x,z,t:time,wet:wetFeet(map,x,z,time)>0})
   }
   last=time
  }
  while(steps.length&&time-steps[0].t>12)steps.shift()
  if(map==='02'||map==='08'||map==='19')for(const p of steps){
   if(p.wet)ring(p.x,p.z,(time-p.t)*1.6)
   else if(map==='08'&&!p.erased&&!(abs(p.x-48)<24&&p.z>51)){
    if(p.z>=tide(p.x,time))p.erased=true
    else for(let j=-2;j<=2;j++)dot(p.x+j,1,p.z,0xb9875b,1.6)
   }
  }
  if(map==='02'){
   for(let i=0;i<29;i++){
    const z=455*sin(time*.039+i*8),x=stream(z)+37*cos(i*33+time*.42)
    for(let j=-6;j<=6;j++){
     const X=x+j*.48+sin(time*6+i+j*.5)*j*.24
     dot(X,1,z+j,j>1||j===-4?0xfff1ca:i%3?0xef6029:0xe59525,2.5-abs(j)*.22)
    }
   }
   for(let i=0;i<220;i++){
    const f=fract(time*.12+i*.618),z=460*sin(i*8.4),x=stream(z)+119*cos(i*17)
    if(f<.81)dot(x-45*(.81-f)*breeze+7*sin(f*18),77-95*f,z+6*sin(f*14),i%2?0xffe5ef:0xff85aa,1.7)
    else if(abs(x-stream(z))<50){ring(x,z,(f-.81)*5.25);dot(x,1,z+35*(f-.81),0xffc7e2,2)}
   }
  }
  if(map==='06'){
   for(let i=0;i<260;i++){
    const [x,z]=border[map][i%border[map].length],f=fract(time*.1+i*.137)
    dot(x+18*cos(i)+31*f*breeze+7*sin(time*3+i),68-66*f,z+22*sin(i*17+f*7),i%3?0xfc9221:0xffd242,1.7)
   }
   while(leaves.length&&time-leaves[0].t>2)leaves.shift()
   for(const p of leaves){const f=min(1,(time-p.t)*.75);dot(p.x+28*sin(p.i*3)*f,2+58*f*(1-f),p.z+29*cos(p.i*3)*f,0xffab32,2.2)}
   for(let j=0;j<4;j++){
    const x=87*sin(time*.57+j),z=136*j-140+15*cos(time*1.2+j),y=4+6*abs(sin(time*6))
    const dir=cos(time*.57+j)>0?1:-1
    for(let i=0;i<=12;i++)dot(x-dir*(i*.74+4*sin(i*.3)),y+i,z,0x8a351d,2+i*.17)
    dot(x,y,z,0xbc5321,5);dot(x+dir*5,y+4,z,0xe57827,4);dot(x+dir*6,y+5,z+3,0x30202b,1.4)
   }
  }
  if(map==='08'){
   for(let x=-570;x<570;x+=2){
    if(abs(x-48)<24)continue
    for(let i=0;i<5;i++){
     const z=tide(x,time)+i*29+3*sin(i+x*.087)
     if(i===0||cos(x*.13+i+time)>.33)dot(x,1,z,0xfff7de,i?1.5:2)
     if(i===0)for(let j=2;j<11;j+=2)dot(x,1,z+j,0x8edccb,1.6)
    }
   }
   for(let i=0;i<15;i++){
    const x=300*sin(time*.21+i*9),y=78+28*cos(time*.84+i),z=260*sin(i*3.3+time*.12)
    for(let j=-9;j<=9;j++)dot(x+j,y+abs(j)*sin(time*4+i)*.58,z,abs(j)>7?0x455269:0xffffed,1.4)
   }
  }
  if(map==='12'){
   for(const [a,r] of [[air.hour*PI/6,10],[air.hour*2*PI,16]])for(let i=0;i<=r;i++)dot(-34+i*sin(a),117+i*cos(a),-85,0x41253a,1.45)
   for(let i=0;i<24;i++)for(let j=0;j<24;j++){
    const f=fract(j/24+time*.76),a=i*PI/12,r=f*27
    dot(25+r*cos(a),48+f*52-f*f*90,21+r*sin(a),j%3?0x98e3fc:0xfff5dd,1.3)
   }
   const x=640-1280*fract(time/40)
   if(x<540&&x> -660)for(let j=0;j<123;j+=2){
    for(let k=0;k<=32;k+=2){
     const c=k>28?0x354651:k>13&&k<26&&j%20<14?0xffcb73:k<5?0x482f37:k===12?0xf2d89a:0xb33322
     for(const side of [-1,1])dot(x+j,81+k,-284+side*12,c,2.1)
     if(!j||j===122)for(let i=-10;i<=10;i+=2)dot(x+j,81+k,-284+i,k>14&&k<26?0x50717f:c,2.1)
    }
    for(let i=-10;i<=10;i+=2)dot(x+j,113,-284+i,0x55666b,2.1)
   }
  }
  if(map==='05'||map==='19'){
   for(let i=0;i<65;i++){
    const x=860*fract(.014*time+i*.618)-430,z=360*sin(i*8.3),y=27+10*cos(i*12+time*.21)
    for(let j=-6;j<=6;j++)dot(x+j*5,y+2*cos(i+j*.6),z,0xe8f5ff,5-abs(j)*.55)
   }
   if(map==='05')for(let i=0;i<40;i++){
    const f=fract(i*.467+time*.33),x=450*f-225,z=96+105*cos(i*45),y=69+15*sin(i+5*f)
    for(let j=0;j<7;j++)dot(x+j*1.7,y+.23*j,z+j*.35,0xffefba)
   }
   if(map==='05')for(let i=0;i<28;i++){
    const f=fract(i*.43+time*.16);dot(20*sin(i*9)*sqrt(f),60+f*51,-52+7*cos(i),0xffe3a1,1.6)
   }
   if(map==='19'){
    for(let i=0;i<36;i++){
     const f=fract(time*.6+i*.037),v=20+8*sin(i+f*6)
     dot(84+f*63,68+17*sin(PI*f)+3*cos(i),v,0xe4fffd,1.4)
    }
    for(let j=0;j<131;j++)for(let i=0;i<22;i++)dot(-179+i,133-j,-143+sin(j*.09),sin(j*.23+time*4+i)>0?0xa4e6ff:0x85cfe0,1.3)
    const x=225*cos(time*.13),y=140+27*sin(time*.48),z=-60+130*sin(time*.13)
    for(let j=-48;j<42;j++){const r=sqrt(max(0,1-((j-6)/43)**2))*16+max(0,-j-32)*.55
     for(let i=0;i<76;i++){const a=i*.083;dot(x+j,y+r*sin(a)+6*sin(j*.052+time*1.3),z+r*cos(a),sin(a)<-.32?0xf9edce:sin(a)>.44?0x6796bd:0x476895,2)}
    }
    for(let i=-25;i<26;i++)for(let j=0;j<8;j++)dot(x-45-abs(i)*.55+j,y+9*sin(time*1.4)+abs(i)*.29,z+i,0x557ca0,2)
    for(const s of [-1,1]){dot(x+26,y+3,z+13*s,0x242740,2.1);for(let j=0;j<23;j++)dot(x+6-j,y-4-j*.37,z+s*(14+j),0x739abc,3)}
   }
  }
  if(map==='lake'){
   if(air.dark>.35)for(let i=0;i<80;i++)if(sin(time*1.34+i*10)>.5)dot(235*cos(i*9+time*.04),9+8*sin(time+i),110+102*cos(i*7.1),0xffff92,1.2)
   for(const l of lights){const age=time-l.at;if(age<0||age>=70)continue
    const x=l.u+12*sin(age*.3),z=l.v-3*age
    if(age<1)ring(x,z,age)
    for(let j=-6;j<=6;j++)dot(x+j,2,z,0xac6036,2)
    for(let j=0;j<6;j++)dot(x+sin(7*j+time*4),-j*1.8,z,(j%2)?0xfab43c:0xff9238,3-j*.32)
    dot(x,5,z,0xff9840,5);dot(x,8,z,0xffef95,3);dot(x,10,z,0xfff2c2,1.6)
   }
  }
 }
}
