import {HOME,FIELD,woods,lights,hill,steps,trail,trailWidth,pathEnd,readingSpot,sideStreet,gateZ,crossing,thaw,ramp,worldHeight} from './world-space.js'
import {refuge,residenceModel,townMaterial} from './town.js'
import {drawSlopes} from './meadow.js'
const {abs,min,max,sin,cos,round,floor,imul,hypot}=Math
const rgb=(r,g,b)=>0xff000000|min(255,r)|(min(255,g)<<8)|(min(255,b)<<16)
const mix=(a,b,t)=>rgb((a&255)*(1-t)+(b&255)*t,(a>>8&255)*(1-t)+(b>>8&255)*t,(a>>16&255)*(1-t)+(b>>16&255)*t)
function random(a,b){let h=imul(a,374761393)^imul(b,668265263);h=imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296}
// Cobble joints continue past the last houses. Along the footpath the same
// stone coursing gradually gives way to gravel, paired ruts and grass edges.
function paving(x,z,dx,width,noise,patch,thawed){
 const row=floor(z/8),u=x+(row&1)*8,joint=!(z%8)||!(u%16)
 const wear=sin(x*.21+z*.067)+.35*cos(x*.83-z*.32)
 const grit=(noise-.5)*14+patch*3+wear*2
 const seam=(joint?-18:random(floor(u/16),row)*12-5)+grit*.55
 const drift=abs(dx)>width-3?-13:abs(dx)>width-5?8:0
 const setts=rgb(120+seam+drift,148+seam+drift,209+seam*.7+drift)
 const rut=abs(abs(dx)-width*.5)<width*.15+wear? -7:0
 const snow=rgb(114+grit+rut,146+grit+rut,193+grit+rut)
 const mud=grit+rut+((x*7+z*29)%31===0?19:0)
 const gravel=rgb(190+mud,152+mud,99+mud*.9)
 const bare=mix(snow,gravel,thawed)
 const verge=ramp((abs(z)-480)/195)
 return mix(setts,bare,verge)
}
const sample=(data,x,z)=>data[((z+512)&1023)*1024+((x+512)&1023)]
export function compose({bake,model,season='winter'}){
 const winter=season==='winter',autumn=season==='autumn'
 const plaza=bake('25',false,false,season),field=bake('01',false,false,season),house=bake('home',false,true,season)
 const objects=plaza.objects.filter(o=>abs(o.x)<512&&abs(o.z)<512&&!(abs(o.x)>440&&sideStreet(o.x,o.z)<12))
 const lamps=plaza.lamps.concat(house.lamps.map(([x,y,z,...rest])=>[x+HOME.x,y,z+HOME.z,...rest]))
 for(const obj of house.objects)objects.push({...obj,x:obj.x+HOME.x,z:obj.z+HOME.z})
 for(const obj of field.objects)if(abs(obj.x)<512&&abs(obj.z)<512)objects.push({...obj,z:obj.z+FIELD})
 const pines=[...new Set(plaza.objects.filter(o=>abs(o.x)>520||abs(o.z)>520).map(o=>o.sprite))]
 // The pine generator already uses the same season as the surrounding town.
 for(const {x,z,type} of woods)objects.push({x,z,sprite:pines[type%pines.length],rise:round(hill(x,z))})
 // Stable footprints in the ground tiles keep the forest rooted even at low angles.
 const shade=new Map()
 for(const {x,z,r} of [...woods,...lights]){
  for(let a=(x-24)>>7;a<=(x+46)>>7;a++)for(let b=(z-25)>>7;b<=(z+36)>>7;b++){
   const k=b*256+a;if(!shade.has(k))shade.set(k,[]);shade.get(k).push({x,z,r})
  }
 }
 const brush=[0,1,2,3,4,5].map(i=>model(dot=>{
  const green=i>=3
  for(let n=0;n<85;n++){
   const theta=n*2.4,r=random(i,n)*15,x=sin(theta)*r,z=cos(theta)*r,h=round((15-r*.62)*(.5+random(n,i)*.55))
   for(let j=0;j<h;j++){
    const k=j/h,u=round(x*(.6+k*.5)),v=round(z*(.7+k*.48))
    const bloom=green&&!autumn&&j===h-1&&n%9===0
    const c=green&&autumn?(k>.65?0xd68231:0x8c5425):bloom?i%2?0xffcb5c:0xffebe9:green?k>.77?0xaac84d:k>.36?0x629641:0x38633a:k>.75?0xe0edf6:k>.5?0x87a0c6:0x3e5676
    dot(u,j,v,c);if(!green||bloom)dot(u+1,j,v,c)
    if(!green&&n%13===0&&j===h-2)dot(u,j,v+1,0xb84135)
   }
  }
 }))
 for(let i=0;i<630;i++){
  const z=round(-1100+random(i,11)*3630),x=round(trail(z)+(i%2?-1:1)*(36+random(i,12)**2*410))
  if(z>1650&&random(i,27)<thaw(z)*.76||abs(z)<510||abs(z-1070)<94&&x> -80&&x<463||abs(x)>475||abs(x-trail(z))<trailWidth(z)+14)continue
  objects.push({x,z,sprite:brush[(winter?0:3)+i%3],rise:round(hill(x,z))})
 }
 const lamp=model(put=>{
  for(let h=0;h<=67;h++){
   const a=h<6?5:h<43?2:h<47?5:h<59?6:round((67-h)*1.06)
   for(let i=-a;i<=a;i++)for(let j=-a;j<=a;j++){
    const lit=h>=47&&h<59&&abs(i)<6&&abs(j)<6
    if(!lit&&h>=47&&h<59&&abs(i)+abs(j)<12)continue
    put(i,h,j,lit?h<50?0xffb35b:0xffecae:h>61?0xf7f7ef:h===42||h===46?0xb07240:i+j<0?0x30283c:0x524457)
   }
  }
 })
 for(const {x,z} of lights){const rise=round(hill(x,z));objects.push({x,z,sprite:lamp,rise});lamps.push([x,54+rise,z+6,0xffae45,23])}
 // A low, jumpable woodshed roof meets the front steps of a full-sized
 // alpine refuge. Both are rooted in the same flattened part of the slope.
 const {x:rx,z:rz,size:{w:rw,d:rd}}=refuge
 objects.push({x:rx,z:rz,sprite:residenceModel(townMaterial(model,season),refuge),rise:37})
 objects.push({x:rx,z:rz,sprite:model(dot=>{
  for(let i=-rd;i<=rd;i++)for(let j=-rw;j<=rw;j++){
   const edge=abs(i)===rd||abs(j)===rw
   for(let h=edge?0:36;h<=37;h++)dot(i,h,j,h===37?0xdbedff:h%8===0||(i+j+(h>>3)*7)%17===0?0x423b4a:0x736578)
  }
 })})
 for(const j of [-45,45])lamps.push([rx-rd-6,88,rz+j,0xffb555,25])
 for(const {x,z,w,d,h} of steps){
  const deck=model(dot=>{
   const shed=h===40
   for(let i=-w;i<=w;i++)for(let j=-d;j<=d;j++){
    const frame=abs(i)===w||abs(j)===d
    if(frame)for(let y=0;y<h;y++){
     const logs=shed&&abs(j)===d&&abs(i)<37&&y>4&&y<36
     const cut=(i+40+((y>>3)&1)*4)%8-4,b=(y%8)-4
     const c=logs?cut*cut+b*b>14?0x442831:cut*cut+b*b<4?0x945434:0xc38952:y%8===0?0x482638:i===-w?0x633835:0x88543d
     dot(i,y,j,c)
    }
    const top=shed?worldHeight(x+i,z+j):h
    for(let y=frame?h:top;y<=top;y++){
     const snowy=winter&&(abs(j)>34+sin(i*.15)*3||shed&&abs(i)>39)
     dot(i,y,j,y<top?0x613e37:snowy?0xd1e5fa:j%8===0?0x633931:random(i,j)>.4?0xb4764c:0xc48958)
    }
   }
  });objects.push({x,z,sprite:deck})
 }
 // Keep the rest stop and its collision footprint fixed across seasons.
 const restStop=model(dot=>{
  if(winter){
   // A snow-capped stump and a flask use the summer basket's footprint.
   for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
    const r=hypot(i,j)
    if(r>9+.6*sin(i+j))continue
    for(let y=0;y<=12;y++)if(r>7||y===12)dot(i-24,y,j-6,y===12?0xb78556:i%3?0x754738:0x55383a)
    if(r>5)dot(i-24,13,j-6,0xe2f2ff)
    if(r<3)for(let y=13;y<=23;y++)dot(i-24,y,j-6,y>=21?0xeac994:i<0?0xa63830:0x793333)
   }
   return
  }
  for(let x=-31;x<=31;x++)for(let z=-18;z<=18;z++){
   const i=x+round(z*.14),j=z-round(x*.14)
   const check=(floor(i/6)&1)+(floor(j/6)&1)
   const edge=abs(x)>28||abs(z)>16
   dot(i,1,j,edge?0xfbe7bb:[0xa13e36,0xdf7962,0xffdfb3][check])
   if(abs(x)===31&&z%2)dot(i+Math.sign(x)*2,1,j,0xe8c690)
  }
  for(let i=-8;i<=8;i++)for(let j=-5;j<=5;j++)for(let y=2;y<12;y++){
   if(abs(i)===8||abs(j)===5||y===11)dot(i-24,y,j-6,y===11?0xf7be67:(i+j+y)%2?0x945439:0xc07c44)
  }
  for(let i=-7;i<=7;i++)for(let j=0;j<2;j++)dot(i-24,11+8*Math.sqrt(1-(i/7)**2),j-6,0x784935)
  for(let i=14;i<25;i++)for(let j=3;j<11;j++)for(let y=2;y<=5;y++)dot(i,y,j,y===5?0x274e58:y===2?0x693b37:0xffe2a9)
  for(let i=16;i<23;i++)dot(i,6,6,0xd6ac5d)
 })
 objects.push({...readingSpot,sprite:restStop})
 const chunks=new Map(),cache=new Map()
 for(const o of objects){const key=floor(o.z/128)*256+floor(o.x/128);if(!chunks.has(key))chunks.set(key,[]);chunks.get(key).push(o)}
 function chunk(a,b){
  const key=b*256+a
  if(cache.has(key))return cache.get(key)
  const colors=new Uint32Array(128*128)
  for(let j=0,k=0;j<128;j++){
   const z=b*128+j,centre=trail(min(z,pathEnd)),width=trailWidth(z),thawed=winter?0:1
   const plazaZ=1-ramp((abs(z)-433)/76),bank=ramp((abs(z-crossing)-26)/10)
   for(let i=0;i<128;i++,k++){
    const x=a*128+i,u=x-HOME.x,v=z-HOME.z
    if(abs(z)<434&&abs(x)<430){colors[k]=sample(plaza.terrain,x,z);continue}
    const n=random(x,z),patch=sin(x*.036+z*.017)+cos(z*.041-x*.008)+.4*sin(x*.153-z*.126)
    const noise=patch*6+n*9+8*cos(z*.015+x*.012),snow=rgb(148+noise,180+noise,217+noise*.69)
    if(u>=-400&&u<=270&&v>=-323&&v<=395){
     const c=sample(house.terrain,u,v)
     if(c!==0xff311a25){
      colors[k]=c
      if(v<=285||abs(x)>25)continue
      // Carry the actual garden paving from its fork through the open gate.
      const joint=(x+floor(z/10)*8)%17===0||z%10===0
      const stone=joint?0xff6b8cb0:rgb(225+noise,183+noise,138+noise)
      colors[k]=mix(colors[k],stone,ramp((18+patch-abs(x))/4))
      continue
     }
    }
    const grass=autumn?rgb(172+noise,133+noise,58+noise*.6):rgb(83+noise,144+noise,64+noise*.6)
    let c=winter?snow:grass
    // Never sample the wrapped southern outcrop or river on the north approach.
    if(z>=FIELD-512){
     const growth=ramp((z-(FIELD-512)+patch*21)/120)
     c=mix(c,sample(field.terrain,x,z-FIELD),growth)
    }
    const spur=abs(z-1070)+max(0,centre-x,x-100)
    if(spur<23)c=mix(c,paving(x,z,z-1070,17,n,patch,thawed),ramp((19+patch-spur)/5))
    if(z>=gateZ&&z<=pathEnd+28&&abs(z)>430){
     const dx=x-centre,path=z>pathEnd?hypot(dx,z-pathEnd):abs(dx)
     const edge=ramp((width+patch*1.5+n*3+2-path)/5)*bank
     if(edge){
      let stone=paving(x,z,dx,width,n,patch,thawed)
      if(winter&&z>1250){
       const pressed=ramp((z-1250)/900)
       const groove=abs(dx+patch*1.3+sin(z*.061)*2)
       const wear=sin(z*.52+dx*.21)*3+sin(z*.18-dx*.38)*4+n*12
       const tint=wear+patch*3+(groove>width*.7?12:0)-(abs(groove-5)<1.8?12:0)
       stone=mix(stone,rgb(143+tint,164+tint,192+tint),pressed)
      }
      if(z<gateZ+130){
       const joint=(x+floor(z/10)*8)%17===0||z%10===0
       const porch=joint?0xff6b8cb0:rgb(225+noise,183+noise,138+noise)
       stone=mix(porch,stone,ramp((z-gateZ)/125))
      }
      c=mix(c,stone,edge)
     }
    }
    if(abs(x)>424&&abs(z)<350){
     const distance=sideStreet(x,z)
     if(distance<7)c=mix(c,paving(x,z,distance+16,16,n,patch,0),ramp((5-distance)/6))
    }
    const plazaMix=plazaZ*ramp((480-abs(x))/50)
    if(plazaMix)c=mix(c,sample(plaza.terrain,x,z),plazaMix)
    colors[k]=c
   }
  }
  for(const tree of shade.get(key)??[]){
   const x=tree.x-a*128,z=tree.z-b*128
   for(let j=max(0,z-20);j<min(128,z+30);j++)for(let i=max(0,x-22);i<min(128,x+42);i++){
    const along=(i-x)*.83+(j-z)*.56,side=(j-z)*.83-(i-x)*.56
    const cover=max(0,1-((along-7)/28)**2-(side/15)**2)
    if(cover)colors[j*128+i]=mix(colors[j*128+i],0xff764123,cover*.42)
   }
  }
  if(cache.size>=200)cache.delete(cache.keys().next().value)
  cache.set(key,colors);return colors
 }
 let lastA,lastB,data
 function color(x,z){const a=x>>7,b=z>>7;if(a!==lastA||b!==lastB){lastA=a;lastB=b;data=chunk(a,b)}return data[(z&127)*128+(x&127)]}
 function render(cam,w,h,cache,depth){
  const {s,c,p,q,cx,cy,ox,oy,zoom,focal,eye}=cam
  // The flat floor and the hill mesh sample the very same tiles; the ridge
  // has exact zero altitude at each seam. The field remains perfectly flat.
  for(let j=0;j<h;j++){
   const ray=focal?(j-cy)/focal:0,range=focal?cam.y/(p+ray*q):0,k=j*w
   if(focal&&(range<5||range>cam.far)){cache.fill(0,k,k+w);depth.fill(-Infinity,k,k+w);continue}
   const scale=focal?range/focal:1/zoom,f=focal?range*(p*ray-q):(j-oy)*scale/p
   const x=(focal?cam.x:0)+s*f-(focal?cx:ox)*c*scale,z=(focal?cam.z:0)+c*f+(focal?cx:ox)*s*scale
   for(let i=0;i<w;i++)cache[k+i]=color(round(x+i*c*scale),round(z-i*s*scale))
   depth.fill(focal?eye-range:q*f,k,k+w)
  }
  if(cam.v> -330&&cam.v<3320)drawSlopes(cam,w,h,null,cache,depth,{height:hill,color})
  const reach=focal?890:max(w,h)/zoom*.85+180,visible=[]
  for(let b=floor((cam.v-reach)/128);b<=floor((cam.v+reach)/128);b++)for(let a=floor((cam.u-reach)/128);a<=floor((cam.u+reach)/128);a++){
   const batch=chunks.get(b*256+a);if(batch)visible.push(...batch)
  }
  return visible
 }
 return {objects,lamps,render}
}
export function pickWorld(cam,i,j){
 const {s,c,p,q,ox,oy,zoom,focal,cx,cy}=cam
 const a=focal?(i-cx)/focal:(i-ox)/zoom,b=focal?(j-cy)/focal:(j-oy)/zoom
 const dx=focal?a*c+s*(b*p-q):-s*q,dz=focal?-a*s+c*(b*p-q):-c*q,dy=focal?p+q*b:p
 if(dy<=0)return [NaN,NaN]
 // Orthographic rays have no eye. Anchor each one above its own ground
 // intersection, not at a fixed distance from the world origin.
 const ceiling=130,along=focal?0:(b+q*ceiling)/p
 const x=focal?cam.x:a*c+s*along,z=focal?cam.z:c*along-a*s,y=focal?cam.y:ceiling
 const ground=y/dy,limit=focal?min(cam.far,ground):ground
 for(let d=max(0,(y-ceiling)/dy);d<=limit;d=min(limit,d+2)){
  const X=x+dx*d,Z=z+dz*d
  if(d===ground||y-dy*d<=worldHeight(X,Z))return [X,Z]
  if(d===limit)break
 }
 return [NaN,NaN]
}
