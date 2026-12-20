// 01 · 风之原野 — spring pasture and the old drove crossing.
const {abs, cos, sin, floor, round, min, max, sqrt, PI, imul} = Math
const clamp = t => max(0, min(1, t))
const ease = t => t*t*(3-2*t)
const mix = (a,b,t) => a+(b-a)*t
const grass = [0x175440,0x236940,0x368444,0x509843,0x69a944,0x85b94a,0x9fca58,0xbdd96b]
const leaf = [0x113933,0x164b39,0x1d5d3b,0x2b713e,0x40853f,0x5c9b41,0x7eb248,0xa8c959]
const stone = [0x475b55,0x65766c,0x859287,0xa6aea0,0xc2c5ae,0xdad9bd,0xede6c6]

const rocks = []
for(const [x,z,i] of [
  [160,120,0],[-148,149,1],[-125,-69,2],[103,-188,1],[-203,57,1],
  [-448,-294,0],[-331,-459,1],[-179,-305,1],[34,-382,0],[202,-222,1],
  [379,-266,0],[-313,154,0],[-461,336,1],[-218,453,0],[-21,301,1],
  [21,468,1],[197,376,0],[312,189,1],[457,436,0],[396,118,0],
]) rocks.push([x,z,i],[x-21,z+9,i+1],[x+14,z+14,2],[x-32,z+17,3])
const rockRadius = [13,9,6,3]
const footprints = (items,radii) => items.map(([x,z,i]) => ({x,z,r:radii[i]}))
export const obstacles = footprints(rocks,rockRadius)

// A closed Catmull-Rom spline, sampled once per column. The same banks drive
// the painted bed, grass cutout, bridge approaches, stones and rushes.
const bends=[-40,9,-4,-91,-113,-166,-167,-116,-129,-113,-61,-79,-43,26,11,-34]
const channel=new Float32Array(1024), north=new Float32Array(1024), south=new Float32Array(1024)
const column=x=>(round(x)+512)&1023
const index=(x,z)=>column(z)*1024+column(x)
for(let i=0;i<1024;i++) {
  const j=i>>6, t=(i&63)/64, a=bends[(j+15)&15], b=bends[j], c=bends[(j+1)&15], d=bends[(j+2)&15]
  channel[i]=b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
for(let i=0;i<1024;i++) {
  const slope=(channel[(i+1)&1023]-channel[(i-1)&1023])/2
  const width=(21+8*noise(i,70,64,16))*sqrt(1+slope*slope)
  const bank=s=>width+8*noise(i,s*50,16,8)+3*noise(i,s*50,4,8)+hash(i,s)
  north[i]=channel[i]-bank(-1)
  south[i]=channel[i]+bank(1)
}
export const bridgeX=53, bridgeZ=round(channel[column(bridgeX)])
// cover() runs in a different realm from build(). Rasterize the small local
// exclusions on demand instead of testing every blade against every outcrop.
let cutout
function grassMask() {
  const mask=new Uint8Array(1024*1024)
  function clear(x,z,r) {
    for(let u=-r-6;u<=r+6;u++) for(let v=-r-6;v<=r+6;v++) {
      const k=index(x+u,z+v)
      mask[k]=max(mask[k],round(255*ease(clamp((r+6-sqrt(u*u+v*v))/5))))
    }
  }
  for(const {x,z,r} of obstacles) clear(x,z,r)
  for(let v=-36;v<=36;v+=6) clear(bridgeX-.48*v,bridgeZ+v,13)
  return mask
}
export function cover(x,z) {
  cutout??=grassMask()
  const i=column(x), j=column(z), row=j-512
  const shore=max(north[i]-row,row-south[i])
  return shore<=3?0:ease(clamp((shore-3)/7))*(1-cutout[j*1024+i]/255)
}

function hash(x,z) {
  let h=imul(x,374761393)+imul(z,668265263)
  h=imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)/4294967296
}

// Periodic value noise: both the light and its distortion tile at 1024.
function noise(x,z,w,h) {
  const u=x/w, v=z/h, i=floor(u), j=floor(v), a=ease(u-i), b=ease(v-j)
  const mx=1024/w-1, mz=1024/h-1
  const l=i&mx, r=(i+1)&mx, t=j&mz, s=(j+1)&mz
  return mix(mix(hash(l,t),hash(r,t),a),mix(hash(l,s),hash(r,s),a),b)-.5
}

