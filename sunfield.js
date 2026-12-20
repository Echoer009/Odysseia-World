// 04 · 夏日磨坊。模型用 RGB，地面用小端 RGBA。花和风叶由动态层绘制。
const {abs, min, max, round, floor, sqrt, sin, cos, PI, hypot, imul} = Math
const clamp = v => max(0, min(1, v))
const smooth = v => v*v*(3-2*v)
const pack = c => (0xff000000 | (c&255)<<16 | c&0xff00 | c>>16) >>> 0
const mill = {x:-133,z:7,r:46}
export const hub = {x:mill.x,y:118,z:mill.z+45}
const unit=2*PI/1024
const wrap=v=>v-1024*floor((v+512)/1024)
const index=(x,z)=>((z+512&1023)<<10)+(x+512&1023)
const ramp=(v,n)=>smooth(clamp(v/n))

function hash(x,z){
  let h=imul(x,374761393)+imul(z,668265263)
  h=imul(h^h>>>13,1274126177)
  return (h>>>0)/4294967296
}
function wash(x,z){
  const a=floor(x), b=floor(z), u=smooth(x-a), v=smooth(z-b)
  return (1-v)*((1-u)*hash(a,b)+u*hash(a+1,b))+v*((1-u)*hash(a,b+1)+u*hash(a+1,b+1))
}

// A single climbing switchback. The hairpin widens into the mill court.
// Tangents at the join use the control points from the neighbouring repeat.
const bends=[
  [-165,-512,14],[-122,-424,15],[-8,-375,16],[54,-300,15],
  [-28,-201,14],[-10,-153,15],[107,-88,16],[118,-47,17],
  [72,-16,16],[-13,6,16],[-90,56,17],[-134,77,23],
  [-118,106,19],[-63,124,16],[47,143,16],[94,188,15],
  [61,263,14],[-79,327,16],[-178,415,14]
]
// Bin short chords by scanline. Measure normal distance, not horizontal
// distance: track widths and flower setbacks survive the near-horizontal turns.
const road=Array.from({length:1024},()=>[])
for(let i=0;i<bends.length;i++){
  const n=bends.length
  function point(j){
    const [x,z,w]=bends[(j+n)%n]
    return [x,z+1024*floor(j/n),w]
  }
  const a=point(i-1), b=point(i), c=point(i+1), d=point(i+2)
  let [x,z,w]=b
  for(let k=1;k<=12;k++){
    const t=k/12, u=1-t
    const [X,Z,W]=b.map((v,j)=>v+smooth(t)*(c[j]-v)+.5*t*u*(u*(c[j]-a[j])-t*(d[j]-v)))
    const dx=X-x, dz=Z-z, inv=1/(dx*dx+dz*dz)
    for(let j=floor(min(z,Z))-50;j<=max(z,Z)+50;j++){
      road[j+512&1023].push({x,dz,dx,inv,w,dw:W-w,offset:j-z})
    }
    x=X;z=Z;w=W
  }
}
function lane(x,z){
  if(abs(x)>246)return 26
  const row=round(z)
  let edge=26
  for(const s of road[row+512&1023]){
    const a=x-s.x
    if(abs(a)>68)continue
    const b=s.offset+(z-row), t=clamp((a*s.dx+b*s.dz)*s.inv)
    const u=a-t*s.dx, v=b-t*s.dz
    edge=min(edge,sqrt(u*u+v*v)-s.w-t*s.dw)
  }
  return edge
}

