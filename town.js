import {broadleaf} from './canopy.js'
// 25 · 圣诞广场 — the old market and its surrounding lanes. Local façades face +z.
const {abs, sin, cos, round, floor, max, min, hypot, PI} = Math
const clamp = t => min(1,max(0,t))
const gold = 0xe1a155, cream = 0xffe6a8, wood = 0x50323a, shadow = 0x231e32
const snow = [0x51658d,0x7896bf,0x9fbfe2,0xc9e1f6,0xe4f2fa]
// Every street address has a footprint in world units, not a uniformly
// scaled sprite. All occupied ground floors share the same 72-unit door.
const clock={w:42,d:42},booth={w:43,d:20}
const south=[0,1],east=[1,0],north=[0,-1],west=[-1,0]
function lot(x,z,[fx,fz],size,style=0){return {x,z,fx,fz,size,style,scale:1}}
function address(name,x,z,facing,w,d,door,eaves,roof,rise,finish,trim,features){
 return lot(x,z,facing,{w,d,door},{name,eaves,roof,rise,finish,trim,...features})
}
const tower=lot(-105,-396,south,clock)
export const refuge=address('refuge',382,1070,west,73,55,0,111,'gable',61,'pine',0x354f44,{shutters:true})
export function residenceModel(model,l){
 return model(dot=>residence((u,y,v,c)=>dot(l.fz*u+l.fx*v,y,-l.fx*u+l.fz*v,c),l))
}
export const houses=[
 // Clock court: a double-gabled inn, a baker with rooms over the oven and
 // a narrow, pale stone townhouse set a few steps behind the shopfront.
 address('inn',-291,-420,south,112,69,-8,168,'twin',54,'plaster',0x883939,{balcony:true,shutters:true}),
 address('bakery',166,-411,south,97,62,53,156,'mansard',68,'brick',0x943932,{dormers:2,canopy:true}),
 address('corner',372,-430,south,83,74,-36,184,'hip',61,'stone',0x255866,{bay:true,shutters:true}),
 // South street: gable ends alternate with long ridges and roof windows.
 address('lodge',-342,421,north,102,72,42,167,'cross',63,'pine',0x365c4e,{balcony:true}),
 address('post',-128,398,north,79,54,-37,118,'gable',69,'brick',0xa03335,{bay:true}),
 address('books',163,407,north,94,48,-46,153,'long',54,'sage',0x234948,{dormers:2,canopy:true}),
 address('villa',375,424,north,88,71,0,172,'gable',64,'plaster',0x355164,{shutters:true,balcony:true}),
 // Turn the side streets toward the market; the rear elevations back onto
 // the new return lanes, so the backs have their own windows and masonry.
 address('weaver',-404,-155,east,93,55,32,145,'long',69,'sage',0x764453,{dormers:1,shutters:true}),
 address('hall',-406,148,east,105,55,-47,184,'hip',54,'brick',0x275951,{bay:true,balcony:true}),
 address('tea',406,-154,west,98,54,51,162,'cross',64,'plaster',0x20635b,{canopy:true}),
 address('loft',408,150,west,97,53,-12,143,'twin',74,'pine',0x954934,{shutters:true})
]
export const winterHouses=[tower,...houses].map(l=>[l.x,l.z,2*l.scale*(l.fx?l.size.d:l.size.w),2*l.scale*(l.fx?l.size.w:l.size.d)])
const stalls=[lot(-286,-83,east,booth),lot(-291,72,east,booth,1)]
const posts=[[-240,-51],[-242,48],[279,-29],[282,149],
 [-157,-99],[194,-64],[-196,129],[133,161],
 [-235,-243],[-84,-241],[102,-248],[276,-250],
 [-263,243],[-96,248],[91,242],[264,248]]
// Benches face the paths, leaving gaps where people cross the square.
const seat={w:26,d:8}
const benches=[lot(-119,-151,south,seat),lot(132,-151,south,seat),
 lot(186,52,west,seat),lot(-178,89,east,seat),lot(91,163,north,seat),
 lot(-126,220,north,seat),lot(268,-162,west,seat)]
const treePits=[[-181,-109],[185,-107],[-193,159],[166,170],[-69,-218],[260,-208]]
// Local right and forward, shared by the voxels, lights and collision plan.
function point({x,z,fx,fz},u,v){return [x+fz*u+fx*v,z-fx*u+fz*v]}
function barrier(lot,u,v,w,d){
 const {scale}=lot
 const [x,z]=point(lot,u*scale,v*scale)
 return {x,z,w:(lot.fx?d:w)*scale+7,d:(lot.fx?w:d)*scale+7}
}
// Keep the south approach, tree loop and Xiaolei's interaction area clear.
export const obstacles=[
 ...benches.map(l=>barrier(l,0,0,seat.w,seat.d)),
 ...treePits.map(([x,z])=>({x,z,r:21})),
 ...[tower,...houses,...stalls].flatMap(l=>{
  const {w,d,door=0}=l.size
  const wall=l.size===booth?barrier(l,0,0,w,d):barrier(l,0,0,w+8,d+10)
  return l.size===booth?[wall]:[wall,barrier(l,door,d+13,25,6)]
 }),
 ...posts.map(([x,z])=>({x,z,r:12}))
]

// Centre lines and half widths. The high street opens out into a single
// pedestrian floor; the walking line bends past the east side of the fir.
const high=0,upper=-293,lower=293
export const streetSamples=[
 [high,-404],[high,upper],[high,-106],[47,-72],[86,-38],[86,46],[54,86],
 [high,171],[high,236],[high,lower],[high,405],
 [-420,0],[-320,0],[320,0],[420,0],
 [-405,upper],[-215,upper],[192,upper],[365,upper],
 [-320,-160],[-320,160],[320,-160],[320,160],[-332,lower],[-124,lower],[173,lower],[380,lower]
].map(([x,z])=>({x,z}))

// Two through streets meet the promenade along the four shopfronts.
function road(x,z){
 return min(abs(x)-39,abs(z)-22,abs(z-upper)-22,abs(z-lower)-22,
  max(upper-z,z-lower,abs(abs(x)-320)-16))
}

