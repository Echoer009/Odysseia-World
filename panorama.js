import {mix,clamp} from './perspective.js'
import {landscape} from './starry.js'
const {round,min,max,floor,sin,cos,abs,atan2,sqrt,PI}=Math
const rgb=(r,g,b)=>0xff000000|((b&255)<<16)|((g&255)<<8)|(r&255)
function brighten(c,r,g,b){
 const cr=min(255,(c&255)+r),cg=min(255,(c>>8&255)+g),cb=min(255,(c>>16&255)+b)
 return 0xff000000|(cb<<16)|(cg<<8)|cr
}
export const skyFiles={'01':'clouds','04':'sunset','25':'twilight',grove:'aurora',lake:'dome',starry:'star-scroll'}
// Beyond the voxel draw distance, intersect the same ground plane. Filter
// fine detail as the footprint grows towards the horizon instead of stretching
// the last scanline of the sky over the distance fog.
function farField(map,land,texture,sw,sh,uv,w,skyline,face){
 const heights=new Float32Array(w)
 const side=512,colors=land?.tops??new Uint32Array(side*side)
 const palette={
  '01':[0xff36583a,0xff509153,0xff71bc98],
  '04':[0xff334b64,0xff508eb1,0xff89d6f1],
  grove:[0xff522d22,0xff925f4b,0xffce997c],
  '25':[0xff694d50,0xffbb8773,0xffeebea4],
  starry:[0xff422c1b,0xff66472c,0xff91694c]
 }[map]
 const [dark,mid,light]=face.moon?(map==='01'?[0xff382216,0xff513c18,0xff777744]:[0xff392320,0xff604936,0xff9d8964]):
  face.sunlit&&(map==='25'||map==='grove')?[0xff997252,0xffe9c5a0,0xffffe6d3]:palette
 const ridge=new Float32Array(1024)
 for(let i=0;i<ridge.length;i++){
  const a=2*PI*i/ridge.length
  ridge[i]=sin(7*a)*.032+sin(16*a)*.018+cos(33*a)*.009+sin(61*a)*.004
 }
 if(!land)for(let j=0;j<side;j++)for(let i=0;i<side;i++){
  const u=2*PI*i/side,v=2*PI*j/side
  const seed=Math.imul(i+side*j,0x9e3779b1)>>>0
  const hill=.25*sin(5*u+2*sin(v*4))+.19*cos(v*9-u*3)+.11*sin(17*u+11*v)
  const t=hill+.33*(seed/4294967296-.5)+.07*sin(51*u+v*67)
  colors[j*side+i]=t<0?mix(mid,dark,-t):mix(mid,light,t)
 }
 return (cam,buffer)=>{
  const {w,h,cx,cy,p,q,s,c,x,y,z,focal,zoom}=cam
  const snow=cam.season==='winter'?1:0
  const first=focal/zoom+(land?80:300)
  if(cam.horizon>=h||p-q*cy/focal>y/first)return
  for(let i=0;i<w;i++)heights[i]=ridge[round((atan2((i-cx)*q,focal)-cam.yaw)*1024/(2*PI))&1023]
  for(let j=max(0,floor(cam.horizon)+1);j<h;j++){
   const v=(j-cy)/focal,down=p+v*q,range=y/down
   if(range<first)break
   const forward=range*(v*p-q),dx=c*range/focal,dz=-s*range/focal
   const X=x+s*forward-cx*dx,Z=z+c*forward-cx*dz
   const t=first/range
   const detail=min(1,t*1.3)
   // A thin mountain strip must not fill the entire gap to the far plane.
   // Budget at most two output rows per source row at any pitch or zoom.
   const strip=land?.10:1-skyline
   const progress=max(t*1.88,(j-cam.horizon)/(2*sh*strip))
   const row=floor((skyline+strip*progress)*sh)
   const edge=clamp((progress-.48)/.52,0,1)
   for(let i=0,k=j*w;i<w;i++,k++){
    const a=X+i*dx,b=Z+i*dz
    const cell=land?land.index(a,b):(floor(a/4)&511)+512*(floor(b/4)&511)
    const slope=t+heights[i]
    const haze=slope<.13?.68:slope<.24?.49:slope<.34?.34:.21
    const field=mix(mid,dark,haze*(1-t))
    const seed=Math.imul(cell,0x9e3779b1)>>>0
    const fleck=seed<0x0d000000?light:colors[cell]
    let color=mix(field,fleck,detail)
    if(cam.season==='autumn')color=mix(color,0xff5085c3,.53)
    if(snow){
     const shade=clamp(haze+.24*(seed/4294967296-.5),0,1)
     const frost=face.moon?mix(0xff9c6343,0xff3b2018,shade):mix(0xfffff4df,0xffaf896b,shade)
     color=mix(color,frost,snow*.91)
    }
    // Project the foothills across a finite interval of inverse distance.
    // The irregular lower edge breaks up the join without duplicating rows.
    const weight=max(edge,clamp((slope-.12)*3.4,0,1))
    if(weight===1){buffer[k]=color;continue}
    let foot=texture[min(sh-1,row)*sw+uv[k]%sw]
    if(snow||cam.season==='autumn'){
     const l=(foot>>8&255)/255
     foot=snow?face.moon?mix(0xff321e15,0xffa27a50,l):mix(0xff975e4c,0xfffff5df,l):mix(foot,0xff447ab5,.43)
    }
    buffer[k]=mix(foot,color,weight*weight*(3-2*weight))
   }
  }
 }
}

