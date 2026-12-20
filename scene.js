import {outing} from './places.js'
import {create as createBotany,supports as hasBotany} from './botany.js'
import {isDistrict,surface,habitat} from './geography.js'
import {buildWorld} from './worlds.js'
import {worldDetails,wetFeet} from './world-life.js'
import {portrait} from './xiaolei-looks.js'
import {isDay,furnishing,rooms} from './maps.js'
import {outdoors,stalkMotion,rainfall,weatherEffects} from './weather.js'
import * as meadow from './meadow.js'
import * as sunfield from './sunfield.js'
import * as town from './town.js'
import {npc as originNpc} from './movement.js'
import {behavior,embrace,stillFace,accessories,pose as restPose} from './behavior.js'
import {expand,forest as groveTrees} from './expansion.js'
import {headLayers} from './xiaolei-b.js'
import {ground} from './ground.js'
import {lodge} from './lodge.js'
const {sin,cos,round,floor,min,max,PI,hypot}=Math
export const home={yaw:0,pitch:.705,zoom:1}
const rgba=c=>0xff000000|((c&255)<<16)|(c&65280)|(c>>16)
const rgb=(r,g,b)=>0xff000000|min(255,r)|(min(255,g)<<8)|(min(255,b)<<16)
const palette=[0xff3659,0xffbf32,0x32ece2,0xff7344,0xff59ad]
const forest=[0x101c40,0x14305a,0x1f4973,0x326889,0x467e9b]
const fir=[0x09233c,0x06414a,0x096052,0x149068,0x55b987]
const frost=[0x406199,0x6288bd,0x8bb8e5,0xb3dafa,0xeeffff]
 export function model(build){
  const layers=[]
  function dot(x,y,z,color){
   const layer=layers[max(0,round(y))]??=new Map()
   layer.set((round(x)+256)*512+round(z)+256,rgba(color))
  }
  build(dot)
  return layers.map(row=>{
   const data=new Int32Array(row.size*3);let i=0
   for(const [key,color] of row){data[i++]=(key>>9)-256;data[i++]=(key&511)-256;data[i++]=color}
   return data
  })
 }

// Load the indoor generator only for this room, including the raster worker.
let house,continuousArt,space
export async function loadContinuous(){
 ;[house,continuousArt,space]=await Promise.all([import('./house.js'),import('./world-art.js'),import('./world-space.js')])
}
export async function loadHouse(){house??=await import('./house.js')}

// Bake sparse horizontal sprite slices. Reuse the same small set of spruces around the clearing.
export function bake(map='grove',relief=false,continuous=false,season){
 if(map==='world')return continuousArt.compose({bake,model,season})
 let seed=49
 const rnd=()=> (seed=seed*16807%2147483647)/2147483647
 const objects=[],lamps=[],terrain=map==='grove'?ground().slice():new Uint32Array(1024*1024)
 function place(x,z,sprite,r,bathLayer=0){
  if(sprite.length)objects.push({x,z,sprite,r,...(bathLayer?{bathLayer}:{})})
  if(!r)return
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
   const f=(1-(i*i+j*j)/(r*r))*.54
   if(f<=0||x+i< -512||x+i>511)continue
   const k=(z+j+512)*1024+x+i+512,v=terrain[k]
   terrain[k]=rgb((v&255)*(1-f),((v>>8)&255)*(1-f),((v>>16)&255)*(1-f*.62))
  }
 }
 function pine(size,hero=false){return model(dot=>{
  const green=map==='05'||season&&season!=='winter'&&!hero?[0x153e46,0x1b5551,0x236358,0x448764,0x83af72]:hero?fir:forest
  const h=size*3,levels=hero?13:9
  for(let y=0;y<h;y++){
   const radius=max(1,round((hero?6:3)*(1-y/h)))
   for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++)if(x*x+z*z<=radius*radius+1)dot(x,y,z,x<z?0x825048:0x39213a)
  }
  for(let layer=0;layer<levels;layer++){
   const t=layer/levels,r=size*(1-t*.94),count=round(9+13*(1-t)),phase=rnd()*6
   const base=h*((map==='05'?.22:.17)+t*.82)
   for(let i=0;i<count;i++){
    const angle=i*PI*2/count+phase,a=sin(angle),b=cos(angle),len=r*(.8+rnd()*.27)
    const snow=rnd()<(map==='05'||season&&season!=='winter'?0:hero?.43:.8),height=base+rnd()*size*.15
    const side=(rnd()-.5)*.4
    for(let j=0;j<=len;j+=.9){
     const p=j/len,spread=(1-p)*min(11,r*.33)+1.5
     const y=height-r*.29*p+4*p**6,tip=side*p*j
     const white=snow&&p>.28&&sin(j*.47+phase)>-.64
     for(let k=0;k<spread*3;k++){
      const off=(rnd()-.5)*spread*2,f=1-Math.abs(off)/spread
      const X=a*(j+Math.abs(off)*.45)+b*(tip+off),Z=b*(j+Math.abs(off)*.45)-a*(tip+off)
      const Y=y+f*3+rnd()*2-2
      const tone=min(4,max(0,floor(p*2+f+1.7*rnd()-a*.65-.4)))
      for(let m=0;m<4;m++)dot(X+a*m*.62,Y-m,Z+b*m*.62,green[max(0,tone-(m>>1))])
      if(white&&rnd()>.14)dot(X,Y+1,Z,frost[min(4,tone+1)])
      if(hero&&map==='25'&&k===0&&p>.55){
       // Separate drooping branch tips catch the last light below the snow.
       for(let n=1;n<=4;n++)dot(X+a*n,Y-n,Z+b*n,green[max(0,tone-1)])
       if(white)dot(X+a,Y,Z+b,0xd8e8fa)
      }
     }
    }
   }
  }
 })}
 const options={terrain,model,place,rnd,lamps,lodge,pine,relief,season}
 if(map==='home'){
  house.build({...options,continuous})
  return {objects,lamps,terrain,bounded:true}
 }
 if(isDistrict(map)){
  buildWorld(map,options)
  return {objects,lamps,terrain,coastal:map==='08'}
 }
 if(isDay(map)){
  const region=map==='01'?meadow:sunfield
  region.build(options)
  // Match wrapped terrain at all four edges without duplicating model data.
  const originals=objects.slice()
  for(const item of originals)for(const dx of [-1024,0,1024])for(const dz of [-1024,0,1024]){
   if(!dx&&!dz)continue
   const x=item.x+dx,z=item.z+dz
   if(Math.abs(x)<1120&&Math.abs(z)<1120)objects.push({...item,x,z})
  }
  if(relief&&map==='01')for(const obj of originals){
   const rise=round(meadow.elevation(obj.x,obj.z))
   if(rise>0)obj.sprite=new Array(rise).concat(obj.sprite)
  }
  return {objects,lamps,terrain}
 }
 if(map==='25')town.build(options)
 const spruces=[19,25,31,35,15].map(s=>pine(s))
 if(map==='grove'){
 for(const [x,z,i] of groveTrees)place(x,z,spruces[i],28)
 const cabin=model(dot=>lodge((x,y,z,c)=>{
  for(let i=0;i<2;i++)for(let j=0;j<2;j++)for(let k=0;k<2;k++)dot(2*x+i,2*y+j,2*z+k,c)
 },(x,y,z,c,r)=>lamps.push([2*x-138,2*y,2*z-93,c,1.6*r])))
 place(-138,-93,cabin,66)
 }
 place(0,0,pine(54,true),49)
 const ornaments=map==='25'?[0xc33639,0xeec166,0xc05037,0xffdc89,0x902c33]:palette
 const decorationLights=lamps.length
 const decorations=model(dot=>{
  function sphere(x,y,z,r,c){
   for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)for(let k=-r;k<=r;k++){
    if(i*i+j*j+k*k>r*r)continue
    const f=.57+.4*(j-i+k)/r
    dot(x+i,y+j,z+k,i===-1&&j===1?0xffffc8:(min(255,(c>>16)*f)<<16)|(min(255,((c>>8)&255)*f)<<8)|min(255,(c&255)*f))
   }
  }
  for(let level=0;level<6;level++){
   const radius=55-8*level,steps=round(2*PI*radius*1.35)
   for(let i=0;i<steps;i++){
    const a=i/steps*2*PI,x=sin(a)*radius,z=cos(a)*radius,y=24+level*22+4*cos(a*5+level)
    dot(x,y,z,map==='25'?(i%4?0xb47831:0xffde80):(i%3?0xf7a73b:0xffed8d))
    if(i%11===0){dot(x,y+1,z,0xffffd9);lamps.push([x,y,z,0xffb32c,7])}
    if(i%35===5){const c=ornaments[Math.floor(rnd()*5)];sphere(x,y-4,z,3,c);dot(x,y-1,z,0xffe88c);lamps.push([x,y-3,z,c,5])}
   }
  }
  if(map==='25')for(let j=0;j<11;j++){
   const level=j%4,r=51-level*8,a=j*2.399,x=round(sin(a)*r),z=round(cos(a)*r),y=32+level*22+3*cos(5*a)
   for(const side of [-1,1]){
    sphere(x+side*3*cos(a),y,z-side*3*sin(a),3,0xb52730)
    for(let k=0;k<7;k++)dot(x+side*(1+k*.45)*cos(a),y-k,z-side*(1+k*.45)*sin(a),0xce3541)
   }
   sphere(x,y,z,2,0xffca53)
  }
  for(let i=0;i<(map==='25'?7:14);i++){
   const a=i*PI/7*(map==='25'?2:1),x=round(sin(a)*42),z=round(cos(a)*42),r=4+floor(rnd()*4),c=ornaments[i%5]
   if(map==='25')for(const side of [-1,1])sphere(x+side*2,2*r,z,2,0xf3bc5c)
   for(let u=-r;u<=r;u++)for(let v=-r;v<=r;v++)for(let y=0;y<2*r;y++){
    dot(x+u,y,z+v,Math.abs(u)<2||Math.abs(v)<2?0xffe488:y===2*r-1?0xff9f83:c)
   }
  }
 })
 if(!season||season==='winter')objects.push({x:0,z:0,sprite:decorations,r:63})
 else lamps.length=decorationLights
 if(map==='grove')for(const x of [-87,87])for(const z of [-70,30]){
  const post=model(dot=>{
   for(let j=0;j<40;j++){
    const r=j<4||j===28||j===37?5:j>=38?40-j:j>=29?3:1
    for(let u=-r;u<=r;u++)for(let v=-r;v<=r;v++)dot(u,j,v,j>=38?0xbfeaff:j>28&&j<37&&Math.abs(u*v)<9?0xffdf78:u<0?0x755065:0x232443)
   }
  });place(x,z,post,5);lamps.push([x,33,z+4,0xffb338,19])
 }
 if(map==='grove')expand({terrain,place,model,spruces,lamps,rnd,lodge})
 // Break up the far snow plane with receding pine stands. Leave the
 // four street axes clear; don't stamp shadows back into the base tile.
 if(map==='grove'||map==='25')for(let ring=0;ring<3;ring++)for(let u=-760;u<=780;u+=30+round(rnd()*36)){
  const d=558+ring*96+round(rnd()*59)
  if(Math.abs(u)<90-ring*20||sin(u*.019+ring)>.84)continue
  for(const sign of [-1,1]){
   place(sign*d,u,spruces[floor(rnd()*5)],0)
   place(u,sign*(d+round(rnd()*26)),spruces[floor(rnd()*5)],0)
  }
 }
 place(-65,49,[],15)
 return {objects,lamps,terrain}
}
// Project B at 2x internally, then resolve once onto the world pixel grid.
// Hand-tuned at the three actual pixel scales. Rows face the viewer's left;
// mirror the contour for the other eye, except where the gaze is directional.
const facePaint={k:0x331c27,b:0x79402b,g:0xcf823f,w:0xfff7e7,h:0xffffff,m:0x753938,
 r:0xe67d70,p:0xffa492}
function strokes(...tiers){return tiers.map(text=>text.split('/'))}
const eyes={
 lid:strokes('kkk/.b.','kkkk/.bb.','kkkkk/.bbb.'),
 half:strokes('kkk/bgb','kkkk/wbkb/.gg.','kkkkk/wkhbw/.bgb.'),
 relaxed:strokes('kkk/hkb/bgb','.kkk./kkhbw/.bgb.','.kkkk./kkhbkw/wbkbww/.bggb.'),
 bright:strokes('kkk/khk/ggg','.kkk./kwhbk/wbgbw/.ggg.','.kkkk./kwhbbk/wbhkbw/wbggbw/.gggg.'),
 round:strokes('kkk/khk/bgb','.kkk./kkhbk/wbkbw/.ggg.','.kkkk./kkbbkk/wkhkbw/wbkkbw/.bggb.'),
 rest:strokes('kkk','kkkk','kkkkk'),
 shy:strokes('kkk/kbw','kkkk./hkbw./bgww.','.kkkk./kkbkkw/khkbww/bggbww'),
 wide:strokes('.k./khk/bbg','.kkk./kwhbk/wbkbw/wgggw/.bbb.','.kkkk./kwwwwk/wbhkbw/wbkkbw/wbggbw/.bbbb.'),
 flat:strokes('kkk/wkw','kkkk/wkbw','kkkkkk/wwkkww/.wbbw.'),
 sleepy:strokes('kkk/.b.','kkkk/wbgw','kkkkk/wbbbw/.ggg.'),
 soft:strokes('k.k/.k.','k..k/.kk.','k....k/.kkkk.'),
}
const mouths={
 small:strokes('m','m','mm'), hint:strokes('mmm','mmm','m..m/.mm.'),
 part:strokes('m/r','mm/rr','mmm/.r.'),
 still:strokes('mm','mm','mmm'), smile:strokes('m.m/.m.','m..m/.mm.','m...m/.mmm.'),
 dot:strokes('m','m/m','mm/mm'),
 line:strokes('mmm','mmmm','mmmmm'), yawn:strokes('mm/rr','mmm/mrm/.m.','.mmm./.mrm./..m..'),
 hum:strokes('mm','mm/.m','.mm./..m.')
}
const mirrorRows=rows=>rows.map(row=>[...row].reverse().join(''))
const rightEyes=Object.fromEntries(Object.entries(eyes).map(([id,tiers])=>[id,id==='shy'||id==='round'?tiers:tiers.map(mirrorRows)]))