function snowfield(terrain,rnd){
 // Seamless, terraced washes of moonlight. Let just the edges of the paving show.
 const field = Float32Array.from({length:4096},()=>rnd()-.5)
 // A 32-unit cell needs 32 (not 64) lattice points per world repeat.
 function noise(x,z,mask=63){
  const i=floor(x), j=floor(z), a=x-i, b=z-j
  const u=i&mask, v=(i+1)&mask, p=(j&mask)*64, q=((j+1)&mask)*64
  return (field[u+p]*(1-a)+field[v+p]*a)*(1-b)+(field[u+q]*(1-a)+field[v+q]*a)*b
 }
 for(let z=-512,k=0;z<512;z++)for(let x=-512;x<512;x++,k++){
  const drift=noise(x/16,z/16), ripple=noise(x/4,z/4)
  const edge=road(x,z), square=max(abs(x)-310,abs(z)-270)
  const powder=27*noise(x/32,z/32,31)+16*drift+7*ripple
  let light=powder-27*clamp((max(abs(x),abs(z))-320)/116)
  if(square<=0){
   // Staggered granite flags. Sweep a fork around the fir and leave the
   // windblown margins lighter where the snow has not been walked down.
   const row=floor((z+4)/12),u=x+512+(row&1)*12,col=floor(u/24)
   const joint=u%24===0||(z+4)%12===0
   const fork=68*clamp(1-(z/175)**2)
   const path=min(abs(abs(x)-fork)-23,abs(z-75-.09*x)-22,abs(z+71+.04*x)-16)
   const packed=clamp(.55-path/26+.48*drift+.24*ripple)
   const dust=clamp(.42+drift+noise(x/32,z/32,31)+ripple*.3-.42*packed)
   const grain=sin(col*17+row*41)*5+4*ripple
   light+=14+13*dust-28*packed+(joint?-15:grain)*(1-.8*dust)
   if(abs(x)>39&&abs(z)>22&&square>=-6)light+=square===0||square===-6?-24:-7
  }else if(edge<=0){
   // Small staggered setts show through packed blue snow. Drift collects
   // at the gutter; the darker courses run along, not across, the road.
   const row=floor(z/8)&127, u=x+(row&1)*8, joint=z%8===0||u%16===0
   const exposure=clamp(.68-drift+.25*ripple)
   light+=-13+exposure*(joint?-24:(z&7)===1?8:6*sin((floor(u/16)&63)*17+row*11))
   if(edge>=-3)light+=edge===0?-26:6
  }else if(edge<=42 || square<=34){
   // Large sidewalk slabs and snow on the raised lip of the curb.
   const near=min(edge,square), fade=clamp((43-near)/12)
   const joint=x%16===0||z%16===0
   light+=fade*(29+(joint?-16:0)+7*drift)
   if(edge<=5)light+=edge===5?-24:edge===1?20:(x+z)%16===0?-12:5
  }
  const v=round(light/4)*4
  terrain[k]=0xff000000 | (min(248,214+round(v*.64))<<16) | ((155+v)<<8) | (128+v)
 }
 // Two alternating boot prints, with a compressed blue toe and raised lip.
 function trail(x,y,u,v,s,t,steps){
  for(let i=0;i<steps;i++){
   const f=i/steps, g=1-f, a=g*(u-x)+f*(s-u), b=g*(v-y)+f*(t-v), r=(i%2?2:-2)/hypot(a,b)
   const X=round(g*g*x+2*g*f*u+f*f*s+b*r), Z=round(g*g*y+2*g*f*v+f*f*t-a*r)
   const k=(Z+512)*1024+X+512
   terrain[k]=terrain[k+1]=terrain[k+1024]=terrain[k-1024]=0xffbc8873
   terrain[k+2048]=terrain[k+2049]=0xffedc9ad
  }
 }
 trail(-8,310,-27,155,36,99,34); trail(36,99,170,62,176,-12,24)
 trail(176,-12,148,-134,22,-283,38); trail(-334,68,-165,173,32,100,44)
}

// Soft reflected window light on the actual terrain, including contact shadows.
function pool(terrain,x,z,w,d){
 for(let j=-d;j<=d;j++)for(let i=-w;i<=w;i++){
  const t=.56*max(0,1-(i/w)**2-(j/d)**2)**2
  if(!t)continue
  if(x+i< -512||x+i>=512||z+j< -512||z+j>=512)continue
  const k=(z+j+512)*1024+x+i+512, c=terrain[k]
  const mix=(shift,to)=>round(((c>>>shift)&255)*(1-t)+to*t)
  terrain[k]=0xff000000 | mix(16,162)<<16 | mix(8,188)<<8 | mix(0,255)
 }
}

