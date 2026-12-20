// A tree is grown in local coordinates. All leaves and fruit are attached
// to a branch; world placement never advances the scene's random stream.
const {sin,cos,round,floor,min,max,hypot,PI}=Math
const leaf=[0x173e38,0x235742,0x367144,0x558f46,0x7aa348,0x9cbf56,0xc6d86c]
const pear=[0x224444,0x326455,0x477b51,0x6a9652,0x8bb455,0xaacc64,0xd9e482]
const sakura=[0x793654,0xa4486c,0xcb6481,0xeb85a4,0xfaa7be,0xffc6d0,0xffe7df]
const autumn=[
 [0x631e32,0x83232b,0xa82d20,0xce4519,0xea6419,0xff9824,0xffce56],
 [0x783222,0x97441b,0xb45c1a,0xe0781b,0xfba826,0xffc44d,0xffe278],
 [0x581f37,0x7b2338,0xa52031,0xd03323,0xe9461b,0xff6f25,0xffa33d]
]
const bark=[0x382333,0x503039,0x6a3d35,0x88533b,0xa96d43]
export function broadleaf(put,seed,height,kind,winter=false){
 let state=(seed>>>0)||1
 const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
 const fruit=kind==='apple'||kind==='pear',pink=kind==='02',maple=kind==='06'
 const colors=winter?[0x172b37,0x223c42,0x28524e,0x38665b,0x547969,0x719688,0x95b3aa]:pink?sakura:maple?autumn[floor(rand()*3)]:kind==='pear'||kind==='19'?pear:leaf
 const scale=height/60,width=height*(pink?.64:kind==='pear'?.53:fruit?.65:.57)
 const dot=(x,y,z,c)=>put(round(x),max(0,round(y)),round(z),c)
 function limb(a,b,r0,r1){
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],n=Math.ceil(hypot(dx,dy,dz)*1.3)
  for(let i=0;i<=n;i++){
   const t=i/n,x=a[0]+dx*t,y=a[1]+dy*t,z=a[2]+dz*t,r=r0+(r1-r0)*t
   for(let u=-floor(r);u<=r;u++)for(let v=-floor(r);v<=r;v++){
    if(u*u+v*v>r*r)continue
    const light=1.7+(v-u)/max(1,r)+.36*cos(u*3+v*2+y*.28)
    dot(x+u,y,z+v,bark[max(0,min(4,round(light)))])
    if(r>1.4&&Math.abs(dy)<Math.abs(dx)+Math.abs(dz))dot(x+u,y-1,z+v,bark[1])
   }
  }
 }
 const angle=rand()*2*PI,lean=width*(.09+rand()*.16)
 const stem=(t,r)=>[cos(angle)*lean*r,t*height,sin(angle)*lean*r]
 const foot=[0,0,0],bend=stem(.22,.7),fork=stem(.43,.35),top=stem(.82,1.25)
 for(let i=0;i<6;i++){
  const a=angle+i*1.047,r=scale*(6+rand()*5)
  limb([0,5*scale,0],[r*cos(a),0,r*sin(a)],3*scale,.6)
 }
 limb(foot,bend,5.1*scale,3.8*scale);limb(bend,fork,3.9*scale,3.1*scale);limb(fork,top,3*scale,.9)
 const clusters=[],fruitTips=[]
 for(let i=0;i<9;i++){
  const a=angle+i*2.4,dx=cos(a),dz=sin(a),t=i/8
  const start=i<4?bend:fork,R=width*(.72+.38*rand())*(1-.79*t*t)
  const end=[fork[0]+R*dx,height*(.59+.5*t+.14*rand()),fork[2]+R*dz]
  const elbow=[end[0]*.61-dz*4*scale,end[1]-height*(.22+.08*rand()),end[2]*.61+dx*4*scale]
  limb(start,elbow,2.6*scale,1.55*scale);limb(elbow,end,1.7*scale,.8)
  for(let j=-1;j<=1;j++){
   const lateral=j*(.18+rand()*.18)*width
   const tip=[end[0]-dz*lateral,end[1]-Math.abs(j)*height*.08+rand()*4,end[2]+dx*lateral]
   if(j)limb(elbow,tip,1.15*scale,.5)
   clusters.push([...tip,((fruit?.21:.255)+rand()*.145)*width,t])
  }
 }
 // Overlapping sprays, with a shadowed core, broken silhouette and small
 // sunlit leaf planes rather than uniformly shaded spheres.
 for(const [x,y,z,r,t] of clusters){
  const base=.95+t*1.4+rand()*.95
  for(let j=0;j<65;j++){
   const a=j*2.4+angle,q=Math.sqrt(rand()),u=q*cos(a),v=q*sin(a)
   const rise=(1-q*q)*.76+.63*(rand()-.61),X=x+r*u,Y=y+r*rise,Z=z+r*v
   const shade=base+rise*2.2-u*.65+v*.25+(rand()-.5)*1.35
   const w=max(1,round(r*(.13+.17*rand()))),d=max(1,round(w*(.55+rand()*.55)))
   for(let k=-d;k<=d;k++)for(let b=-w;b<=w;b++){
    const f=1-b*b/(w*w+1)-k*k/(d*d+1)
    if(f<0||f<.25&&rand()<.39)continue
    const h=round(w*f*.62),c=round(shade+.62*f+.65*rand())
    dot(X+b,Y+h,Z+k,colors[min(6,max(0,c))]);dot(X+b,Y-h-1,Z+k,colors[min(5,max(0,c-2))])
    if(h>0)dot(X+b,Y,Z+k,colors[min(5,max(0,c-1))])
   }
  }
  if(fruit&&rand()<.67){
   const theta=Math.atan2(z,x)+rand()*1.8-.9
   fruitTips.push([x,y,z,round(x+1.13*r*cos(theta)),round(y+r*(rand()*.55-.19)),round(z+1.13*r*sin(theta))])
  }
 }
 if(winter)return
 for(const [x,y,z,X,Y,Z] of fruitTips){
  const red=kind==='apple'
  limb([x,y,z],[X,Y+2,Z],.7,.4)
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)for(let c=-2;c<=2;c++){
   if(a*a+b*b+c*c>5||!red&&b>0&&a*a+c*c>1)continue
   const lit=b-a+c*.4
   dot(X+a,Y+b,Z+c,red?(lit>2?0xffac60:lit>0?0xf5532d:0xae2a27):(lit>2?0xffef91:lit>0?0xffc944:0xd6882e))
  }
  dot(X+1,Y+2,Z,colors[4]);dot(X+2,Y+3,Z,colors[5])
 }
}