// School uniform for Xiaolei: brown knit vest over a cream shirt with a dark
// tie, and a knee-length pleated skirt. Geometry is authored in the same
// local torso coordinates as the original character, so the live voxel()
// joint (twist, stand/load shift, lean, breath, crouch, dip and jump) carries
// the vest and skirt together without any extra bookkeeping here.
function schoolUniform(){
 // Elliptical knit vest; the shirt points and tie sit proud of the chest.
 const shirt=[]
 for(let y=35;y<=62;y++){
  const h=(y-35)/27,rx=13.6+1.4*sin(h*PI)-5*max(0,h-.74)*3.85,rz=9.5+1.7*sin(h*PI)-2*h
  for(let j=0;j<112;j++){
   const a=j*PI/56,x=rx*sin(a),z=rz*cos(a),u=Math.abs(x)
   const light=.58*cos(a)-.67*sin(a)+.12*cos(x*1.35)
   let tint=light>.66?0x88604b:light>.12?0x765142:light>-.5?0x624039:0x482c30
   if(y<=38)tint=y===38?0x926450:0x503135
   let relief=0
   if(z>0){
    const rim=y-41-u*1.37
    if(Math.abs(rim)<2.4){tint=rim<0?0x9f7258:0x482c30;relief=.8}
    if(rim>1.9){tint=x<1?0xfff5dc:0xe1c6bb;relief=.5}
    if(y>=42&&y<=56&&u<(y>52?3.5:2.3+(52-y)*.14)){
     tint=y===52?0x211a27:x<0?0x463448:0x2e2232;relief=2.1
    }
    if(y>=48&&y>=59-1.65*u&&y>=48+1.6*(u-6.5)&&u<10){
     tint=y<max(59-1.65*u,48+1.6*(u-6.5))+1.5?0xc8a9a2:0xfff6e3;relief=2.5
    }
   }else if(y>59&&u<5.5){tint=0xe0c6b9;relief=-.8}
   shirt.push(x,y,z+relief,rgba(tint))
  }
 }
 // Soft box pleats open below the waist. The waist follows whatever torso
 // transform voxel() applies (seat -> shoulder blend), while the flared hem
 // trails with drape and wind and spreads over a crouch. Eight rounded
 // pleats keep folds readable at gameplay scale.
 // The live voxel() only applies the torso-height offset by y/31 below the
 // waist; solve for the local row that lands on the intended world height.
 function hemRow(base,torsoY){
  if(base>=31)return base
  const k=1+torsoY/31
  return k>.2?(base+torsoY)/k:base
 }
 return function draw(voxel,state){
  state=state||{}
  const torsoY=state.torsoY??0,crouch=state.crouch??0
  const drape=state.drape??0,wind=state.wind??0
  for(let i=0;i<shirt.length;i+=4)voxel(shirt[i],shirt[i+1],shirt[i+2],shirt[i+3])
  for(let i=0;i<160;i++){
   const angle=i*PI/80,dx=sin(angle),dz=cos(angle)
   const pleat=-cos(angle*8),ripple=cos(angle*4+.6)
   const hem=pleat*.48+cos(angle*3+.65)*.38
   for(let j=0;j<=26;j++){
    const f=j/26,flare=f*f
    const radius=14+5.5*flare+pleat*(.18+1.15*f)+ripple*f*.3+2*crouch*f
    const x=dx*radius+drape*flare*1.02+wind*flare*(.72+.22*dz)
    const z=dz*(radius*.8)+crouch*4.6*f+wind*flare*.16*dx
    const base=37-13*f+flare*(hem+dx*drape*.4+2*crouch)+wind*flare*.24*max(0,dz)
    const tint=pleat*.56-.46*dx+.34*dz-.16*f
    const col=j>=25?(pleat>.15?0x302435:0x241c2c):
     tint>.62?0x5b4a59:tint>.3?0x4b3b4b:tint>.02?0x403342:tint>-.34?0x362934:tint>-.68?0x2e2332:0x281d2c
    // Restore the skirt plane foreshortening suppressed on the chibi face.
    const forward=x*state.s+z*state.c
    const curve=(sin(state.pitch)-state.p)*.82*(1-.65*crouch)*(forward-9)*f*f*(3-2*f)
    voxel(x,hemRow(base-curve,torsoY),z,rgba(col))
   }
  }
 }
}

// Umbrella and grip share the torso transform and depth test. The crown
// and hand are on the same straight axis, just outside the hair.
const gripX=-24,gripZ=28
let panels
function parasol(put,open){
 if(!panels){
  const cloth=[]
  for(let x=-67;x<=67;x++)for(let z=-67;z<=67;z++){
   const angle=Math.atan2(z,x)+PI/8,r=hypot(x,z),rib=cos(8*angle)
   const radius=64+2*rib,t=r/radius
   if(t>1)continue
   const y=156-29*t*t-6*t**4
   const sun=cos(floor(angle*4/PI)*PI/4)
   const col=t>.98?0x864427:t>.913?0xffedba:rib>.986?0xffcc64:
    t<.24?0xffdc84:sun<-.32?0xffc455:sun<.32?0xf9a331:sun<.9?0xea812a:0xd36723
   cloth.push(x,y,z,rgba(col))
  }
  panels=new Int32Array(cloth)
 }
 for(let i=0;i<panels.length;i+=4){
  put(gripX+panels[i]*open,156+(panels[i+1]-156)*(1.8-.8*open),gripZ+panels[i+2]*open,panels[i+3])
 }
 for(let y=35;y<=162;y++){
  for(let j=-1;j<=1;j++)put(gripX+j,y,gripZ,rgba(y>156||y<45?0x733929:j<0?0xffde99:0x66342b))
 }
}
function umbrellaRoof(pose,npc){
 const a=pose.turn+(pose.twist??0),x=gripX+(pose.shift??0)+pose.lean
 return {x:npc.x+.455*(x*cos(a)+gripZ*sin(a)),z:npc.z+.455*(gripZ*cos(a)-x*sin(a)),
  y:.455*(136+pose.jump-18*pose.crouch),r:29*pose.canopy}
}
export function shelter(pose,rain){
 if(!rain||pose.kind==='cuddle')return pose
 const open=min(1,rain*3),grip=[-23,39,13,gripX,46,gripZ]
 const arm=pose.arms[0].map((v,i)=>v+(grip[i]-v)*open)
 return {...pose,kind:'shelter',canopy:open,arms:[arm,pose.arms[1]],key:pose.key+':rain:'+open}
}

