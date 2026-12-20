import {streamLayer,elevation} from './meadow.js'
import {createBlooms} from './blooms.js'
import {weatherEffects} from './sky-effects.js'
export {weatherEffects}
// Grounded vegetation. The wind and pressure live in world space, not screen space.
const {sin,cos,round,floor,min,max}=Math
const ink=c=>0xff000000|((c&255)<<16)|(c&65280)|(c>>16)
const ramp=[0x154b40,0x1a6244,0x24794a,0x34884a,0x47994c,0x5fa947,0x80bb48,0xa5cf50,0xd0e76b,0xf3f698].map(ink)
const seasonalBlades={
 winter:[0x75665d,0x92806c,0xa79780,0xbca987,0xceb893,0xdac7a7,0xe4d7c2,0xe6e8e8,0xeef7ff,0xffffff].map(ink),
 spring:[0x265940,0x337a49,0x468e52,0x56a154,0x6fb348,0x83c04f,0x98ce55,0xb5df66,0xe1ec76,0xf4ffbd].map(ink),
 autumn:[0x623929,0x7a4628,0x995536,0xab6e32,0xc08b39,0xd89a3b,0xe9b747,0xf3cc56,0xfbe189,0xffebaf].map(ink)
}
const wild=[0xfff8cc,0xd4dfff,0xffc555,0xffb9be].map(ink)
// Seeded smooth noise: a field of gusts, not a looping wave train.
const noiseTable=new Float32Array(256*256)
let state=19573
for(let i=0;i<noiseTable.length;i++)noiseTable[i]=2*(state=state*16807%2147483647)/2147483647-1
const smooth=t=>t*t*(3-2*t)
function noise(x,z){
 const i=floor(x),j=floor(z),u=smooth(x-i),v=smooth(z-j)
 const a=(j&255)<<8,b=((j+1)&255)<<8,l=i&255,r=(i+1)&255
 return (noiseTable[a+l]*(1-u)+noiseTable[a+r]*u)*(1-v)+(noiseTable[b+l]*(1-u)+noiseTable[b+r]*u)*v
}
// The CPU picture is opaque, while Susuki presents the world beneath a
// transparent canvas. Apply the same cool shadow to either composition.
const cloudColor=ink(0x162f50)&0xffffff
function cloudShadow(w,h,pixels){
 const step=8,cols=Math.ceil(w/step)+1,rows=Math.ceil(h/step)+1
 const samples=new Float32Array(cols*rows)
 return (time,camera,project,cover=1)=>{
  const {zoom,yaw,pitch}=camera,c=cos(yaw),s=sin(yaw),p=sin(pitch)
  const [ox,oy]=project(0,0,0)
  // Sample broad banks and smaller wisps just at grid corners. Camera
  // rotation changes the projection, never the direction of the drift.
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const u=(i*step-ox)/zoom,v=(j*step-oy)/(zoom*p)
   const [X,Z]=camera.focal?camera.pick(i*step,j*step):[u*c+v*s,v*c-u*s]
   if(!Number.isFinite(X)){samples[j*cols+i]=0;continue}
   const x=X-time*13,z=Z-time*4
   const bank=noise(x/160+17,z/116+7)+.35*noise(x/64+38,z/49+12)+.13*noise(x/26,z/23)
   samples[j*cols+i]=.34*cover*smooth(min(1,max(0,(bank+.08)*1.65)))
  }
  for(let y=0;y<h;y++){
   const j=floor(y/step)*cols,t=y%step/step
   for(let i=0;i<cols-1;i++){
    const n=j+i,a=samples[n]*(1-t)+samples[n+cols]*t,b=samples[n+1]*(1-t)+samples[n+cols+1]*t
    if(a+b<.004)continue
    for(let x=i*step,k=y*w+x;x<min(w,(i+1)*step);x++,k++){
     const shade=a+(b-a)*(x%step)/step,v=pixels[k],lit=1-shade
     if(!v)pixels[k]=cloudColor|(round(shade*255)<<24)
     else pixels[k]=0xff000000|round((v&255)*lit+22*shade)|(round(((v>>8)&255)*lit+47*shade)<<8)|(round(((v>>16)&255)*lit+80*shade)<<16)
    }
   }
  }
 }
}
const wings=[0xffed91,0xffae52,0xfcf6ea,0x94dfff,0xffafc5].map(ink)
const body=ink(0x583748),rim=ink(0x95552d),tip=ink(0xfffbe4)