// Draw only exposed surfaces. All joinery uses local coordinates (+z out),
// so the timber returns, reveals and sills also read at oblique angles.
function slab(dot,x0,x1,y0,y1,z0,z1,front,top=front,side=shadow){
 for(let x=x0;x<=x1;x++){
  for(let y=y0;y<=y1;y++)dot(x,y,z1,front)
  for(let z=z0;z<=z1;z++)dot(x,y1,z,top)
 }
 for(const x of [x0,x1])for(let z=z0;z<z1;z++)for(let y=y0;y<y1;y++)dot(x,y,z,side)
}
const ashlar=[0x635667,0x776573,0x82727b,0x695d71,0x897677]
function stone(x,y){
 const row=floor(y/9), width=13+(row*7%5), u=x+512+row*8
 const block=floor(u/width), i=(block*19+row*37)%13
 return y%9===0 || u%width===0?0x41384c:y%9===8 && i%3?0x98858b:ashlar[i%5]
}
function board(x,y){
 const t=x+256, i=floor(t/8)
 if(t%8===0)return shadow
 if(t%8===1)return 0x875442
 return (i*13)%7<3?0x563642:(y+i*7)%33===0?wood:0x694039
}
function timberPost(dot,x,y0,y1,z){
 slab(dot,x-3,x+3,y0,y1,z,z+5,0x412938,0x835144)
 for(let y=y0;y<y1;y++)dot(x-2,y,z+5,y%23<17?0x825044:0x643c39)
 slab(dot,x-4,x+4,y1-6,y1-4,z,z+6,shadow,0x805045)
}
// Furnace gold, honey, and a few blue panes in unoccupied rooms. Narrow
// colour bands fall off from the light source to the shaded glass perimeter.
const glass=[
 [0x673337,0x994332,0xbd5a31,0xe58239,0xf6ac50,0xffce75,0xffe6a0],
 [0x482839,0x743736,0xa1503c,0xc97040,0xe49355,0xf9ac63,0xffcc85],
 [0x202039,0x2c2b43,0x30374c,0x39465f,0x425371,0x556583,0x627a94]
]
function pane(dot,x,y,z,w,h,tone=1){
 for(let u=-w-2;u<=w+2;u++)for(let v=-h-2;v<=h+2;v++){
  const edge=max(abs(u)-w,abs(v)-h)
  const bar=u===0 || v===floor(h*.32) || (h>18 && v===-7)
  const level=6-floor(2*(u/w)**2+3*((v-2)/h)**2)-(u<0?1:0)
  const c=edge>0?shadow:bar?0x532c29:glass[tone][max(0,level)]
  dot(x+u,y+v,z+(edge>0?2:bar?1:0),c)
 }
 slab(dot,x-w-4,x+w+4,y-h-5,y-h-3,z,z+6,wood,snow[2])
 for(let u=-w-3;u<=w+3;u++)if(abs(u)>w-4||sin(u*.36)>.15)dot(x+u,y-h-2,z+5,snow[3])
}
function branches(dot,x,y,z,r){
 for(let a=-r;a<=r;a++)for(let b=-3;b<=3;b++){
  const leaf=sin(a*3+b*5)+cos(a*.72+b)
  if(abs(b)>2+leaf)continue
  dot(x+a,y+b+round(2*cos(a*.45)),z+round(leaf),b<0?0x112932:leaf>.6?0x54816c:0x225245)
  if(a%9===0 && b===1)dot(x+a,y+b,z+3,a%2?0xae3f37:gold)
 }
}
function entry(face,d,trim,offset=0){
 const dot=(x,y,z,c)=>face(x+offset,y,z+d,c)
 // Worn flagstone nosings, broken mortar joints and snow pushed to either side.
 for(let i=0;i<3;i++){
  const w=27-i*2, h=3+3*i, front=20-i*6
  for(let x=-w;x<=w;x++){
   const joint=(x+34+i*7)%18===0, drift=abs(x)>w-4-2*sin(x+i)
   for(let z=front-7;z<=front;z++){
    const worn=abs(x+sin(z)*3)<13
    const c=drift?snow[z===front?2:3]:joint?0x504559:z===front?worn?0xb09a90:0x91828a:worn?0x968585:0x736779
    dot(x,h,z,c)
   }
   for(let y=h-3;y<h;y++)dot(x,y,front,joint||y===h-1?0x3c3348:0x5d5263)
   if(abs(x)===w)for(let z=1;z<front;z++)for(let y=0;y<h;y++)dot(x,y,z,0x4d4256)
  }
 }
 // 72-unit leaf (10..81), recessed panels, glazed transom, forged straps.
 slab(dot,-21,21,10,84,0,1,shadow)
 for(let x=-18;x<=18;x++)for(let y=10;y<=81;y++){
  const u=abs(x), inset=u>=3&&u<=14&&y>=16&&y<=48
  const c=inset?(u===14||y===48?shadow:u===3||y===16?0xa36749:trim):u===18||y===11?wood:trim
  dot(x,y,2,c)
  if((y===24||y===46)&&x< -9)dot(x,y,3,shadow)
 }
 for(const sign of [-1,1])timberPost(dot,sign*22,9,86,0)
 slab(dot,-24,24,82,86,0,6,wood,0x99624a)
 pane(dot,0,66,3,13,11,1)
 for(let u=-10;u<=10;u++)for(let v=-10;v<=10;v++){
  const r=hypot(u,v)+sin(5*u-v)*.8
  if(r>5&&r<9)dot(u,46+v,5,v<0?0x153934:(u+2*v)%3?0x255444:0x517151)
  if(abs(u)<5&&abs(v+7)<1+abs(u)*.45)dot(u,46+v,6,0xac3938)
  if(hypot(u,v)<=2)dot(13+u,37+v,4,v<0?0x965732:gold)
 }
}

