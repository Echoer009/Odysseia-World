// Screen-space summer layer. Only the crowns are cached; stems and leaves follow the wind.
import {hub} from './sunfield.js'
const {abs,atan2,ceil,cos,floor,hypot,imul,max,min,PI,round,sin,sqrt}=Math
const ink=c=>(0xff000000|((c&255)<<16)|(c&65280)|(c>>16))>>>0
const green=[0x143f3b,0x1d5444,0x316545,0x497944,0x688e42,0x88a647,0xabb94d,0xcad46b].map(ink)
const gold=[0xb44616,0xe16b10,0xf78f0b,0xffb20a,0xffc91c,0xffdb36,0xffed64,0xfff69b].map(ink)
const honey=[0x442328,0x522728,0x753424,0x94491e,0xc06b19,0xe79c2e].map(ink)
const sail=[0x502832,0x80402c,0xb56433,0xf7ae51,0xe1ae70,0xffe2a2,0xfff5cc,0xfffcdf].map(ink)

// Inverse-map the tilted head into a pair of offset whorls. Each ray has its own
// tapered tip, shaded fold and a slightly different reach. The seed dome projects
// past the collar on the near cheek of a foreshortened bloom.
function crown(id,turn,zoom){
  const r=(7.8+(id*7%10)*.45)*zoom, angle=turn*PI/12
  const side=sin(angle), squash=.56+.44*abs(cos(angle)), back=cos(angle)<-.48
  const lean=(id%7-3)*.125+.16*side, c=cos(lean), s=sin(lean)
  const n=10+id%5, light=(id%3-1)*.6, pixels=[]
  const limit=ceil(r*1.12)
  for(let y=-limit;y<=limit;y++)for(let x=-limit;x<=limit;x++){
    const a=(x*c+y*s)/r, b=(y*c-x*s)/(r*(.81+.05*(id%4)))
    const u=a/squash, d=hypot(u,b), theta=atan2(b,u)
    const shade=light-.75*x/r-1.55*y/r
    let color
    for(let row=0;row<2;row++){
      const phase=(theta/(2*PI)+1)*n+id*.37+row*.5+d*.18
      const ray=round(phase), fold=phase-ray
      const tip=.99+.08*sin(ray*2*PI*5/n+id)-row*.23
      if(d>tip-.43*abs(2*fold)**1.5)continue
      const tone=round(3.8+shade+3.5*(d-.67)-row*2+(fold<-.2?1:fold>.21?-1.3:0))
      color=gold[max(0,min(7,tone))];break
    }
    const h=(a-.15*side)/(.28+.14*squash), v=(b+.045)/.395, seed=hypot(h,v)
    if(seed<1.04){
      const glint=(x*11+y*17+x*y*5+id)&7
      if(back){
        const ridge=cos(atan2(v,h)*9+id)*.5
        color=green[max(1,min(6,round(3+shade+ridge+v)))]
      }else{
        const ring=seed>.89?0:seed>.69?3.4:seed>.45?2.1:1.1
        const tone=ring+.55*shade+(glint<2?1:glint===3?-1:0)
        color=honey[max(0,min(5,round(tone)))]
      }
    }
    if(color!==undefined)pixels.push(x,y,color)
  }
  return new Uint32Array(pixels)
}