function field(terrain,raised,season) {
  const blades=season==='winter'?[0x809bbe,0x94b1d0,0xa5c1df,0xb7d1e7,0xc7dced,0xd7e8f4,0xe7f1fc,0xfff9ed]:
    season==='autumn'?[0x65472a,0x806436,0x967539,0xab853b,0xc59c45,0xd9b056,0xebc879,0xf7df91]:
    season==='spring'?[0x28684e,0x328252,0x409254,0x5faf57,0x83bc50,0x9ac951,0xb4d860,0xd5e984]:grass
  // Build a little-endian lookup table once; keep the broad swells soft.
  const ramp=new Uint32Array(256)
  for (let n=0;n<256;n++) {
    const t=n*(blades.length-1)/255, i=floor(t), a=blades[i], b=blades[min(i+1,blades.length-1)]
    const channel=k=>round(mix((a>>k)&255,(b>>k)&255,t-i))
    ramp[n]=0xff000000 | channel(16) | (channel(8)<<8) | (channel(0)<<16)
  }
  const phase=2*PI/1024
  for (let x=-512;x<512;x++) {
    const drift=28*sin(phase*3*x+.7)+10*cos(phase*5*x)
    for (let z=-512;z<512;z++) {
      const hill=noise(x+53,z+31,128,128)
      const v=z+drift+44*hill+9*noise(x,z,32,32)
      const sun=noise(x+100,v,128,64)
      const fold=noise(x,v,64,16)
      const sheen=noise(x+14,v,16,4)
      const light=129+91*hill+119*sun+48*fold+22*sheen+26*sin(phase*(6*v-x))
      const facing=raised?elevation(x+6,z+3)-elevation(x-6,z-3):0
      terrain[(z+512)*1024+x+512]=ramp[round(max(0,min(255,light+5*facing+12*(hash(x,z)-.5))))]
    }
  }
}