// Bakery: one deep shopfront, with a lamplit counter behind three bays.
// Goods sit behind the glazing bars rather than on top of the window frame.
function loaf(dot,x,y,z,w,h,rye){
 for(let u=-w;u<=w;u++)for(let v=0;v<=h;v++){
  const k=(u/w)**2+((v-1)/h)**2
  if(k>1)continue
  const slash=(u+2*w+floor(v*.6))%6<2 && v>h*.45
  dot(x+u,y+v,z,v===0?shadow:k>.8?0x893d24:slash?0xffce77:rye?0xb35b29:0xe88c37)
 }
}
function flask(dot,x,y,z,h,c){
 for(let v=0;v<h;v++){
  const r=v<h-5?3:1
  for(let u=-r;u<=r;u++)dot(x+u,y+v,z,v===h-1?gold:v===4||v===5?0xe8ba79:u===-2?0x8c9877:u===r?shadow:c)
 }
}
function display(dot,d){
 const x=-25
 for(let u=-41;u<=41;u++)for(let y=20;y<=81;y++){
  const bay=floor((u+41)/28), dx=(u+41)%28-13
  const falloff=(dx/11)**2+((y-59)/18)**2+(bay===0?1:0)
  dot(x+u,y,d,glass[0][max(0,6-floor(falloff))])
 }
 for(const dx of [-28,0,28]){
  for(let v=0;v<16;v++){
   const r=v<9?0:v<14?v-8:4
   for(let u=-r;u<=r;u++)dot(x+dx+u,81-v,d+1,v<14?wood:cream)
  }
 }
 for(const y of [23,43])slab(dot,x-40,x+40,y-3,y,d,d+3,wood,0xc08049)
 for(let i=0;i<3;i++){
  loaf(dot,x-35+i*8,24,d+2,4,6,false)
  loaf(dot,x-32+i*7,30,d+2,4,5,true)
  flask(dot,x+19+i*8,44,d+2,14+i%2*4,i%2?0x803639:0x30453a)
 }
 for(const u of [-7,7]){
  loaf(dot,x+u,44,d+2,7,9,u>0)
  loaf(dot,x+u,24,d+2,7,5,true)
 }
 for(let i=0;i<4;i++){
  const h=13+i%3*3
  for(let v=0;v<h;v++)for(let u=-2;u<=2;u++){
   dot(x-39+i*6+u+floor(v/5),44+v,d+2,u===2?0x924522:v%5===1?cream:0xd78538)
  }
 }
 // Layer cake on a footed stand.
 slab(dot,x+26,x+30,24,28,d+1,d+3,0xae8066)
 slab(dot,x+17,x+39,28,29,d+1,d+3,0xfee2a1)
 for(let u=-8;u<=8;u++)for(let v=0;v<10;v++)dot(x+28+u,30+v,d+2,v===3||v>6?0xffdd9c:0x9b4836)
 for(const u of [-5,0,5])slab(dot,x+u+27,x+u+29,40,41,d+1,d+3,0xb63032)
 for(const dx of [-42,-14,14,42]){
  slab(dot,x+dx-1,x+dx+1,18,83,d+3,d+5,0x392336)
  for(let y=20;y<=81;y++)dot(x+dx-1,y,d+5,0x855042)
 }
 for(const y of [19,62,82])slab(dot,x-43,x+43,y,y+2,d+4,d+5,wood,0xa66b43)
 slab(dot,x-44,x+44,14,18,d,d+9,0x422935,snow[2])
 for(const dx of [-40,-9,39])branches(dot,x+dx,19,d+9,6)
}
// A roof is a height field. The two gables, hips and cross wing are joined
// before skinning, so the valleys stay closed when viewed from behind.
function roofline({size:{w,d},style:{eaves,roof,rise}}){
 return (x,z)=>{
  const across=1-abs(x)/w,along=1-abs(z)/d
  let t
  switch(roof){
   case 'gable':t=across;break
   case 'twin':t=1-abs(abs(x)-w*.5)/(w*.5);break
   case 'hip':t=min(across*1.55,along);break
   case 'cross':t=max(along,min(1-abs(x+w*.34)/(w*.47),1+z/d));break
   case 'mansard':t=min(along*1.96,.68+along*.32);break
   default:t=along
  }
  return eaves+round(t*rise)
 }
}
function winterRoof(dot,w,d,line,trim){
 const W=w+8,D=d+9
 for(let x=-W;x<=W;x++)for(let z=-D;z<=D;z++){
  const y=line(x,z),edge=abs(z)===D||abs(x)===W
  const undulation=sin(x*.083+z*.05)+.72*cos(z*.13-x*.04)+.32*sin(x*.38)
  const cap=round(7+undulation),slope=line(x+1,z)-line(x-1,z),fall=line(x,z+1)-line(x,z-1)
  const grade=min(4,max(1,round(2.58-.27*slope-.21*fall+.48*undulation)))
  const high=max(abs(slope),abs(fall))
  for(let j=edge?-6:cap-1-floor(high/2);j<=cap;j++){
   const c=j< -3?shadow:j<0?trim:j===0?wood:snow[j===cap?grade:edge?1:max(0,grade-1)]
   dot(x,y+j,z,j===cap&&grade===3&&undulation<.38?0xb1cce5:c)
  }
  if(abs(x)>=w||abs(z)>=d)dot(x,y-6,z,wood)
  if(!edge)continue
  if((abs(x)===W?z:x)%14===0)for(let j=-10;j< -5;j++)dot(x,y+j,z,shadow)
  if(sin(17*x+z)>.88)for(let j=1;j<4+4*cos(x+z);j++)dot(x,y-j,z+Math.sign(z),snow[j>4?2:1])
 }
}
function flue(dot,x,z,base,h){
 for(let i=-11;i<=11;i++)for(let j=-10;j<=10;j++)for(let y=base-28;y<=h+8;y++){
  const r=max(abs(i),abs(j)),cap=y>h-6&&y<=h+2
  if(y>h+2){if(max(abs(i-3),abs(j))<=4)dot(x+i,y,z+j,y===h+8?shadow:0x8d4e3a);continue}
  if(cap?r<=10&&(r===10||y===h+2):r===7)dot(x+i,y,z+j,y>=h? snow[j>1?3:2]:cap?wood:stone(i+j,y))
 }
}
function dormer(dot,x,d,eaves,line,trim){
 const sill=eaves+26
 for(let i=-19;i<=19;i++){
  const top=sill+47-round(abs(i)*.81)
  for(let z=5;z<=d-4;z++){
   const bottom=line(x+i,z)
   if(bottom>top+6)continue
   if(abs(i)<=16&&(abs(i)===16||z===d-8))for(let j=bottom;j<top;j++)dot(x+i,j,z,z===d-8?board(i,j):wood)
   for(let y=top-2;y<=top+4;y++)dot(x+i,y,z,y<top?trim:snow[i<0?2:3])
  }
 }
 pane(dot,x,sill+12,d-7,9,12,0)
}
const facades={
 plaster:[0xf0ce9b,0xd0a37e,0xba8369],sage:[0x98b6a3,0x729386,0x496967],
 brick:[0xbc6b52,0xa24e40,0x7a3936],stone:[0xd2beb1,0xb09a87,0x88756d],pine:[0xa56843,0x884c37,0x613535]
}
function cladding(x,y,finish,front){
 if(y<17)return stone(x,y)
 const palette=facades[finish],row=floor(y/7),u=x+250+(row%2)*8
 if(finish==='brick'||finish==='stone'){
  if(y%7===0||u%16===0)return palette[2]
  return palette[(floor(u/16)*7+row*17)%5===0&&front?0:1]
 }
 if(finish==='pine')return y%9===0?wood:palette[y%9===1&&front?0:front?1:2]
 if(finish==='sage')return y%11===0?palette[2]:palette[y%11<=2&&front?0:1]
 return palette[front?(x+row*13)%43===0?1:0:1]
}
function balcony(face,d,w,y,trim){
 const span=w-17
 slab(face,-span,span,y-5,y,d,d+22,wood,snow[2])
 for(let x=-span;x<=span;x+=6){
  slab(face,x-1,x+1,y,y+18,d+18,d+21,trim)
  if((x+span)%24===0)for(let h=1;h<=15;h++)for(let i=-1;i<=1;i++)face(x+i,y-h-4,d+16-h,wood)
 }
 for(const s of [-1,1])slab(face,s*span-1,s*span+1,y+17,y+20,d,d+21,wood,snow[3])
 slab(face,-span-1,span+1,y+17,y+20,d+17,d+22,wood,snow[4])
 for(let i=-span;i<=span;i++){
  const h=y+16-round(6*cos(i*.13))
  for(let j=-1;j<=2;j++)face(i,h+j,d+23,j<1?0x14362c:0x386047)
  if(i%8===0)face(i,h,d+24,i%16?0xffe090:0xc42e2e)
 }
}
function bayWindow(face,x,d,trim){
 const shell=(i,y,v,c)=>face(x+i,y,d+v,c)
 slab(shell,-24,24,2,25,0,15,trim,0x936450,wood)
 for(let i=-24;i<=24;i++)for(let y=25;y<=77;y++)shell(i,y,15,trim)
 for(const side of [-1,1]){
  pane(shell,side*11,51,16,8,19,0)
  pane((i,y,v,c)=>shell(side*v,y,8+i,c),0,50,24,5,19,1)
 }
 for(let i=-29;i<=29;i++)for(let j=0;j<25;j++){
  const h=88-floor(max(abs(i)-6,j)*.52)
  for(let k=-2;k<3;k++)shell(i,h+k,j,k<0?wood:snow[k===2?3:1])
 }
 branches(shell,0,27,21,20)
}
function shopFront(face,name,d,trim,side){
 // The door is on the opposite side from the display and its suspended sign.
 const shop=(u,y,v,c)=>face(u*side,y,v,c)
 if(name==='bakery')display(shop,d+1)
 else{
  const books=name==='books',colours=[0x853d3e,0x37635c,0xad673d,0x435571,0x843743]
  slab(shop,-79,8,15,82,d,d+3,wood)
  for(let i=-75;i<=4;i++)for(let y=21;y<79;y++)shop(i,y,d+4,glass[0][max(1,6-floor(((i+37)/28)**2+((y-57)/28)**2))])
  for(const y of [22,41,60]){
   slab(shop,-75,4,y-2,y,d+3,d+7,wood,0xdba764)
   if(books)for(let x=-74;x<2;x+=4){
    const h=9+round(4*sin(x*y))
    slab(shop,x,x+2,y+1,y+h,d+6,d+7,colours[abs(x+y)%5],cream)
    shop(x+1,y+h-3,d+8,gold)
   }
   else for(let x=-68;x<=0;x+=16)flask(shop,x,y+1,d+7,14,(x+y)%3?0x155149:0xbd5343)
  }
  for(const x of [-76,-49,-21,6])slab(shop,x-1,x+1,18,81,d+8,d+10,wood)
 }
 for(let x=-84;x<=16;x++){
  const stripe=floor((x+84)/11),cloth=stripe%2?0xffe3ad:trim
  for(let j=0;j<23;j++){
   const h=96-floor(j*.57)
   shop(x,h,d+5+j,cloth);shop(x,h-1,d+5+j,cloth)
   if(sin(x*.28)+j*.16<1.3)shop(x,h+1,d+5+j,snow[3])
  }
  for(let i=0;i<=4+round(2*sin(x*.57));i++)shop(x,83-i,d+27,cloth)
 }
 const u=17
 slab(shop,u-1,u+1,102,104,d,d+34,shadow)
 for(let j=0;j<18;j++)shop(u,103-j,d+19-j,wood)
 for(const s of [-1,1])for(let x=-13;x<=13;x++)for(let y=-10;y<=10;y++){
  if((x/13)**2+(y/10)**2>1)continue
  const icon=name==='bakery'?abs(y)<4&&abs(x)<8&&!(y>0&&(x-y)%5===0):name==='books'?abs(x)<8&&x!==0&&abs(y)<6:y> -6&&y<4&&abs(x)<6+y*.35
  shop(u+s*2,90+y,d+22+x,icon?cream:hypot(x,y)>9?gold:trim)
 }
}
function residence(dot,lot){
 const {size:{w,d,door},style:{name,eaves,roof,trim,finish,shutters,canopy,bay,dormers,balcony:rail}}=lot
 const line=roofline(lot),high=eaves>=140,windows=high?[50,round((eaves+97)*.5)]:[50]
 for(const side of [-1,1]){
  const front=side===1,face=(x,y,z,c)=>dot(x,y,z*side,c),flank=(x,y,z,c)=>dot(z*side,y,x,c)
  for(let x=-w;x<=w;x++){
   const top=line(x,side*d)
   for(let y=0;y<=top;y++){
    const brace=finish==='plaster'&&(abs(x)%47<4||y>99&&abs((x+240)%47-(y-99)*.76)<3)
    face(x,y,d,brace?wood:cladding(x,y,finish,front))
   }
  }
  for(let z=-d;z<=d;z++)for(let y=0;y<=line(side*w,z);y++){
   const post=abs(z)>d-5||abs(z)<2||y>90&&y<97
   flank(z,y,w,post?wood:cladding(z,y,finish,false))
  }
  for(const s of [-1,1])timberPost(face,s*(w-3),1,line(s*(w-3),d)-4,d)
  for(const y of [17,96]){
   slab(face,-w,w,y-3,y,d,d+5,wood,y===17?0x998579:trim)
   slab(flank,-d,d,y-3,y,w,w+4,wood,0x815240)
  }
  for(const y of windows){
   for(const s of [-1,1])pane(flank,s*floor(d*.51),y,w+1,11,y===50?19:13,(side>0&&s<0||y!==50&&s>0)?2:1)
   if(front&&y===50){
    entry(face,d,trim,door)
    if(canopy)shopFront(face,name,d,trim,Math.sign(door))
    else if(bay)bayWindow(face,door<0?31:-31,d,trim)
    else for(const x of abs(door)<16?[-w+28,w-28]:[-Math.sign(door)*(w-27),-Math.sign(door)*10]){
     pane(face,x,y,d+1,14,21,x<0?0:1);branches(face,x,24,d+8,17)
    }
    continue
   }
   const count=front&&roof==='twin'?4:front||w>94?3:2
   for(let i=0;i<count;i++){
    const x=round((2*i+1-count)*w/count),lit=(i+w+side+(y===50?0:1))%3
    pane(face,x,y,d+1,11,y===50?20:14,lit)
    if(shutters||!front&&y===50)for(const s of [-1,1]){
     const a=x+18*s
     slab(face,a-3,a+3,y-16,y+16,d+1,d+4,trim,wood)
     for(const j of [-11,11])slab(face,a-3,a+3,y+j,y+j+1,d+4,d+5,wood)
    }
    if(front&&!rail)branches(face,x,y-19,d+7,12)
   }
  }
  if(rail&&front)balcony(face,d,w,99,trim)
  if(roof==='twin')for(const s of [-1,1])pane(face,s*floor(w/2),eaves+15,d+1,9,12,front&&s<0?0:2)
  if(roof==='gable')pane(face,0,eaves+18,d+1,13,16,front?0:2)
  if(name==='post'&&front){
   slab(face,-9,5,27,49,d+1,d+11,0x983335,0xfee8d0)
   slab(face,-7,3,43,45,d+11,d+12,shadow)
   slab(face,-6,2,32,38,d+11,d+12,cream)
  }
  if(roof==='cross'&&front)pane(face,-round(w*.34),eaves+16,d+1,11,13,1)
  for(const sign of [-1,1])for(let y=4;y<eaves-7;y++)for(let i=0;i<4;i++)face(sign*(w-8)+i,y,d+7,y%29<3?0x735752:i===1?0x514855:shadow)
 }
 winterRoof(dot,w,d,line,trim)
 if(dormers)for(const x of dormers===1?[0]:[-42,42])dormer(dot,x,d,eaves,line,trim)
 const chimneyX=round(w*(door>0?-.54:.57)),z=-round(d*.44)
 flue(dot,chimneyX,z,line(chimneyX,z),eaves+round(lot.style.rise*.85)+26)
 if(name==='inn'||name==='hall')flue(dot,-chimneyX,11,line(-chimneyX,11),eaves+lot.style.rise+21)
}
function clocktower(dot){
 const {w}=clock
 for(const side of [-1,1])for(const swap of [false,true]){
  const face=(x,y,z,c)=>swap?dot(z*side,y,x,c):dot(x,y,z*side,c)
  for(let y=0;y<=213;y++)for(let x=-w;x<=w;x++){
   const edge=abs(x)>32+(y>>3)%2*3
   const c=y>197?board(x,y):edge&&y%9?0x99838a:stone(x,y)
   face(x,y,w,c)
   if(edge)face(x,y,w+1,y%9===0?wood:stone(x,y))
  }
  for(const y of [96,123,200,213]){
   slab(face,-w-3,w+3,y-5,y-2,w,w+3,shadow,wood)
   slab(face,-w-5,w+5,y-2,y,w,w+5,0x685362,y===200?wood:snow[2])
  }
  if(!swap&&side===1){
   entry(face,w,0x563044)
   for(const sign of [-1,1]){
    for(let y=11;y<72;y++)for(let i=0;i<=6;i++)face(sign*(25+i),y,w+4,stone(i,y))
    for(let x=2;x<=32;x++)for(let y=0;y<=23;y++){
     const r=hypot(x/1.3,y)
     if(r>18&&r<25)face(sign*x,70+y,w+7,cos(12*Math.atan2(y,x/1.3))>.93?wood:r<20?0x533d47:0xa18a84)
    }
   }
   branches(face,-13,86,w+8,11)
  }else for(const x of [-18,18])pane(face,x,50,w+1,8,22,x<0?2:1)
  // Small recessed bronze dial in a tall stone drum. Elongate vertically
  // for the view down the square, keeping the hands fine and legible.
  for(const x of [-18,0,18])pane(face,x,110,w+2,5,8,1)
  for(let x=-21;x<=21;x++)for(let y=-25;y<=25;y++){
   const v=y*.84,r=hypot(x,v),tick=cos(12*Math.atan2(x,v))>.88
   if(r<=21)face(x,166+y,w+(r>17?4:2),r>19?shadow:r>17?0xa37546:r>14&&tick?wood:r>15?0xc68d51:0xf0c889)
  }
  for(const a of [-PI/3,PI/4])for(let i=0;i<=(a<0?9:14);i++)for(let j=0;j<2;j++){
   face(round(sin(a)*i),166+round(cos(a)*i*1.2)+j,w+3,shadow)
  }
  for(const s of [-1,1]){
   slab(face,s*27-2,s*27+2,137,194,w,w+3,0x594654)
   for(let y=140;y<194;y++)face(s*27-1,y,w+3,0x92757a)
  }
 }
 for(let y=0;y<=61;y++){
  const r=round(50*(1-y/61)**1.45)
  for(let x=-r;x<=r;x++)for(let z=-r;z<=r;z++){
   if(max(abs(x),abs(z))<r-2)continue
   const drift=y<6+3*sin(x*.1)||abs(abs(x)-abs(z))<4||y>46
   const c=drift?snow[z>x?3:1]:x%11===0?0x263349:z>x?0x3c5266:0x28374d
   dot(x,y+214,z,c)
  }
 }
 for(let y=275;y<=284;y++)dot(0,y,0,y===280?gold:shadow)
}
// A low evergreen seller's lean-to and a taller mulled cider hut. Keep the
// open counters well below the roof line as viewed from above the street.
function market(dot,cider){
 const {w,d}=booth, height=cider?93:81
 for(const sign of [-1,1]){
  const face=(x,y,z,c)=>dot(x,y,z*sign,c)
  const flank=(x,y,z,c)=>dot(z*sign,y,x,c)
  for(let y=0;y<=30;y++){
   for(let x=-w;x<=w;x++)face(x,y,d,y<5||y===23?shadow:board(x,y))
   for(let z=-d;z<=d;z++)flank(z,y,w,board(z,y))
  }
  for(const z of [-17,17])timberPost(flank,z,30,height-3,w-5)
  for(let x=-w;x<=w;x++)for(let y=31;y<height-5;y++){
   if(sign===-1&&(cider||y<50))face(x,y,d-2,board(x,y))
  }
  for(let i=0;i<17;i++)for(let u=0;u<=3;u++)face(sign*(39-i),height-24+i+u,d-2,wood)
  slab(face,-w,w,height-8,height-3,d-3,d,wood,0x8b5840)
 }
 slab(dot,-w-1,w+1,30,33,-d-1,d+2,0x58313b,0x956040)
 if(cider){
  // Barrel-vaulted zinc roof, then the copper boiler, bottles and cups.
  for(let x=-48;x<=48;x++)for(let z=-26;z<=26;z++){
   const y=height+7-round(z*z*.016), edge=abs(z)===26||abs(x)===48
   const cap=round(4+sin(x*.22+z*.12)+cos(x*.12))
   for(let i=edge?-3:cap-1;i<=cap;i++)dot(x,y+i,z,i<0?shadow:i===0?0x765146:i===cap?snow[z<0?2:3]:snow[1])
  }
  for(let y=0;y<30;y++){
   const r=y<4?8:y<21?11:y<25?13:30-y
   for(let x=-r;x<=r;x++)for(const sign of [-1,1]){
    const z=round(Math.sqrt(r*r-x*x))
    dot(17+x,34+y,7+sign*z,y===4||y===21?shadow:y===23?gold:x< -7?0x7b3b2b:x< -4?0xf6ab59:x<5?0xaf592f:0x693034)
   }
  }
  slab(dot,15,18,40,43,17,22,0x754833,gold)
  for(let i=0;i<4;i++)flask(dot,-31+i*9,34,6,16+i%3*3,i%2?0x70333a:0x194340)
  for(const x of [-24,-11,2]){
   slab(dot,x-4,x+4,34,41,10,18,0xc49475,cream)
   slab(dot,x-2,x+2,41,41,12,16,wood)
   for(let y=36;y<=40;y++)dot(x+5,y,16,0xbe8964)
  }
  branches(dot,-11,height-8,d+2,25)
 }else{
  // Snow gathers at the back of the sloping plank canopy.
  for(let x=-47;x<=47;x++)for(let z=-24;z<=24;z++){
   const y=height+round(z*.21), cap=round(4+cos(x*.18+z*.2))
   for(let i=abs(x)===47||abs(z)===24?-4:cap-1;i<=cap;i++)dot(x,y+i,z,i<0?board(x,i+6):i===cap?snow[2]:snow[1])
  }
  for(const x of [-26,-3,23]){
   const h=x===-26?26:x===23?19:14
   for(let y=0;y<h;y++){
    const r=round(2+10*(1-y/h)+sin(y*.87)*2)
    branches(dot,x,44+y,8,r)
    if(y%4===1)branches(dot,x,44+y,13,max(2,r-2))
   }
   for(let y=0;y<=11;y++)for(let u=-8;u<=8;u++){
    if(abs(u)>6+y*.24)continue
    dot(x+u,34+y,18,y===3||y===9?shadow:u%4===0?0x64383a:0x956043)
   }
  }
  branches(dot,13,31,d+3,20)
 }
}