export function createBlooms(dot,stroke){
  const heads=new Map()
  let cachedBytes=0
  // Broad, slightly pendulous blades split by a rising midrib. The lit face is
  // narrower at the tip; the lower face turns a cooler green under the fold.
  function leaf(x,y,length,dir,curl,tone){
    for(let i=1;i<=length;i++){
      const t=i/length, u=x+i*dir, v=y+round(length*t*(curl*t-.91))
      const width=length*.32*sqrt(t)*(1-t)*(2.9+.16*sin(i*2.1))
      const top=v-round(width*.78), bottom=v+round(width)
      stroke(u,v,u,bottom,green[tone])
      stroke(u,v,u,top,green[tone+2])
      dot(u,bottom,green[tone-1]);dot(u,v,green[tone+3])
      if(i<length*.58)dot(u,top,green[tone+4])
    }
  }
  function flower(x,y,u,v,k,zoom,yaw){
    const hash=imul(k+1,0x9e3779b1)>>>0, id=(hash>>>17)%24
    const dir=hash&8?1:-1, tone=1+(hash>>>10)%3
    const z=round(zoom*20)/20

    const reach=(9+id%5)*z, bend=round((x+u)*.5-(u-x)*.17+dir*2*z), mid=round((y+v)*.5)
    // Clustered cool shadows and a small rosette ground each stalk.
    for(let j=-2;j<=2;j++)for(let i=-4;i<=4;i++)if(i*i+4*j*j<19)dot(x+i,y+j,green[j<0?1:2])
    leaf(x,y-1,round(reach*.73),dir,.52,tone)
    for(let i=-round(z);i<=round(1.35*z);i++){
      const color=green[i<0?tone+3:i===0?tone+1:0]
      stroke(x+i,y,bend+i,mid,color);stroke(bend+i,mid,u+i,v,color)
    }
    leaf(round((x+bend)*.5),round((y+mid)*.5),round(reach*.9),-dir,1.15,tone)
    leaf(bend,mid,round(reach*1.17),dir,.65+(id%4)*.12,tone)
    leaf(round((bend+u)*.5),round((mid+v)*.5),round(reach*.86),-dir,.46+(id%5)*.1,tone)
    const facing=.32+((hash>>>24)/255-.5)*1.25
    const turn=(round((facing-yaw)*12/PI)%24+24)%24, key=(id*24+turn)*256+round(z*20)
    let head=heads.get(key)
    if(!head){
      head=crown(id,turn,z)
      while(heads.size&&cachedBytes+head.byteLength>8388608){
        const oldest=heads.keys().next().value
        cachedBytes-=heads.get(oldest).byteLength;heads.delete(oldest)
      }
      heads.set(key,head);cachedBytes+=head.byteLength
    }
    for(let i=0;i<head.length;i+=3)dot(u+(head[i]|0),v+(head[i+1]|0),head[i+2])
  }

  // Fill projected sail panels in screen space so cloth stays solid between
  // spars even when zooming. Rotation is in the mill's vertical world plane.
  function rotor(t,cam,project,depth,w,dark){
    const [x,y,,k]=project(hub.x,hub.y,hub.z), {yaw,pitch}=cam,zoom=cam.focal?min(3,k):cam.zoom
    if(!zoom)return
    const c=cos(yaw), down=sin(yaw)*sin(pitch), up=cos(pitch)
    if(c<.025)return
    const radius=74, span=ceil((radius+3)*zoom)
    const s=sin(t*.34), a=cos(t*.34)
    const oak=[0xc29a66,0x90633e,0x65432f,0x392a26].map(ink)
    const flax=[0xeee0bc,0xe0cea7,0xcab58e,0xab916e,0x856c50].map(ink)
    const metal=[0xb7a582,0x706556,0x46403b,0x2e2b2b].map(ink)
    for(let j=-span;j<=span;j++)for(let i=-span;i<=span;i++){
      let X=i/(c*zoom), Y=(down*X-j/zoom)/up
      if(cam.focal){
        // Intersect the ray with the mill plane, not a billboard in front of the flowers.
        const u=(x+i-cam.cx)/cam.focal,v=(y+j-cam.cy)/cam.focal
        const f=v*cam.p-cam.q,range=(hub.z-cam.z)/(c*f-u*cam.s)
        if(!(range>0&&range<=cam.far)||depth?.[(y+j)*w+x+i]>cam.eye-range+2)continue
        X=cam.x+range*(c*u+cam.s*f)-hub.x
        Y=cam.y-range*(cam.p+cam.q*v)-hub.y
      }
      const d=hypot(X,Y)
      if(d>radius+3)continue
      let r=X*s+Y*a, b=X*a-Y*s
      if(abs(b)>abs(r)){const tmp=r;r=b;b=-tmp}
      if(r<0){r=-r;b=-b}
      const width=10+r*.115, spar=3.1-r*.016
      let color
      if(d<=8){
        const lit=Y-X>0
        color=d>6?metal[lit?1:3]:d<2.8?metal[lit?0:2]:oak[lit?1:2]
        if(r>4&&r<5.5&&abs(b)<1)color=metal[3]
      }else if(r<=radius&&abs(b)<spar){
        const binding=r<11||r>17&&r<20||r>69&&r<71
        color=binding?metal[b<0?1:3]:oak[b<1-spar?0:b<.4?1:b<spar-1?2:3]
      }else if(r>=20&&r<=radius&&b>=spar){
        // Bare lattice at the heel. Cloth bows between battens, with a
        // turned hem and a narrow strip of open frame along the trailing edge.
        const panel=(r-20)%10.5, hem=width-2.8+panel*(10.5-panel)*.044
        if(b<width&&panel<1.7)color=oak[panel<.7?1:2]
        else if(b<width&&b>width-1.4)color=oak[2]
        else if(r<30.5&&abs(b-width*.54)<.75)color=oak[1]
        else if(r>=30.5&&b<hem){
          const shade=panel<3||b<spar+1.5?3:b>hem-1?4:b>hem-3?2:panel>8?0:1
          color=flax[shade]
        }
      }
      if(color===undefined)continue
      if(dark){
        const r=color&255,g=color>>8&255,b=color>>16&255
        color=0xff000000|round(r*(1-.76*dark)+6*dark)|(round(g*(1-.67*dark)+13*dark)<<8)|(round(b*(1-.59*dark)+(33+.19*g)*dark)<<16)
      }
      dot(round(x+i),round(y+j),color)
    }
  }
  return {flower,rotor}
}