// One contour coordinate for the ploughed ridges, plant rows and stonework.
// The small second swell fans rows apart over the shoulders of the hills.
function hill(x){
  return -39*cos(2*unit*(x+62))+17*sin(unit*(x+48))+9*sin(4*unit*(x-2))
}
function level(x,z){return wrap(z-hill(x)-16*sin(2*unit*(x+z))-264)+264}
function groundZ(x,v){
  const base=v+hill(x)
  let z=base
  for(let i=0;i<4;i++)z=base+16*sin(2*unit*(x+z))
  return wrap(z)
}
const green=0, sunflower=1, wheat=2, lavender=3
// Narrow lavender combs sit just below the lips of the banks. The wider
// cereal fields turn from amber to straw on either side of the sunflowers.
const plots=[
  [-232,-122,sunflower],[-109,-41,wheat],[-35,6,lavender],
  [19,116,sunflower],[128,157,lavender],[168,271,sunflower],
  [282,361,wheat],[377,475,sunflower],[486,528,lavender],
  [541,615,wheat],[628,720,sunflower],[732,768,lavender]
]
function plot(v){
  for(const band of plots)if(v>=band[0]&&v<band[1])return band
}
export const trees=[ // tall black-green accents, an uneven rhythm of pairs and trios
  [-236,28,1],[-211,47,0],[-229,70,2], [163,31,2],[184,25,0],[210,42,1],
  [-63,-117,2],[-43,-124,1], [304,-164,0],[327,-149,2],
  [-348,-244,1],[-323,-253,0],[-300,-254,2], [139,312,1],[163,318,2],
  [-272,291,0],[-298,306,1],[378,191,1],[406,183,0],[417,208,2],
  [8,448,2],[32,451,0],[-400,-421,2],[-379,-412,1]
]
const banks=[ // start, end, contour
  [-319,-169,121],[91,258,12],[-243,-73,-115],[236,410,-115],
  [-404,-214,275],[142,338,369],[-360,-265,534],[53,246,621]
]
export const obstacles=[mill,...trees.map(([x,z])=>({x,z,r:8}))]
for(const [a,b,v] of banks){
  for(let x=a;x<=b;x+=8)obstacles.push({x,z:round(groundZ(x,v)),r:6})
}
function clearance(x,z){
  let edge=lane(x,z)
  for(const o of obstacles){
    const dx=abs(x-o.x)
    if(dx>o.r+25)continue
    const dz=wrap(z-o.z)
    edge=min(edge,sqrt(dx*dx+dz*dz)-o.r)
  }
  return edge
}
// Keep the approach, landing and the walking line in front of the mill open.
function headland(x,z){
  return min(hypot(max(0,abs(x)-94),1.35*(z-82))-20,
             hypot(x-mill.x,z-56)-35,hypot(x+65,z-46)-24)
}
export function cover(x,z){
  x=wrap(x);z=wrap(z)
  const v=level(x,z), band=plot(v)
  if(!band||band[2]!==sunflower)return 0
  const offset=v-band[0], row=offset/20
  const edge=min(offset,band[1]-v,clearance(x,z)-8,headland(x,z))
  return ramp(edge,7)*(.72+.28*ramp(abs(row-round(row)),.22))
}
export function grassCover(x,z){
  x=wrap(x);z=wrap(z)
  const edge=clearance(x,z)
  if(edge<=1)return 0
  const band=plot(level(x,z))
  const density=!band?1:band[2]===sunflower?.42:0
  return ramp(edge-1,4)*max(density,1-ramp(min(edge-7,headland(x,z)),9))
}