// A narrow spring on each stalk. The root is fixed; the lateral bend is
// chosen on entry, so crossing a stem centre never switches sides abruptly.
export function stalkMotion(n){
 const x=new Float32Array(n),z=new Float32Array(n),vx=new Float32Array(n),vz=new Float32Array(n)
 const weight=new Float32Array(n),tx=new Float32Array(n),tz=new Float32Array(n)
 function touch(k,dx,dz,heading){
  const d=Math.hypot(dx,dz),f=smooth(max(0,1-d/32))
  if(f<=weight[k])return
  const c=cos(heading),s=sin(heading),cross=dx*c-dz*s
  const side=Math.abs(cross)<3?Math.sign(x[k]*c-z[k]*s)||(k%2?1:-1):Math.sign(cross)
  weight[k]=f;tx[k]=c*side*f;tz[k]=-s*side*f
 }
 function advance(dt){
  const count=max(1,Math.ceil(dt*90)),h=dt/count
  for(let k=0;k<n;k++){
   if(!weight[k]&&Math.abs(x[k])+Math.abs(z[k])+Math.abs(vx[k])+Math.abs(vz[k])<.001)continue
   const spring=weight[k]?240:60,drag=weight[k]?26:10
   for(let i=0;i<count;i++){
    vx[k]+=((tx[k]-x[k])*spring-drag*vx[k])*h
    vz[k]+=((tz[k]-z[k])*spring-drag*vz[k])*h
    x[k]+=vx[k]*h;z[k]+=vz[k]*h
   }
   weight[k]=tx[k]=tz[k]=0
  }
 }
 return {touch,advance,x,z}
}
export function outdoors(id,w,h,pixels,cover,apron){
 const winter=apron?.season==='winter',autumn=apron?.season==='autumn'
 const blades=seasonalBlades[apron?.season]??ramp
 const stream=id==='01'?streamLayer(w,h,pixels):null
 const clouds=stream?cloudShadow(w,h,pixels):null
 const short=id==='verge' 
 const farm=id==='04',side=farm?60:short?209:342,spacing=1024/side
 // The continuous field has a second, non-repeating strip up the pass. Roots
 // use the same depth and contact bins on both sides of the old tile edge.
 const rows=apron?side*2:side,zOrigin=apron?1536:512,n=side*rows
 const xs=new Float32Array(n),zs=new Float32Array(n),bias=new Float32Array(n),tint=new Float32Array(n)
 const stalks=farm?stalkMotion(n):null
 const ground=stream?new Float32Array(n):null
 const size=new Float32Array(n),pushX=stalks?.x??new Float32Array(n),pushZ=stalks?.z??new Float32Array(n)
 const warp=new Float32Array(n),curl=new Float32Array(n)
 let seed=67123
 const random=()=> (seed=seed*16807%2147483647)/2147483647
 for(let j=0,k=0;j<rows;j++)for(let i=0;i<side;i++,k++){
  const jitter=farm?.46:.76
  const x=xs[k]=(i+.5+(random()-.5)*jitter)*spacing-512
  const z=zs[k]=(j+.5+(random()-.5)*jitter)*spacing-zOrigin
  if(random()>=cover(x,z))continue
  if(ground)ground[k]=apron?apron.height(x,z):elevation(x,z)
  bias[k]=random()-.5
  warp[k]=noise(x*.019,z*.019)*19+noise(x*.053,z*.053)*4
  curl[k]=noise(z*.023,x*.023)*13
  const patch=2*noise(x*.017,z*.017)+noise(x*.04,z*.04)
  tint[k]=patch*.54+random()*1.7

  size[k]=farm?35+random()*10+patch*2.5:short?2+random()*3:8+random()*6+patch*.9
  if(apron)size[k]*=apron.length(z)
  if(winter){
   // Short stalks emerge in groups from the lee of a drift. Keep their
   // original root IDs so footsteps and gusts use the same spring motion.
   const exposed=patch+.46*bias[k]+.3*sin(x*.07+z*.12)
   if(exposed<.42)size[k]=0
   else size[k]*=min(.92,.34+.24*exposed)
  }
 }
 // Bin visible roots by scanline only on camera changes. This also sorts flowers
 // back-to-front at arbitrary yaw without allocating or sorting objects per frame.
 const heads=new Int32Array(h+90)
 // Keep instance slots separate from root IDs: a portrait viewport can span
 // both copies of a tile. Only visit the inverse-projected visible grid.
 let slots=0,next,screen,root,worldX,worldZ,previous,lastTime=0
 // The terrain repeats every 1024 units. Clip blocks in eye space before
 // visiting their roots, including the neighbouring tiles at the map edges.
 function cameraRoots(cam){
  const {x,y,z,c,s,p,q,cx,cy,focal}=cam
  const need=3*side*side
  if(slots<need){
   slots=need;next=new Int32Array(slots);screen=new Int32Array(slots);root=new Int32Array(slots)
   worldX=new Float32Array(slots);worldZ=new Float32Array(slots)
  }
  heads.fill(-1)
  let index=0
  const block=Math.ceil(side/16),radius=block*spacing*.72+3
  for(let tz=cam.worldMeadow?0:-1;tz<=1;tz++)for(let tx=-1;tx<=1;tx++){
   const offsetX=tx*1024,offsetZ=tz*1024,raised=!!apron||cam.relief&&!tx&&!tz
   for(let j=apron&&tz?side:0;j<rows;j+=block)for(let i=0;i<side;i+=block){
    const X=(i+block*.5)*spacing-512+offsetX-x,Z=(j+block*.5)*spacing-zOrigin+offsetZ-z
    const f=X*s+Z*c,d=p*y-q*f,pad=raised?radius+80:radius
    if(d-pad>cam.far||d+pad<.135*focal)continue
    const span=(d+pad)/focal
    if(Math.abs(X*c-Z*s)>radius+(cx+32)*span||p*f+q*y>pad+(cy+90)*span||p*f+q*y< -pad-cy*span)continue
    for(let row=j;row<min(rows,j+block);row++)for(let k=row*side+i,end=row*side+min(side,i+block);k<end;k++){
     if(!size[k])continue
     const wx=xs[k]+offsetX,wz=zs[k]+offsetZ
     const a=wx-x,b=wz-z,forward=a*s+b*c,Y=raised?y-ground[k]:y,range=p*Y-q*forward
     if(range<.135*focal||range>cam.far)continue
     const scale=focal/range,u=round(cx+scale*(a*c-b*s)),v=round(cy+scale*(p*forward+q*Y))
     if(u< -32||u>=w+32||v<0||v>=heads.length)continue
     if(stream){
      // Below one pixel of root spacing, neighbouring blades cover the
      // same samples. Thin by stable root identity, never by frame number.
      const pad=2+size[k]*scale*1.45
      if(v>h+pad||u< -pad||u>w+pad)continue
      if(scale<.96&&bias[k]<.49&&((Math.imul(k,0x9e3779b1)>>>0)/4294967296)>max(.15,scale*scale*1.09))continue
     }
     if(index>=slots)continue
     root[index]=k;worldX[index]=wx;worldZ[index]=wz;screen[index]=u
     next[index]=heads[v];heads[v]=index++
    }
   }
  }
 }
 function projectRoots(cam,project,depth){
  const {yaw,pitch,zoom}=cam,s=sin(yaw),c=cos(yaw),p=sin(pitch),q=cos(pitch)
  const [ox,oy]=project(0,0,0),pad=farm?56:short?10:24
  const cx=(w*.5-ox)/zoom,cz=(heads.length*.5-oy)/(p*zoom)
  const reachX=(w*.5+pad)/zoom,reachZ=heads.length*.5/(p*zoom)+(cam.relief||apron?100*q/p:0)
  const rx=Math.abs(c)*reachX+Math.abs(s)*reachZ,rz=Math.abs(s)*reachX+Math.abs(c)*reachZ
  const gx=(cx*c+cz*s+512)/spacing,gz=(cz*c-cx*s+zOrigin)/spacing
  const i0=floor(gx-rx/spacing),i1=floor(gx+rx/spacing),j0=floor(gz-rz/spacing),j1=floor(gz+rz/spacing)
  const need=(i1-i0+1)*(j1-j0+1)
  if(need>slots){
   slots=Math.ceil(need*1.25)
   next=new Int32Array(slots);screen=new Int32Array(slots);root=new Int32Array(slots)
   worldX=new Float32Array(slots);worldZ=new Float32Array(slots)
  }
  heads.fill(-1)
  let index=0
  for(let j=j0;j<=j1;j++){
   if(apron&&j<0)continue
   const tz=apron?max(0,floor(j/side)-1):floor(j/side),row=(j-tz*side)*side
   for(let i=i0;i<=i1;i++){
    const tx=floor(i/side),k=row+i-tx*side
    if(!size[k]||cam.worldMeadow&&tz<0)continue
    const x=xs[k]+1024*tx,z=zs[k]+1024*tz,u=round(ox+zoom*(c*x-s*z))
    if(u< -pad||u>=w+pad)continue
    const Y=(apron||cam.relief&&!tx&&!tz)?ground[k]:0
    const f=s*x+c*z,v=round(oy+zoom*(p*f-q*Y))
    if(v<0||v>=heads.length||(!farm&&depth&&u>=0&&u<w&&depth[v*w+u]>q*f+p*Y+2))continue
    root[index]=k;worldX[index]=x;worldZ[index]=z;screen[index]=u
    next[index]=heads[v];heads[v]=index++
   }
  }
 }
 function contact(players){
  // Meadow grass parts along the sides of the moving body. The toes only
  // brush blades already underneath the player, never a circle ahead of it.
  for(const {u,v,moving,hop=0,squeeze=0,heading,facing=0} of players){
   if(stream&&!moving)continue
   const radius=farm?32:stream?8:19+squeeze*4,scale=1-hop*.045
   const angle=heading??facing,rightX=cos(angle),rightZ=-sin(angle)
   const x0=max(0,floor((u-radius+512)/spacing)),x1=min(side-1,floor((u+radius+512)/spacing))
   const z0=max(0,floor((v-radius+zOrigin)/spacing)),z1=min(rows-1,floor((v+radius+zOrigin)/spacing))
   for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
    const k=j*side+i,dx=xs[k]-u,dz=zs[k]-v,d=Math.sqrt(dx*dx+dz*dz)
    if(d>=radius)continue
    if(farm){stalks.touch(k,dx,dz,heading??facing);continue}
    if(stream){
     const forward=dz*rightX-dx*rightZ
     if(forward>=4)continue
     const cross=dx*rightX+dz*rightZ
     const side=Math.abs(cross)<.45?(bias[k]<0?-1:1):Math.sign(cross)
     const force=.72*scale*smooth(min(1,(radius-d)/5))*smooth(min(1,(4-forward)/4))
     if(force*force>pushX[k]**2+pushZ[k]**2){
      pushX[k]=side*force*rightX;pushZ[k]=side*force*rightZ
     }
     continue
    }
    const force=scale*min(1,(radius-d)*.095)
    if(force*force>pushX[k]**2+pushZ[k]**2){pushX[k]=force*dx/max(.1,d);pushZ[k]=force*dz/max(.1,d)}
   }
  }
 }
 // Grass blades and flower sprites have the same depth rule as standing players.
 let plantDepth=null,rootDepth=0,rootY=0,riseScale=0,tipDepth=0,invHeight=0
 function dot(x,y,c){
  if(x<0||x>=w||y<0||y>=h)return
  const k=y*w+x
  if(plantDepth){
   const rise=rootY-y
   const d=rootDepth+rise*riseScale+tipDepth*min(1,max(0,rise*invHeight))
   if(plantDepth[k]>d+.001)return
   plantDepth[k]=d
  }
  pixels[k]=c
 }
 function stroke(x,y,a,b,c){
  const steps=max(1,round(max(Math.abs(a-x),Math.abs(b-y))))
  for(let i=0;i<=steps;i++)dot(round(x+(a-x)*i/steps),round(y+(b-y)*i/steps),c)
 }
 const {flower,rotor}=createBlooms(dot,stroke)
 function draw(time,camera,players,project,depth,weather){
  stream?.(time,camera,players,project,depth)
  if(previous!==camera){if(camera.focal)cameraRoots(camera);else projectRoots(camera,project,depth);previous=camera}
  const dt=max(0,min(.1,time-lastTime)),decay=Math.exp(-dt*(stream?7:3.3));lastTime=time
  contact(players);stalks?.advance(dt)
  const windClock=weather?.windTime??time
  const drift=windClock*29+14*noise(.38*time,51),sweep=windClock*9+26*noise(93,time*.18)
  const gust=weather?.gust??0,breeze=.58+.38*noise(time*.26,64)+.37*gust,direction=.7*noise(51,time*.21)
  const airX=cos(direction),airZ=sin(direction)
  const {zoom,yaw,pitch}=camera,c=cos(yaw),s=sin(yaw),p=sin(pitch),q=cos(pitch)
  for(let v=0;v<heads.length;v++)for(let slot=heads[v];slot!==-1;slot=next[slot]){
   const k=root[slot],x=worldX[slot],z=worldZ[slot],u=screen[slot]
   const altitude=(apron||camera.relief&&x===xs[k]&&z===zs[k])?ground[k]:0
   const dist=camera.focal?camera.p*(camera.y-altitude)-q*(s*(x-camera.x)+c*(z-camera.z)):0
   const zoom=camera.focal?camera.focal/dist:camera.zoom
   const local=x===xs[k]&&z===zs[k],a=local?pushX[k]:0,b=local?pushZ[k]:0,press=min(1,a*a+b*b)
   if(!farm&&local){pushX[k]*=decay;pushZ[k]*=decay}
   const xx=x+warp[k],zz=z+curl[k]
   const broad=noise((xx-drift)*.015,(zz-sweep)*.012)
   const coarse=stream&&zoom<.62
   const eddy=coarse?bias[k]:noise((xx+.42*sweep)*.035,(zz-drift*.64)*.032)
   const ripple=coarse?0:noise((xx-drift*1.7)*.052,(zz+sweep)*.044)
   const crest=smooth(max(0,min(1,.18+breeze*(broad+.54*eddy+.27*ripple))))
   const wind=.09+.38*gust+.66*crest+.18*ripple+.12*bias[k],length=size[k]*zoom
   const dx=(wind*airX*(farm?.18:1)+a*(farm?.53:1))*length
   const dz=((wind*airZ+.24*eddy)*(farm?.18:1)+b*(farm?.53:1))*length
   const lift=farm?1-.075*press-.018*crest:1-(stream?.1575:.78)*press-.18*crest
   const X=u+round(c*dx-s*dz),Y=v+round(p*(s*dx+c*dz)-q*length*lift)
   if(!short&&depth){
    rootDepth=camera.focal?(camera.eye??0)-dist:q*(s*x+c*z)+p*altitude;rootY=v;riseScale=p/(max(.25,q)*zoom)
    // The bending tip can move toward or away from the camera as well as sideways.
    tipDepth=(s*dx+c*dz)/(max(.25,q)*zoom);invHeight=1/max(1,v-Y)
    plantDepth=depth
   }
   if(farm){flower(u,v,X,Y,k,zoom,yaw);continue}
   const shade=min(7,max(1,round(3+tint[k]+2.8*crest+.38*eddy-2*press)))
   const steps=max(1,Math.abs(Y-v),Math.abs(X-u))
   for(let i=0;i<steps;i++){
    const f=i/steps,xx=u+round((X-u)*f*(.58+.42*f)),yy=v+round((Y-v)*f)
    dot(xx,yy,blades[f<.35?shade-1:shade]);if(f<.45)dot(xx+1,yy,blades[shade-1])
   }
   dot(X,Y,blades[shade+1+(bias[k]>.3?1:0)])
   if(!winter&&!autumn&&bias[k]>.494&&(stream||press<.1)){
    const petal=wild[k%4]
    dot(X,Y,petal);dot(X+1,Y,petal);dot(X,Y-1,petal)
    if(!short){dot(X-1,Y,petal);dot(X,Y+1,petal);dot(X,Y,ink(0xffbf48))}
   }
  }
  plantDepth=null
 }
 // Small, asynchronous pools of light above the meadow, never screen dust.
 function fireflies(time,cam,project,depth,strength){
  for(let j=0;j<480;j++){
   const phase=j*2.39996,t=time*(.54+.21*sin(j*3.8))+phase
   const pulse=max(0,sin(t*1.73)+.15)*(.7+.3*cos(t*.69))
   if(pulse<.08)continue
   const x=(j<120?170:465)*sin(j*71.93)+11*sin(t)+4*cos(phase+t*2)
   const z=j<120?48+107*cos(j*37.81):j%3?400*cos(j*37.81):-105+48*sin(x*.011)+29*cos(j)
   const [u,v,d,k=cam.zoom]=project(x,19+6*sin(t*1.4)+8*cos(j*2),z+8*cos(t*.82))
   if(u<0||u>=w||v<0||v>=h||depth?.[v*w+u]>d+1)continue
   const glow=strength*Math.sqrt(pulse)*min(1,k*k*1.2),r=min(11,max(2,round(6*k)))
   // Illuminate nearby grass under the brightest low flyers, not the sky.
   if(glow>.64&&depth){
    const [cx,cy,ground]=project(x,8,z+8*cos(t*.82))
    for(let b=-r;b<=r;b++)for(let a=-r;a<=r;a++){
     const n=(cy+b)*w+cx+a
     if(cx+a<0||cx+a>=w||n<0||n>=pixels.length||Math.abs(depth[n]-ground)>16)continue
     const f=1-(a*a+2*b*b)/(r*r);if(f<0)continue
     const c=pixels[n],t=glow*f*f
     pixels[n]=(c&0xffff0000)|min(255,(c&255)+42*t)|(min(255,(c>>8&255)+52*t)<<8)
    }
   }
   for(let b=max(-v,-r);b<=min(h-1-v,r);b++)for(let a=max(-u,-r);a<=min(w-1-u,r);a++){
    const dist=a*a+b*b
    if(dist>r*r)continue
    const n=(v+b)*w+u+a,col=pixels[n],f=glow*(dist===0?1:.37*(1-dist/(r*r))**3)
    pixels[n]=0xff000000|min(255,(col&255)+228*f)|(min(255,(col>>8&255)+221*f)<<8)|(min(255,(col>>16&255)+86*f)<<16)
   }
  }
 }
 // Butterflies hover at grass height, then lift and drift between flowers.
 function details(time,camera,project,depth,dark=0,weather,activity=1){
  if(farm){rotor(time,camera,project,depth,w,dark);return}
  if(!clouds)return
  const rain=weather?.rain??0,snow=weather?.snow??0,fog=weather?.fog??0,storm=weather?.storm??0
  const cloudCover=weather?.cloud==null?1:min(1.35,.45+.75*(weather.cloud+.35*(weather.storm??0)))
  if(dark<.75)clouds(weather?.windTime??time,camera,project,cloudCover*activity)
  const clearSky=activity*max(0,(1-rain)*(1-snow)*(1-fog*.78)*(1-storm*.85))
  if(winter||autumn){
   // Small staggered flocks cross a fixed stretch of the valley, not the HUD.
   const pass=(time+5)%31
   if(pass<17&&dark<.45&&clearSky>.48){
    for(let n=0;n<5;n++){
     const trail=Math.ceil(n/2),side=n%2?1:-1
     const x=(pass-8)*75-22*trail,z=-12+side*trail*25+42*sin(.23*pass)
     const [u,v,d,k=camera.zoom]=project(x,102+4*sin(time+n),z)
     if(u<8||v<6||u>=w-8||v>=h-6)continue
     const span=max(2,min(7,round(5*k))),flap=.5*sin(time*6+n*3)+.26
     for(let i=-span;i<=span;i++){
      const t=Math.abs(i)/span,j=v-round(span*t*(flap+.54-.54*t)),idx=j*w+u+i
      if(depth[idx]<=d)pixels[idx]=0xff594234
     }
    }
   }
   return
  }
  if(dark>.18&&clearSky>.001)fireflies(time,camera,project,depth,(dark-.18)/.82*clearSky)
  if(dark>=.55||clearSky<.03)return
  const {zoom,yaw,pitch}=camera,c=cos(yaw),s=sin(yaw)
  const [ox,oy]=project(0,0,0),dx=(w/2-ox)/zoom,dz=(h/2-oy)/(zoom*sin(pitch))
  const cx=camera.focal?camera.u:dx*c+dz*s,cz=camera.focal?camera.v:dz*c-dx*s
  for(let j=0;j<72*clearSky;j++){
   const phase=j*2.39996,t=time*(.85+.08*(j%5))+phase
   const fly=smooth(min(1,max(0,.62+.85*sin(t*.47))))
   const x=(j%9-4)*113+47*noise(j+7,time*.23)+fly*12*sin(t*1.5)
   const z=(floor(j/9)-3.5)*128+52*noise(time*.27,j+17)+fly*9*cos(t*1.07)
   const lift=13+fly*(14+6*sin(t*2.3))+2*sin(t*3)
   const [u,v,d,k=zoom]=project(x+1024*round((cx-x)/1024),lift,z+1024*round((cz-z)/1024))
   if(u< -5||v< -5||u>=w+5||v>=h+5||depth?.[v*w+u]>d+1)continue
   const flap=.5+.5*cos(t*14),span=max(1,round(min(1.8,k)*(1+2.5*flap)))
   const color=wings[j%wings.length],tilt=round(sin(t+yaw))
   for(const side of [-1,1]){
    const y=v+side*tilt
    for(let i=1;i<=span;i++){
     const a=u+side*i
     dot(a,y-1,color);dot(a,y,color)
     if(i<span)dot(a,y+1,color)
     if(i===span)dot(a,y-2,tip)
    }
    if(span>=3)dot(u+side*span,y+1,rim)
   }
   dot(u,v-1,body);dot(u,v,body);dot(u,v+1,body)
  }
 }
 return {draw,details}
}