export function characterTile(style='classic'){
 const redesign=style==='bold'||style==='soft'?portrait(style):null
 const soft=style==='soft'
 const uniform=style==='uniform'?schoolUniform():null

 const size=208
 const zbuf=new Float32Array(size*size)
 const pixels=new Uint32Array(zbuf.length),output=new Uint32Array(zbuf.length/4)
 // Cable sweater and cape stay on the torso. Hat follows the head joint.
 const shirt=[],hat=[]
 const wool=l=>l>.56?0xf34d43:l>.08?0xd62c36:l>-.54?0xad2034:0x791d32
 const fleece=l=>l>.48?0xfff9df:l>-.16?0xffe6c8:l>-.6?0xe0bdb3:0xbc9297
 const pine=l=>l>.5?0x38865f:l>-.1?0x1c624d:0x154437
 function tuft(list,x,y,z,r){
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
   const d=Math.sqrt(r*r-i*i-j*j)
   if(!Number.isFinite(d))continue
   for(const side of [-1,1]){
    const v=side*d
    list.push(x+i,y+j,z+v,rgba(fleece((.5*v+.7*j-.48*i)/r)))
    list.push(x+v,y+j,z+i,rgba(fleece((.5*i+.7*j-.48*v)/r)))
   }
  }
 }
 // Cable-knit pullover with a narrow ribbed welt below the waist.
 for(let y=29;y<=62;y++)for(let j=0;j<112;j++){
  const a=j*PI/56,dx=sin(a),dz=cos(a),h=(y-29)/33
  const rib=y<34,wide=rib?14.4:15.4+1.15*sin(h*PI)-5*h**5
  const x=wide*dx,cable=cos(.85*x+1.16*sin(.68*y)*Math.sign(x))
  const z=(11.6+sin(h*PI)+.58*cable)*dz
  const l=.66*dz-.47*dx+(rib?.17*cos(1.8*x)-.36:.31*cable)
  const knit=l>.69?0xfffdf3:l>.35?0xf9f1e5:l>-.12?0xeadfe0:l>-.57?0xd1c1c6:0xb5a3ae
  shirt.push(x,y,z,rgba(knit))
 }
 // Cut the cloak as a continuous ankle-length mantle. Fold lines follow
 // the grain from the neck; the two leading edges frame the sweater.
 const cape=[]
 for(let j=0;j<=72;j++){
  const t=j/72,shoulder=1-(1-t)**9,hem=t*t
  const gap=.06+.49*(1-(1-t)**2.25)+.064*sin(t*PI)
  for(let i=0;i<=192;i++){
   const u=i/192,a=gap+(2*PI-2*gap)*u,dx=sin(a),dz=cos(a)
   const fold=cos(12*PI*u+.26*sin(t*4)),returnFold=(.5-.5*fold)**3
   const width=13+13*shoulder+4.4*t+3.3*hem
   const radius=width+(1.47*fold-1.86*returnFold)*(.22+t)
   const x=dx*radius,z=dz*(15+5*shoulder+7*t+1.8*t*fold)-6*hem
   const y=56-51*t+hem*(3.25*dz+1.85*returnFold+.62*sin(a*3))
   const trim=i<4||i>188||j>=67
   const light=.16*dz-.26*dx+.49*fold-.31*returnFold+.08*cos(17*a)-.12*t
   const tint=trim?fleece(.1+.34*dz-.39*dx+.21*fold+.14*sin(i)):wool(light)
   cape.push(x,y,z,rgba(tint),t,dx,dz)
  }
 }
 // Twin leaves and berries at the clasp.
 for(const side of [-1,1]){
  for(let j=0;j<=11;j++){
   const r=round(3*sin(j*PI/11)+.75*sin(2.3*j))
   for(let i=-r;i<=r;i++)shirt.push(side*(1+j*.64+i),52-j+.5*i,21+j*.21,rgba(pine(i===0?.8:-.2*i)))
  }
  for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)if(x*x+y*y<=5)
   shirt.push(side*2.1+x,51+y,24,rgba(y===1&&x===-1?0xffaf72:y>=0?0xf2362d:0x932030))
 }
 // The hood opening is wider at cheek level and tucked under the chin.
 // The same contour continues over the crown and down to the nape.
 for(let i=0;i<288;i++){
  const a=i*PI/144,dx=sin(a),dy=cos(a),upper=max(0,dy),lower=max(0,-dy)
  const x=dx*(36-4*upper+5*lower),y=81+dy*(dy>0?35:26)-4*dx*dx
  const z=22+2*upper-7*lower
  for(let j=0;j<=88;j++){
   const t=j*PI/176,s=sin(t),c=cos(t),puff=1+.105*sin(2*t)
   const r=c*puff,light=.49*dy-.65*dx+.1*cos(8*a)+.19*c
   hat.push((x+dx*4.8)*r-3*s,83+(y-83+dy*5.5)*r+1.5*s,z*(1-s)-37*s,rgba(wool(light*r-.06+.18*s)))
  }
  for(let k=0;k<32;k++){
   const b=k*PI/16,fluff=3.65+.38*cos(a*27)+.21*sin(a*41)
   const d=fluff*cos(b)
   hat.push(x+d*dx,y+d*dy,z+fluff*sin(b),rgba(fleece(.62*sin(b)+.3*dy-.26*dx+.14*sin(27*a))))
  }
 }
 for(let j=0;j<=42;j++){
  const t=j/42,r=13*(1-t)+2
  for(let i=0;i<72;i++){
   const a=i*PI/36
   hat.push(-13-32*t+r*cos(a),110-22*t*t+r*cos(a)*.62,-1+r*sin(a),rgba(wool(.6*sin(a)-.4*cos(a))))
  }
 }
 tuft(hat,-46,87,3,7)
 // Medial axes of the Claude mark in a 64-unit square. At 10–14 pixels
 // across, sampling its full outline merges adjacent arms into a blob.
 const rays=[[31,-7],[25,-21],[16,-26],[-1,-32],[-16,-28],[-25,-17],
  [-32,0],[-26,18],[-15,32],[6,30],[23,24],[32,5]]
 let key='',palm
 function render(yaw,pitch,zoom,action,view){
  const pose=typeof action==='string'?null:action
  const mood=pose?.mood??action
  const face=pose?.face??stillFace(mood)
  const next=[yaw,pitch,zoom,pose?.key??mood,view?.slope,view?.lateral,view?.range].join(':')
  if(key===next)return
  key=next;pixels.fill(0);zbuf.fill(-Infinity)
  const s=sin(yaw-(pose?.turn??0)),c=cos(yaw-(pose?.turn??0)),p=sin(view?pitch:pitch*.09),q=cos(view?pitch:pitch*.09),scale=.91*zoom
  const {kind,t,jump,crouch,dip,roll,lean,up,breath,look}=pose??{kind:'idle',t:0,jump:0,crouch:0,dip:0,roll:0,lean:0,up:0,breath:0,look:0}
  const cr=cos(roll),sr=sin(roll),cu=cos(up),su=sin(up),cl=cos(look),sl=sin(look)
  const swing=sin(4*t)*1.6+roll*12
  // Shift the pelvis over the support leg; let the shoulders counterbalance.
  const stand=redesign?0:(1-crouch)*(1-min(1,Math.abs(lean)/6))
  const load=(pose?.load??0)*(1-crouch),release=(pose?.release??0)*(1-crouch)
  const pelvis=.65*stand+.94*load,shoulder=.42*stand+.48*load
  const shift=pose?.shift??0,drape=pose?.drape??0
  const twist=pose?.twist??0,ctwist=cos(twist),stwist=sin(twist)
  const clamp01=v=>min(1,max(0,v))
  function voxel(x,y,z,color,fine=false,prop=false,posed=false,headPart=false){
   if(pose?.inBed&&!headPart)return
   const bend=min(1,y/31)
   if(headPart){
    if(!redesign&&y>107)x+=swing*min(1,(y-107)/10)
    const a=x*cr-(y-62)*sr,b=x*sr+(y-62)*cr
    const forward=z*cu-b*su,vertical=b*cu+z*su
    x=a*cl+forward*sl;z=forward*cl-a*sl
    y=62+vertical-6*dip
   }
   if(twist&&(!posed||prop)){
    const xx=x*ctwist+z*stwist
    z=z*ctwist-x*stwist;x=xx
   }
   if(!posed){
    const upper=clamp01((y-30)/24)
    if(!headPart)y+=(.35*stand+load)*x*(.065-.132*upper)
    x+=pelvis+(shoulder-pelvis)*upper
    if(!headPart)x+=(seatX-pelvis-lean-shift)*(1-upper)
    x+=(lean+shift)*bend
    y+=bend*(breath-18*crouch-2*dip)
   }
   if(redesign){
    const head=min(1,max(0,(y-56)/7))
    x*=soft?1+.08*head:.9-.06*head
    z*=soft?1+.08*head:.9-.06*head
    y=soft?y*.89+max(0,y-60)*.18:y*1.21-max(0,y-60)*.36
   }
   if(pose?.seat){
    // The feet stay in front of the edge while the thighs fold back.
    // Compensate for the character lens being shallower than the floor.
    const seat=pose.seat,back=min(1,seat)*26*clamp01((y-11)/14)
    z-=back
    y+=seat*13+min(1,seat)*max(0,14-y)*.48+back*(sin(pitch)-p)*c
   }
   if(pose?.inBed){
    // Pitch the head back onto its pillow, keeping face and hair in the
    // same basis as the mattress, with the rest under the quilt.
    const h=y-82
    y=h*.32+z*.947;z=z*.32-h*.947
   }
   y+=jump

   const f=x*s+z*c,D=f*q+y*p
   // Project each voxel relative to the feet, with the same camera basis
   // and perspective division as the scenery (including off-axis actors).
   const unit=view?scale*view.range/max(1,view.range-.455*D):scale
   const U=52+unit*(x*c-z*s+(view?.lateral??0)*D)/2
   const V=(view?.anchor??87)+unit*(f*p-y*q+(view?.slope??0)*D)/2
   if(color===null)return [U,V,D]
   const X=round(2*U),Y=round(2*V)
   const k=Y*size+X
   if(X<0||Y<0||X>=size-1||Y>=size-1)return
   if(D>=zbuf[k]){pixels[k]=color;zbuf[k]=D}
   if(fine)return
   if(D>=zbuf[k+1]){pixels[k+1]=color;zbuf[k+1]=D}
   if(D>=zbuf[k+size]){pixels[k+size]=color;zbuf[k+size]=D}
   if(D>=zbuf[k+size+1]){pixels[k+size+1]=color;zbuf[k+size+1]=D}
  }
  const smooth=t=>{t=min(1,max(0,t));return t*t*(3-2*t)}
  const torsoY=breath-18*crouch-2*dip,hipX=lean+shift
  // The shoulders can lean farther than the hips. Keep the trouser seat
  // over the boots and let the relaxed knee bend mainly in depth.
  const seatX=.23*(pelvis+hipX)+.24*load
  const wind=pose?.wind??0
  if(uniform)uniform(voxel,{torsoY,crouch,drape,wind,s,c,p,pitch})
  else{
  for(let i=0;i<shirt.length;i+=4)voxel(shirt[i],shirt[i+1],shirt[i+2],shirt[i+3])
  for(let i=0;i<cape.length;i+=7){
   const x=cape[i],z=cape[i+2],t=cape[i+4],dx=cape[i+5],dz=cape[i+6],f=t*t
   const trail=shoulder*(1-t)+f*(1.02*drape-.58*hipX+wind*(1+.54*dz))
   const flare=f*(3.6*crouch+.8*Math.abs(wind)+.18*jump)
   const lift=f*(4.5*crouch+.18*jump+.6*Math.abs(wind)+dx*(drape*.55+wind))
   const height=max(1.2,cape[i+1]+torsoY*(1-f*.75)+lift-(.65*stand+load)*1.5*dx*(1-t)+f*max(0,-release*dx)*1.8)
   const twistAtHem=twist*(1-f)
   voxel(x+hipX+trail+dx*flare+z*twistAtHem,height,z+dz*flare-4*f*crouch-x*twistAtHem,cape[i+3],false,false,true)
  }
  // Seat of the trousers overlaps the two upper legs beneath the knit hem.
  for(let y=25;y<=34;y++)for(let i=0;i<80;i++){
   const a=i*PI/40
   voxel(seatX+13.0*sin(a),y+torsoY+(.25*stand+1.12*load)*sin(a),12.4*cos(a),rgba(y>32.5?0x3f2a2e:0x483038),false,false,true)
  }
  }
  for(const side of [-1,1]){
   // T-step: the right boot steps forward, the left rests behind and out.
   const free=max(0,-side*load),rock=max(0,-side*release)
   // Keep the ball of the boot fixed as the heel swivels out and up.
   const restAngle=side<0?-.12:.055,turn=restAngle-side*.05*rock
   const ct=cos(turn),st=sin(turn),pivot=8.5
   const slope=rock*(side<0?.28:.33),cp=cos(slope),sp=sin(slope)
   const kick=side>0?(pose?.kick??0):0
   const gait=pose?.gait??0,lift=max(0,side*(pose?.swingFoot??0))
   const footX=side*6.2+4*kick,footZ=(side<0?-1.55:3.55+10*kick)+side*gait*10
   const toeX=footX+pivot*sin(restAngle),toeZ=footZ+pivot*cos(restAngle)
   const ankle=toeX+st*(4*sp-pivot*cp),depth=toeZ+ct*(4*sp-pivot*cp)
   const heel=4*(cp-1)+pivot*sp
   const hipY=31+breath-16*crouch-2*dip+side*(.26*stand+1.35*load)
   const hip=seatX+side*5.85
   // Both ankles stay in world space. A bent knee and a slight inward angle on the
   // relaxed side give the two legs different silhouettes in a still frame.
   const ground=(1-(view?.blend??(view?1:0)))*.28*(footZ*c+footX*s)-10*kick-6*lift
   for(let j=0;j<=36;j++){
    const u=j/36,knee=sin(PI*u)
    const x=ankle+(hip-ankle)*u-side*(.09+.39*free)*knee
    const y=4+(hipY-4)*u+(heel-ground)*(1-u)
    const z=depth*(1-u)+(1.2+4.45*free+10*crouch+1.3*dip+.1*jump)*knee
    // Loose wool trousers: wide through the leg, rounding at the ankle, no cuff band.
    const pt=clamp01((u-.24)/.76)
    const radius=4.35+2.6*(.22+.78*sin(PI*min(1,pt*1.15)))+.52*rock*sin(PI*u)
    if(!uniform&&u>=.24)for(const core of [.96,.86,.7])for(let k=0;k<48;k++){
     const dx=sin(k*PI/24),dz=cos(k*PI/24)
     voxel(x+dx*radius*core,y,z+dz*(radius*core+.3),rgba(0x3e282c),false,false,true)
    }
    for(let k=0;k<72;k++){
     const dx=sin(k*PI/36),dz=cos(k*PI/36)
     const fold=.13*cos(k*PI/18*2+pt*3.2+free*.84)+.07*cos(k*PI/18*1.25-pt*5)
     const light=.78*dz-.7*dx+fold-.94*smooth((-side*dx-.18)/.6)
     const color=uniform?(u>.51?(light>.1?0xffc29e:0xcf8570):light>.45?0xfff4dd:light>-.38?0xe8d7cf:0xb7a0aa):u<.26?0x5a3630:light>.62?0x8d6753:light>.16?0x6d493c:light>-.32?0x543531:0x3e282c
     voxel(x+dx*radius,y,z+dz*(radius+.3),rgba(color),false,false,true)
    }
   }
   // Each cross-section has its own width and upper height. The instep
   // rises into the sock, the round toe sits lower, and the heel is upright.
   for(let j=0;j<=36;j++){
    const z=j*.5-6.5,t=j/36
    const width=(4.78+.78*smooth((t-.32)/.36))*Math.sqrt(max(0,1-(2*t-1)**4))
    const top=8.5+1.85*smooth(t/.44)-3.25*smooth((t-.52)/.30)-2.8*smooth((t-.87)/.13)
    for(let i=-12;i<=12;i++){
     const x=i*.5;if(Math.abs(x)>width)continue
     const edge=x/max(.1,width),h=top-(top-3.5)*(1-Math.sqrt(max(0,1-edge*edge)))
     const opening=(x/3.65)**2+((z+.35)/4.2)**2<1
     const strap=z>=3.5&&z<=5.5
     const limit=opening?5:h
     for(let v=0;v<=limit;v++){
      const light=-edge*.62+.35*t+.54*v/h-.33*edge*edge
      let color=v<2?0x2a1c2a:v<3?0x492835:light>.78?0x90533e:light>.21?0x6f3c34:0x4a2932
      if(v>h-1.5&&t<.55)color=0x412534
      if(v>h-2&&strap)color=side*x>3?0xe3a763:0x582d2e
      if(z>=7.5&&z<=10.5&&x>=-3.5&&x<=.5&&v>h-1.75)color=0xd28b5e
      const along=(z-pivot)*cp+v*sp
      const localX=x*ct+along*st,localZ=along*ct-x*st
      const sole=.65*smooth((t-.79)/.21)+.45*edge*edge
      const rise=v*cp+(pivot-z)*sp
      const pitchDrop=(sin(pitch)-p)*.34*((localX+toeX-footX)*s+(localZ+toeZ-footZ)*c-4)*smooth(v/5)
      voxel(toeX+localX,rise+sole-pitchDrop-ground,toeZ+localZ,rgba(color),false,false,true)
     }
    }
   }
  }
  // Measure the catch centre through exactly the transform used by the held shell.
  const cradleZ=30
  palm=kind==='cuddle'?voxel(0,pose.cradle,cradleZ,null,false,true):null
  // While held, the actual player shell shares depth with both mittens.
  if(pose?.held){
   const squash=pose.pat*.24
   for(let i=0;i<playerCells.length;i+=5){
    const x=playerCells[i]*(1+squash*.68),y=playerCells[i+1]*(1-squash)
    voxel(x,pose.cradle+y,cradleZ+playerCells[i+2],playerCells[i+3],false,true)
   }
  }
  if(pose?.canopy)parasol((x,y,z,color)=>voxel(x,y,z,color,false,true),pose.canopy)
  accessories(pose??restPose('idle',0),(x,y,z,col)=>voxel(x,y,z,rgba(col),false,true),!!uniform)
  if(redesign){
   const state=pose??{kind:'static',t:0,roll:0,look:0,arms:[[-22,42,2,-24,30,7]]}
   redesign((x,y,z,c,fine,prop,carry)=>{
    if(carry!=null){
     const lift=carry*torsoY-(1-carry)*jump/1.21
     voxel(x+carry*hipX,y+lift,z,rgba(c),false,true,true)
    }else voxel(x,y,z,rgba(c),fine,prop,false,!prop)
   },state,mood)
  }else{
   if(!uniform)for(let i=0;i<hat.length;i+=4)voxel(hat[i],hat[i+1],hat[i+2],hat[i+3],false,false,false,true)
   const shell=headLayers[0]
   for(let i=0;i<shell.length;i+=6){
    const x=(shell[i]-128)*.63,y=83+(shell[i+1]-128)*.63,z=(shell[i+2]-128)*.63
    // Tuck loose strands inside the hood.
    if(!uniform&&(y>111||Math.abs(x)>31||z<4||y<56&&z<17))continue
    const color=0xff000000|shell[i+3]|shell[i+4]<<8|shell[i+5]<<16
    voxel(x,y,z,color,x>10&&y<68&&z>16,false,false,true)
   }
   // Pixel-sized landmarks on the curved face. Project their tangents using
   // the same joint as the head; test against hair, hands and props in 3D.
   const projectFace=(x,y,z)=>voxel(x,y,z,null,true,false,false,true)
   // Enamel pin on the braid. Follow the sloped support in head space;
   // preserve a one-pixel stroke only where it wins the depth test.
   const pinPoint=(x,y,back)=>projectFace(22+x,57.5+y,26.8-.21*x-back)
   for(const back of [1.1,0]){
    const [cx,cy,cz]=pinPoint(0,0,back)
    for(const [u,v] of rays){
     const [ex,ey,ez]=pinPoint(u*.375,v*.375,back)
     const dx=round(ex-cx),dy=round(ey-cy),steps=max(1,Math.abs(dx),Math.abs(dy))
     for(let j=0;j<=steps;j++){
      const f=j/steps,x=round(cx)+round(dx*f),y=round(cy)+round(dy*f)
      const k=2*(y*size+x),depth=cz+(ez-cz)*f
      if(x<0||x>=size/2||y<0||y>=size/2||depth<zbuf[k])continue
      zbuf[k]=zbuf[k+1]=zbuf[k+size]=zbuf[k+size+1]=depth
      pixels[k]=pixels[k+1]=pixels[k+size]=pixels[k+size+1]=back?rgba(0x9d472e):pin
     }
    }
   }
   const tier=zoom<.94?0:zoom<1.16?1:2
   function feature(x,y,z,rows,slope,drop){
    const n=rows[0].length,h=rows.length,step=2/scale
    const [cx,cy,depth]=projectFace(x,y,z)
    const [xx,xy,xd]=projectFace(x+step,y,z+slope*step)
    const [yx,yy,yd]=projectFace(x,y-step,z-drop*step)
    const ax=xx-cx,ay=xy-cy,bx=yx-cx,by=yy-cy,det=ax*by-ay*bx
    if(det<.21)return
    const ox=round(cx-(n-1)*.5)+(n-1)*.5,oy=round(cy-(h-1)*.5)+(h-1)*.5
    for(let j=floor(oy-h);j<=oy+h;j++)for(let i=floor(ox-n);i<=ox+n;i++){
     const u=((i-ox)*by-(j-oy)*bx)/det,v=((j-oy)*ax-(i-ox)*ay)/det
     const col=facePaint[rows[floor(v+h*.5)]?.[floor(u+n*.5)]]
     if(!col||i<0||j<0||i>=size/2||j>=size/2)continue
     const d=depth+u*(xd-depth)+v*(yd-depth)-.025*(u*step)**2
     const k=2*(j*size+i)
     if(d<zbuf[k]&&d<zbuf[k+1]&&d<zbuf[k+size]&&d<zbuf[k+size+1])continue
     pixels[k]=pixels[k+1]=pixels[k+size]=pixels[k+size+1]=rgba(col)
    }
   }
   const {eye:eyeId,mouth,blush}=face
   for(const side of [-1,1]){
    const eye=(side<0?eyes[eyeId]:rightEyes[eyeId])[tier]
    const slope=-side*.47
    if(blush){
     const cheeks=blush===1?['p']:blush===2?['pp']:tier===0?['rr']:tier===1?['rpr']:['prpr','rprp']
     feature(side*11,66.2,21.2,cheeks,slope,.28)
    }
    feature(side*9.35,71.5,22.85,eye,slope,.12)
   }
   feature(0,65.2,23.65,mouths[mouth][tier],0,.24)
  }
  // Choose a palette color per world pixel, not a blurred average. Keep fine
  // copper details and eye highlights; discard isolated edge samples.
  const width=size/2
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
   const k=2*(j*size+i),a=pixels[k],b=pixels[k+1],c=pixels[k+size],d=pixels[k+size+1]
   let color=0
   if((!!a+!!b+!!c+!!d)>=2){
    color=a&&(a===b||a===c||a===d)?a:b&&(b===c||b===d)?b:c||d||a||b
    if(a===pin||d===pin)color=pin
    if(a===white||b===white||c===white||d===white)color=white
   }
   output[j*width+i]=color
  }
  // Small expressive signs, rendered in the same depth-tested actor cell.
  const fx=(x,y,color)=>{if(x>=0&&x<width&&y>=0&&y<width)output[round(y)*width+round(x)]=rgba(color)}
  const crown=(view?.anchor??87)-round(zoom*55)
  if(face.mouth==='hum'&&cos(yaw-look)>.1){
   const phase=(t*.85)%1,x=round(52-zoom*26-3*phase),y=round((view?.anchor??87)-zoom*35-phase*8)
   for(let j=0;j<5;j++)fx(x,y+j,0xffdd7b)
   for(const [i,j] of [[1,0],[2,1],[-1,3],[-2,4],[-1,4]])fx(x+i,y+j,0xffdd7b)
  }
  if(kind==='sleep'&&!pose?.inBed)for(let i=0;i<2;i++){
   const f=(t+i)%2,x=65+f*3,y=crown+4-7*f
   for(let j=0;j<4;j++){fx(x+j,y,0xfff5ce);fx(x+3-j,y+j,0xfff5ce);fx(x+j,y+3,0xfff5ce)}
  }
  if(kind==='warm'||kind==='catch'){
   const warm=kind==='warm'
   const hand=warm?0:-38
   const x=52+scale*(c*hand-s*20)/2,y=(view?.anchor??87)-scale*(warm?66:54)/2
   for(let i=0;i<(warm?12:4);i++){
    const f=(t*.75+i*.31)%1
    const u=x+sin(f*4+i)*(warm?f*6:3),v=y-(warm?12*f:20*(1-f))
    fx(u,v,0xf0ffff);if(!warm||f>.3)fx(u+1,v,0xcfeaff)
   }
  }

 }
 const pin=rgba(0xd97757)>>>0,white=rgba(0xffffff)>>>0
 return {render,output,size:size/2,zbuf,get palm(){return palm}}
}
// One hop per 18 world pixels, with a short settling phase when input stops.
export function stepHop(p,dt){
 const distance=hypot(p.u-(p.oldU??p.u),p.v-(p.oldV??p.v))
 p.oldU=p.u;p.oldV=p.v
 if(distance>.01)p.phase=((p.phase??0)+distance/18)%1
 else if(p.phase)p.phase=p.phase+dt*5>=1?0:p.phase+dt*5
 const phase=p.phase||0,t=min(1,phase/.82)
 p.hop=round(6*4*t*(1-t))
 p.squeeze=phase>.82?round(2*sin(PI*(phase-.82)/.18)):0
}
export function turnPlayer(player,dt){
 const current=player.facing??0,delta=(player.heading??0)-current
 const arc=Math.atan2(sin(delta),cos(delta))
 const step=min(Math.abs(arc)*(1-Math.exp(-19*dt)),13*dt)
 player.facing=current+(Math.abs(arc)<.003?arc:Math.sign(arc)*step)
}
// A half-unit lattice. Keep surface cells only; the eyes have their own
// curved volume and participate in precisely the same depth test as the body.
function playerShell(){
 const cells=[]
 const put=(x,y,z,color,eye=0)=>cells.push(x,y,z,rgba(color),eye)
 const edge=v=>max(0,Math.abs(v)-9)
 for(let x=-15;x<=15;x++)for(let y=-15;y<=15;y++)for(let z=-15;z<=15;z++){
  const a=edge(x),b=edge(y),c=edge(z),r=a*a+b*b+c*c
  if(r>36||r+2*max(a,b,c)+1<=36)continue
  const light=(Math.sign(y)*b*.85-Math.sign(x)*a*.42+Math.sign(z)*c*.22)/6
  const color=light>.74?0xf68a5b:light>.39?0xed724c:light>.03?0xdf6042:
   light>-.31?0xcf523d:light>-.66?0xbf4838:0xa63732
  put(x,y,z,color)
 }
 for(const side of [-1,1])for(let x=-6;x<=6;x++)for(let y=-6;y<=6;y++)for(let z=-2;z<=5;z++){
  const d=x*x+y*y+1.44*z*z
  if(d>26||d<12)continue
  put(side*8+x,2+y,14+z,z>=2?0xfff6df:0xf4c8a6,side)
 }
 return new Int32Array(cells)
}
const playerCells=playerShell()
const creamEye=rgba(0xfff6df)>>>0,warmEdge=rgba(0xf4c8a6)>>>0
const voxelY=new Float32Array(80*80)
const ballDepth=new Float32Array(80*80),ballColors=new Uint32Array(80*80)
export function ballTile(player,yaw,pitch,zoom,bounce=player.hop??0,spatial=false,heights){
 const pixels=new Uint32Array(40*40)
 const angle=(player.facing??0)-yaw,s=sin(angle),c=cos(angle),p=sin(pitch*(.54+.46*Number(spatial))),q=cos(pitch*(.54+.46*Number(spatial)))
 const squash=(player.squeeze??0)/max(1,8*zoom),wide=1+squash,high=1-squash
 const unit=.92*zoom,cy=(68-20*Number(spatial))-2*bounce-(15*high*q+((1-Number(spatial))*11*wide*p))*unit
 if(heights)heights.fill(Infinity)
 const shadow=heights||spatial||player.lift>0?-1:round(8*zoom*wide-bounce*.36)
 for(let j=-2;j<=2;j++)for(let i=-shadow;i<=shadow;i++)if(i*i/(shadow*shadow)+j*j/6<=1)pixels[(34+j)*40+20+i]=rgba(0x7386b3)
 ballDepth.fill(-Infinity);ballColors.fill(0)
 let top=40
 for(let i=0;i<playerCells.length;i+=5){
  const eye=playerCells[i+4]
  const x=eye?playerCells[i]+eye*8*squash:playerCells[i]*wide
  const y=playerCells[i+1]*(eye?1:high),z=eye?playerCells[i+2]+14*squash:playerCells[i+2]*wide
  const forward=z*c-x*s,d=forward*q+y*p
  const u=round(40+unit*(x*c+z*s)),v=round(cy+unit*(forward*p-y*q))
  if(u<0||u>78||v<0||v>78)continue
  const tint=playerCells[i+3]
  for(let j=0;j<2;j++){
   const k=(v+j)*80+u
   if(d>ballDepth[k]){ballDepth[k]=d;ballColors[k]=tint;if(heights)voxelY[k]=y}
   if(d>ballDepth[k+1]){ballDepth[k+1]=d;ballColors[k+1]=tint;if(heights)voxelY[k+1]=y}
  }
 }
 for(let y=0;y<40;y++)for(let x=0;x<40;x++){
  const k=y*160+2*x
  let best=k
  if(ballDepth[k+1]>ballDepth[best])best=k+1
  if(ballDepth[k+80]>ballDepth[best])best=k+80
  if(ballDepth[k+81]>ballDepth[best])best=k+81
  if(ballDepth[best]===-Infinity)continue
  if(heights)heights[y*40+x]=(voxelY[best]+15*high)*.46+bounce/zoom
  let color=ballColors[best]
  if(color===creamEye){
   const coverage=(ballColors[k]===creamEye)+(ballColors[k+1]===creamEye)+
    (ballColors[k+80]===creamEye)+(ballColors[k+81]===creamEye)
   if(coverage<3)color=warmEdge
  }
  top=min(top,y);pixels[y*40+x]=color
 }
 if(player.local&&player.cuddle==null)for(let j=0;j<3;j++)for(let i=j-2;i<=2-j;i++)pixels[(max(1,top-5)+j)*40+20+i]=rgba(0xffdf62)
 return pixels
}
let world,worldId
// Collapse occupied cells once per unique model, not once per tree or frame.
// Keep thin branches and railings even if only one voxel occupies the cell.
function reduced(sprite,step,used,slot){
 const rows=[]
 used.fill(0)
 for(let j=0;j<sprite.length;j+=step){
  const row=[]
  for(let t=j;t<j+step;t++){
   const layer=sprite[t];if(!layer)continue
   for(let k=0;k<layer.length;k+=3){
    const x=floor(layer[k]/step),z=floor(layer[k+1]/step),key=(x+256)*512+z+256
    if(used[key]===j+1){row[slot[key]]=layer[k+2];continue}
    used[key]=j+1;slot[key]=row.length+2;row.push(x*step,z*step,layer[k+2])
   }
  }
  if(row.length)rows[j]=new Int32Array(row)
 }
 return rows
}
export function prepareModels(objects,plants=false){
 const models=new Map(),used=new Int32Array(512*512),slot=new Int32Array(512*512)
 for(const obj of objects){
  const {sprite}=obj
  if(!models.has(sprite)){
   let radius=0,count=0
   sprite.forEach(layer=>{
    count+=layer.length/3
    for(let i=0;i<layer.length;i+=3)radius=max(radius,layer[i]**2+layer[i+1]**2)
   })
   const levels=[sprite]
   if(plants||count>3800){levels.push(reduced(sprite,2,used,slot));if(count>12000)levels.push(reduced(sprite,4,used,slot))}
   models.set(sprite,{radius:Math.sqrt(radius)+3,levels})
  }
  obj.bounds=models.get(sprite)
  obj.bounds.copies=(obj.bounds.copies??0)+1
 }
}
// The home pose is the parallel limit of this lens. No pointer state or
// elapsed time enters the transform. Keep depth in world units on both GPUs.
const clampArm=limit=>min(1,168/(limit??Infinity))
export function projection(w,h){
 let view
 function set(camera){
  const {yaw,pitch,zoom,u=0,v=0}=camera,s=sin(yaw),c=cos(yaw),p=sin(pitch),q=cos(pitch)
  const ox=round(w*.5)-(camera.panX??0),oy=round(h*.5+zoom*42)-(camera.panY??0)+(camera.relief?round((camera.altitude??0)*q*zoom):0)
  const cx=w/2,cy=h/2
  const t=camera.orbit?min(1,max(0,(home.pitch-.055-pitch)/.565)):0
  const bend=camera.night?1:t<.002?0:t*t*(3-2*t)
  view={...camera,s,c,p,q,ox,oy,cx,cy,bend,eye:0,pick,project,visibleModel}
  if(bend){
   const base=(h-2*(camera.frameInset??0))*.95/bend
   const focal=camera.boomLimit?min(base,camera.boomLimit*zoom):base,radius=focal/zoom,height=camera.height??26
   // Round the transition onto the minimum camera height; a hard max
   // abruptly stops the boom while the player is still dragging.
   const floorAngle=Math.asin(-min(.95,(height-7)/radius))
   const shoulder=max(0,.11-Math.abs(pitch-floorAngle))
   const boom=max(pitch,floorAngle)+shoulder*shoulder/.44
   // When a near obstacle shortens the boom, pivot about the actual player,
   // not the old overview centre (otherwise the shortened eye can still be in a wall).
   const near=clampArm(camera.boomLimit)
   const follow=camera.followPlayer?1:bend+(1-bend)*near*near*(3-2*near)
   const side=(cx-ox)/zoom*(1-follow)+(u*c-v*s)*follow
   const along=((cy-oy)/zoom+(26+(camera.relief?(camera.altitude??0):0))*q)/max(.08,p)*(1-follow)+(u*s+v*c)*follow+radius*cos(boom)
   const x=side*c+along*s,z=along*c-side*s
   const y=max(camera.relief?meadow.elevation(x,z)+7:0,height+(camera.altitude??0)+radius*sin(boom))
   Object.assign(view,{w,h,focal,x,y,z,eye:along*q+y*p,horizon:cy-focal*p/q,far:radius+740})
  }
  return view
 }
 // Only cull outside the frustum. Foreground scenery participates in
 // the same depth test regardless of where the player is standing.
 function visibleModel(obj){
  const {s,c,p,q,eye,focal,x,y,z}=view
  const half=obj.sprite.length*.5+(obj.rise??0),r=obj.bounds?.radius??((obj.r||0)+8)
  const a=obj.x-x,b=obj.z-z,side=a*c-b*s,f=a*s+b*c
  const range=eye-q*(obj.x*s+obj.z*c)-p*half
  const extent=q*r+Math.abs(p)*half
  if(range+extent<5||range-extent>view.far)return false
  const span=(range+extent)/focal
  if(Math.abs(side)>w*.5*span+r||Math.abs(p*f-q*(half-y))>h*.5*span+Math.abs(p)*r+q*half)return false
  const levels=obj.bounds?.levels.length??1
  if(levels===1)return 1
  const scale=focal/max(1,range-extent*.4)
  const repeated=obj.bounds.copies>16&&obj.sprite.length>30
  return levels>2&&scale<(repeated?.68:.5)?4:scale<(repeated?1.42:1.02)?2:1
 }
 function project(x,y,z){
  const {s,c,p,q,zoom,ox,oy,focal,eye,cx,cy}=view
  const f=s*x+c*z,d=q*f+p*y
  if(!focal)return [round(ox+zoom*(c*x-s*z)),round(oy+zoom*(p*f-q*y)),d]
  const range=eye-d
  if(range<5)return [-1e5,-1e5,-Infinity,0]
  const k=focal/range,a=x-view.x,b=z-view.z
  return [round(cx+k*(a*c-b*s)),round(cy+k*(p*(a*s+b*c)-q*(y-view.y))),d,k]
 }
 function pick(x,y){
  const {s,c,p,q,zoom,ox,oy,focal,cx,cy}=view
  if(!focal){const u=(x-ox)/zoom,v=(y-oy)/zoom/p;return [u*c+v*s,v*c-u*s]}
  const ray=(y-cy)/focal,range=view.y/(p+ray*q)
  if(!(range>0&&range<=view.far))return [NaN,NaN]
  const a=(x-cx)*range/focal,b=range*(ray*p-q)
  return [view.x+a*c+b*s,view.z+b*c-a*s]
 }
 return {set,project,pick}
}