// Light the same cloud banks from a low moon, retaining the silhouette
// of the hills. Stars belong to the panorama, not to the screen.
export function moonlight(texture,w,h){
 const result=new Uint32Array(texture.length)
 let seed=437
 const rand=()=> (seed=seed*16807%2147483647)/2147483647
 const moonX=round(w*.525),moonY=round(h*.495)
 for(let j=0,k=0;j<h;j++){
  const v=j/h,sky=mix(0xff300e09,0xff92483c,v*v)
  for(let i=0;i<w;i++,k++){
   const src=texture[k],r=src&255,g=src>>8&255,b=src>>16&255
   const cloud=clamp((r-12-158*v*v)/(221-145*v*v),0,1)
   const dx=(i-moonX)*.8,dy=j-moonY,d=dx*dx+dy*dy
   const halo=d<40000?1/(1+d/1900):0
   let col=mix(sky,0xffecb996,.52*halo)
   if(v<.84&&rand()<.0045&&cloud<.2)col=mix(col,0xfffef3db,.3+.7*rand())
   if(d<21*21)col=d<20*20?0xffdfffff:0xffc9dfec
   const shade=mix(0xff412321,0xffa16c59,clamp((g-138)/120,0,1))
   col=mix(col,shade,cloud*(1-.34*halo))
   if(v>.84&&(g<155||b<160))col=mix(0xff251711,0xff744439,(g+b)/420)
   result[k]=col
  }
 }
 return result
}

// A continuous shoreline replaces the meadow texture at the base of the
// winter and lake skies; its reflection uses the very same ray coordinates.
export function daylightShore(texture,w,h,winter){
 const out=texture.slice(),shore=new Uint16Array(w)
 for(let i=0;i<w;i++){
  const a=2*PI*i/w
  const ridge=.775+.034*sin(5*a)+.028*cos(13*a)+.013*sin(26*a)+.005*sin(89*a)
  const trees=.846+.011*cos(14*a)+.012*sin(43*a)+.009*sin(173*a)+.004*cos(512*a)
  const peaks=.76+.045*sin(5*a+.6)+.025*cos(14*a)+.012*sin(37*a)+.007*cos(85*a)+.003*sin(236*a)
  const middle=.811+.016*sin(8*a)+.013*cos(22*a)+.005*sin(71*a)
  const near=.876+.015*cos(4*a)+.008*sin(11*a)+.005*cos(33*a)
  const first=floor(h*(winter?ridge:min(peaks,middle,trees)))
  shore[i]=first
  for(let j=first;j<h;j++){
   const y=j/h,k=j*w+i,light=sin(21*a+6*y)+.44*cos(117*a+46*y)
   const snow=winter&&y<ridge+.023+.016*light
   let tone=snow?0xfffff2e9:mix(0xffdfb28e,0xffbd845c,clamp(.46+.26*light+(y-ridge),0,1))
   if(y>trees)tone=winter?mix(0xffad8360,0xffe4c09e,(y-.84)*6):mix(0xff966d36,0xff634523,clamp(.45+.2*light,0,1))
   if(!winter){
    const facet=cos(37*a+y*28)+.52*sin(118*a-y*47)+.38*sin(241*a+y*95)
    const snowline=.752+.012*sin(29*a)+.012*facet
    tone=y<snowline?mix(0xfffce0bc,0xfffffcf5,clamp(.62+.46*facet,0,1)):
     mix(0xffdba77f,0xfff8d9b6,clamp(.3+.24*facet+(y-peaks)*7,0,1))
    if(y>middle)tone=mix(0xffb68a55,0xffdbb57d,clamp(.53+.25*light,0,1))
    if(y>trees)tone=mix(0xff886331,0xffb09d53,clamp(.35+.31*light+.16*facet,0,1))
    if(y>near)tone=mix(0xff54431e,0xff818942,clamp(.53+.31*facet,0,1))
    if(y>.882&&near<.875)tone=mix(tone,0xff9bc6af,.14+.10*sin(39*a+sin(74*a)))
   }
   out[k]=tone
  }
 }
 // Keep the silhouette fixed while clouds pass behind it.
 out.shore=shore
 return out
}