// Rotate along one inclined great circle. Presets frame the disc just above
// the mountain ridge; continuous time carries it below the horizon.
export function seasonAt(ms){
 const month=new Date(Number(ms)+8*3600000).getUTCMonth()
 return month===11||month<2?'winter':month<5?'spring':month<8?'summer':'autumn'
}
export function sunDirection(hour,season){
 const a=(hour-12)*Math.PI/12,axis=.47,tilt=season==='winter'?.98:season==='summer'?.29:.48
 const east=sin(a),north=cos(a)*sin(tilt)
 const x=east*sin(axis)-north*cos(axis),z=east*cos(axis)+north*sin(axis)
 const y=cos(a)*cos(tilt)
 return {x,y,z,bearing:Math.atan2(x,z),altitude:Math.asin(y)}
}

// Local wall time drives sunlight independently of the room's weather clock.
// No location permission: equinox lighting, sunrise 06:00, sunset 18:00.
export function localHour(date=new Date()){
 return date.getHours()+date.getMinutes()/60+date.getSeconds()/3600
}
export const weatherModes={clear:'晴朗',cloudy:'多云',drizzle:'毛毛雨',rain:'降雨',storm:'雷暴',fog:'雾',snow:'降雪',wind:'大风',auto:'自动'}

// Each weather system carries independent ingredients. Clouds arrive before
// precipitation, wind surges ahead of the front, fog lifts slowly and the
// ground stays wet long after the shower has passed.
const weatherPresets={
 clear:{cloud:0,rain:0,rate:1,snow:0,fog:0,wind:.14,storm:0},
 cloudy:{cloud:.72,rain:0,rate:1,snow:0,fog:.07,wind:.3,storm:0},
 drizzle:{cloud:.82,rain:.28,rate:.35,snow:0,fog:.15,wind:.2,storm:0},
 rain:{cloud:1,rain:1,rate:1,snow:0,fog:.22,wind:.42,storm:0},
 storm:{cloud:1,rain:1,rate:1.35,snow:0,fog:.28,wind:.9,storm:1},
 fog:{cloud:.5,rain:0,rate:1,snow:0,fog:1,wind:.06,storm:0},
 snow:{cloud:.88,rain:0,rate:1,snow:.85,fog:.18,wind:.3,storm:0},
 wind:{cloud:.36,rain:0,rate:1,snow:0,fog:.04,wind:.95,storm:0}
}
// Auto rotates through real weather systems rather than oscillating a cloud
// scalar. Each front blends out of the previous one before it settles.
const autoSequence=[['clear',36],['cloudy',28],['wind',26],['cloudy',20],['drizzle',24],['rain',30],['storm',34],['rain',20],['fog',34],['cloudy',22],['snow',48],['cloudy',20],['clear',30]]
const autoModes=autoSequence.map(([mode])=>weatherPresets[mode])
const autoStarts=[],autoDurs=autoSequence.map(([,d])=>d)
let autoTotal=0
for(const [,d] of autoSequence){autoStarts.push(autoTotal);autoTotal+=d}
function autoTarget(clock,out){
 const t=((clock%autoTotal)+autoTotal)%autoTotal
 let i=0
 while(i+1<autoStarts.length&&t>=autoStarts[i+1])i++
 const prev=autoModes[(i+autoModes.length-1)%autoModes.length],next=autoModes[i]
 const local=t-autoStarts[i],fade=min(14,autoDurs[i]*.55)
 const f=local<fade?smooth(local/fade):1
 out.cloud=prev.cloud+(next.cloud-prev.cloud)*f
 out.rain=prev.rain+(next.rain-prev.rain)*f
 out.rate=prev.rate+(next.rate-prev.rate)*f
 out.snow=prev.snow+(next.snow-prev.snow)*f
 out.fog=prev.fog+(next.fog-prev.fog)*f
 out.wind=prev.wind+(next.wind-prev.wind)*f
 out.storm=prev.storm+(next.storm-prev.storm)*f
 return out
}
// Use the same calendar as the resident's schedule, not the device timezone.
// Transform the front itself so footsteps, lightning, umbrellas and the NPC's
// plans agree with the precipitation rendered in the continuous world.
function forecast(date,out,state){
 const ms=date.getTime()
 autoTarget(ms/60000,out)
 if(seasonAt(ms)==='winter'){
  out.snow=min(1,out.snow+out.rain)
  out.rain=out.storm=0
  if(state)state.rain=state.storm=state.wet=0
 }else{
  out.rain=min(1,out.snow+out.rain);out.snow=0
  if(state)state.snow=state.snowCover=0
 }
 return out
}
export function weatherAt(date){return forecast(date,{})}
function lightningHash(n){
 let h=Math.imul(n^0x9e3779b9,0x45d9f3b)
 h=Math.imul(h^(h>>>16),0x45d9f3b)
 return (h^(h>>>13))>>>0
}
export function climate(period,weather,worldClock=false){
 let previous,windTime,initialized=false,lastLocal
 weather=weather==='auto'||Object.hasOwn(weatherPresets,weather)?weather:'clear'
 const state={dark:0,dawn:0,dusk:0,hour:0,cloud:0,rain:0,wet:0,gust:0,
  snow:0,fog:0,flash:0,storm:0,wind:0,rainRate:1,front:0,snowCover:0,
  windX:1,windZ:0,flashSeed:-1,flashBearing:0,flashAge:-1,visibility:1,daylight:0,mode:weather}
 const target={cloud:0,rain:0,rate:1,snow:0,fog:0,wind:0,storm:0}
 function update(time,clock=time,date){
  const dt=previous==null?0:max(0,min(.25,time-previous));previous=time
  const live=period==='local',manual=typeof period==='number'
  if(live)date??=new Date()
  let hour
  if(manual)hour=period/60
  else if(live)hour=worldClock?((date.getTime()/3600000+8)%24+24)%24:localHour(date)
  else if(period==='cycle')hour=((clock/30+6)%24+24)%24
  else hour=({dawn:6,day:12,dusk:18,night:0})[period]??12
  const solarHour=period==='dusk'?17.32:period==='dawn'?6.68:hour
  // A resumed tab must not replay the hours it missed. Manual preset
  // changes, on the other hand, keep the short existing transition.
  const resync=live&&lastLocal!=null&&Math.abs(hour-lastLocal)>.01
  lastLocal=live?hour:null
  if(!initialized||resync||manual)state.hour=solarHour
  const delta=((solarHour-state.hour+36)%24)-12
  state.hour=(state.hour+max(-dt*10,min(dt*10,delta))+24)%24
  state.sun=sunDirection(state.hour,worldClock&&date?seasonAt(date):undefined)
  const edge=Math.abs(hour-12),warm=smooth(max(0,1-Math.abs(edge-6)/3))
  const settle=initialized&&!resync
  function approach(key,value,seconds,immediate=false){
   const step=dt/seconds
   state[key]=settle&&!immediate?state[key]+max(-step,min(step,value-state[key])):value
  }
  approach('dark',smooth(min(1,max(0,live||manual?(edge-5.65)/1.65:(edge-6)/2))),.9,manual)
  approach('dawn',hour<12?warm:0,1,manual);approach('dusk',hour>=12?warm:0,1,manual)

  if(weather==='auto'){
   // An accelerated study uses seconds. In live mode a front lasts tens of
   // minutes and is shared across rooms, reloads and late arrivals.
   if(live)forecast(date,target,state)
   else autoTarget(clock,target)
  }
  else{
   const p=weatherPresets[weather]??weatherPresets.clear
   target.cloud=p.cloud;target.rain=p.rain;target.rate=p.rate
   target.snow=p.snow;target.fog=p.fog;target.wind=p.wind;target.storm=p.storm
  }
  const prevCloud=state.cloud
  approach('cloud',target.cloud,1.6)
  // Rain and snow wait for the cloud deck to thicken underneath the front.
  const rainGate=smooth(min(1,max(0,(state.cloud-.44)/.36)))
  approach('rain',target.rain*rainGate,1.1)
  approach('rainRate',target.rate,2)
  const snowGate=smooth(min(1,max(0,(state.cloud-.3)/.4)))
  approach('snow',target.snow*snowGate,2.4)
  approach('fog',target.fog,4.5)
  approach('wind',target.wind,2.8)
  approach('storm',target.storm,2)
  approach('wet',state.rain,state.rain>state.wet?2.1:18)
  if(initialized)approach('snowCover',state.snow,state.snow>state.snowCover?22:70)
  // Leading-edge signal: dry thickening cloud ahead of the precipitation.
  const arrival=dt>0?max(0,(state.cloud-prevCloud))/dt:0
  const frontGoal=min(1,arrival*2.2+max(0,state.storm-state.wet)*.35)
  state.front=settle?state.front+(frontGoal-state.front)*min(1,dt*1.8):frontGoal

  // Sustained wind and gusts share one slowly turning direction.
  const angle=.75*noise(51,time*.045)+.5*sin(time*.09)+.6
  state.windX=cos(angle);state.windZ=sin(angle)
  const wave=.72+.2*sin(time*1.47)+.07*cos(time*3.1)+.05*sin(time*.43)
  state.gust=min(1,max(0,state.wind*(wave+.22*state.front)))
  windTime=windTime==null?time:windTime+dt*(1+state.gust*2+state.storm*1.1)
  state.windTime=windTime

  // Distant lightning strikes arrive in irregular cycles during a storm.
  let flash=0,seed=-1,bearing=0,age=-1
  if(state.storm>.03){
   const periodL=5.4,t0=time+.7,cycle=floor(t0/periodL),phase=t0-cycle*periodL
   const h=lightningHash(cycle),at=.35+((h&1023)/1024)*(periodL-1.7),a=phase-at
   if(a>=0&&a<1.3){
    const power=.5+.5*((h>>>10&255)/255)
    flash=min(1,state.storm*power*(Math.exp(-a*15)+(a>.085?.55*Math.exp(-(a-.085)*21):0)+(a>.19?.26*Math.exp(-(a-.19)*30):0)))
    seed=cycle;bearing=((h>>>18&1023)/1024)*Math.PI*2;age=a
   }
  }
  state.flash=flash;state.flashSeed=seed;state.flashBearing=bearing;state.flashAge=age

  const sunUp=max(0,min(1,state.sun.y*6))
  state.sunlight=sunUp*(1-state.cloud)*(1-state.dark)*(1-.55*state.fog)*(1-.3*state.snow)
  state.lowSun=state.sunlight*max(0,1-state.sun.y/.89)
  state.daylight=sunUp*(1-state.dark)
  state.visibility=max(.05,1-.72*state.fog-.25*state.rain-.2*state.snow)
  state.mode=weather
  initialized=true
  return state
 }
 return {update,set(p,w){period=p;weather=w==='auto'||Object.hasOwn(weatherPresets,w)?w:'clear'}}
}