// A stamp is reusable only when every copy has identical magnification.
// Otherwise sample the same model layers directly, including moving stalks.
// Mirror only deep water past the end of the coastal tile, never the beach.
export const terrainRow=(z,coastal)=>coastal&&z< -512?(-513-z)&127:coastal&&z>511?1023-((z-512)&127):(z+512)&1023
function spatialRaster(w,h,cam,objects,terrain,motion,cache,depth,coastal){
 const {s,c,p,q,eye,focal,cx,cy,x,y,z,far}=cam
 if(terrain)for(let j=0;j<h;j++){
  const ray=(j-cy)/focal,range=y/(p+ray*q),k=j*w
  if(!(range>0&&range<=far)){cache.fill(0,k,k+w);depth.fill(-Infinity,k,k+w);continue}
  const f=range*(ray*p-q),dx=c*range/focal,dz=-s*range/focal
  const X=x+s*f-cx*dx,Z=z+c*f-cx*dz
  for(let i=0;i<w;i++){
   cache[k+i]=terrain[terrainRow(round(Z+i*dz),coastal)*1024+((round(X+i*dx)+512)&1023)]
   depth[k+i]=eye-range
  }
 }
 for(const obj of objects){
  if(obj.bathLayer===(cam.privateBath?1:2))continue
  const step=cam.visibleModel(obj)
  if(!step)continue
  const sprite=step===1?obj.sprite:obj.bounds.levels[step===2?1:2],index=obj.index
  const ax=motion?.x[index]??0,az=motion?.z[index]??0
  sprite.forEach((layer,j)=>{
   const sway=.64*j*j/sprite.length,X=obj.x+sway*ax,Z=obj.z+sway*az,Y=(obj.rise??0)+j-.58*sway*min(1,ax*ax+az*az)
   for(let n=0;n<layer.length;n+=3){
    const a=X+layer[n],b=Z+layer[n+1],f=a*s+b*c,D=q*f+p*Y,range=eye-D
    if(range<5||range>far)continue
    const scale=focal/range,size=min(96,max(1,Math.ceil(scale*1.26*step)))
    const i=round(cx+scale*((a-x)*c-(b-z)*s))-(size>>1)+1
    const l=round(cy+scale*(p*((a-x)*s+(b-z)*c)-q*(Y-y)))-(size>>1)+1
    if(i>=w||l>=h||i+size<=0||l+size<=0)continue
    for(let row=max(0,l);row<min(h,l+size);row++)for(let col=max(0,i);col<min(w,i+size);col++){
     const m=row*w+col
     if(D>=depth[m]){cache[m]=layer[n+2];depth[m]=D}
    }
   }
  })
 }
}