// Little-endian terrain colours (model dots use ordinary RGB instead).
const ink=c=>0xff000000|((c&255)<<16)|(c&65280)|(c>>16)
function blend(a,b,t) {
  return 0xff000000|round(mix(a&255,b&255,t))|(round(mix((a>>8)&255,(b>>8)&255,t))<<8)|(round(mix((a>>16)&255,(b>>16)&255,t))<<16)
}
const water=[0x176875,0x16888d,0x1aa3a1,0x36beb5,0x64d5c0,0x92e1c6,0xbde6c3].map(ink)
const gravel=[0x576f62,0x859375,0xb0ae87,0xd4c497,0xe5d6ad].map(ink)
// One shoreline for the baked ice, moving highlights and contact ripples.
function iceMargin(i,z){
  const offset=z<channel[i]?0:77
  return min((south[i]-north[i])*.33,6+2.2*sin(i*.073+offset)+1.4*cos(i*.19+offset)+hash(i,offset)*1.8)
}
const iceNorth=north.map((z,i)=>z+iceMargin(i,z)),iceSouth=south.map((z,i)=>z-iceMargin(i,z))
export function openWater(x,z,winter){
  const i=column(x)
  return winter?z>iceNorth[i]&&z<iceSouth[i]:z>north[i]&&z<south[i]
}
function brook(terrain,winter) {
  for(let i=0;i<1024;i++) {
    const x=i-512
    for(let z=floor(north[i])-12;z<=south[i]+12;z++) {
      const k=index(x,z), shore=min(z-north[i],south[i]-z)
      const grit=hash(i,z), sand=noise(x,z,8,4), bed=noise(x+5,z,4,4)
      const pebble=gravel[round(clamp(.52+sand*.6+bed*.64+(grit-.5)*.55)*4)]
      if(winter&&shore<0)continue
      if(winter&&shore<=iceMargin(i,z)){
        const edge=iceMargin(i,z)-shore
        const glass=blend(ink(0x72afc6),ink(0xc4e7ed),clamp(.3+edge*.074+sand*.35))
        terrain[k]=edge<1||shore<1.5+2*grit?ink(0xeaf7ff):glass
        continue
      }
      if(shore<0) {
        const beach=3+7*sand+4*noise(x+20,z,32,16)+grit*2
        const moss=blend(ink(0x285939),ink(0x91b847),clamp(.5+bed+grit*.4))
        const bank=blend(pebble,moss,ease(clamp((-shore-beach+1)/2)))
        terrain[k]=blend(bank,terrain[k],ease(clamp((-shore-beach-1)/5)))
        continue
      }
      // Stretch broken bands of reflected sky along the bends; the rock bed
      // shows through especially at the margins and in broad sunny shallows.
      const v=z-channel[i]+3*noise(x,z,16,8)
      const streak=noise(x,v,16,2), sun=noise(x+23,v,32,16)
      const pool=ease(clamp(shore/16)), glint=streak+.34*noise(x,v,8,2)
      const tone=6*clamp(.78-.45*pool+.39*sun+.21*bed+.28*glint)
      const n=floor(tone)
      let c=blend(water[n],water[min(6,n+1)],tone-n)
      c=blend(c,pebble,(1-pool)*.37+max(0,bed-.22)*.7)
      if(shore<1.4+grit) c=blend(c,ink(0x235851),.52)
      terrain[k]=winter?blend(c,ink(0x306593),.5):c
    }
  }
  // Cobbles stay on the bed. All surface highlights travel with the current.
  for(let j=0;j<1250;j++) {
    if(j%5===0) continue
    const x=floor(hash(j,28)*1024)-512, i=column(x), z=round(mix(north[i],south[i],hash(j,32)))
    const r=1+floor(hash(j,1)*2), tint=hash(j,12)<.45?ink(0x167f81):ink(0xb0e4c5)
    for(let a=-r;a<=r;a++) for(let b=-1;b<=1;b++) {
      if(a*a+b*b>r*r) continue
      const u=column(x+a), v=z+b+round((channel[u]-channel[i])*.68), k=index(x+a,v)
      if(v<north[u]+1 || v>south[u]-1 || winter&&!openWater(x+a,v,true)) continue
      terrain[k]=blend(terrain[k],a+b>=r?ink(0x147477):tint,.38)
    }
  }
  for(let x=-38;x<=38;x++) for(let z=-59;z<=59;z++) {
    const u=.9*x+.435*z, v=.9*z-.435*x, k=index(x+bridgeX,z+bridgeZ)
    const wear=clamp((53-abs(v)+noise(x,z,8,8)*12)/15)*clamp((15-abs(u)+noise(x,z,4,4)*5)/6)
    if(abs(v)>27 && wear>0) terrain[k]=blend(terrain[k],gravel[1+floor(hash(x,z)*3)],wear*.86)
  }
}

