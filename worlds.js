import {broadleaf} from './canopy.js'
import {border,townHouses,stream,lane,coast,islands,surface,islandTrail,islandPool} from './geography.js'
const {sin,cos,round,floor,min,max,sqrt,abs,hypot,PI}=Math
const TAU=PI*2,wood=0x965036,oak=0xe3a15c,ink=0x44283a,linen=0xffebbb,rail=0xbf3c33
const tint=(c,v)=>min(255,round((c>>16)*v))<<16|min(255,round((c>>8&255)*v))<<8|min(255,round((c&255)*v))
const packed=c=>0xff000000|((c&255)<<16)|(c&65280)|(c>>16)
const pick=(a,t)=>a[min(a.length-1,max(0,floor(t*a.length)))]
function ground(id,x,z,n){
 const a=sin(x*.033+sin(z*.05))+cos(z*.027-x*.012)+.6*sin(z*.15+x*.06)+.22*cos(z*.43-x*.21)
 const grain=1+(n-.5)*.107
 let c
 if(id==='02'){
  const d=abs(x-stream(z))+3*a
  c=d<58?pick([0x227883,0x349ea1,0x67bdb0,0x9ed5b9,0xe6d19d],(d+3*sin(z*.32+x*.12)+a*2)/65):
   d<68?0xb29b76:abs(z+9+sin(x*.04)*4)<22?0xeabf91:a>1.45?0xc9cf74:a>-.22?0x91b961:0x66a165
  if(n>.982&&d<54)c=0xafefdb
 }else if(id==='06'){
  const d=abs(x-lane(z))+a*5
  c=d<40?0xd89757:d<52?0xc4773c:a>1?0xb46233:a>-.2?0x98432f:0x723635
  if(n>.913)c=pick([0xffaf35,0xd64021,0x8b2522,0xf9c053],sin(13*x+7*z)*.5+.5)
  return tint(c,grain*(.92+.12*a/3+.10*sin(x*.059+z*.034)+.12*max(0,sin(x*.024+z*.016))))
 }else if(id==='08'){
  const d=z-coast(x)+a*2
  c=d>0?pick([0xafe0c9,0x64d7c7,0x39bfc4,0x1ba3b8,0x1879aa,0x21598f],d/240+.03*sin(x*.1+z*.35)):
   d> -12?0xd5b482:d> -220?0xffdd98:a>0?0x8cb262:0x669457
  if(d>30&&n>.99)c=0xabe8db
 }else if(id==='12'){
  const r=hypot(x-25,z-21),path=min(abs(x+sin(z*.02)*20),abs(z-28),abs(z-148),abs(x-224))
  const seam=(x+512+(floor(z/10)%2)*10)%20===0||(z+520)%10===0
  c=r<96?(floor(r)%21<2||Math.floor(Math.atan2(x-25,z-21)*r)%19===0?0xad816c:0xe1bb92):path<40?(seam?0xb68c7a:0xd9b692):a>0?0x9db761:0x70975c
 }else{
  const clouds=sin(x*.021)+cos(z*.029)+.65*cos(z*.053-x*.021)+.34*a
  c=pick(id==='19'?[0x7194ce,0x8bb7e0,0xadcfe8,0xc6e0ef,0xecf7ee]:[0x7994bb,0x9cb9d3,0xc6d6e2,0xe0e6e7,0xfff5e6],.56+clouds*.18)
  return tint(c,.99+n*.018)
 }
 return tint(c,grain*(1+.038*a))
}
export function buildWorld(id,{terrain,model,place,rnd,lamps,pine}){
 for(let z=-512;z<512;z++)for(let x=-512;x<512;x++)terrain[(z+512)*1024+x+512]=packed(ground(id,x,z,rnd()))
 const chunks=new Map()
 function dot(x,y,z,c){
  const a=floor(x/48)*48+24,b=floor(z/48)*48+24,key=a*2048+b
  let v=chunks.get(key);if(!v){v={a,b,p:[]};chunks.set(key,v)}
  v.p.push(round(x)-a,max(0,round(y)),round(z)-b,c)
 }
 function box(x,y,z,w,h,d,c,top=tint(c,1.17)){
  const X=x+w-1,Y=y+h-1,Z=z+d-1,shade=tint(c,.7)
  for(let i=x;i<=X;i++)for(let j=z;j<=Z;j++)dot(i,Y,j,top)
  for(let k=y;k<Y;k++){
   for(let i=x;i<=X;i++){dot(i,k,z,shade);dot(i,k,Z,c)}
   for(let j=z;j<=Z;j++){dot(x,k,j,shade);dot(X,k,j,tint(c,.92))}
  }
 }
 function line(x,y,z,X,Y,Z,c,r=0){
  const len=max(1,abs(X-x),abs(Y-y),abs(Z-z))
  for(let i=0;i<=len;i++){const f=i/len
   for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)dot(x+(X-x)*f+a,y+(Y-y)*f,z+(Z-z)*f+b,a<0?tint(c,.75):c)
  }
 }
 function oval(x,y,z,w,h,d,c,grain=.05){
  for(let j=-h;j<=h;j++)for(let k=-d;k<=d;k++){
   const f=1-(j/h)**2-(k/d)**2;if(f<0)continue
   const width=round(w*sqrt(f))
   for(let i=-width;i<=width;i++){
    if(abs(i)<width-1&&(i/w)**2+((abs(j)+1)/h)**2+((abs(k)+1)/d)**2<1)continue
    dot(x+i,y+j,z+k,tint(c,.88+.23*j/h-.13*i/w+.04*k/d+(rnd()-.5)*grain))
   }
  }
 }
 function shadow(x,z,r){
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
   const q=1-(i*i+1.8*j*j)/(r*r);if(q<=0)continue
   if(x+i< -512||x+i>511)continue
   const k=(round(z+j)+512)*1024+round(x+i)+512
   terrain[k]=tint(terrain[k]&0xffffff,1-.36*q)|0xff000000
  }
 }
 // Reuse a small family of crowns in dense forests. Keep roots, depth and
 // player collisions in world coordinates, independent of canopy radius.
 const crowns=new Map()
 function tree(x,z,y,scale=1){
  const variant=Math.abs(Math.imul(x,719)^Math.imul(z,151))%(y===1?4:11)
  const key=variant+':'+scale+':'+y
  if(!crowns.has(key)){
   const height=scale*(55+variant*2.6)
   crowns.set(key,model(put=>broadleaf((i,j,k,c)=>put(i,y+j,k,c),variant*6619+971,height,id)))
  }
  place(x,z,crowns.get(key),y?0:round(38*scale))
 }
 function palm(x,z){
  const h=round(69+14*sin(x+z)),bend=sin(.31*x+z)*18,drift=9*cos(z*.3)
  const X=x+bend,Z=z+drift
  shadow(x+round(bend*.5),z,29)
  for(let j=0;j<=h;j++){
   const f=j/h,r=4.8-2.4*f+1.8*max(0,1-f*9),u=x+bend*f*(2-f),v=z+drift*f*f
   for(let i=-5;i<=5;i++)for(let k=-5;k<=5;k++)if(i*i+k*k<=r*r){
    const ring=(j+round(i*.24+k*.17))%6
    dot(u+i,j,v+k,tint(ring===0?0x784538:ring===1?0xd59b5d:0xb97b4a,1+.065*(k-i)))
   }
  }
  for(let i=0;i<15;i++){
   const a=i*2.4+x,dx=cos(a),dz=sin(a),length=30+9*sin(i+z),slope=i%3
   for(let j=0;j<=length;j++){
    const f=j/length,b=6*sin(f*PI)**.65,y=h+sin(f*PI)*(10+4*slope)+f*(slope*9-15)
    const u=X+dx*j,v=Z+dz*j
    dot(u,y,v,0xa6b34f)
    for(const sign of [-1,1])for(let k=1;k<=b;k++){
     if(j%4===1&&k>b*.47)break
     const offset=k*.53
     dot(u+dx*offset-dz*k*sign,y-k*.7-k*k*.07,v+dz*offset+dx*k*sign,tint(sign===1?0x67aa50:0x297f54,.78+.15*slope+.16*f))
    }
   }
  }
  for(let i=0;i<4;i++)oval(X+4*cos(i*1.6),h-2,Z+4*sin(i*1.6),3,4,3,0x875130)
 }
 function deck(x,z,y,w,d){
  for(let j=0;j<d;j+=7){
   box(x,y-3,z+j,w,4,7,0x76402e,j%2?0xbc7747:0xd18b56)
   for(let i=0;i<w;i++){
    dot(x+i,y,z+j,wood)
    if((i+31*j)%65===0)line(x+i,y,z+j,x+i,y,z+j+6,wood)
    else if(sin(i*.12+j*13)>.53)dot(x+i,y,z+j+3,j%2?0xb66e40:0xc78551)
   }
  }
  for(let i=2;i<w;i+=w-5)for(let j=0;j<d;j+=7){dot(x+i,y+1,z+j+2,ink);if(j%28===0)box(x+i-2,0,z+j,5,y,5,wood)}
 }
 function lantern(x,y,z){
  box(x-2,y,z-2,5,34,5,ink);box(x-5,y+33,z-5,11,3,11,ink)
  box(x-4,y+36,z-4,9,11,9,0xffbc4d,linen);box(x-6,y+47,z-6,13,2,13,0x315159)
  for(let i=0;i<5;i++)box(x-5+i,y+49+i,z-5+i,11-i*2,1,11-i*2,0x386266)
  lamps.push([x,y+40,z+5,0xffbd59,18])
 }
 function isle(x,z,w,d,y,peak=false){
  for(let j=-d;j<=d;j++)for(let i=-w;i<=w;i++){
   const f=hypot(i/w,j/d),r=f+.017*sin(i*.13)+.013*cos(j*.18)
   if(r>1)continue
   const band=sin(i*.052)+cos(j*.07)+sin(i*.18+j*.1)*.45
   const path=!peak&&y<=133?islandTrail(x+i,z+j):Infinity
   const color=peak?0x819d63:y===133?(islandPool(x+i,z+j)?0x459ea6:0x83b75a):path<band?0xcfb881:0x83b75a
   dot(x+i,y,z+j,tint(color,1+.08*band+rnd()*.095))
   if(r>.955){
    const depth=round(min(y,15+24*(1+sin(i*.073+j*.093))+.08*d))
    for(let k=1;k<=depth;k++)dot(x+i,y-k,z+j,k<5?0x568452:tint(k<11?0x926453:0x635469,.82+.15*sin(i*.2)+.13*cos(j*.24)+.07*sin(k*.4)))
    if(rnd()<.022)line(x+i,y+1,z+j,x+i+2,y-depth-8,z+j,0x538752,1)
   }
  }
 }
 function summit(x,z,h,r){
  for(let y=0;y<h;y++){
   const R=r*(1-y/h)**.71
   for(let i=0;i<12*R;i++){
    const a=i/(R*1.81),X=cos(a)*R,Z=sin(a)*R,f=1+.11*sin(a*5)+.06*cos(a*11+y*.012)
    for(let l=0;l<2;l++)dot(x+X*(f-l/R),y,z+Z*(f-l/R),tint(y>h*(.69+.10*sin(7*a))?0xe7f3fc:y<h*.33?0x415979:0x708099,.88+.15*sin(a*9)-.23*cos(a)+rnd()*.08))
   }
  }
 }
 function house(x,z,w,d,type){
  const roof=[0xb64532,0x365569,0x357675,0xc85d43,0x456893,0x904751][type]
  const h=type===1?158:type===4?125:99,L=x-w/2,R=x+w/2,F=z+d/2
  shadow(x+14,z+15,round(w*.78));box(L,0,z-d/2,w,h,d,type===0?0xc65c43:0xffcf89)
  for(const j of [4,75,h-3])box(L-2,j,z-d/2-2,w+4,4,d+4,wood,oak)
  for(let u=L;u<=R;u+=w/4)box(u-2,2,F,4,h,4,wood,oak)
  box(x-21,1,F,43,72,5,ink);box(x-18,1,F+4,37,67,3,0x366564)
  box(x-13,36,F+7,27,25,2,0x98c6c2);box(x+12,28,F+7,3,4,2,oak)
  box(x-1,36,F+9,3,25,1,wood);box(x-13,47,F+9,27,2,1,wood)
  for(const i of [-12,2])box(x+i,7,F+7,11,17,1,0x274650)
  const rear=z-d/2
  for(const y of [23,...(h>120?[88]:[])]){
   for(const u of [x-32,x+32]){
    box(u-14,y-3,rear-4,29,36,5,wood);box(u-11,y,rear-5,23,30,2,0xffca74)
    box(u-1,y,rear-6,3,30,2,wood);box(u-11,y+16,rear-6,23,2,2,wood)
    box(u-16,y-5,rear-7,33,4,8,wood,oak)
   }
   for(const i of [L-4,R])for(const v of [z-19,z+19]){
    box(i,y-3,v-12,5,35,25,wood);box(i-1,y,v-9,7,29,19,0xffce81)
    box(i-2,y+14,v-9,9,2,19,wood);box(i-2,y,v-1,9,29,2,wood)
   }
  }
  for(const side of [-1,1]){
   const a=x+round(w*.34*side)
   box(a-14,21,F+1,29,37,3,ink);box(a-12,23,F+4,25,33,2,0xffcb62)
   box(a-1,23,F+6,2,33,1,wood);box(a-12,38,F+6,25,2,1,wood)
   box(a-15,17,F+1,31,4,10,wood,oak)
   for(let j=0;j<8;j++)oval(a-10+3*j,22+rnd()*3,F+9,2,3,2,j%2?0xe44c51:0x78a141)
   lamps.push([a,37,F+9,0xffb554,21])
  }
  for(let j=0;j<d/2+6;j++){
   const rise=round(j*.75)
   for(const k of [-1,1])box(L-6,h+rise,z+k*(d/2+5-j),w+13,2,2,ink,tint(roof,j%6===0?.78:1+.13*(j%6)/6))
  }
  for(const side of [-1,1])for(let j=0;j<d/2;j++)box(side<0?L:R,h,z-d/2+j,2,round(4+j*.75),d-2*j,wood,oak)
  box(R-17,h+8,z-8,11,32,11,0x934434);box(R-19,h+39,z-10,15,5,15,wood,linen)
  if(type===1){
   oval(x,117,F+5,22,22,3,ink);oval(x,117,F+8,19,19,2,linen)
   for(let i=0;i<12;i++)oval(x+16*sin(i*PI/6),117+16*cos(i*PI/6),F+10,1,2,1,wood)
   box(x-12,h+24,z-12,25,21,25,wood);for(let j=0;j<15;j++)box(x-14+j,h+45+j*2,z-14+j,29-j*2,2,29-j*2,roof)
   box(x,h+75,z,2,20,2,wood);box(x,h+88,z,19,8,1,rail)
  }else{
   for(let i=0;i<w-10;i+=6)for(let j=0;j<16;j++)box(L+5+i,77-floor(j*.48),F+j,6,j===15?6:2,1,wood,i%12?roof:linen)
  }
  if(type===0){ // postal crest and letter slot
   box(x-14,80,F+3,29,17,2,rail);box(x-10,83,F+5,21,11,1,linen)
   for(const s of [-1,1])line(x+s*10,93,F+6,x,86,F+6,wood)
   box(x+27,0,F+22,13,23,12,rail);oval(x+33,23,F+28,7,5,6,0xe34731);box(x+29,18,F+34,9,3,2,ink)
  }
  if(type===2){
   for(let i=-1;i<=1;i+=2)box(x+i*52,0,F+19,5,74,5,ink)
   box(L-6,73,F+5,w+12,4,24,0x284650,0x568887)
   for(let j=0;j<3;j++)box(x-15+j*3,80+j*4,F+7,30-6*j,4,2,0x273e4b)
   for(let j=0;j<2;j++)oval(x-8+j*16,77,F+10,4,4,2,ink)
  }
  if(type===3){oval(x,84,F+6,11,10,2,0xa93a43);for(let i=-1;i<=1;i+=2)oval(x+i*4,89,F+9,4,4,1,linen);for(let i=0;i<7;i++)box(x-6+i,88-i,F+9,13-i*2,1,2,linen)}
 }
 if(id==='12'){
  for(const h of townHouses)house(...h)
  // A raised railway leaves pedestrian crossings open underneath the tracks.
  for(let x=-483;x<=483;x+=138){
   box(x-8,0,-300,17,68,32,0x88665d)
   for(let k=0;k<6;k++)box(x-9-k*3,45+k*4,-301,19+k*6,4,34,k%2?0x9c7766:0xa7806c)
   box(x-28,68,-303,57,4,38,wood,oak)
  }
  box(-540,71,-300,1081,6,33,0x47535b)
  for(let i=-530;i<=530;i+=10)box(i,77,-296,6,2,24,wood)
  for(const j of [-294,-275])box(-539,79,j,1079,2,3,0x42394b)
  for(const x of [-92,76,298])for(const z of [-63,125,189])lantern(x,0,z)
  for(let i=0;i<3;i++){
   const r=[32,16,8][i],y=[5,23,37][i]
   oval(25,y,21,r,5,r,0xaf9380);oval(25,y+4,21,r-3,2,r-3,0x69c6c1);box(21,y+4,17,9,14,9,0xedc89b)
  }
  for(const x of [-162,-132])box(x,0,63,4,35,5,wood)
  box(-167,10,62,41,24,6,0x814631);box(-170,34,59,47,5,12,0x436451)
  for(let i=0;i<4;i++)box(-164+i*9,16+i%2*3,68,7,12,1,i%2?linen:0xf6a44d)
 }
 if(id==='02'){
  const a=round(stream(-8))
  for(let i=-100;i<=100;i++){
   const h=round(surface(id,a+i,-8))
   box(a+i,max(0,h-3),-28,1,4,41,0x8b3330,i%5?0xca603c:0x743230)
   for(const z of [-27,11]){
    if(i%20===0){box(a+i-2,h,z-2,5,23,5,rail);oval(a+i,h+24,z,3,3,3,0xffbf52)}
    if(i%5===0)box(a+i,h,z,1,17,1,rail)
    for(const y of [8,18])box(a+i,h+y,z-1,1,3,3,rail,0xf67740)
   }
  }
  for(const z of [-49,39])for(const x of [a-90,a+90])lantern(x,0,z)
  for(let j=-505;j<505;j+=4)for(const sign of [-1,1])if(abs(j+10)>38){
   const x=stream(j)+sign*(58+rnd()*14)
   if(rnd()<.37)oval(x,2,j,3+floor(rnd()*6),4,6,0x808174)
   for(let i=0;i<9;i++)line(x,1,j,x+rnd()*6,4+rnd()*11,j+2,0x89ad51)
  }
 }
 if(id==='08'){
  for(let z=52;z<94;z+=3){
   const y=round(surface(id,48,z))
   box(26,0,z,45,y+1,3,wood,z%2?0xbc7747:0xd18b56)
  }
  deck(26,94,10,45,175)
  for(const x of [26,70])for(let z=58;z<=268;z+=30){
   const h=round(surface(id,48,min(z,267)))+15
   box(x-2,0,z-2,5,h,5,wood,linen)
   if(z>58)for(let j=0;j<30;j++)dot(x,round(surface(id,48,z-j))+12-3*sin(j*PI/30),z-j,linen)
  }
  box(26,22,267,45,2,3,wood,oak)
  for(const [x,z,c] of [[-90,12,0xea5444],[134,32,0x289da7],[-253,73,0xed9851]]){
   shadow(x,z,34);box(x-1,0,z-1,3,40,3,wood)
   for(let i=-33;i<=33;i++)for(let j=-33;j<=33;j++){
    const d=hypot(i,j),a=Math.atan2(i,j)*6
    if(d<31+2*cos(2*a))dot(x+i,47-d*.52+cos(a),z+j,tint(sin(a)>0?linen:c,.94+cos(a)*.1))
   }
   for(let j=0;j<15;j++)box(x+10+j,0,z+17,1,2,30,j%5?c:linen)
  }
  for(let i=0;i<100;i++){
   const x=rnd()*960-480,z=coast(x)-rnd()*110
   if(abs(x-48)<31)continue
   const c=i%2?0xfff1d3:0xef8b69
   for(let j=0;j<5;j++)line(x,1,z,x+3*cos(j*1.257),1,z+3*sin(j*1.257),c)
  }
 }
 if(id==='06'){
  for(let i=0;i<76;i++){
   const z=-470+rnd()*940,x=lane(z)+(i%2?1:-1)*(32+rnd()*45)
   oval(x,1,z,13,5,11,i%3?0xdf631a:0xe9a22b,.55)
  }
  for(const z of [-203,31,197]){
   const x=round(lane(z))+52
   box(x-17,1,z-5,35,10,11,wood);oval(x+18,6,z,2,5,5,oak)
   for(const i of [-10,0,12]){box(x+i,0,z+10,2,6,2,linen);oval(x+i,6,z+10,4,3,4,rail)}
  }
 }
 if(id==='19'||id==='05'){
  // Broken cloud banks at several depths. The void is not a flat green horizon.
  for(let i=0;i<44;i++){
   const angle=i*2.4,r=250+rnd()*215,x=r*cos(angle),z=r*sin(angle),y=16+rnd()*21
   for(let j=0;j<3;j++)oval(x+32*sin(j*2.4),y+rnd()*7,z+j*7,26+floor(rnd()*18),9+floor(rnd()*12),20,0xe3f0ff)
  }
  if(id==='05'){
   for(const p of [[-303,-312,172,121],[127,-337,206,157],[350,-188,117,125],[-443,348,151,120],[375,414,143,111]])summit(...p)
   isle(0,75,343,204,60,true);deck(-86,-70,61,172,116)
   for(const side of [-1,1]){
    for(let j=-68;j<47;j+=22)box(side*84,61,j,4,21,4,wood)
    box(side*84,82,-69,5,3,116,wood,oak)
   }
   // The lowest lintel clears Xiaolei, even with an open umbrella.
   for(const sign of [-1,1]){
    const x=sign*34,u=sign*64
    box(x-4,60,-57,9,86,9,0xb9392a)
    box(x-6,62,-59,13,13,13,0x3b3541,oak)
    box(x-6,144,-59,13,5,13,ink,oak)
    box(u-10,61,6,21,4,21,0x726d68,0xc7b79a)
    box(u-4,65,12,9,19,9,0x837e79,0xc7b79a)
    box(u-9,84,7,19,3,19,0x635e63,0xc3b5a5)
    box(u-6,87,10,13,12,13,0xffbc5b,linen)
    for(const i of [-6,6])for(const j of [-6,6])box(u+i,87,16+j,2,12,2,0x625255)
    for(let i=0;i<8;i++)box(u-11+i,99+i,5+i,23-i*2,1,23-i*2,0x454456,0x787385)
    oval(u,109,16,3,4,3,0xb7ac95);lamps.push([u,92,24,0xffab42,22])
   }
   box(-43,133,-56,87,5,7,rail,oak)
   for(let x=-57;x<=57;x++){
    const y=148+round(6*(x/57)**4)
    box(x,y,-60,1,6,15,rail,oak);box(x,y+6,-62,1,3,19,ink,0x394152)
    if(abs(x)<33){const h=130-round(5*cos(x*PI/66));dot(x,h,-49,oak);dot(x,h-1,-49,linen)
     if(x%12===0)for(let j=1;j<=7;j++)dot(x+(j%4<2?1:0),h-1-j,-49,linen)
    }
   }
   box(-6,135,-49,13,16,3,oak);box(-4,137,-46,9,12,2,ink)
   for(let j=0;j<16;j++){
    const z=54+j*10,x=round(14*sin(z*.025))
    for(const s of [-1,1])oval(x+9*s,60,z+2*s,8,1,4,j%3?0xb0a28d:0x918c83)
   }
   deck(-46,216,61,87,44)
   for(const x of [-46,40]){
    for(const z of [217,238,259]){
     box(x-2,61,z-2,5,24,5,wood,oak)
     box(x-3,85,z-3,7,3,7,ink,linen)
    }
    for(const y of [70,80])box(x-1,y,217,3,3,43,rail,oak)
   }
   for(let x=-25;x<=20;x+=22)box(x-2,61,257,5,22,5,wood,oak)
   for(const y of [70,80])box(-46,y,258,87,3,3,rail,oak)
  }else{
   for(const [i,p] of islands.entries())isle(...p,i<2?66:105+i*14)
   for(let i=81;i<150;i++){
    const y=65-6*sin((i-81)*PI/69)
    if(i<107||i>122)box(i,y,6,1,3,29,wood,i%5?oak:wood)
    for(const z of [6,34]){if(i%13===0)box(i,y,z,2,15,2,wood);dot(i,y+15,z,ink)}
   }
   for(let z=-157;z<=-97;z++){
    const y=round(surface(id,-122,z))
    box(-142,y-3,z,41,4,1,wood,z%5?oak:wood)
    for(const x of [-142,-102]){
     if(z%9===0)box(x-1,y,z,3,19,3,wood)
     dot(x,y+18,z,linen);dot(x,y+10,z,oak)
    }
   }
   for(const [x,z,y] of [[-338,154,161],[286,-235,147]]){
    for(let j=0;j<5;j++)tree(x-26+j*12,z,y,.53)
   }
   for(let j=0;j<13;j++){
    const x=-171+round(27*cos(j*.38)),z=-175+round(26*sin(j*.38))
    if(z< -162||x< -183)oval(x,133,z,4+j%3,2,5,0x7e9783)
   }
   for(let z=-164;z<=-141;z++)for(let x=-179;x<=-158;x++)dot(x,134,z,(z+x)%9?0x5eb9c3:0xc2f3f5)
   for(let i=0;i<4;i++)box(207+i*11,66,-21,6,48,6,0xd5d6aa,linen)
   box(202,114,-23,49,7,10,0x91a895,linen)
  }
 }
 for(const [x,z] of border[id]){
  if(id==='08')palm(x,z)
  else if(id==='05')place(x,z,new Array(60).concat(pine(18+floor(rnd()*10))),0)
  else tree(x,z,surface(id,x,z),id==='06'?.95:id==='12'?.75:1)
 }
 // Frame the far banks and the outer trails with small, instanced groves.
 if(['02','06','12','08'].includes(id)){
  for(let j=0;j<3;j++)for(let k=-810;k<=810;k+=55+round(rnd()*61))for(const s of [-1,1]){
   const t=s*(559+100*j+round(66*rnd())),scale=.74+round(rnd()*2)*.24
   if((id!=='08'||k< -164)&&(id!=='12'||abs(k-148)>60&&abs(k-28)>60))tree(t,k,1,scale)
   if(id==='08'?s<0:id==='02'?abs(k-stream(t))>82:id==='06'?abs(k-lane(t))>66:id!=='12'||abs(k)>54&&abs(k-224)>54)tree(k,t,1,scale)
  }
 }
 for(const {a,b,p} of chunks.values())place(a,b,model(put=>{for(let j=0;j<p.length;j+=4)put(p[j],p[j+1],p[j+2],p[j+3])}),0)
}