// The static rasterizer never touches DOM or player state. Only distinct camera
// frames are computed; old buffers are returned for reuse instead of cloned.
function rasterizer(w,h,map,plants=null,relief=false,season){
 const id=map==='world'?map+':'+season:relief?map+'-hills':map
 if(!plants&&(!world||worldId!==id)){world=bake(map,relief,false,season);prepareModels(world.objects);worldId=id}
 const {objects,lamps,terrain,render:renderWorld}=plants??world
 const {set,project}=projection(w,h)
 const stamps=new Map()
 let lastKey
 function render(camera,cache,depth){
  const cam=set(camera)
  const active=map==='world'&&!plants?renderWorld(cam,w,h,cache,depth):objects
  if(cam.focal)return spatialRaster(w,h,cam,active,terrain,plants?.motion,cache,depth,map==='08')
  const {s,c,p,q,zoom,ox,oy}=cam
  lastKey=[camera.yaw,camera.pitch,camera.zoom].join(':')
  // Inverse projection advances by a constant vector along each scanline.
  const dx=c/zoom,dz=-s/zoom
  if(terrain)for(let j=0;j<h;j++){
   const v=(j-oy)/(zoom*p),x0=v*s-ox*dx,z0=v*c-ox*dz
   for(let i=0,k=j*w;i<w;i++,k++){
    const u=round(x0+i*dx),z=round(z0+i*dz)
    cache[k]=map==='home'&&(Math.abs(u)>511||Math.abs(z)>511)?0xff291827:terrain[terrainRow(z,map==='08')*1024+((u+512)&1023)]
    depth[k]=q*v
   }
  }
  for(const {x,z,sprite,r:shadowRadius,index,bathLayer,bounds,rise=0} of active){
   const r=bounds?.radius??shadowRadius
   if(bathLayer===(camera.privateBath?1:2))continue
   const [u,v,d]=project(x,rise,z)
   if(u<-r*zoom||u>w+r*zoom||v<-r*zoom||v>h+(sprite.length+r)*zoom)continue
   let stamp=stamps.get(sprite)
   if(!stamp){
    // Bound the scratch space by the actual horizontal radius and max game zoom.
    let radius=0
    sprite.forEach(layer=>{
     for(let k=0;k<layer.length;k+=3)radius=max(radius,layer[k]**2+layer[k+1]**2)
    })
    const pad=Math.ceil(Math.sqrt(radius)*1.96)+3,stride=pad*2,origin=pad+Math.ceil(sprite.length*1.96)
    const size=stride*(origin+pad)
    stamp={pad,stride,origin,colors:new Uint32Array(size),dist:new Float32Array(size)}
    stamps.set(sprite,stamp)
   }
   const {pad,stride,origin,colors,dist}=stamp
   // Project each distinct model once per view, retaining depth for overlapping copies.
   if(stamp.key!==lastKey){
    stamp.key=lastKey
    // Preserve world-space depth rounding for adjacent coplanar pixels.
    stamp.baseDepth=d
    dist.fill(-Infinity)
    sprite.forEach((layer,y)=>{
     const rise=q*y,offset=p*y
     for(let k=0;k<layer.length;k+=3){
      const a=layer[k],b=layer[k+1],forward=a*s+b*c
      const X=round(zoom*(a*c-b*s)),Y=round(zoom*(p*forward-rise)),D=d+q*forward+offset
      const n=(Y+origin)*stride+X+pad,color=layer[k+2]
      if(D>=dist[n]){colors[n]=color;dist[n]=D}
      if(D>=dist[n+1]){colors[n+1]=color;dist[n+1]=D}
      if(D>=dist[n+stride]){colors[n+stride]=color;dist[n+stride]=D}
      if(D>=dist[n+stride+1]){colors[n+stride+1]=color;dist[n+stride+1]=D}
      if(zoom>1.41){
       for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const m=n+j*stride+i
        if(D>=dist[m]){colors[m]=color;dist[m]=D}
       }
      }
     }
    })
   }
   const depthShift=d-stamp.baseDepth
   const top=v-origin
   const ax=plants?plants.motion.x[index]:0,az=plants?plants.motion.z[index]:0
   const reach=zoom*sprite.length*.64
   const sway=reach*(ax*c-az*s),sink=zoom*q*sprite.length*.37*min(1,ax*ax+az*az)
   for(let j=max(0,top);j<min(h,v+pad);j++){
    // Root pixels hold still; the tops bend further and settle on release.
    const bend=plants?min(1,max(0,(v-j)/(zoom*q*sprite.length)))**2:0
    const row=j+round(bend*sink)
    if(row<0||row>=h)continue
    const left=u-pad+round(bend*sway),lo=max(0,left),hi=min(w,left+stride)
    for(let i=lo,k=row*w+lo,n=(j-top)*stride+lo-left;i<hi;i++,k++,n++){
     const D=depthShift+dist[n]
     if(D!==-Infinity&&D>=depth[k]){cache[k]=colors[n];depth[k]=D}
    }
   }
  }
 }
 return {render,lamps,terrain}
}

function drawHills(camera,land,hills,cache,depth){
 cache.fill(0);depth.fill(-Infinity)
 hills(camera,land,cache,depth)
 for(let i=0;i<depth.length;i++)depth[i]+=camera.eye
}

if(typeof self!=='undefined' && typeof document==='undefined' && typeof self.postMessage==='function'){
 let raster,width,height,gpu
 self.onmessage=async ({data})=>{
  const {w,h,camera,map}=data
  const init=w!==width||h!==height
  if(init){
   width=w;height=h
   if(map==='home')await loadHouse()
   if(map==='world')await loadContinuous()
   if(map==='starry'){
    const {provence,hills}=await import('./perspective.js')
    const terrain=provence()
    raster={render(camera,cache,depth){drawHills(projection(w,h).set(camera),terrain,hills,cache,depth)}}
   }else raster=rasterizer(w,h,map,null,camera.relief,camera.season)
   if(map!=='starry'&&typeof OffscreenCanvas==='function'){
    try{gpu=(await import('./gpu.js')).gpuRaster(w,h,world)}
    catch(err){console.warn('Using full-detail CPU renderer',err)}
   }
  }
  const cache=data.cache??new Uint32Array(w*h),depth=data.depth??new Float32Array(w*h)
  const start=performance.now()
  if(gpu){
   try{gpu(projection(w,h).set(camera),cache,depth)}
   catch(err){gpu=null;console.warn('Switching to full-detail CPU renderer',err)}
  }
  if(!gpu)raster.render(camera,cache,depth)
  if(camera.relief)meadow.drawSlopes(projection(w,h).set(camera),w,h,world.terrain,cache,depth)
  const transfer=[cache.buffer,depth.buffer]
  let lighting=null
  if(map==='world'&&camera.v< -450&&camera.sleepLighting){
   lighting=data.lighting??new Uint8Array(w*h)
   sleepLightMap(lighting,projection(w,h).set(camera),depth,w,h,space.HOME.x,space.HOME.z)
   transfer.push(lighting.buffer)
  }
  self.postMessage({backend:gpu?'webgl2':'cpu',camera,cache,depth,lighting,cost:performance.now()-start,lamps:init?raster.lamps:null},transfer)
 }
}

// Use the same projected voxel stamps on both backends. Only the software
// path has access to the static depth buffer before compositing the crops.
export function daylightLayer(map,w,h,pixels,cover,apron){
 const nature=outdoors(map,w,h,pixels,cover??(map==='01'?meadow.cover:sunfield.cover),apron)
 const depth=new Float32Array(w*h)
 const rows=map==='04'?fieldRows(w,h,pixels):null
 function draw(time,camera,players,project,base,air){
  if(base)depth.set(base);else depth.fill(-Infinity)
  rows?.(time,camera,players,project,base,depth)
  nature.draw(time,camera,players,project,depth,air)
  if(!base){
   // Susuki compares vertical lift in screen pixels. At a fixed screen row,
   // eye depth minus ground depth is world height divided by sin(pitch).
   // Opaque cover reserves A=255 for ground, 254..128 for raised pixels.
   const p=sin(camera.pitch),q=cos(camera.pitch),scale=p*q*camera.zoom
   const oy=project(0,0,0)[1]
   for(let y=0;y<h;y++){
    const ground=(y-oy)*q/(camera.zoom*p)
    for(let k=y*w,end=k+w;k<end;k++)if(depth[k]>ground){
     const lift=min(127,round((depth[k]-ground)*scale))
     pixels[k]=(pixels[k]&0xffffff)|((255-lift)<<24)
    }
   }
  }
 }
 return {draw,details:nature.details,depth}
}

function fieldRows(w,h,pixels){
 const verge=outdoors('verge',w,h,pixels,sunfield.grassCover)
 const roots=[],objects=[]
 sunfield.plantRows(model,(x,z,sprite,r)=>roots.push({x,z,sprite,r,index:roots.length}))
 prepareModels(roots,true)
 const motion=stalkMotion(roots.length),raster=rasterizer(w,h,'04',{objects,motion})
 let previous,lastTime=0
 return function drawRows(time,camera,players,project,base,depth){
  if(previous!==camera){
   previous=camera;objects.length=0
   const {yaw,pitch,zoom}=camera,c=cos(yaw),s=sin(yaw),p=sin(pitch)
   const [ox,oy]=project(0,0,0),cx=(w/2-ox)/zoom,cz=(h/2-oy)/(zoom*p)
   const rx=(w/2+40)/zoom,rz=(h/2+60)/(zoom*p)
   const mx=c*cx+s*cz,mz=c*cz-s*cx,dx=Math.abs(c)*rx+Math.abs(s)*rz,dz=Math.abs(s)*rx+Math.abs(c)*rz
   if(camera.focal){
    for(let tx=-1;tx<=1;tx++)for(let tz=-1;tz<=1;tz++)for(const root of roots){
     const x=root.x+tx*1024,z=root.z+tz*1024
     const [i,j,,k]=project(x,0,z)
     if(!k||i< -45||i>w+45||j< -35||j>h+90)continue
     objects.push(tx||tz?{...root,x,z}:root)
    }
   }
   else for(const root of roots){
    for(let x=root.x+1024*Math.ceil((mx-dx-root.x)/1024);x<=mx+dx;x+=1024){
     for(let z=root.z+1024*Math.ceil((mz-dz-root.z)/1024);z<=mz+dz;z+=1024){
      objects.push(x===root.x&&z===root.z?root:{...root,x,z})
     }
    }
   }
  }
  for(const {u,v,heading,facing=0} of players)for(const {x,z,index} of objects){
   if(Math.abs(x-u)<32&&Math.abs(z-v)<32)motion.touch(index,x-u,z-v,heading??facing)
  }
  motion.advance(max(0,min(.1,time-lastTime)));lastTime=time
  // Grass belongs on the soil, not on the tips of the ears in front of it.
  verge.draw(time,camera,players,project,base)
  raster.render(camera,pixels,depth)
 }
}

// Keep the house lighting in world space, including when seen from the garden.
// Depth comes from the static scene, so only rebuild the light map on camera changes.
const {bath,bedroom,living,kitchen,entry}=rooms
function roomAt(x,z,trim=0){
 const room=x<bedroom[0]?bath:x<living[0]?bedroom:x<kitchen[0]?living:kitchen
 if(x>=room[0]-trim&&x<=room[2]+trim&&z>=room[1]-trim*2&&z<=room[3]+trim)return room
 if(trim){
  // Partition caps and the deep window reveals extend beyond the floor tiles.
  if(Math.abs(x-bedroom[0])<=trim&&z>=bedroom[1]-trim*2&&z<=bedroom[3])return bedroom
  if(Math.abs(Math.abs(x)-living[2])<=trim&&z>=living[1]-trim*2&&z<=living[3])return living
 }
 if(x>=entry[0]&&x<=entry[2]&&z>=entry[1]&&z<=entry[3])return entry
 return null
}
function lampPower(x,z,dim){
 if(!dim||!roomAt(x,z))return 1
 const [fx,fz]=furnishing.hearth
 return x===fx&&z===fz+18?1:1-dim
}
function sleepLightMap(mask,cam,depth,w,h,hx,hz){
 const {s,c,p,q,zoom,ox,oy,focal,eye,cx,cy}=cam
 const [fireX,fireZ]=furnishing.hearth
 mask.fill(0)
 for(let j=0,n=0;j<h;j++)for(let i=0;i<w;i++,n++){
  const d=depth[n];if(!Number.isFinite(d))continue
  const k=focal?(eye-d)/focal:1/zoom
  const side=(i-(focal?cx:ox))*k
  const along=focal?(p*(j-cy)-q*focal)*k:p*(j-oy)*k+q*d
  const z=(focal?cam.z:0)+c*along-s*side-hz
  if(z<living[1]-12||z>entry[3]+4)continue
  const x=(focal?cam.x:0)+c*side+s*along-hx
  const y=focal?cam.y-(q*(j-cy)+p*focal)*k:p*d-q*(j-oy)*k
  const room=roomAt(x,z,y>1?6:0);if(!room)continue
  // Separate the hearth's amber spill from the cool pools below the windows.
  const fire=1-((x-fireX)**2+(z-fireZ-15)**2)/3400
  if(room===living&&fire>0){mask[n]=128+round(127*fire*fire);continue}
  const windowX=room===bedroom?-213:room===living?-12:room===kitchen?152:-354
  const reach=z-room[1]
  const beam=max(0,1-((x-windowX-reach*.19)/56)**2)*max(0,1-reach/164)
  mask[n]=1+round(100*beam)
 }
}