// Cast iron bases and tapered lanterns, lit from the wick rather than a
// solid yellow square. A ridge of snow rests on the metal cap.
function streetlight(dot){
 for(let y=0;y<=94;y++){
  const r=y<4?6:y<11?4:y<15?3:y<64?2:y<68?5:y<83?5+floor((y-68)/7):y<86?9:95-y
  for(let x=-r;x<=r;x++)for(let z=-r;z<=r;z++){
   if(max(abs(x),abs(z))!==r&&y!==85&&y!==67&&y!==3)continue
   const pane=y>=68&&y<83&&abs(x*z)<r*r, bar=abs(x*z)===0
   const c=pane&&!bar?glass[0][max(1,6-floor(abs(y-76)*.6))]:y===15||y===63?0xa26b43:x===-1?0x594657:shadow
   dot(x,y,z,y>=87?snow[z>x?3:1]:c)
  }
 }
}

// Cast-iron ends, varnished slats, snow caught on the back and arm rests.
function bench(dot){
 const iron=0x283043
 for(const x of [-21,21]){
  for(const z of [-6,6])slab(dot,x-1,x+1,0,13,z-1,z+1,iron)
  slab(dot,x-1,x+1,10,27,-8,-6,iron)
  slab(dot,x-1,x+1,16,17,-6,7,iron,snow[3])
  slab(dot,x-1,x+1,11,16,5,6,iron)
 }
 for(let i=0;i<4;i++)slab(dot,-26,26,10,12,-7+4*i,-5+4*i,0x623528,0xb67848)
 for(let i=0;i<3;i++)slab(dot,-26,26,15+i*5,18+i*5,-8,-6,0x8c4e30,i===2?snow[4]:0xc48a58)
 for(let x=-26;x<=26;x++){
  for(const y of [16,21,26])if(abs(x)===21)dot(x,y,-5,iron)
  for(let z=-6;z<6;z++)if(z<-4||abs(x)>20+sin(z)*3)dot(x,13,z,snow[3])
 }
}