// Shared by the Susuki ground sprite and the software renderer. Flow follows
// a fixed fraction of the channel width, so streaks turn and narrow at bends.
export function streamLayer(w,h,pixels) {
  const span=new Float32Array(1024)
  for(let i=0;i<1024;i++) for(let j=-6;j<=6;j++) {
    const k=(i+j)&1023
    span[i]+=(south[k]-north[k])/13
  }
  const pattern=new Float32Array(1024*64)
  for(let j=0;j<64;j++) for(let i=0;i<1024;i++) {
    const v=j+4*noise(i,j,32,8)
    pattern[j*1024+i]=noise(i,v,16,2)+.46*noise(i,v,8,2)
  }
  const slots=new Uint32Array(w*h), rows=new Uint32Array(w*h), xs=new Int32Array(w*h)
  const wet=new Uint8Array(w*h)
  const foam=ink(0xeefffb),light=ink(0x83e6d7),ripple=ink(0x47c8be),dark=ink(0x14888e)
  const contacts=new Map(),waves=[]
  let previous,count=0,frame=0
  function locate(camera,project,depth) {
    const {zoom,yaw,pitch}=camera, c=cos(yaw),s=sin(yaw),p=sin(pitch),q=cos(pitch)
    const [ox,oy]=project(0,0,0)
    count=0;wet.fill(0)
    for(let y=0;y<h;y++) {
      const f=(y-oy)/(zoom*p)
      const ray=(y-h/2)/camera.focal,range=camera.y/(camera.p+camera.q*ray)
      if(camera.focal&&(range<0||range>(camera.far??820)))continue
      const along=range*(ray*p-q)
      for(let x=0,k=y*w;x<w;x++,k++) {
        const u=camera.focal?(x-w/2)*range/camera.focal:(x-ox)/zoom
        const worldZ=camera.focal?camera.z+along*c-u*s:f*c-u*s
        if(camera.worldMeadow&&Math.abs(worldZ)>512)continue
        const X=round(camera.focal?camera.x+u*c+along*s:u*c+f*s),i=column(X),z=column(worldZ)-512
        if(z<north[i]+1.5||z>south[i]-1.5||camera.season==='winter'&&!openWater(X,z,true)||(depth&&depth[k]>(camera.focal?(camera.eye??0)-range:q*f)+.1)) continue
        wet[k]=1;slots[count]=k;xs[count]=X
        rows[count++]=max(0,min(63,round(32+52*(z-channel[i])/span[i])))*1024
      }
    }
  }
  return function draw(time,camera,players,project,depth) {
    if(previous!==camera){locate(camera,project,depth);previous=camera}
    const winter=camera.season==='winter',flow=time*(winter?.44:1)
    const fast=round(flow*32),slow=round(flow*19)
    for(let n=0;n<count;n++) {
      const x=xs[n],row=rows[n]
      const a=pattern[row+((x-fast)&1023)],b=pattern[row+((x-slow+317)&1023)]
      const crest=a+.58*b
      if(crest>.24) pixels[slots[n]]=crest>.52?foam:crest>.37?light:ripple
      else if(crest<-.38) pixels[slots[n]]=dark
    }
    // Emit at entry or touchdown, not from the screen position of a moving player.
    frame++
    for(const {id,u,v,hop=0} of players) {
      const i=column(u),dx=u-bridgeX,dz=v-bridgeZ
      const onBridge=abs(.9*dx+.435*dz)<14&&abs(.9*dz-.435*dx)<32
      const touching=!onBridge&&(!winter||openWater(u,v,true))&&hop===0&&v>=north[i]&&v<=south[i]
      let state=contacts.get(id)
      if(!state){state={touching:false};contacts.set(id,state)}
      if(touching&&!state.touching){
        if(waves.length>=128)waves.shift()
        waves.push({x:u,z:v,start:time})
      }
      state.touching=touching;state.frame=frame
    }
    for(const [id,state] of contacts)if(state.frame!==frame)contacts.delete(id)
    while(waves.length&&time-waves[0].start>=.68)waves.shift()
    for(const wave of waves){
      const age=time-wave.start,t=age/.68
      const cx=wave.x+age*11,cz=wave.z+channel[column(cx)]-channel[column(wave.x)]
      const [x,y]=project(cx,0,cz),rx=(7+15*t*(1.45-.45*t))*camera.zoom,ry=rx*sin(camera.pitch)
      if(x+rx<0||x-rx>=w||y+ry<0||y-ry>=h)continue
      // A broken, fading crest. Sampling the perimeter also fills the flat
      // top and bottom of the projected ellipse at low camera angles.
      const steps=Math.ceil(2*PI*rx)
      for(let j=0;j<steps;j++){
        const angle=j*2*PI/steps
        if(.5+.32*sin(5*angle+wave.x)+.18*sin(9*angle+wave.z)<t)continue
        const a=x+round(rx*cos(angle)),b=y+round(ry*sin(angle)),k=b*w+a
        if(a>=0&&a<w&&b>=0&&b<h&&wet[k])pixels[k]=t<.18?foam:t<.52?light:ripple
      }
    }
  }
}