export function scene(canvas,map='grove',style='classic',reviewFaces=false,reviewMoves=false,sharedMind,environment){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d',{alpha:true}),image=ctx.createImageData(w,h)
 const pixels=new Uint32Array(image.data.buffer),{set,project:baseProject,pick:basePick}=projection(w,h)
 const {night,water,world:land,sky,mix,hills}=environment??{}
 const silhouettes=water?new Uint32Array(w*h):null
 const immersed=water?new Float32Array(w*h):null,heights=water?new Float32Array(1600):null
 const relief=map==='01'&&!!environment?.relief
 const district=isDistrict(map),details=district||map==='lake'||isDay(map)?worldDetails(map):null
 const continuous=map==='world'
 const heightAt=continuous?space.worldHeight:district?(x,z)=>surface(map,x,z):map==='01'&&environment?(x,z)=>meadow.walkHeight(x,z,relief):land?.height
 const project=heightAt?(x,y,z)=>baseProject(x,y+heightAt(x,z),z):baseProject
 function pick(i,j){
  if(continuous)return continuousArt.pickWorld(shown,i,j)
  if(relief)return meadow.pickSlope(shown,i,j)
  if(district){
   // Intersect the walkable deck instead of the cloud floor below it.
   let [x,z]=basePick(i,j)
   for(let step=0;step<5;step++){
    const y=heightAt(x,z)
    if(!y)break
    if(!shown.focal){[x,z]=basePick(i,j+y*shown.q*shown.zoom);continue}
    const a=(i-shown.cx)/shown.focal,b=(j-shown.cy)/shown.focal
    const range=(shown.y-y)/(shown.p+b*shown.q),f=b*shown.p-shown.q
    if(range<0)return [NaN,NaN]
    x=shown.x+range*(a*shown.c+f*shown.s);z=shown.z+range*(f*shown.c-a*shown.s)
   }
   return [x,z]
  }
  if(!land)return basePick(i,j)
  const {x,y,z,s,c,p,q,cx,cy,focal}=shown
  const a=(i-cx)/focal,b=(j-cy)/focal,down=p+b*q
  if(down<=0)return [NaN,NaN]
  const f=b*p-q,dx=a*c+f*s,dz=f*c-a*s
  let k=y/down
  for(let n=0;n<4;n++)k=(y-land.height(x+k*dx,z+k*dz))/down
  return [x+k*dx,z+k*dz]
 }
 let cache,depth,lamps,spare,worker,sync,busy=false,ready=false,zoom,yaw,pitch,desired
 let indoor=map==='home',day=isDay(map)||district,hasNpc=map!=='04'
 const hx=continuous?space.HOME.x:0,hz=continuous?space.HOME.z:0
 const homeProject=(x,y,z)=>project(x+hx,y,z+hz)
 const plants=hasBotany(map)?createBotany(map,w,h,pixels,{
  habitat:(x,z)=>habitat(map,x,z),ground:land?.height,
  height:({'06':.72,home:.65,'12':.53,starry:.78})[map]??1,
  flowerDensity:map==='starry'?.088:undefined,
  palette:map==='06'?{grass:[0x5f292b,0x74362a,0x964028,0xae5229,0xcb6523,0xe5842e,0xf7ab45,0xf8cc72]}:undefined
 }):null
 const grass=continuous?daylightLayer('01',w,h,pixels,
  (x,z)=>(z< -512?1:meadow.cover(x,z))*space.fieldGrowth(x,z+space.FIELD),{
   season:environment.season,height:(x,z)=>space.hill(x,z+space.FIELD),length:z=>.37+.63*space.ramp((z+space.FIELD-1650)/1050)
  }):null
 let meadowSource,meadowView
 let nature=isDay(map)?daylightLayer(map,w,h,pixels):plants
 let shown,engine,disposed=false
 let lightsOut,lightingTime,lightMap,lightView
 function bedroomLight(time,sleeping){
  const target=sleeping?1:0
  // Joining an already sleeping home should never flash its lamps on first.
  if(lightsOut==null)lightsOut=target
  else{
   const step=max(0,time-lightingTime)/(sleeping?.85:1.15)
   lightsOut+=max(-step,min(step,target-lightsOut))
  }
  lightingTime=time
  return lightsOut*lightsOut*(3-2*lightsOut)
 }
 function shadeRooms(amount,dark){
  if(!amount||continuous&&shown.v> -450)return
  if(lightView!==shown){
   lightMap??=new Uint8Array(w*h)
   sleepLightMap(lightMap,shown,depth,w,h,hx,hz)
   lightView=shown
  }
  const nightWeight=.38+.62*dark
  for(let i=0;i<pixels.length;i++){
   const light=lightMap[i];if(!light)continue
   const ember=light>=128?(light-128)/127:0
   const moon=light>=128?0:(light-1)/100
   const t=amount*nightWeight*(1-.77*ember)
   const c=pixels[i],r=c&255,g=c>>8&255,b=c>>16&255
   const luminance=.3*r+.55*g+.15*b
   const blue=luminance*(.26+.28*moon)
   pixels[i]=rgb(r+t*(5+.17*r+.54*blue-r),g+t*(10+.22*g+.79*blue-g),b+t*(23+.37*b+blue-b))
  }
 }
 // At the normal orthographic pitch walking is an integer translation of
 // the same static scene. Keep a small overscan for both color and occlusion.
 const inset=continuous?16:0
 let background
 function crop(camera,dx,dz){
  const stride=w+2*inset,offset=(inset+dz)*stride+inset+dx
  cache??=new Uint32Array(w*h)
  depth??=new Float32Array(w*h)
  const colors=background.cache,distances=background.depth
  for(let row=0,out=0;row<h;row++){
   let src=offset+row*stride
   for(let end=out+w;out<end;out++,src++){
    cache[out]=colors[src];depth[out]=distances[src]
   }
  }
  shown=set(camera);({zoom,yaw,pitch}=shown);ready=true
  if(background.lighting){
   lightMap??=new Uint8Array(w*h)
   for(let row=0,out=0;row<h;row++){
    let src=offset+row*stride
    for(let end=out+w;out<end;out++)lightMap[out]=background.lighting[src++]
   }
   lightView=shown
  }
 }
 function panWithinBackground(camera){
  const a=background?.camera
  if(!a||!shown||shown.focal||a.pitch!==camera.pitch||a.yaw!==camera.yaw||a.zoom!==camera.zoom||
   a.privateBath!==camera.privateBath||a.season!==camera.season||a.altitude!==camera.altitude)return false
  const dx=camera.panX-a.panX,dy=camera.panY-a.panY
  const distance=max(Math.abs(dx),Math.abs(dy))
  if(distance>inset||!Number.isInteger(dx)||!Number.isInteger(dy))return false
  crop(camera,dx,dy)
  // Start the next render early but keep scrolling until it arrives.
  if(!busy&&distance>=inset*.6)requestWorld()
  return true
 }
 function show(frame){
  if(cache)spare={cache,depth}
  cache=frame.cache;depth=frame.depth;lamps=frame.lamps??lamps
  if(canvas.dataset)canvas.dataset.renderer=frame.backend??'cpu'
  shown=frame.camera
  ;({zoom,yaw,pitch}=shown)
  shown=set(shown);ready=true

 }
 function fallback(){
  worker?.terminate();worker=null;busy=false
  if(land){
   if(!land.objects)Object.assign(land,environment.provence())
   return
  }
  background=null;spare=null
  sync=rasterizer(w,h,map,null,relief,environment?.season)
  lamps=sync.lamps
 }
 function compatibility(){
  if(disposed)return
  if(typeof Worker==='function'&&canvas.ownerDocument){
   try{
    worker=new Worker(import.meta.url,{type:'module'})
    worker.onerror=fallback
    worker.onmessage=({data})=>{
     if(disposed)return
     busy=false
     if(inset){
      if(background)spare={cache:background.cache,depth:background.depth,lighting:background.lighting}
      background=data;lamps=data.lamps??lamps
      canvas.dataset.renderer=data.backend
      delete data.camera.frameInset
      const exact=same(data.camera,desired)
      if(!exact&&data.camera.pitch===shown?.pitch&&panWithinBackground(desired))return
      crop(data.camera,0,0)
      if(exact)return
     }else show(data)
     // Send only the newest pose accumulated while the GPU was working.
     // Do not wait another animation frame to start its projection.
     if(!same(shown,desired))requestWorld()
    }
   }catch{fallback()}
  }else fallback()
 }
 if(night){
  cache=new Uint32Array(w*h);depth=new Float32Array(w*h);lamps=land?.lamps??[]
  if(land)compatibility()
 }else if(!district&&!indoor&&!sharedMind&&globalThis.navigator?.gpu && typeof DecompressionStream==='function' && new URL(location.href).searchParams.get('engine')!=='legacy'){
  busy=true
  import('./susuki-client.js').then(m=>m.createWorld(canvas,map)).then(result=>{
   if(disposed){result.dispose();return}
   engine=result;busy=false;lamps=engine.lamps
   depth=new Float32Array(w*h);cache=new Uint32Array(w*h)
  }).catch(error=>{console.warn('Susuki unavailable',error);busy=false;compatibility()})
 }else compatibility()
 const same=(a,b)=>a&&a.privateBath===b.privateBath&&a.boomLimit===b.boomLimit&&a.height===b.height&&a.zoom===b.zoom&&a.yaw===b.yaw&&a.pitch===b.pitch&&a.panX===b.panX&&a.panY===b.panY&&a.u===b.u&&a.v===b.v&&a.altitude===b.altitude
 function requestWorld(){
  busy=true
  const camera=inset?{...desired,frameInset:inset}:desired
  const transfer=spare?[spare.cache.buffer,spare.depth.buffer]:[]
  if(spare?.lighting)transfer.push(spare.lighting.buffer)
  worker.postMessage({w:w+2*inset,h:h+2*inset,map,camera,...spare},transfer)
  spare=null
 }
 function update(camera,time,players,burst){
  if(!same(desired,camera)){desired={...camera}}
  if(!engine&&same(shown,desired))return
  if(background&&panWithinBackground(desired))return
  if(busy)return // Back pressure: never build a queue of obsolete camera angles.
  if(night&&!worker){
   shown=set(desired);({zoom,yaw,pitch}=shown);ready=true
   if(land)drawHills(shown,land,hills,cache,depth)
   else depth.fill(-Infinity)
   return
  }
  if(engine){
   try{
    set(desired)
    if(hasNpc)tile.render(desired.yaw,desired.pitch,desired.zoom,current)
    if(day){
     pixels.fill(0)
     nature.draw(time,desired,players,project,null)
    }
    engine.draw(desired,project,depth,tile.output,current.key,players,time,ballTile,day?image.data:null)
    shown=desired;({zoom,yaw,pitch}=shown);ready=true
    canvas.dataset.renderer='susuki'
   }catch(error){
    console.warn('Susuki drawing stopped',error)
    engine.dispose();engine=null;shown=null;ready=false;compatibility()
   }
  }else if(worker){
   requestWorld()
  }else{
   const start=performance.now(),color=cache??new Uint32Array(w*h),z=depth??new Float32Array(w*h)
   sync.render(desired,color,z)
   if(relief)meadow.drawSlopes(set(desired),w,h,sync.terrain,color,z)
   show({camera:desired,cache:color,depth:z,cost:performance.now()-start})
  }
 }
 function glow(x,y,color,r,power){
  r*=zoom
  for(let j=max(0,floor(y-r));j<min(h,y+r);j++)for(let i=max(0,floor(x-r));i<min(w,x+r);i++){
   const f=1-((i-x)**2+(j-y)**2)/(r*r)
   if(f<=0)continue
   const a=f*f*f*power,k=j*w+i,v=pixels[k]
   if(engine && (v>>>24)<255){
    const alpha=min(238,round(225*a))
    if(alpha>(v>>>24))pixels[k]=(rgba(color)&0xffffff)|(alpha<<24)
    continue
   }
   pixels[k]=rgb((v&255)+(color>>16)*a,((v>>8)&255)+((color>>8)&255)*a,((v>>16)&255)+(color&255)*a)
  }
 }
 function point(x,y,color){if(x>=0&&x<w&&y>=0&&y<h)pixels[y*w+x]=rgba(color)}
 const baseTile=characterTile(map==='01'||indoor||district?'uniform':style)
 let tile=baseTile,uniformTile
 const mind=sharedMind??behavior(style,reviewFaces,reviewMoves,map==='01')
 let npc=originNpc,current,actor,now=0
 const wishes=[]
 function hit(x,y){
  const result=hitActor(x,y)
  if(result||!night||!shown)return result
  if(y<shown.horizon){
   if(wishes.length>=6)wishes.shift()
   wishes.push({x,y,start:now});return 'star'
  }
  const [u,v]=pick(x,y)
  if(Number.isFinite(u))water?.ripple(u,v,now,.65)
  return null
 }
 function hitActor(x,y){
  if(!actor||!ready||(indoor||continuous)&&(npc.kind==='sleep'||npc.kind==='bath'))return null
  const {left,top,factor,anchor,scale}=actor
  const i=floor((round(x)-left)/factor),j=floor((round(y)-top)/factor)
  if(i<0||j<0||i>=104||j>=104||!tile.output[j*104+i])return null
  if((nature?.depth??depth)[round(y)*w+round(x)]>actorDepth(i,j))return null
  const height=(anchor-j)/scale-current.jump*.455+current.crouch*8
  return height>(style==='bold'?31:style==='soft'?24:26)?'pat':null
 }
 function actorDepth(i,j){
  const {d,anchor,scale,blend}=actor,n=j*416+i*2,z=tile.zbuf
  const real=max(z[n],z[n+1],z[n+208],z[n+209])*.455
  if((indoor||continuous)&&current.seat&&Number.isFinite(real))return d+.6+real
  return d+3+(1-blend)*max(0,anchor-j)*Math.tan(pitch)/scale+blend*real
 }
 function actorTilt(){return max(shown.bend,shown.orbit?min(1,max(0,(pitch-home.pitch)/.69)):0)}
 // Foot anchor relative to the support centre (x, z, lift). The pelvis
 // folds back 9–12 units in the seated pose, onto the contact surface.
 const seats={
  bed:['bed',41,22,8],sofa:['sofa',-8,24,1],chair:['chair',0,20,3.5],
  bench:['bench',0,-16,1],piano:['pianoBench',0,11,0],desk:['stool',0,11,0],dining:['westSeat',10,0,0]
 }
 function prepareCharacter(){
  const [bx,bz]=furnishing.bed
  const seat=(indoor||continuous&&space.atHome(npc.x,npc.z))&&current.seat?seats[npc.spot]:null
  const t=seat?min(1,current.seat/.8):0
  const support=seat&&furnishing[seat[0]]
  const X=seat?npc.x+t*(hx+support[0]+seat[1]-npc.x):npc.x
  const Z=seat?npc.z+t*(hz+support[1]+seat[2]-npc.z):npc.z
  const [x,y,d,k=zoom]=current.inBed?homeProject(bx-11,40,bz-26):
   project(X,seat?t*seat[3]:water?-water.shallows(npc.x,npc.z):0,Z)
  actor=null
  if(!k||k>6)return
  const scale=min(seat?1.12:current.canopy?.84:1.28,max(.65,k)),factor=k/scale
  const blend=current.inBed?1:max(t,continuous&&npc.spot==='concert'&&current.seat?1:actorTilt())
  const anchor=current.inBed?52:seat?round(88-22*shown.p**3):round(87-blend*(7+26*max(0,shown.p)**3))
  const left=x-round(52*factor),top=y-round(anchor*factor),size=104*factor
  if(left>=w||top>=h||left+size<=0||top+size<=0)return
  actor={left,top,factor,anchor,scale,blend,d,x,y,size}
  const angle=pitch*(.09+.91*blend)
  tile.render(yaw,blend?angle:pitch,scale,current,blend?{
   anchor,blend,range:shown.focal?shown.eye-d:1e10,
   lateral:shown.focal?(x-w/2)/shown.focal:0,slope:shown.focal?(y-h/2)/shown.focal:0
  }:null)
 }
 function character(){
  if(!actor)return
  const {x,y,d,left,top,size,factor,anchor}=actor
  const line=water?project(npc.x,0,npc.z)[1]:y
  water?.reflect(x,line,tile.output,104,52,round((line-top)/factor),0,factor,d-shown.eye)
  for(let j=max(0,-top);j<min(size,h-top);j++)for(let i=max(0,-left);i<min(size,w-left);i++){
   const a=floor(i/factor),b=floor(j/factor),color=tile.output[b*104+a],n=(top+j)*w+left+i
   if(color&&(nature?.depth??depth)[n]<=actorDepth(a,b)){
    if(!indoor&&environment?.rain)rainDepth[n]=actorDepth(a,b)
    if(water)immersed[n]=(top+j-line)/(factor*actor.scale)
    ;(silhouettes??pixels)[n]=actorLight(color)
   }
  }
 }
 const bootPrints=[]
 function tracks(time){
  while(bootPrints.length&&time-bootPrints[0].time>8)bootPrints.shift()
  const last=bootPrints.at(-1)
  if(npc.kind==='walk'&&npc.z>2340&&(!last||hypot(npc.x-last.x,npc.z-last.z)>9)){
   const side=last?-last.side:1,a=npc.turn??0
   if(bootPrints.length>=64)bootPrints.shift()
   bootPrints.push({x:npc.x,z:npc.z,a,side,time})
  }
  const buffer=nature?.depth??depth
  for(const mark of bootPrints){
   const {x,z,a,side}=mark
   if(Math.abs(z-space.crossing)<40)continue
   for(let l=-2;l<=2;l++)for(let r=-1;r<=1;r++){
    const b=side*3+r,[i,j,d]=project(x+cos(a)*b+sin(a)*l,0,z-sin(a)*b+cos(a)*l)
    if(i<0||j<0||i>=w||j>=h||buffer[j*w+i]>d+2)continue
    const k=j*w+i
    pixels[k]=mix(pixels[k],l===2?0xfffff5ef:0xffac7956,.53*(1-(time-mark.time)/8))
   }
  }
 }
 function ball(player,time){
  const {u,v,moving}=player
  const occlusion=nature?.depth??depth
  const trail=player.trail??=[]
  if(!night&&!indoor&&!district&&map!=='01'&&(!continuous||shown.season==='winter')&&moving&&(!trail.length||time-trail.at(-1).time>.065))trail.push({u,v,time})
  while(trail.length&&time-trail[0].time>1.5)trail.shift()
  for(const mark of trail){
   const [x,y,d]=project(mark.u,0,mark.v)
   if(occlusion[y*w+x]>d+3)continue
   const radius=round((1.5-time+mark.time)*2)
   for(let j=-radius;j<=radius;j++)point(x+j,y,0x849cc7)
   point(x-radius,y-1,0xe4fcff)
  }
  const reach=actor&&tile.palm?(player.approach??0):0
  const lift=player.lift??0,tilt=actorTilt()
  const submerged=water?water.shallows(u,v):district?wetFeet(map,u,v,time):0
  const playerProject=player.underBridge?baseProject:project
  let [x,y,d,k=zoom]=playerProject(u,shown.focal?lift/1.25-submerged:0,v)
  if(!k||k>6)return
  if(!shown.focal)y-=lift-round(submerged*k*shown.q)
  if(reach){
   // Preserve the V27 arc. Correct only the difference between its endpoint
   // and the projected palm, including the side view and the return flight.
   const [a,b,z]=tile.palm
   const [ex,ey,ed]=project(npc.x+sin(npc.turn??0)*embrace.front,shown.focal?embrace.lift/1.25-submerged:0,npc.z+cos(npc.turn??0)*embrace.front)
   const angle=pitch*(.54+.46*tilt)
   const center=.46*k*(15*cos(angle)+(1-tilt)*11*sin(angle))
   x+=round(reach*(actor.left+a*actor.factor-ex))
   y+=round(reach*(actor.top+b*actor.factor+center-ey+(shown.focal?0:embrace.lift)))
   d+=reach*(actor.d+.455*z-ed)
  }
  const scale=min(1.28,max(.6,k)),factor=k/scale
  const block=ballTile(player,yaw,pitch,scale,(player.hop??0)/factor,tilt,heights)
  if(water){
   const [,foot]=project(u,0,v)
   water.reflect(x,foot,block,40,20,round(34-10*tilt-max(0,y-foot)/factor),max(0,foot-y),factor,d-shown.eye)
  }
  const left=x-round(20*factor),top=y-round((34-10*tilt)*factor)
  for(let j=max(0,-top);j<min(h-top,40*factor);j++)for(let i=max(0,-left);i<min(w-left,40*factor);i++){
   const color=block[floor(j/factor)*40+floor(i/factor)],n=(top+j)*w+left+i
   if(color&&occlusion[n]<d+max(0,y-top-j)*Math.tan(pitch)*(1-tilt)/k+3+9*tilt){
    if(!indoor&&environment?.rain)rainDepth[n]=d+6
    if(water)immersed[n]=submerged-lift/1.25-heights[floor(j/factor)*40+floor(i/factor)]
    if(district&&submerged&&top+j>=y-submerged*k*.5)continue
    ;(silhouettes??pixels)[n]=actorLight(color)
   }
  }
 }
 // Seed once, not per frame. Far flakes drift slowly and near flakes tumble
 // through faster patches of wind. Analytical motion survives paused tabs.
 let snowSeed=921377
 const random=()=> (snowSeed=snowSeed*16807%2147483647)/2147483647
 const flakes=Array.from({length:max(1,min(330,round(w*h/625)))},()=>{
  const layer=random()**1.7
  return {x:random()*w,y:random()*h,phase:random()*PI*2,
   freq:.42+random()*1.12,layer,fall:5+layer*21+random()*8,
   drift:random()*6-2,sway:2+random()*7,alpha:.29+layer*.54+random()*.16}
 })
 function snowPixel(x,y,opacity){
  if(x<0||x>=w||y<0||y>=h)return
  const k=y*w+x,v=pixels[k],a=1-opacity
  if(engine && (v>>>24)<255){pixels[k]=(round(opacity*255)<<24)|0xfff8eb;return}
  pixels[k]=rgb((v&255)*a+235*opacity,((v>>8)&255)*a+248*opacity,((v>>16)&255)*a+255*opacity)
 }
 function snowfall(time){
  for(const flake of flakes){
   const {phase,freq,layer}=flake,t=time*freq+phase
   const gust=sin(time*.61+flake.y*.006)*15+sin(time*.23+flake.x*.004)*19
   const falling=flake.y+time*flake.fall+sin(t)*2
   const lap=floor(falling/(h+8))
   const y=round(falling-lap*(h+8))-4
   const drift=flake.x+lap*137.5+time*flake.drift+gust*(.24+layer)+sin(t*.87)*flake.sway
   const x=round(drift-floor(drift/(w+6))*(w+6))-3
   const alpha=flake.alpha*(.86+.14*cos(t*1.3))
   snowPixel(x,y,alpha)
   if(layer>.69){snowPixel(x+1,y,alpha*.72);snowPixel(x,y+1,alpha*.59)}
   if(layer>.93){snowPixel(x-1,y,.42);snowPixel(x,y-1,.54)}
  }
 }
 const fall=rainfall(),drops=[]
 let rainDepth,dropCount=0
 function shower(time){
  dropCount=0
  const cover=nature?.depth??depth
  const roof=hasNpc&&current.canopy?umbrellaRoof(current,npc):null
  fall(time,environment,shown,roof,(x,z)=>map==='01'&&meadow.cover(x,z)?8:0,
   (x,y,z,wind,length,age)=>{
    const [u,v,d,k=zoom]=project(x,y,z)
    if(!k||k>4||u<0||u>=w||v<0||v>=h||cover[v*w+u]>d+2)return
    const drop=drops[dropCount]??(drops[dropCount]={});dropCount++
    drop.u=u;drop.v=v;drop.d=d;drop.age=age;drop.k=k
    if(length){
     const [a,b,end]=project(x-wind*length,y+length,z)
     drop.dx=a-u;drop.dy=b-v;drop.dd=end-d
    }
   },(x,y,z,covered)=>{
    if(!water||covered)return
    water.ripple(x,z,time,.28,true)
   })
 }
 function paintRain(){
  const cover=nature?.depth??depth
  for(let i=0;i<dropCount;i++){
   const {u,v,d,age,k,dx,dy,dd}=drops[i]
   if(age>=0){
    if(rainDepth[v*w+u]>d+3)continue
    const r=round(2*k*age),b=v-round(k*2*sin(age*PI))
    snowPixel(u-r,b,.62*(1-age));snowPixel(u+r,b,.48*(1-age));continue
   }
   const n=min(32,max(1,Math.abs(dx),Math.abs(dy)))
   for(let j=0;j<=n;j++){
    const t=j/n,x=u+round(dx*t),y=v+round(dy*t),idx=y*w+x
    if(max(cover[idx],rainDepth[idx])>d+dd*t)continue
    snowPixel(x,y,min(.62,k*.41)*(1-t))
   }
  }
 }
 // Light world pixels before the sky composite, so mist, cloud edges and
 // objects against the sky all use the same distance and honour occlusion.
 const lunar=continuous||map==='01'?Float32Array.from({length:1024},(_,i)=>sin(i*PI/512)):null
 function landscape(time,dark){
  // Blue snow is authored for moonlight; pasture is authored for daylight.
  // Crossfade their lighting, rather than changing the exposure at a map border.
  const spring=continuous?space.ramp((shown.v-1340)/940):Number(day)
  const sunWash=(1-spring)*(1-dark),moonWash=spring*dark
  const light=sunWash+moonWash,distances=nature?.depth??depth
  const backdrop=shown.focal?sky?.(shown,time):null
  const {dawn=0,dusk=0,cloud=0,wet=0,rain=0}=environment??{}
  const low=environment?.lowSun??0
  const warm=dawn+dusk,inPasture=(map==='01'||continuous&&spring===1)&&!!environment
  if(!light&&!backdrop&&!warm&&!cloud&&!wet&&!low)return
  const mist=mix(0xffebd8c9,0xff634638,dark)
  const overcast=cloud===1&&wet===1
  const groundMist=min(.63,70/750)*(.84*rain+.56*dawn)
  const origin=shown.eye-shown.focal/zoom
  const tick=time*512/PI
  for(let i=0;i<pixels.length;i++){
   const distance=backdrop?origin-distances[i]:0
   if(distance>=740||!pixels[i]){
    if(backdrop)pixels[i]=backdrop[i]
    continue
   }
   let color=pixels[i]
   if(light){
    const r=color&255,g=color>>8&255,b=color>>16&255
    if(inPasture&&cloud===1){
     // Fully covered sky: no moon shafts or specular river highlights.
     const moon=rgb(5+r*.107,9+g*.245,27+b*.36+g*.2)
     color=light===1?moon:mix(color,moon,light)
    }else if(!inPasture){
     const daylight=rgb(r*1.13+g*.19+12,g*1.1+b*.09+13,b*.92+g*.1+12)
     const moon=rgb(5+r*.107,9+g*.245,27+b*.36+g*.2)
     const tone=continuous?(spring===0?daylight:mix(daylight,moon,moonWash/light)):
      day?rgb(6+.24*r,13+.33*g,33+.41*b+.19*g):daylight
     color=mix(color,tone,light)
    }else{
     // Reconstruct the blade or stream in world space from its eye depth.
     // Silver edges move with the cloud gaps, never with the camera.
     let x,z
     if(shown.focal){
      const ray=shown.eye-distances[i],side=(i%w-shown.cx)/shown.focal
      const forward=(floor(i/w)-shown.cy)*shown.p/shown.focal-shown.q
      x=shown.x+ray*(shown.c*side+shown.s*forward);z=shown.z+ray*(shown.c*forward-shown.s*side)
     }else{
      const side=(i%w-shown.ox)/zoom,forward=(floor(i/w)-shown.oy)/(zoom*shown.p)
      x=side*shown.c+forward*shown.s;z=forward*shown.c-side*shown.s
     }
     const beam=max(0,.43+.42*lunar[(x*4.24+z*2.28-tick*.31)&1023]+.28*lunar[(z*7.01-x*1.79+tick*.17+256)&1023])*(1-cloud)
     const rim=max(0,g-107)*beam
     const river=b>r*1.24&&b>g*.79&&(!continuous||Math.abs(z-space.crossing)<180&&meadow.openWater(x,z-space.FIELD,shown.season==='winter'))
     const silver=river?max(0,sin(x*.18+time+2*sin(z*.46))-.47)*beam*125:0
     const moon=rgb(5+r*.107+rim*.28+silver,9+g*.245+rim*.63+silver,27+b*.36+g*.2+rim*.54+silver)
     color=light===1?moon:mix(color,moon,light)
    }
   }
   if(warm||cloud||wet){
    const r=color&255,g=color>>8&255,b=color>>16&255
    if(overcast){
     color=rgb(r*.498+11.8,g*.525+17.2,b*.539+g*.136+27.6)
    }else{
     if(warm){
      const lit=max(0,g-105)
      const glow=dusk>dawn?rgb(r*.89+g*.32+lit*.46+16,g*.57+lit*.25+10,b*.66+33):
       rgb(r*.93+g*.36+19,g*.84+12,b*.83+38)
      if(continuous&&shown.season==='winter'&&dusk>dawn&&b>g&&g>94){
       const twilight=rgb(r*.86+g*.32+16,g*.78+13,b*.88+19)
       color=mix(color,twilight,dusk*(1-cloud)*.86)
      }else color=mix(color,glow,warm*(1-cloud)*(b>g?.42:.9))
     }
     if(cloud)color=mix(color,rgb(r*.57+14,g*.61+17,b*.63+g*.2+24),cloud*.86)
     if(wet)color=mix(color,0xff361b0b,wet*.21)
    }
    if(environment?.fog>.01)color=mix(color,mist,environment.fog*(backdrop?min(.84,max(.06,(distance+100)/410)):.14))
    if(rain||dawn)color=mix(color,mist,backdrop?min(.63,max(0,(distance+70)/750))*(.84*rain+.56*dawn):groundMist)
   }
   if(environment?.snowCover>.002&&distance<340&&map!=='25'&&map!=='grove'){
    // Reconstruct the surface point from the depth buffer. Snow settles on
    // upward-facing patches, not a dither pattern attached to the screen.
    const u=i%w,v=floor(i/w),d=distances[i]
    const side=shown.focal?(u-shown.cx)*(shown.eye-d)/shown.focal:(u-shown.ox)/zoom
    const along=shown.focal?(shown.eye-d)*((v-shown.cy)/shown.focal*shown.p-shown.q):d*shown.q+(v-shown.oy)*shown.p/zoom
    const X=floor(((shown.x??0)+side*shown.c+along*shown.s)/4),Z=floor(((shown.z??0)+along*shown.c-side*shown.s)/4)
    const salt=(Math.imul(X,73856093)^Math.imul(Z,19349663))>>>0
    const slope=Math.abs((distances[i+1]??d)-d)+Math.abs((distances[i+w]??d)-d)
    const amt=environment.snowCover*(.23+.36*(salt%251)/251)*max(0,1-slope*.15)*min(1,(340-distance)/120)
    color=mix(color,0xfffbeadb,amt*(1-.72*dark))
   }
   if(environment?.flash>.01)color=mix(color,0xffffead6,.32*environment.flash)
   if(low>.004)color=mix(color,0xff7648bd,low*(shown.season==='winter'?.075:.14))
   if(distance>285){
    const t=min(1,(distance-285)/455)
    let fog=backdrop[i]
    if(warm)fog=mix(fog,dawn>dusk?0xff9e8598:0xff7656a6,warm*.65)
    if(cloud)fog=mix(fog,0xffab8b6d,cloud*.72)
    color=mix(color,fog,t*t*(3-2*t))
   }
   pixels[i]=color
  }
 }
 // Project the long axis of each cast shadow on the same ground as its
 // owner. Reject foreground geometry and keep the contact end anchored.
 function castShadow(x,z,radius,height,lift){
  const {sun,sunlight}=environment
  const stretch=1/max(.38,sun.y),dx=-sun.x*stretch,dz=sun.z*stretch
  const y=map==='01'?6:0,base=lift*stretch
  const [u,v,d,k=zoom]=project(x-sun.x*base,y,z+sun.z*base)
  const [a,b,e,l=zoom]=project(x-sun.x*base+dx*height,y,z+sun.z*base+dz*height)
  if(!k||!l||k>4||l>4)return
  const pad=radius*max(k,l),cover=nature?.depth??depth
  const squash=shown.focal?max(.08,min(1,shown.y*k/shown.focal)):shown.p
  const X=a-u,Y=(b-v)/squash,len=X*X+Y*Y||1
  const power=(water?.12:.33)*sunlight
  for(let j=max(0,floor(min(v,b)-pad*squash));j<min(h,max(v,b)+pad*squash);j++){
   const V=(j-v)/squash
   for(let i=max(0,floor(min(u,a)-pad));i<min(w,max(u,a)+pad);i++){
    const U=i-u,t=max(0,min(1,(X*U+Y*V)/len)),n=j*w+i
    if(cover[n]>d+(e-d)*t+radius+8)continue
    const r=radius*(k+(l-k)*t)*(.58+.42*t)
    const f=1-((U-t*X)**2+(V-t*Y)**2)/(r*r)
    if(f>0)pixels[n]=mix(pixels[n],0xff482616,power*min(1,2*f))
   }
  }
 }
 function shadows(players){
  if(!environment?.sunlight)return
  if(hasNpc)castShadow(npc.x,npc.z,17,41,current.jump*.455)
  for(const p of players)castShadow(p.u,p.v,8,11,(p.lift??0)/1.25)
 }
 function actorLight(color){
  if(!environment)return color
  if(environment.lowSun)color=mix(color,0xff9ad6ff,.12*environment.lowSun)
  if(environment.cloud)color=mix(color,0xff775143,.22*environment.cloud)
  if(environment.dusk||environment.dawn)color=mix(color,environment.dusk?0xff515aff:0xff769eff,.14*(environment.dawn+environment.dusk)*(1-environment.cloud))
  if(night)return mix(color,0xffed9363,.085*environment.dark)
  return day?mix(color,0xff612816,.22*environment.dark*(continuous?day:1)):color
 }
 function draw(camera,time,players,lights,burst,clock=time,resident,lanterns){
  now=time
  if(continuous){
   indoor=space.indoors(camera.u,camera.v)
   day=space.ramp((camera.v-1340)/940)
   hasNpc=!!resident&&resident.kind!=='bath'
   tile=resident&&(space.indoors(resident.x,resident.z)||environment.season!=='winter')?(uniformTile??=characterTile('uniform')):baseTile
  }
  npc=(indoor||continuous)&&resident?resident:originNpc
  const intention=indoor||continuous?resident:outing(map,environment,clock,resident?.forced)
  current=!hasNpc?{kind:'off',key:'off'}:mind.update(time,players,burst,clock,intention)
  if(indoor&&(resident?.umbrella||!continuous&&resident?.z>=147&&resident.x>=32&&environment?.rain>.15&&resident.kind!=='paint'))current=shelter(current,1)
  else if(!indoor&&hasNpc&&intention?.spot!=='concert'&&(intention?.umbrella||environment?.rain))current=shelter(current,intention?.umbrella?1:environment.rain)
  if(current.held)players=players.filter(p=>!p.carried)
  const dim=(indoor||continuous)?bedroomLight(time,npc.kind==='sleep'&&npc.spot==='bed'):0
  const closed=(indoor||continuous)&&npc.kind==='bath'
  if(indoor||continuous)camera={...camera,privateBath:closed,sleepLighting:dim>0}
  update(camera,time,players,burst)
  if((indoor||continuous)&&closed&&(!ready||!shown.privateBath)){
   // Never composite a stale cutaway while the worker replaces its frame.
   actor=null;pixels.fill(0xff291827);ctx.putImageData(image,0,0);return false
  }
  if(!ready||(indoor||continuous)&&shown.privateBath!==closed)return false
  if(!water)pixels.set(cache)
  const dark=environment?.dark??(day?0:1)
  if(continuous){
   indoor=space.indoors(shown.u,shown.v)
   nature=shown.v>750?grass:null
   if(nature){
    const offset=space.FIELD,shift=shown.q*shown.c*offset
    // Grass roots are projected once per displayed terrain frame, not per wind tick.
    if(meadowSource!==shown){
     meadowSource=shown
     meadowView={...shown,v:shown.v-offset,z:shown.z-offset,ox:shown.ox-shown.zoom*shown.s*offset,oy:shown.oy+shown.zoom*shown.p*shown.c*offset,eye:shown.eye-shift,worldMeadow:true}
    }
    const local=meadowView
    const localProject=(x,y,z)=>{const [a,b,d,k]=project(x,y,z+offset);return [a,b,d-shift,k]}
    const buf=nature.depth
    for(let i=0;i<depth.length;i++)buf[i]=depth[i]-shift
    const bodies=players.map(p=>({...p,v:p.v-offset}))
    if(hasNpc&&npc.z>1536)bodies.push({id:'resident',u:npc.x,v:npc.z-offset,moving:npc.kind==='walk',facing:npc.turn})
    nature.draw(time,local,bodies,localProject,buf,environment)
    const activity=space.ramp((shown.v-2220)/480)
    if(activity)nature.details(time,local,localProject,buf,dark,environment,activity)
    for(let i=0;i<depth.length;i++)buf[i]+=shift
   }
  }else if(plants)plants.draw(time,shown,players,baseProject,depth,environment)
  else if(nature&&!engine)nature.draw(time,shown,players,project,depth,environment)
  if(indoor)house.light(pixels,environment,w,time)
  else if(!night)landscape(time,dark)
  if(night){
   const backdrop=sky(shown,time)
   if(water)pixels.set(backdrop??cache)
   else if(backdrop)for(let i=0;i<pixels.length;i++){
    const fade=(shown.eye-(nature?.depth??depth)[i]-shown.focal/zoom-85)/310
    pixels[i]=!pixels[i]?backdrop[i]:mix(pixels[i],backdrop[i],min(1,max(0,fade)))
   }
   // Sparkle only on bright sky texels. The highlights travel with the
   // projected sky, not a row of screen-space stars stuck to the camera.
   if(dark&&!(environment?.cloud>.5))for(let j=1;j<min(h-1,shown.horizon);j+=3)for(let i=1;i<w-1;i+=3){
    const color=pixels[j*w+i]
    if((color&255)<227||((color>>8)&255)<212)continue
    const pulse=max(0,sin(time*1.6+((color>>12)&15)))**5
    if(pulse>.1)glow(i,j,land?0xffca53:0xb4ccff,land?4:2,land?.048*pulse:.36*pulse*dark)
   }
   if(land)for(let i=0;i<60;i++){
    const [x,y]=project(310*sin(i*8.3)+7*sin(time+i),7+3*sin(i+time),250*cos(i*2.7)+40)
    glow(x,y,0xffdd89,2.7,max(0,sin(time*1.2+i))**4)
   }
   if(water&&dark>.5&&environment?.cloud<.78&&clock%18<1.6){
    const f=(clock%18)/1.6
    for(let i=0;i<26;i++){
     const a=f-i*.015;if(a<0)continue
     const x=round(w*(.17+.43*a)),y=round(shown.horizon*(.1+.65*a))
     if(y>=0&&y<shown.horizon)glow(x,y,0xfff5e6,i?1.3:3,(1-i/26)*.88)
    }
   }
   for(let i=wishes.length-1;i>=0;i--){
    const a=wishes[i],t=(time-a.start)/2
    if(t>1){wishes.splice(i,1);continue}
    for(let j=0;j<24;j++){
     const f=t-j*.008;if(f>=0)glow(a.x+f*w*.27,a.y+f*f*h*.29,0xffeab7,j<2?3:1.4,(1-j/24)*(1-t))
    }
   }
   silhouettes?.fill(0)
   if(water){
    environment.gulls(shown,time,pixels,environment)
    shadows(players)
   }
   water?.draw(pixels,time,0,players,project,shown)
  }else if(indoor){
   const contact=(x,z,r)=>{
    const [u,v,d]=project(x,0,z),radius=r*zoom
    for(let j=-round(radius*.5);j<=radius*.5;j++)for(let i=-round(radius);i<=radius;i++){
     const f=1-(i*i+4*j*j)/(radius*radius),k=(v+j)*w+u+i
     if(mix&&f>0&&u+i>=0&&u+i<w&&depth[k]<=d+r)pixels[k]=mix(pixels[k],0xff240e29,.47*f)
    }
   }
   if(!closed&&!current.inBed)contact(npc.x,npc.z,16)
   for(const player of players)contact(player.u,player.v,10)
   house.animate(time,environment?.hour??12,homeProject,(u,v,d,color)=>{
    const stamp=zoom>1.41?3:2
    for(let i=u;i<u+stamp&&i<w;i++)for(let j=v;j<v+stamp&&j<h;j++){
     if(i>=0&&j>=0&&depth[j*w+i]<=d+2)pixels[j*w+i]=color
    }
   },resident)
   for(const [x,y,z,color,r] of lamps){
    if(closed&&x<hx-270)continue
    const power=lampPower(x-hx,z-hz,dim)
    if(!power)continue
    const [u,v,d]=project(x,y,z)
    if(depth[v*w+u]>d+8)continue
    glow(u,v,color,r,power*(.27+.18*dark)*(1+.05*sin(time*3+x)))
   }
  }else if(district){
   for(const [x,y,z,c,r] of lamps){const [u,v,d,k=zoom]=baseProject(x,y,z);if(k>0&&depth[v*w+u]<=d+8)glow(u,v,c,r*k,.56*dark)}
  }else if(day&&!continuous){
   nature.details(time,shown,project,nature.depth,dark,environment)
  }else{
  lamps.forEach(([x,y,z,color,r],i)=>{
   const [u,v,d,k=zoom]=project(x,y,z)
   if(!k||k>zoom*1.7||depth[v*w+u]>d+(r>10?8:4))return
   const strength=lampPower(x-hx,z-hz,dim)
   if(!strength)return
   const lit=i%12<lights%12||burst<3
   const candle=map==='25'&&r<10
   const power=candle?.26+.11*sin(i*3.7+time*1.8)+.06*cos(i*.5-time*2.6):.32+.14*sin(i+time*3)
   glow(u,v,color,min(45,r*k/zoom)*(lit?1.3:1),strength*(power+(lit?.17:0))*(.08+.92*dark))
  })
  const [u,v,D,K=zoom]=project(0,170,0)
  if((!continuous||shown.season==='winter')&&K>0&&K<5&&(!shown.focal||!(depth[v*w+u]>D+5))){
  glow(u,v,0xffbc32,27,(.44+.12*cos(time*3))*(.12+.88*dark))
  for(let y=-12;y<=12;y++)for(let x=-12;x<=12;x++){
   if(hypot(x,y)<K*(8+3.2*cos(5*Math.atan2(x,-y))))point(u+x,v+y,y>1?0xffb62f:0xfff79c)
  }
  glow(u,v,0xfff5b5,7,.64)
  }
  }
  if(continuous&&!indoor&&(shown.v< -900||npc.spot==='concert')){
   house.animate(time,environment.hour,homeProject,(u,v,d,col)=>{
    if(u>=0&&u<w&&v>=0&&v<h&&depth[v*w+u]<=d+2)pixels[v*w+u]=col
   },resident)
  }
  if(details)details(clock,players,environment??{hour:12},baseProject,(u,v,d,c,r,k)=>{
   const size=min(23,max(1,round(r*(k??zoom)))),half=size>>1
   if(u< -size||v< -size||u>=w+size||v>=h+size)return
   const col=actorLight(rgba(c))
   for(let j=max(0,v-half);j<min(h,v-half+size);j++)for(let i=max(0,u-half);i<min(w,u-half+size);i++){
    if(water||(nature?.depth??depth)[j*w+i]<=d+2)pixels[j*w+i]=col
   }
  },lanterns)
  if(continuous&&shown.season==='winter'&&!indoor)tracks(time)
  if(!night&&!indoor)shadows(players)
  if(!indoor&&environment?.rain){
   rainDepth??=new Float32Array(w*h);rainDepth.fill(-Infinity)
   shower(time)
  }
  if(!engine){
   if(closed||!hasNpc)actor=null
   else if(hasNpc)prepareCharacter()
   const byDepth=players.slice().sort((a,b)=>project(a.u,0,a.v)[2]-project(b.u,0,b.v)[2])
   const npcDepth=project(npc.x,0,npc.z)[2]
   for(const p of byDepth)if(project(p.u,0,p.v)[2]<npcDepth)ball(p,time)
   if(hasNpc)character()
   for(const p of byDepth)if(project(p.u,0,p.v)[2]>=npcDepth)ball(p,time)
  }
  if(dim)shadeRooms(dim,dark)
  // Keep the local locator visible even behind tall trees.
  for(const p of players)if(p.local&&p.cuddle==null){
   const [x,y,d,k=zoom]=(p.underBridge?baseProject:project)(p.u,0,p.v)
   if(p.underBridge&&Math.abs(p.v+8)<21||shown.focal&&(nature?.depth??depth)[y*w+x]<=d+3)continue
   const top=y-2*(round(8*k)-round(p.squeeze??0))-(p.hop??0)-(p.lift??0)-5
   for(let j=0;j<3;j++)for(let i=j-2;i<=2-j;i++)point(x+i,top+j,0xffdf62)
  }
  if(water){
   water.surface(pixels,time,0,environment)
   for(let i=0;i<pixels.length;i++)if(silhouettes[i])pixels[i]=water.immerse(pixels,i,silhouettes[i],immersed[i],time)
  }
  if(!indoor&&environment?.rain)paintRain()
  if(!indoor&&map!=='starry'&&environment)weatherEffects({air:environment,time,project,camera:shown,players,map,w,h,pixels,depth:nature?.depth??depth,streaks:false,
   paint(x,y,d,color){if(!environment.rain||rainDepth[y*w+x]<=d+2)pixels[y*w+x]=color}})
  if(!day&&!night&&!indoor&&!environment)snowfall(time)
  for(let i=0;i<6;i++){
   const t=burst-i*.34
   if(t<0||t>1.4)continue
   for(let j=0;j<42;j++){
    const r=(1-Math.exp(-3*t))*(27+j%2*13),x=w*(i%2?.72:.28)+cos(j*PI/21)*r,y=h*(.16+i%3*.08)+sin(j*PI/21)*r+t*t*17
    glow(x,y,palette[i%5],4,.9)
   }
  }
  ctx.putImageData(image,0,0)
  return true
 }
 return {draw,project,pick,hit,playerScale:(v,u)=>project(u,0,v)[3]??zoom,sync:mind.sync,react:mind.react,get ready(){return ready},get yaw(){return yaw??home.yaw},dispose(){disposed=true;engine?.dispose();worker?.terminate()},visible:(x,y,d)=>depth[y*w+x]<d+6}
}