// Packed ground colours, in cool shadow to hot sunlight order.
const turf=[0x214e47,0x336450,0x4d8050,0x69964b,0x8eaf50,0xaec25a,0xcbd371,0xe1db85].map(pack)
const leaf=[0x163f40,0x1d5544,0x276942,0x43813f,0x629844,0x87ac46,0xa9be50,0xc6d363].map(pack)
const stubble=[0x805038,0x9b6235,0xb47c37,0xd09940,0xe3ae4f,0xefc466,0xf7d784,0xffe9a0].map(pack)
const violet=[0x293f48,0x38495b,0x4a5267,0x62618b,0x8070a4,0x9683bb,0xb6a0ca,0xceb3d6].map(pack)
const chalk=[0x987655,0xb5946a,0xcaaa7e,0xe0bf91,0xeed3a4,0xf6e2b9,0xffefcf,0xfff8db].map(pack)
// Integer lattice frequencies on the torus, including the last interpolation cell.
function lightNoise(x,z,n,m){
  x*=n/1024;z*=m/1024
  const a=floor(x), b=floor(z), c=(a+1)%n, d=(b+1)%m
  const u=smooth(x-a), v=smooth(z-b)
  return (1-v)*((1-u)*hash(a,b)+u*hash(c,b))+v*((1-u)*hash(a,d)+u*hash(c,d))
}
function paint(terrain){
  let k=0
  for(let z=-512;z<512;z++)for(let x=-512;x<512;x++){
    const X=x+512, Z=z+512
    const sun=lightNoise(X,Z,11,14), fleck=lightNoise(X,Z,39,62), grain=lightNoise(X,Z,177,248)
    const light=4.7*sun+2.2*fleck+1.7*grain-.5
    const d=lane(x,z)+2.8*(fleck-.5)+2.2*(grain-.5)
    let colors=turf,tone=light
    if(d<0){
      colors=chalk
      const rut=abs(d+6+1.8*fleck)
      tone=2.9+.48*light+1.7*(grain-.5)-(rut<2?1:0)-2.6*(1-ramp(-d,3))
      // Scattered angular white chips in the ruts, ocre fines at the margins.
      if(hash(x,z)<.039)tone+=grain>.38?2:-2
    }else if(d<6){
      if(d<1.5&&grain>.44){colors=chalk;tone=2+grain*2}
      else tone+=d<2?-2:1
    }else{
      const v=level(x,z), band=plot(v)
      if(band){
        const [start,end,type]=band, u=v-start
        const margin=min(d-6,headland(x,z),u,end-v)
        if(margin>grain*3){
          colors=type===sunflower?leaf:type===wheat?stubble:violet
          const row=u/(type===sunflower?20:type===wheat?10:14)
          const crest=abs(row-round(row))
          tone+=crest<.10?-1.7:crest>.36?.85:0
        }
      }else{
        // A cool scarp and sunlit lip give the unbuilt terraces relief.
        for(const [start] of plots)if(v<start){
          const gap=start-v
          tone+=gap<3?1.1:gap<7?-1.8:0
          break
        }
      }
    }
    terrain[k++]=colors[max(0,min(7,floor(tone)))]
  }
}

// Glaze rather than replace the grain under the trees and dry-stone courses.
function shade(terrain,x,z,rx,rz,depth,lean=0){
  for(let i=-rx;i<=rx;i++)for(let j=-rz;j<=rz;j++){
    const f=1-(i/rx)**2-(j/rz)**2
    if(f<=0)continue
    const k=index(x+i,z+j+round(i*lean)), c=terrain[k], a=depth*smooth(f)
    const r=(c&255)*(1-a)+14*a, g=(c>>8&255)*(1-a)+56*a, b=(c>>16&255)*(1-a)+63*a
    terrain[k]=0xff000000|r|g<<8|b<<16
  }
}