// Distant flocks move in azimuth, not screen space. Mirror each wingbeat
// about the lake before the water pass refracts it.
export function gulls(cam,time,buffer,air){
 const strength=(1-air.dark)*(1-air.cloud)*(1-min(1,(air.fog??0)*1.4))*(1-min(1,(air.snow??0)*1.3))*(1-(air.storm??0))
 if(strength<.04)return
 const {w,h,cx,cy,focal,p,q,yaw}=cam
 for(let i=0;i<12;i++){
  const group=i<5?0:i<9?1:2,n=i-(group===0?0:group===1?5:9)
  const a=yaw-.38+group*2.1+.014*time-.066*n
  const f=cos(a),u=sin(a),up=.29+.026*sin(i*4.37+time*.47)+.019*n
  if(f<.25)continue
  const beat=.56*sin(time*3.6+i*5)+.28,width=i%3?3:5
  for(const side of [1,-1]){
   const den=q*f-p*up*side
   if(den<=.16)continue
   const x=round(cx+focal*u/den),y=round(cy-focal*(q*up*side+p*f)/den)
   if(x<width||x>=w-width||y<6||y>=h-6)continue
   for(let j=-width;j<=width;j++){
    const d=abs(j)/width,k=(y-side*round(width*d*(beat+.51-d*.51)))*w+x+j
    buffer[k]=mix(buffer[k],0xff644128,strength*(side===1?.84:.46))
   }
  }
 }
}

// Project both the real and mirrored sun with the same view matrix. A
// ray is tested against its angular radius, independent of texture size.
function sunlight(cam,air,buffer,uv,sw,shore,lake){
 const {sun,cloud,dark,dusk=0,fog=0,snow=0,storm=0}=air
 if(!sun||sun.y<-.065||(cloud>=.98&&storm<=0&&fog<=0))return
 const {cx,cy,focal,p,q,c,s,w,h}=cam
 const side=sun.x*c+sun.z*s,forward=sun.z*c-sun.x*s
 const radius=.031+.034*max(0,1-2*sun.y),power=(1-cloud)*(1-dark)*(1-fog*.85)*(1-snow*.35)*(1-storm*.5)
 for(let pass=0;pass<=(lake?1:0);pass++){
  const up=pass?-sun.y:sun.y,den=q*forward-p*up
  if(den<.16)continue
  const x=cx+focal*side/den,y=cy-focal*(up*q+p*forward)/den
  const span=focal*.46/(den*den)
  for(let j=max(0,floor(y-span));j<min(h,y+span);j++){
   const v=(j-cy)/focal,alt=-p-q*v,along=q-p*v
   if(pass?alt>=0:alt<0)continue
   for(let i=max(0,floor(x-span)),end=min(w,x+span);i<end;i++){
    const a=(i-cx)/focal,k=j*w+i
    const d=2*(1-(a*side+along*forward+alt*up)/sqrt(1+a*a+v*v))
    if(d>.16)continue
    const col=buffer[k]
    if(shore&&uv[k]>=sw*shore[uv[k]%sw])continue
    const sheen=pass?.33/(1+(i-x)**2/65+abs(j-y)*.018):0
    const glow=.62*max(0,1/(1+d*73)-.079)+sheen
    const red=dusk*clamp(1.4-3*sun.y,0,1)
    let lit=mix(col,mix(0xff69caff,0xff254bff,red),glow*power)
    if(d<radius*radius){
     const rim=clamp((d/(radius*radius)-.78)*4.6,0,1)
     const core=mix(0xff4b80ff,0xffa0dfff,clamp(abs(alt)*7,0,1))
     const disc=mix(0xffcaffff,mix(core,0xff303eff,rim),red)
     lit=mix(lit,disc,power*(pass?.86:1))
    }
    buffer[k]=lit
   }
  }
 }
}