const timber=[0x493731,0x70503b,0x936845,0xb8895c,0xcfa774,0xe1c493]
function footbridge(dot,winter) {
  // Sample across the rotated boards, so no cracks appear at oblique yaw.
  for(let x=-30;x<=30;x++) for(let z=-38;z<=38;z++) {
    const u=.9*x+.435*z, v=.9*z-.435*x, w=abs(u)
    if(abs(v)>32) continue
    const n=floor((v+32)/5), f=v+32-5*n, rise=round(1+2*(1-v*v/1024))
    if(abs(w-10)<2) for(let y=0;y<=rise;y++) dot(x,y,z,timber[y?1:0])
    if(w>13+2*hash(n,u<0?1:2)) continue
    const grain=noise(u,v,8,2)+hash(n,17)-.5
    const nail=abs(w-10)<.72 && abs(f-2)<.8
    const split=w>8+hash(n,0)*4 && abs(f-3)<.55
    const tone=nail||split?0:f<.85?1:f<1.7?5:round(3.3+grain*1.5)
    dot(x,rise,z,timber[1]);dot(x,rise+1,z,timber[tone])
    if(winter&&w>7+grain*3)dot(x,rise+2,z,w>10?0xe9f4ff:0xb1cce1)
  }
  // An open downstream side and a single handrail above the upstream beam.
  for(const s of [-1,1]) for(const v of [-28,0,28]) {
    if(v===0 && s>0) continue
    const h=s<0?17:10
    for(let y=0;y<=h;y++) for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
      const tone=y===h?5:y===h-4||y===h-5?4:2-a
      dot(12*s-.435*v+a,y,5.8*s+.9*v+b,timber[tone])
      if(winter&&y===h)dot(12*s-.435*v+a,y+1,5.8*s+.9*v+b,0xeaf5ff)
    }
  }
  for(let v=-29;v<=29;v+=.5) for(let j=0;j<3;j++) {
    const y=14-.9*abs(sin(v*PI/28))
    dot(-12-.435*v,y+j,-5.8+.9*v,timber[j*2])
    dot(-13-.435*v,y+j,-5.8+.9*v,timber[j*2+1])
    if(winter&&j===2)for(let i=-13;i<=-12;i++)dot(i-.435*v,y+3,-5.8+.9*v,0xeef8ff)
  }
}

function reeds(dot,seed) {
  for(let j=0;j<22;j++) {
    const x=hash(j,seed)*10-5, z=hash(j,seed+5)*6-3, head=j<3
    const h=round(hash(j,seed+2)*7+(head?12:5)), bend=head?2:x*1.4+2
    for(let y=0;y<=h;y++) {
      const u=x+bend*(y/h)**2
      const tone=leaf[min(7,2+j%3+floor(4*y/h))]
      dot(u,y,z,head&&y>h-5?(y===h?0xe9bd77:0x8e522f):tone)
      if(y<h*.6) dot(u+1,y,z,tone)
    }
  }
}

// Low, fractured slabs: slanted planes, a worn top lip and traces of lichen.
function slab(dot,r,h) {
  for (let x=-r;x<=r;x++) for (let z=-r;z<=r;z++) {
    const u=x/r, v=z/r, grain=hash(x,z), wear=noise(x+17,z+31,4,4)
    const rim=max(abs(u+.27*v),abs(v*1.26-.1*u),.82*abs(u)+.97*abs(v))
    const top=round(h*min(1-.15*u-.19*v,2.3*(1-rim))+.75*wear+.5*grain)
    if (top<1) continue
    for (let y=0;y<=top;y++) {
      const sky=y===top && rim<.6
      const value=(sky?5:2.8-1.8*u-1.2*v)+wear+hash(x+7*y,z)-.6-(y<2?1.3:0)
      const moss=y===top && wear>.26 && grain>.33
      dot(x,y,z,moss?leaf[sky?6:4]:stone[min(6,max(0,round(value)))])
    }
  }
}