// Warm limewash, fieldstone and split cedar, with a cool reflected edge.
const plaster=[0xf5e5c2,0xe9d7b4,0xd9c6a5,0xc4b398,0xaa9e8d,0x938b81,0x767479]
const stone=[0xd9c8a7,0xc4b394,0xae9e85,0x958976,0x7f786c,0x6a6560,0x535257,0x414347]
const shingles=[0xd29969,0xbc7d52,0xa26849,0x895340,0x734638,0x603b34,0x503433,0x402e30,0x30272a]
const wood=[0xd6ae77,0xb18758,0x936742,0x734c34,0x52392d,0x382b29]
const iron=[0xafa183,0x716957,0x484442,0x2e2e31]
const door={base:5,w:16,h:56,rim:4,depth:32}
const loft={base:69,w:7,h:15,rim:3,depth:29}
const lower={...loft,base:28,depth:34}
const arch=(x,y,opening)=>hypot(x,max(0,y-opening.base-opening.h))
function wallRadius(y){
  const lip=y<4?1.5:y>=25&&y<=27?1.8:y>=60&&y<=63?1:y>=99?2:0
  return 46-y*.116+lip
}
function tower(dot){
  for(let y=0;y<=151;y++){
    const roof=y>=108, course=(y-108)%7
    const radius=roof ? 43-(y-108)*.92-course*.17 : wallRadius(y)
    const r=round(radius), inner=y===108?31:radius-1.55
    for(let z=-r;z<=r;z++) for(let x=-r;x<=r;x++){
      const d=sqrt(x*x+z*z)
      if(d>radius+.35||d<inner)continue
      const light=2.3+2.05*(x*.86-z*.51)/radius
      const turn=.5+Math.atan2(x,z)/(2*PI)
      let color
      if(roof){
        // Break the joints between courses and bevel the butt of each shingle.
        const row=floor((y-108)/7), count=34-row*5
        const u=turn*count+row*.47, tile=floor(u)
        const split=u-tile<.12, tone=hash(tile%count,row)
        const lip=course===0?-1:course===1?0:course>=5?2:1
        color=shingles[min(8,max(0,round(light+lip+tone*1.6)+(split?2:0)))]
      }else{
        // Cut actual openings through the shell; the flat joinery sits behind it.
        const front=z>abs(x), across=min(abs(x),abs(z)), opening=front?door:y>60?loft:lower
        if(y>=opening.base&&arch(across,y,opening)<=opening.w)continue
        const bay=abs((turn*4+.5)%1-.5), post=abs(bay-.32)*radius*PI/2
        const brace=abs(post-(y-78)*.59)
        const beam=y>=99||y>=60&&y<=63
        if(beam||y>=60&&(post<2.1||y>78&&bay<.32&&brace<1.9)){
          const joint=y===99||y===104||y===107||y===60
          color=wood[min(5,round(light)+(joint?2:post<1?0:1))]
        }else if(y<28){
          const row=floor(y/6), u=turn*21+row*.47, block=floor(u)
          const seam=y%6===0||u-block<.09, ledge=y>=25
          const tone=hash(block%21,row)*1.6+(y<5||y===24?1.5:0)
          color=stone[min(7,max(0,round(light+tone)+(seam?2:ledge||y%6===5?-1:0)))]
        }else{
          // Broken wash at the foot, rain streaks and deep shade under the eaves.
          const wear=wash((x-z)/5,y/11), stain=wear>.72||y<29+wear*8
          const shade=y>=94||y>=57&&y<60?1:0
          color=plaster[min(6,round(light)+(stain?1:0)+shade+(y>=97?1:0))]
        }
      }
      dot(x,y,z,color)
    }
  }
  for(let side=0;side<4;side++){
    const dx=[1,0,-1,0][side], dz=[0,1,0,-1][side]
    function face(x,y,z,c){dot(dx*x-dz*z,y,dz*x+dx*z,c)}
    for(const opening of (side===0?[door]:[lower,loft])){
      const {base,w,h,rim,depth}=opening, entry=opening===door
      for(let x=-w-rim;x<=w+rim;x++)for(let j=0;j<=h+w+rim;j++){
        const y=base+j, d=arch(x,y,opening)
        if(d>w+rim)continue
        const edge=round(sqrt(wallRadius(y)**2-x*x))+2
        if(d>w){
          // Deep jamb returns and a projecting segmented stone arch.
          const unit=j<h?j/8:Math.atan2(x,j-h)*5+.5
          const seam=unit-floor(unit)<.14
          const block=stone[1+(x>0?1:0)+(seam?3:hash(floor(unit),side)>.5?1:0)]
          const trim=entry?block:wood[x<0?2:3]
          for(let z=depth;z<=edge;z++){
            if(z<edge-1&&d>w+1.5)continue
            face(x,y,z,z===edge?trim:z>=edge-1?wood[3]:d<w+1.6?wood[5]:stone[5])
          }
        }else if(entry){
          const plank=(x+w)%5, strap=j===9||j===10||j===44||j===45
          const board=wood[plank===0||d>w-2||j<2?5:plank===1?2:x<2?3:4]
          face(x,y,depth,board)
          if(strap&&x<6)face(x,y,depth+1,iron[j%2&&x%7===0?1:3])
          if(hypot(x-10,j-28)<2.3)face(x,y,depth+2,iron[j>28?0:2])
        }else{
          const bar=abs(x)<1||j===10||j===11
          const pane=d>w-1||j>h?0x292e32:j<3?0x9a8057:x<0?0x617575:0x425456
          face(x,y,depth,bar?wood[4]:pane)
          if(bar)face(x,y,depth+1,wood[x<=0?2:3])
        }
      }
      if(!entry)for(let x=-11;x<=11;x++)for(let z=depth;z<=round(wallRadius(base))+4;z++)
        for(let j=1;j<=3;j++)face(x,base-j,z,stone[j===1?1:j===2?3:5])
    }
  }
  // Worn threshold and two stone treads, flush with the forecourt.
  for(let y=0;y<5;y++)for(let x=-18;x<=18;x++)for(let z=32;z<=57;z++){
    const top=z<=47?4:z<=52?2:1
    if(y>top||y<top&&abs(x)<18&&z!==47&&z!==52&&z!==57)continue
    dot(x,y,z,stone[y<top?5:(x+20+top*3)%14===0?4:x<0?1:2])
  }
  for(let y=151;y<=155;y++)for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)
    if(hypot(x,z)<=4-(y-151)*.6)dot(x,y,z,iron[x<0?1:2])
  for(let z=25;z<=hub.z-mill.z;z++)for(let x=-8;x<=8;x++)for(let y=-8;y<=8;y++){
    const d=hypot(x,y), band=z>=41||z===36
    if(d<=8&&(d>=6||z===hub.z-mill.z))dot(x,hub.y+y,z,band?iron[y-x>6?1:3]:wood[y>x?2:4])
  }
}