export function panorama(map,w,h,texture,sw,sh,face={}){
 const meadow=map==='01',lake=map==='lake',painting=map==='starry',day=map==='01'||map==='04'
 // The meadow panorama has a fixed distant ridge. Trace its top in the
 // source image once. Low blue cloud shadows are not terrain silhouettes.
 let skylineRows=texture.shore
 if(day&&face.sunlit&&!skylineRows){
  skylineRows=new Uint16Array(sw)
  for(let i=0;i<sw;i++){
   let j=floor(sh*.84)
   while(j<sh*.89&&((texture[j*sw+i]>>8)&255)>175)j++
   skylineRows[i]=j
  }
 }
 const dome=lake&&!face.sunlit,wide=sw===3072,wind=!face.moon&&(day||face.sunlit)
 // The original lake painting is the central face of the dome. Reproject
 // actual rays (including reflected rays), never paste a screen-space frame.
 const frontUV=dome?new Int32Array(w*h):null,weight=dome?new Float32Array(w*h):null
 const sample=new Uint32Array(w*h),uv=new Int32Array(w*h),shade=new Float32Array(w*h)
 const skyline=painting?.704:wide||day?.89:.905
 const ground=lake?null:farField(map,face.land,texture,sw,sh,uv,w,skyline,face)
 // Advect the front 90 degrees only. The rest of the seamless ring stays
 // resident; rotating the camera never makes a duplicate moon.
 const front=painting?new Uint32Array(960*sh):null
 if(painting)for(let j=0;j<sh;j++)for(let i=0;i<960;i++)front[j*960+i]=texture[j*sw+(i+sw-480)%sw]
 const flow=painting?landscape(960,sh,front,960):null,brush=front?.slice()
 // Adjacent rays are smooth along a scanline, even at the horizon.
 // Interpolate coordinates, not colours: keep nearest-texel pixel edges.
 const cp=cos(-.211),sp=sin(-.211)
 const overcast=new Uint32Array(511)
 // Lightning and fog live in the sky dome's own coordinates so they pan
 // with the panorama instead of sticking to the screen.
 const flashCol=new Float32Array(sw||1),fogCol=new Float32Array(w||1)
 let lastCamera,animated=-1,limit=0,lighting=-1,lastSolar=-1,lastWeather=-1,lastFlash=-1
 function remap(cam){
  const {focal,s,c,p,q,cx,cy,pitch,yaw}=cam
  const edge=max(w,h*1.32)*.5/focal,angleLimit=Math.atan(edge)
  const fit=clamp((-.211-pitch)/.095,0,1)
  // No background can be seen below the start of the fog band.
  const near=focal/cam.zoom+(painting?80:300)
  const end=lake?h:clamp(Math.ceil(cy+focal*(cam.y/near-p)/q)+1,0,h)
  limit=end*w
  for(let j=0;j<end;j++){
   const v=(j-cy)/focal,down=p+q*v,forward=q-p*v
   const screen=skyline*min(1,j/max(1,cam.horizon))
   let U=0,V=0,A=0
   for(let i=0;i<w+8;i+=8){
    const a=(i-cx)/focal,side=a*c-forward*s,den=forward*c+a*s
    const horizontal=sqrt(a*a+forward*forward)
    const oldU=U,oldV=V,oldA=A
    if(dome){
     const theta=atan2(horizontal,abs(down)),radius=(sw-2)*theta/(PI*max(1e-8,horizontal))
     U=sw*.5+radius*side;V=sh*.5+radius*den
     A=down>0?.13+.23*(1-theta/(PI*.5)):0
    }else{
     const latitude=atan2(lake?abs(down):max(0,-down),horizontal)
     if(lake)A=down>0?.16+.26*min(1,latitude):0
     if(painting){
      const range=cp*den+sp*down,alpha=atan2(side,range)
      U=sw*(abs(alpha)<angleLimit?side/(8*edge*range):Math.sign(alpha)*(.125+.375*(abs(alpha)-angleLimit)/(PI-angleLimit)))
      const projected=.5+(cp*down-sp*den)*focal/(max(.1,range)*h)
      const blend=clamp(1-(abs(alpha)-angleLimit)*3,0,1)
      const y=skyline*(1-latitude/(.68+.75*max(0,latitude-.53)))
      V=sh*(y*(1-blend)+(clamp(projected,0,skyline)*(1-fit)+screen*fit)*blend)
     }else{
      U=sw*(.5+(atan2(a,forward)-yaw)/(wide||meadow?2*PI:PI))
      const knee=wide||meadow?.58:.48,span=wide||meadow?.69:.59
      V=sh*skyline*(latitude<knee?1-latitude/span:(1-knee/span)*Math.exp(-(wide||meadow?5:3.2)*(latitude-knee)))
     }
    }
    if(!i)continue
    const step=min(8,w-i+8),du=(U-oldU-(dome?0:round((U-oldU)/sw)*sw))/8,dv=(V-oldV)/8
    for(let n=0,k=j*w+i-8;n<step;n++,k++){
     const X=floor(oldU+n*du),Y=floor(oldV+n*dv)
     uv[k]=Y*sw+X-floor(X/sw)*sw
     if(lake)shade[k]=oldA+n*(A-oldA)/8
     if(dome){
      const r=(i-8+n-cx)/focal,d=forward*c+r*s
      const u=.5+(r*c-forward*s)*focal/(d*max(w,h*1.32)),b=1-abs(down)*focal/(d*cy)
      weight[k]=d>0?clamp(min(u,1-u,b)*12,0,1):0
      frontUV[k]=min(359,floor(b*360))*1280+floor(u*1280)
     }
    }
   }
  }
 }
 function update(cam,time){
  if(cam!==lastCamera){
   if(!lastCamera||cam.pitch!==lastCamera.pitch||cam.yaw!==lastCamera.yaw||cam.focal!==lastCamera.focal||cam.y!==lastCamera.y||cam.zoom!==lastCamera.zoom){
    remap(cam);animated=-1
   }
  }
  const {dawn=0,dusk=0,cloud=0,windTime=time,dark=0,snow=0,fog=0,storm=0,rain=0}=face.air??{}
  const flash=face.air?.flash??0,bearing=face.air?.flashBearing??0
  const warm=dawn+dusk,light=round(dark*64)*2097152+round(dawn*64)+128*round(dusk*64)+16384*round(cloud*64)
  const weatherKey=((round(snow*32)*33+round(fog*32))*33+round(storm*32))*33+round(rain*32)
  const flight=flash>.004
  const flashKey=flight?round(flash*64)*128+round(((bearing/(2*PI))%1+1)%1*64):0
  const solar=face.sunlit&&face.air?.sun?floor(face.air.hour*600):0
  const low=face.air?.lowSun??0
  const tick=dome&&face.pixels?1:flow?floor(time*18):wind?floor(windTime*(wide?1.6:3)):0
  if(solar===lastSolar&&light===lighting&&tick===animated&&weatherKey===lastWeather&&flashKey===lastFlash&&(!ground||cam===lastCamera))return sample
  lastCamera=cam
  animated=tick;lighting=light;lastSolar=solar;lastWeather=weatherKey;lastFlash=flashKey
  if(flow)flow(brush,time,0)
  const drift=wind?tick%sw:0
  const lakeTint=face.sunlit?mix(0xffa15324,0xff6c335b,dusk):0xff260c05
  if(cloud||storm||snow)for(let i=0;i<=510;i++){
   let lo=0xff583729,hi=0xffe2d7c8
   if(storm>0){lo=mix(lo,0xff241f2c,storm*.85);hi=mix(hi,0xff667085,storm*.8)}
   if(snow>0){lo=mix(lo,0xff7d8592,snow*.72);hi=mix(hi,0xfff2f5fa,snow*.86)}
   const grey=mix(lo,hi,i/510*(1-dark*.8))
   overcast[i]=mix(grey,0xff301b13,dark*.72)
  }
  const cloudMix=min(.98,cloud*.91+.06*storm+.05*snow)
  const hasFog=fog>.085||rain>.012||snow>.04||storm>.08
  if(flight){
   for(let col=0;col<sw;col++){
    let a=(col/sw-.5)*2*PI-bearing
    a-=round(a/(2*PI))*2*PI
    flashCol[col]=flash*(.24+.76/(1+3.4*a*a))
   }
  }
  let fogColor=0
  if(hasFog){
   let fr=220,fg=228,fb=236
   if(warm>0){const w=min(1,warm);fr=round(fr+(238-fr)*w);fg=round(fg+(212-fg)*w);fb=round(fb+(194-fb)*w)}
   if(snow>0){fr=round(fr+(242-fr)*snow);fg=round(fg+(245-fg)*snow);fb=round(fb+(250-fb)*snow)}
   if(storm>0){fr=round(fr+(168-fr)*storm*.8);fg=round(fg+(180-fg)*storm*.8);fb=round(fb+(198-fb)*storm*.8)}
   if(dark>0){fr=round(fr+(42-fr)*dark);fg=round(fg+(52-fg)*dark);fb=round(fb+(70-fb)*dark)}
   fogColor=rgb(fr,fg,fb)
   if(fog>.012)for(let x=0;x<w;x++)fogCol[x]=.58+.42*sin(x*.019+time*.13+sin(x*.0061+time*.047)*2.1)
  }
  for(let k=0;k<limit;k++){
   const j=uv[k],column=j%sw,shore=skylineRows?.[column]
   const shift=wind&&j<sw*(shore??sh*.84)?drift:0
   let color=texture[j+shift-(column+shift>=sw?sw:0)]
   if(dome&&face.pixels&&weight[k])color=mix(color,face.pixels[frontUV[k]],weight[k])
   if(painting&&(column<480||column>=sw-480))color=brush[floor(j/sw)*960+(column+480)%sw]
   if(face.sunlit&&low>.01)color=mix(color,0xff81bcff,low*.16)
   if(warm&&face.sunlit&&cloud<1&&shore!==undefined&&j>=sw*shore){
    color=mix(color,mix(0xff523952,0xffa3bcf9,clamp(((color>>8&255)-72)/200,0,1)),warm*.88)
   }else if(warm&&face.sunlit&&cloud<1){
    const v=floor(j/sw)/sh,lum=(color&255)/255
    const yaw=(column/sw-.5)*2*PI-face.air.sun.bearing
    const a=yaw-round(yaw/(2*PI))*2*PI,b=v-.82
    const halo=1/(1+3.3*a*a+6*b*b)
    const cover=clamp((lum-v*.57)*1.8,0,1)
    let tone
    if(dusk>dawn){
     // Broad rose afterglow and peach cloud rims, with cooler violet
     // shadows away from the sun. Keep the panorama seam continuous.
     const zenith=mix(0xff612b35,0xff734dc3,clamp(v*1.66-.26,0,1))
     const horizon=mix(zenith,0xff384be8,clamp((v-.42)*2.4,0,1))
     const sky=mix(horizon,0xff284ff6,halo*.67)
     const shade=mix(0xff613850,0xff675ddd,clamp(lum*.96+halo*.39,0,1))
     const lit=mix(0xff607afd,0xffb2d6ff,clamp(.78*halo+.25*v,0,1))
     tone=mix(sky,mix(shade,lit,clamp((lum-.53)*2.2,0,1)),cover)
    }else{
     const horizon=mix(0xffce8058,0xffaaceff,clamp(v*1.35-.24,0,1))
     const clouds=mix(0xff865f76,0xffcfefff,clamp(lum*1.45-.45+halo*.46,0,1))
     tone=mix(mix(horizon,clouds,cover),0xff87e9ff,halo*.8)
    }
    color=mix(color,tone,warm)
   }
   if(cam.season==='winter'&&face.sunlit){
    if(j>=sw*shore)color=mix(color,0xfff8dbba,.42*(1-warm*.65))
    else if(!warm)color=mix(color,0xfff8d18f,.14)
   }
   if(cloud||storm||snow)color=mix(color,overcast[(color&255)+((color>>8)&255)],cloudMix)
   sample[k]=shade[k]?mix(color,lakeTint,shade[k]):color
  }
  ground?.(cam,sample)
  if(face.sunlit&&face.air) sunlight(cam,face.air,sample,uv,sw,skylineRows,lake)
  if(hasFog||flight){
   // Distance haze settles toward the horizon; clouds and lightning remain
   // in the dome's coordinates and pan with the panorama.
   const base=fog*.14+rain*.075+snow*.05+storm*.055
   for(let k=0;k<limit;k++){
    let color=sample[k]
    if(hasFog){
     const py=floor(k/w),px=k%w,t=py>=cam.horizon?1:py/max(1,cam.horizon)
     const col=fog>.012?fogCol[px]:0
     const amt=min(.9,base*t+fog*col*t*.82)
     if(amt>.004)color=mix(color,fogColor,amt)
    }
    if(flight){
     const fc=flashCol[uv[k]%sw]
     if(fc>0)color=brighten(color,round(fc*120),round(fc*150),round(fc*205))
    }
    sample[k]=color
   }
  }
  return sample
 }
 return update
}