export function build({terrain,model,place,relief,season}) {
  const winter=season==='winter'
  field(terrain,relief,season)
  brook(terrain,winter)
  // Project each unique silhouette onto the ground once.
  function form(draw) {
    const shadow=new Set()
    const sprite=model(dot=>draw((x,y,z,color)=>{
      if(winter&&leaf.includes(color))color=0xb49a73
      dot(x,y,z,color)
      if(winter&&y>=3&&stone.includes(color)&&stone.indexOf(color)>=3)dot(x,y+1,z,0xd9edff)
      shadow.add(index(x+.49*y,z+.34*y))
    }))
    return {sprite,shadow}
  }
  const shade=new Uint8Array(terrain.length)
  function stamp(x,z,{sprite,shadow},radius=0) {
    place(x,z,sprite,radius)
    for(const k of shadow) shade[((z+(k>>10))&1023)*1024+((x+k)&1023)]=1
  }
  const outcrops=rockRadius.map((r,i)=>form(d=>slab(d,r,[11,7,5,3][i])))
  for(const [x,z,i] of rocks) stamp(x,z,outcrops[i],rockRadius[i])
  stamp(bridgeX,bridgeZ,form(dot=>footbridge(dot,winter)))
  // Loose groups of emergent stones. Keep the low, broad central riffle
  // open for wading; none of these nubs enter the collision list.
  const stones=[form(d=>slab(d,6,4)),form(d=>slab(d,4,3)),form(d=>slab(d,2,2))]
  const rushes=[form(d=>reeds(d,8)),form(d=>reeds(d,17))]
  function bank(x,side,offset) {
    return round((side<0?north:south)[column(x)]+offset*side)
  }
  for(const [x,s] of [
    [-478,1],[-418,-1],[-384,1],[-355,-1],[-290,1],[-247,-1],[-208,1],
    [-170,-1],[-129,1],[-86,-1],[-46,1],[-13,-1],[16,1],[100,-1],
    [125,1],[174,-1],[210,1],[245,-1],[309,1],[360,-1],[381,1],[459,-1],
  ]) {
    stamp(x,bank(x,s,-3),stones[0],4)
    stamp(x+8,bank(x+8,s,-6),stones[1],3)
    stamp(x+13,bank(x+13,s,-3),stones[2],2)
    stamp(x-9,bank(x-9,s,1),rushes[s>0?1:0],3)
    if(hash(x,s)<.5) stamp(x-17,bank(x-17,s,2),rushes[s>0?0:1],2)
  }
  for(const x of [-409,-263,-103,-94,-86,-79,-12,145,153,277,424]) {
    const z=round(channel[column(x)]+(hash(x,4)-.5)*19)
    stamp(x,z,stones[1],3);stamp(x+4,z+3,stones[2],1)
  }

  for(let k=0;k<shade.length;k++) {
    if (!shade[k]) continue
    const row=k&~1023
    const neighbors=shade[row|((k-1)&1023)]+shade[row|((k+1)&1023)]+shade[(k-1024)&1048575]+shade[(k+1024)&1048575]
    const v=terrain[k], depth=.15+.06*neighbors
    terrain[k]=0xff000000 | ((v&255)*(1-depth*1.5)) | (((v>>8)&255)*(1-depth)<<8) | (((v>>16)&255)*(1-depth*.4)<<16)
  }
}

// The stream is the datum. Keep the crossing and the meeting place level;
// the walking surface and the rendered triangles share this exact diagonal.
const grid=16,stride=1024/grid+1
let relief
function hills(){
  if(relief)return relief
  const data=new Float32Array(stride*stride)
  const ridges=[[-245,145,218,224,59],[219,22,211,156,43],[293,245,168,194,67],
    [-82,354,276,150,42],[-297,-301,205,173,64],[57,-325,250,159,51],[310,-260,164,193,38]]
  for(let j=1;j<stride-1;j++)for(let i=1;i<stride-1;i++){
    const x=i*grid-512,z=j*grid-512,col=column(x)
    const bank=max(north[col]-z,z-south[col])
    const valley=ease(clamp((bank-36)/110))
    const glade=ease(clamp((Math.hypot(x+20,(z-62)*1.2)-94)/117))
    const edge=ease(clamp((512-max(abs(x),abs(z)))/82))
    let h=0
    for(const [u,v,rx,rz,rise] of ridges){
      const a=(x-u)/rx,b=(z-v)/rz
      h+=rise*max(0,1-a*a-b*b)**2
    }
    data[j*stride+i]=edge*valley*glade*h*(1+.12*noise(x,z,128,128))
  }
  return relief=data
}
export function elevation(x,z){
  if(abs(x)>=512||abs(z)>=512)return 0
  const data=hills(),u=(x+512)/grid,v=(z+512)/grid,i=floor(u),j=floor(v)
  const k=j*stride+i,a=u-i,b=v-j,l=data[k],r=data[k+1],s=data[k+stride],t=data[k+stride+1]
  return a+b<=1?l+a*(r-l)+b*(s-l):t+(1-a)*(s-t)+(1-b)*(r-t)
}
export function walkHeight(x,z,raised=true){
  const dx=x-bridgeX,dz=z-bridgeZ,u=.9*dx+.435*dz,v=.9*dz-.435*dx
  if(abs(u)<15&&abs(v)<36)return (4-2*v*v/1024)*clamp((36-abs(v))/4)*clamp((15-abs(u))/2)
  return raised?elevation(x,z):0
}