// Winter street trees, each with a low kerb and a snow-filled planting bed.
function streetTree(dot,style,bulbs){
 for(let x=-15;x<=15;x++)for(let z=-15;z<=15;z++){
  const edge=max(abs(x),abs(z))
  if(edge>12){for(let y=0;y<4;y++)dot(x,y,z,y===3?snow[3]:0x59617a)}
  else {
   const drift=sin(x*.4)*cos(z*.6)
   dot(x,2+round(drift),z,snow[drift>.4?4:drift<-.3?2:3])
  }
 }
 function limb(x,y,z,dx,dy,dz,r){
  const steps=Math.ceil(hypot(dx,dy,dz)*1.5)
  for(let i=0;i<=steps;i++){
   const t=i/steps,w=floor(r*(1-.68*t))
   for(let a=-w;a<=w;a++)for(let b=-w;b<=w;b++){
    if(a*a+b*b>w*w)continue
    const grain=sin(7*a+3*b+floor((y+t*dy)/5))
    dot(x+t*dx+a,y+t*dy,z+t*dz+b,a<0?grain>.46?0x947263:0x70504a:b>0?0x523943:0x312b39)
    if(dy<24&&a===0&&b===0&&sin(i*.28+z)>.05)dot(x+t*dx,y+t*dy+1,z+t*dz,snow[3])
   }
  }
 }
 limb(0,2,0,3,78,-2,4)
 for(let j=0;j<10;j++){
  const a=j*2.4+style*1.7,y=37+j*4,len=32-j*1.65,x=cos(a)*len,z=sin(a)*len,h=14+(j%3)*5
  limb(2,y,-1,x,h,z,1.9)
  limb(2+x,y+h,z-1,x*.27,10+j%5,z*.38,.7)
  limb(2+x*.65,y+h*.65,z*.65-1,-z*.32,14,x*.42,.9)
  for(const side of [-1,1]){
   limb(2+x,y+h,z-1,side*z*.29,7+j%4,-side*x*.25,.7)
   limb(2+x*.65-z*.32,y+h*.65+14,z*.65-1+x*.42,x*.23,6,side*7,.55)
  }
  for(let k=0;k<9;k++){
   const t=.38+.065*k,u=2+x*t,v=z*t-1
   dot(u,y+h*t+2,v,snow[k<3?2:4]);dot(u,y+h*t+1,v+1,snow[2])
  }
  if(j%2===style)bulbs.push([round(2+x*.8),round(y+h*.8-2),round(z*.8)])
 }
 // A loose strand winds up the bark and ends on the low branches.
 for(let i=0;i<72;i++){
  const a=i*.39+style,r=4.6-i*.026,x=round(1+cos(a)*r),y=9+i*.65,z=round(sin(a)*r)
  dot(x,y,z,0x453634)
  if(i%6===1)bulbs.push([x,round(y),z])
 }
 for(const [x,y,z] of bulbs){
  dot(x,y,z,cream);dot(x,y+1,z,0xfff4cb);dot(x+1,y,z,gold)
 }
}