// Italian cypress: a tight taper of overlapping dark sprays with a broken,
// sun-catching edge. Each size gets its own lean and branch rhythm.
const needles=[0x0c3339,0x10413e,0x185444,0x216546,0x397949,0x608d48,0x91a950]
const heights=[120,93,70]
function cypress(dot,id){
  const h=heights[id], w=[14,12,10][id]
  for(let y=0;y<h;y++){
    const t=y/h, bend=round((id===1?-4:3)*t*t+sin(t*7)*1.3)
    if(y<19)for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
      if(x*x+z*z<=10)dot(x,y,z,wood[x<0?3:5])
    }
    if(y<9)continue
    const radius=w*(1-t**1.65)*min(1,sqrt((y-8)/12))+.7
    for(let x=-w-2;x<=w+2;x++)for(let z=-w-2;z<=w+2;z++){
      const r=sqrt(x*x+z*z)
      if(abs(r-radius)>3.5)continue
      const spray=wash((x+z*2)/5+id*14,(y+x*2)/9), fringe=hash(x+53*z,y)
      const edge=radius+min(1,radius/4)*(3*(spray-.5)+1.8*(fringe-.5))
      if(r>edge||r<edge-2.6)continue
      const light=2.1+1.9*(.55*z-.85*x)/max(1,r)+t+2.9*(spray-.5)+fringe-.5
      dot(x+bend,y,z,needles[max(0,min(6,floor(light)))])
    }
  }
}

// Rounded capstones over three staggered courses. Build short pieces in local
// coordinates so their atlas entries stay small, but run the joints through.
const rubble=[0x444d4c,0x686961,0x888173,0xa89b81,0xc3b08c,0xd8c49f,0xebd7af,0xffe9bd]
function wall(dot,x0,x1,cx,cz,v){
  for(let x=x0;x<x1;x++){
    const z=round(groundZ(x,v))-cz
    for(let j=0;j<4;j++){
      const cap=j===3, size=cap?9:11-j*2, block=floor((x+j*5)/size)
      const tint=hash(block,j+v), seam=(x+j*5)-block*size===0
      const depth=(cap?4:3)+(tint>.76?1:0), high=cap&&tint>.44?4:3
      for(let y=0;y<high;y++)for(let a=-depth;a<=depth;a++){
        if(y<high-1&&abs(a)<depth-1&&x>x0&&x<x1-1)continue
        const top=y===high-1
        if(cap&&top&&(seam||abs(a)===depth))continue
        const shade=1.6+tint*2+j*.36+(top?cap?2:.7:0)-(seam?1.7:0)-(a<0?.7:0)
        dot(x-cx,3*j+y,z+a,rubble[min(7,max(0,floor(shade)))])
      }
    }
  }
}