// Intersect only on clicks. March from the eye, not the valley floor, so a
// nearer ridge wins even when the ray crosses two hills or points above water.
export function pickSlope(cam,i,j){
  const {p,q,c,s,zoom,ox,oy,cx,cy,focal}=cam
  let x,y,z,dx,dy,dz,end
  if(focal){
    const u=(i-cx)/focal,v=(j-cy)/focal,f=p*v-q
    dx=c*u+s*f;dz=c*f-s*u;dy=-p-q*v
    const near=max(5,focal/zoom-1050)
    x=cam.x+near*dx;y=cam.y+near*dy;z=cam.z+near*dz;end=cam.far-near
  }else{
    const u=(i-ox)/zoom,f=((j-oy)/zoom+80*q)/p
    x=c*u+s*f;z=c*f-s*u;y=80;dx=-q*s;dz=-q*c;dy=-p;end=81/p
  }
  const above=t=>y+t*dy-walkHeight(x+t*dx,z+t*dz)
  for(let t=0;t<=end;t+=2){
    if(above(t)>0)continue
    let lo=t-2,hi=t
    for(let k=0;k<10;k++){const mid=(lo+hi)/2;if(above(mid)>0)lo=mid;else hi=mid}
    return [x+dx*hi,z+dz*hi]
  }
  return [NaN,NaN]
}

// One depth pass over the raised patches only. Runs in the same static worker
// after either WebGL readback or software stamps, never on idle frames.
export function drawSlopes(cam,w,h,terrain,pixels,depth,world=null){
  const {c,s,p,q,zoom,ox,oy,cx,cy,focal,eye}=cam,data=world?null:hills()
  const extent=world?Math.ceil((focal?880:max(w,h)/zoom*.9+120)/16)*16:512
  const stride=world?extent/8+1:1024/grid+1
  const left=world?floor(cam.u/16)*16-extent:-512,top=world?floor(cam.v/16)*16-extent:-512
  const verts=new Array(stride*stride)
  for(let j=0,k=0;j<stride;j++)for(let i=0;i<stride;i++,k++){
    const x=i*(world?16:grid)+left,z=j*(world?16:grid)+top,y=world?world.height(x,z):data[k],f=s*x+c*z,d=q*f+p*y
    const inv=focal?focal/(eye-d):zoom
    const u=focal?cx+inv*((x-cam.x)*c-(z-cam.z)*s):ox+zoom*(c*x-s*z)
    const v=focal?cy+inv*(p*(s*(x-cam.x)+c*(z-cam.z))-q*(y-cam.y)):oy+zoom*(p*f-q*y)
    verts[k]={u,v,d,inv,x:x*inv,z:z*inv,y}
  }
  function triangle(a,b,c){
    if(!a.y&&!b.y&&!c.y)return
    if(a.inv<=0||b.inv<=0||c.inv<=0)return
    const top=max(0,Math.ceil(min(a.v,b.v,c.v))),bottom=min(h-1,floor(max(a.v,b.v,c.v)))
    if(bottom<top)return
    const left=max(0,Math.ceil(min(a.u,b.u,c.u))),right=min(w-1,floor(max(a.u,b.u,c.u)))
    if(right<left)return
    const bx=b.u-a.u,by=b.v-a.v,cx=c.u-a.u,cy=c.v-a.v,area=bx*cy-by*cx
    if(abs(area)<1e-7)return
    const du=cy/area,dv=-by/area
    for(let j=top;j<=bottom;j++){
      let u=(left-a.u)*du-(j-a.v)*cx/area,v=(left-a.u)*dv+(j-a.v)*bx/area
      for(let i=left,k=j*w+i;i<=right;i++,k++,u+=du,v+=dv){
        if(u< -1e-6||v< -1e-6||u+v>1.000001)continue
        const l=1-u-v,inv=l*a.inv+u*b.inv+v*c.inv
        const d=(l*a.d*a.inv+u*b.d*b.inv+v*c.d*c.inv)/inv
        if(d<depth[k]||(focal&&(eye-d>cam.far||eye-d<5)))continue
        const x=(l*a.x+u*b.x+v*c.x)/inv,z=(l*a.z+u*b.z+v*c.z)/inv
        pixels[k]=world?world.color(round(x),round(z)):terrain[index(x,z)];depth[k]=d
      }
    }
  }
  for(let j=0;j<stride-1;j++)for(let i=0,k=j*stride;i<stride-1;i++,k++){
    triangle(verts[k],verts[k+1],verts[k+stride]);triangle(verts[k+stride+1],verts[k+stride],verts[k+1])
  }
}