// A slate roof occupies the same silhouette as its winter covering. Apply
// this only to the authored snow palette, never to glass, gutters or lights.
export function townMaterial(model,season){
 if(!season||season==='winter')return model
 const slate=new Map([...snow,0xb1cce5].map((color,i)=>[color,[0x403644,0x514252,0x705456,0x955f52,0xaa7964,0x815350][i]]))
 return draw=>model(dot=>draw((x,y,z,c)=>dot(x,y,z,slate.get(c)??c)))
}
export function build({terrain,model,place,rnd,lamps,pine,season}){
 model=townMaterial(model,season)
 snowfield(terrain,rnd)
 if(season&&season!=='winter')for(let i=0;i<terrain.length;i++){
  const value=terrain[i]&255
  terrain[i]=0xff000000|value+21|(value+13)<<8|(value+10)<<16
 }
 // Reuse the same model for identical benches and market stalls.
 const variants=new Map()
 function instance(l,draw,r){
  const {x,z,fx,fz,style,scale}=l, key=`${draw.name}:${style}:${fx}:${fz}:${scale}`
  if(!variants.has(key))variants.set(key,model(dot=>{
   draw((u,y,v,c)=>dot((fz*u+fx*v)*scale,y*scale,(-fx*u+fz*v)*scale,c),style)
  }))
  place(x,z,variants.get(key),round(r*scale))
 }
 function glow(l,u,v,w,d){
  const s=l.scale
  pool(terrain,...point(l,round(u*s),round(v*s)),round((l.fx?d:w)*s),round((l.fx?w:d)*s))
 }
 function light(l,u,y,v,color,r){
  const [x,z]=point(l,u*l.scale,v*l.scale)
  lamps.push([x,y*l.scale,z,color,r*l.scale])
 }
 for(const l of houses){
  const {d,door}=l.size,store=l.style.canopy
  place(l.x,l.z,residenceModel(model,l),Math.min(95,l.size.w))
  const side=Math.sign(door)||1
  glow(l,store?-25*side:-38*side,d+11,store?74:43,store?52:36)
  if(store){
   for(const u of [-53,-25,3])light(l,u*side,65,d+4,0xff9d42,19)
  }else light(l,-38*side,53,d+3,0xe68b46,17)
  if(l.style.eaves>140){
   const bays=l.style.roof==='twin'?4:3
   for(let i=0;i<bays;i++)if((i+l.size.w+2)%3!==2){
    light(l,round((2*i+1-bays)*l.size.w/bays),round((l.style.eaves+97)*.5),d+4,0xffb355,13)
   }
  }
  glow(l,door,d+18,36,34)
  light(l,door,66,d+4,0xfca74b,14)
 }
 instance(tower,clocktower,71)
 glow(tower,0,clock.d+18,49,41)
 light(tower,0,166,clock.d+4,0xffbc63,16)
 light(tower,0,66,clock.d+4,gold,16)
 stalls.forEach((l,i)=>{
  instance(l,market,55)
  glow(l,0,booth.d+6,54,35)
  // Swags run from the two end lamps along the line of the counters.
  const [px,pz]=posts[i], [x,z]=point(l,i?40:-40,17)
  place(px,pz,model(dot=>{
   for(let j=0;j<=96;j++){
    const t=j/96, u=round((x-px)*t), v=round((z-pz)*t), y=round(85+(i?5:-7)*t-15*sin(PI*t))
    dot(u,y,v,shadow)
    if(j%16||j===0||j===96)continue
    dot(u,y-1,v,wood)
    for(let a=-1;a<=1;a++)for(let b=2;b<=4;b++)dot(u+a,y-b,v,j%32?cream:gold)
    lamps.push([px+u,y-3,pz+v,0xffae4e,8])
   }
  }),0)
 })
 for(const l of benches)instance(l,bench,25)
 const trees=[0,1].map(style=>{
  const bulbs=[]
  const sprite=model(dot=>{
   if(!season||season==='winter')streetTree(dot,style,bulbs)
   else broadleaf(dot,743+style*11,62+style*6,season==='autumn'?'06':season==='spring'&&!style?'02':'19')
  })
  return {sprite,bulbs}
 })
 treePits.forEach(([x,z],i)=>{
  const {sprite,bulbs}=trees[i%2]
  place(x,z,sprite,22)
  for(const [u,y,v] of bulbs)lamps.push([x+u,y,z+v,0xffb651,6])
  pool(terrain,x,z,29,27)
 })
 pool(terrain,0,8,87,79)
 const post=model(streetlight)
 for(const [x,z] of posts){
  place(x,z,post,15)
  pool(terrain,x,z+4,54,49)
  lamps.push([x,76,z+7,0xffad54,23])
 }
 // Small garden clumps beyond the last roofs, never across a street.
 const fir=pine(24)
 for(const [x,z] of [[-455,-408],[-92,-477],[65,-436],[54,395],[-462,-142],[-459,84],[455,76]]){
  if(obstacles.some(o=>o.w&&abs(o.x-x)<o.w+8&&abs(o.z-z)<o.d+8))continue
  place(x,z,fir,23)
 }
}