// The lavender has a woody, sage-coloured skirt and spires of violet buds;
// barley-gold ears bend together above a lower layer of russet straw.
const straw=[0x96602e,0xb57731,0xc98a32,0xe5aa45,0xf4c35d,0xffdb79,0xffed9f]
const buds=[0x463967,0x594580,0x7851a2,0x9664c2,0xad83da,0xc5a2ee,0xe3cafa]
const sage=[0x214842,0x396253,0x517755,0x78945f]
function sheaf(dot,type,rnd){
  const purple=type===lavender
  for(let i=0;i<(purple?68:94);i++){
    const x=rnd()*14-7,z=rnd()*10-5, r=(x/8)**2+(z/6)**2
    if(purple&&r>1)continue
    const h=round(purple?10+6*rnd()-5*r:12+9*rnd())
    const lean=purple?x*.72:2+rnd()*3, tone=floor(rnd()*3)
    for(let y=0;y<=h;y++){
      const t=y/h, a=x+lean*t*t, b=z+(purple?z*.6*t:0)
      const stem=purple?sage[min(3,tone+floor(t*2))]:straw[tone+floor(3*t)]
      if(y<h-4){dot(a,y,b,stem);continue}
      const colors=purple?buds:straw, c=tone+y-h+4
      dot(a,y,b,colors[c]);if(y<h)dot(a-1,y,b,colors[c+1])
      if(!purple&&y===h&&tone===2)dot(a+1,y+1,b,straw[6])
    }
  }
}

// Preserve the original model variants, seed and placement order. Only the
// plants move to the dynamic layer; soil and field shadows stay in the bake.
export function plantRows(model,place){
  let seed=49
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647
  for(const type of [wheat,lavender]){
    const plants=Array.from({length:6},()=>model(dot=>sheaf(dot,type,rnd)))
    const pitch=type===wheat?10:14
    for(const [a,b,crop] of plots){
      if(type!==crop)continue
      for(let v=a+pitch/2;v<=b-4;v+=pitch){
        const shift=floor(rnd()*16)
        for(let i=-512;i<512;i+=16){
          const x=wrap(i+shift+round(2*rnd()-1))
          const z=wrap(round(groundZ(x,v)+2*rnd()-1))
          if(headland(x,z)<6||clearance(x,z)<9)continue
          place(x,z,plants[floor(rnd()*plants.length)],12)
        }
      }
    }
  }
}

export function build({terrain,model,place}){
  // Bake our own directional shadows after placement instead of stacking the
  // renderer's radial contact discs along every furrow and wall segment.
  place(mill.x,mill.z,model(tower),61)
  const crowns=heights.map((_,i)=>model(dot=>cypress(dot,i)))
  for(const [x,z,id] of trees)place(x,z,crowns[id],19)
  for(const [a,b,v] of banks)for(let x=a;x<b;x+=36){
    const end=min(b,x+36), cx=round((x+end)/2), cz=round(groundZ(cx,v))
    place(cx,cz,model(dot=>wall(dot,x,end,cx,cz,v)),30)
  }
  paint(terrain)
  shade(terrain,mill.x+44,mill.z-22,81,51,.65,-.42)
  shade(terrain,mill.x,mill.z,64,59,.87)
  shade(terrain,mill.x,mill.z+53,30,14,.55)
  for(const [x,z,id] of trees){
    const length=round(heights[id]*.42)
    shade(terrain,x+length-7,z-round(length*.48),length,18,.78,-.48)
    shade(terrain,x,z,23,19,.88)
  }
  for(const [a,b,v] of banks)for(let x=a;x<b;x+=5){
    const z=round(groundZ(x,v))
    shade(terrain,x+4,z-3,9,10,.56)
    shade(terrain,x,z+3,6,5,.42)
  }
}
