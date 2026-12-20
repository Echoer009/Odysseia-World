// Local coordinates match the existing rig. Bake the head shell once; only
// the tips, braid, expressions and satchel need a time-dependent transform.
const {sin,cos,PI,min,max,abs,round,sqrt}=Math
const hair=[0x301e27,0x41282a,0x52332e,0x624035,0x765040,0x895e46,0x9c7052,0xb88862]
const clamp=t=>min(1,max(0,t))
export function portrait(style){
 const soft=style==='soft',shell=[]
 const width=soft?29:26,chin=soft?61:62
 function add(x,y,z,color,weight=0){shell.push(x,y,z,color,weight)}
 function radius(y){
  const q=(y-chin)/(soft?43:42)
  return width*sqrt(max(0,1-(2*q-1)**2))**.92
 }
 function cheek(x,y){return 4+.88*sqrt(max(0,radius(y)**2-x*x))}
 for(let y=chin;y<=104;y++){
  const r=radius(y)
  for(let i=0;i<200;i++){
   const a=i*PI/100,x=r*sin(a),z=4+.88*r*cos(a)
   const edge=abs(x)/width
   const col=y<chin+2||edge>.97?0xbb7861:edge>.86||y<chin+4?0xeaa07d:edge>.7?0xffc399:0xffdfb9
   add(x,y,z,col)
  }
 }
 // Swept fringe opens on the left. The back falls below the jaw in loose locks.
 for(let i=0;i<256;i++){
  const a=(i-128)*PI/128,s=sin(a),c=cos(a)
  const bangs=abs(a)<.84,side=abs(a)<1.23
  const end=bangs?84+11*Math.exp(-((a+.42)**2)/.022)+2.2*cos(a*10+2):side?62+3*sin(a*12):62+3.6*cos(a*17)
  for(let y=Math.ceil(end);y<=116;y++){
   const f=clamp((116-y)/34),lower=clamp((84-y)/24),part=a+(1-f)*.29
   const strand=cos(part*13+sin(4*part)+.09*lower)
   const r=(width+5)*sqrt(max(0,1-clamp((y-86)/30)**2))+(strand*.9+lower*(-.45+3*strand))*f
   const x=s*r+(1-f)*4,z=c*r*.91+1
   const light=3.25-s*1.3+c*.42+(y-85)*.026+.53*strand
   const glint=abs(y-98+3*sin(part*4)+x*x*.005)<1.8&&strand>-.3
   const tone=y<end+1.6||strand<-.975?1:round(light)+(glint?2:0)
   add(x,y,z,hair[max(0,min(7,tone))],lower**2)
  }
 }
 // A little asymmetric cowlick and the wisps in front of both ears.
 for(let i=0;i<=64;i++){
  const t=i/64
  for(const side of [-1,1]){
   const x=side*(width-5+4*sin(PI*t)+t*3),y=93-32*t,z=22-9*t
   for(let a=-2;a<=2;a++)add(x+a,y,z,hair[a<0?2:4],t*t)
  }
  add(3+24*t,112+9*sin(t*PI)-6*t,4+3*t,hair[2],.45*t)
  add(4+24*t,112+9*sin(t*PI)-6*t,4+3*t,hair[4],.45*t)
 }
 const baked=Float32Array.from(shell)
 return function draw(put,pose,mood){
  const {kind,t,roll,look,drape=0,jump=0,phase=t}=pose
  const swing=drape*.75+roll*9+sin(phase*2.2)*.8-look*4
  for(let i=0;i<baked.length;i+=5){
   const f=baked[i+4]
   put(baked[i]+f*swing,baked[i+1]+f*(.85*sin(phase*2.4)+jump*.18),baked[i+2],baked[i+3])
  }
  // Alternating woven plaits sit in front of the side lock, not inside the bob.
  for(let i=0;i<6;i++){
   const f=i/5,x=width-5+f*(swing-3)+1.8*(i%2),z=23-2*f,y=80-4.55*i
   for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){
    const v=b+(i%2?-.46:.46)*a
    if(a*a+v*v>17)continue
    put(x+a,y+b,z+sqrt(max(0,17-a*a-v*v)),hair[v< -1.7?1:a<0?5:3])
   }
  }
  const pinX=width-7+swing
  for(let i=0;i<9;i++)for(let r=0;r<7;r+=.5){
   const a=i*2*PI/9+.3
   put(pinX+cos(a)*r,56+sin(a)*r,26,r<2?0xffda71:0xf47938,r>4)
  }
  for(let j=0;j<8;j++)for(let a=-2;a<3;a++)put(pinX+j*.5+a,54-j,21,hair[a<0?4:2])
  // One pixel at game scale is approximately two local units.
  const dyes={k:0x321e28,b:0x935133,w:0xffffff,p:0xfc947c,m:0x8a423d,t:0xf67372}
  function mark(x,y,rows){
   rows.forEach((row,j)=>[...row].forEach((letter,i)=>{
    const color=dyes[letter];if(!color)return
    const u=x+i-(row.length-1)/2,v=y-j+(rows.length-1)/2
    put(u,v,cheek(u,v)+1.15,color)
   }))
  }
  const happy=mood==='happy'||mood==='joy'||kind==='pat'||(soft&&kind==='idle'&&sin(phase*.83)>.12)
  const closed=mood==='blink'||kind==='sleep'||(!soft&&kind==='idle'&&cos(phase*.84)>.18)
  const eyes=pose.lid>.65?['kk......kk','.kkkkkkkk.']:pose.lid>.2?['.kkkkkk.','kkkkkkkk','..bbbb..']:happy?['...kkkkkk...','.kkkkkkkkkk.','kkkk....kkkk','kk........kk']:closed?['kk......kk','.kkkkkkkk.','..kkkkkk..']:mood==='pout'?['kkkkkkkkk','..kkkkkk.']:['..kkkkkk..','.kkkkkkkk.','kkkkkkkkkk','kwwwkkkkkk','kwwwkkkkkk','kkkkkkkkkk','kbbbbbbbbk','.kbbbbbbk.']
  for(const side of [-1,1]){
   mark(side*(soft?11.5:10),76,eyes)
   mark(side*(soft?16:14),71,soft?['.pppppppp.','pppppppppp','.pppppppp.']:['.pppppp.','pppppppp'])
  }
  const hum=!soft&&kind==='idle'&&closed&&sin(phase*5)>.24
  mark(0,soft?69:68,hum?['.mmm.','mtttm','mtttm','.mmm.']:mood==='pout'?['.mmmm.','..mm..']:happy?['m.......m','mm.....mm','.mmmmmmm.']:['m.....m','.mm.mm.','..mmm..'])
  if(!soft){
   // Set the case down beside her before freeing both hands. It stays
   // grounded during a jump, even when the body rises or crouches.
   const hand=pose.arms[0],carry=pose.carry??1
   const x=-32+(hand[0]+32+sin(phase*1.8)*.7)*carry
   const y=15+9*carry,z=3+carry*(hand[2]-3)
   const bag=(a,b,c,color)=>put(a,b,c,color,false,true,carry)
   for(let i=-12;i<=12;i++)for(let j=-15;j<=0;j++)for(const side of [-1,1]){
    const col=abs(i)>10||j===-15?0x301f26:j===-4?0xac704a:j===-5?0x301d23:i%9===0?0x4c2a28:0x633b30
    bag(x+i,y+j,z+side*4,col)
    if(abs(i)===12)for(let a=-3;a<=3;a++)bag(x+i,y+j,z+a,0x382329)
   }
   for(let i=0;i<=24;i++)bag(x+5*cos(i*PI/24),y+7*sin(i*PI/24),z,0x412329)
   for(const i of [-7,7])bag(x+i,y-5,z+5,0xf5c477)
  }
 }
}