// A stable lattice of rain columns. Each shower repeats at a different
// phase; camera movement only changes which columns we visit.
export function rainfall(){
 let last
 return (time,air,cam,roof,ground,paint,impact)=>{
  const elapsed=last==null?.04:min(.12,max(0,time-last));last=time
  if(!air.rain)return
  const centre=cam.focal?[cam.u,cam.v]:cam.pick(cam.ox+(cam.panX??0),cam.oy+(cam.panY??0))
  const x0=floor((centre[0]||0)/16),z0=floor((centre[1]||0)/16)
  const wind=air.gust*.23
  for(let j=z0-32;j<=z0+32;j++)for(let i=x0-32;i<=x0+32;i++){
   let n=Math.imul(i,73856093)^Math.imul(j,19349663)
   n=Math.imul(n^(n>>>16),0x45d9f3b)>>>0
   if((n&255)>=256*air.rain)continue
   const phase=time+((n>>>8)&4095)/4096,cycle=floor(phase),age=phase-cycle
   const key=Math.imul(n+cycle,0x9e3779b1)>>>0
   const x=i*16+(key>>>24)/16,z=j*16+((key>>>12)&255)/16
   const rate=air.rainRate??1,speed=(192+(key&63))*(.65+.35*rate),base=ground(x,z)
   // Trace upwards from the ground through the underside of the canopy.
   const sheltered=roof&&(x-roof.x-wind*(roof.y-base))**2+(z-roof.z)**2<roof.r**2
   const height=sheltered?roof.y:base,hitX=x-wind*(height-base)
   if(age<.1){
    if(age<elapsed)impact(hitX,height,z,sheltered)
    paint(hitX,height,z,0,0,age*10)
   }else{
    const up=(1-age)*speed
    paint(hitX-up*wind,height+up,z,wind,(6+(key&7))*rate,-1)
   }
  }
 }
}
