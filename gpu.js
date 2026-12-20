// WebGL2 worker renderer. The atlas contains each distinct projected model once.
// All forest copies share these stamps, including per-pixel view depth.
const common=`#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform vec4 basis;
uniform float zoom;
// Right, vertical and depth coordinates of the optical centre; focal length.
uniform vec4 lens;
uniform vec2 instanceXZ;
uniform float voxelStep;
uniform float instanceRise;
uniform float depthOrigin;
uniform bool continuous;
vec2 project(vec3 v){
 float f=dot(v.xz,basis.xy);
 return vec2(dot(v.xz,vec2(basis.y,-basis.x)),basis.z*f-basis.w*v.y)*zoom;
}
float distanceToEye(vec3 v){return basis.w*dot(v.xz,basis.xy)+basis.z*v.y;}
vec4 clip(vec2 xy,float d){return vec4(xy/size*2.-1.,-d/2048.,1.);}
`
const outputs=`
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 packedDepth;
void emit(vec4 color,float d){
 pixel=color;
 int k=int(round(d*16.))+32768;
 packedDepth=vec4(float(k&255),float((k>>8)&255),0.,255.)/255.;
 gl_FragDepth=.5-d/4096.;
}`
const voxelVertex=common+`
layout(location=0) in vec3 pos;
layout(location=1) in vec4 color;
layout(location=2) in vec2 center;
flat out vec4 tint;
flat out float d;
void main(){
 tint=color;
 if(lens.w>0.){
  vec3 v=pos+vec3(instanceXZ.x,instanceRise,instanceXZ.y);
  d=distanceToEye(v);
  float range=lens.z-d;
  if(range<5.||range>lens.w/zoom+740.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
  float scale=lens.w/range;
  vec2 xy=size*.5+(project(v)/zoom-lens.xy)*scale;
  gl_PointSize=clamp(ceil(scale*1.26*voxelStep),1.,96.);
  d-=depthOrigin;
  gl_Position=clip(floor(xy+.5)+1.+mod(gl_PointSize,2.)*.5,d);
  return;
 }
 if(continuous){
  vec3 v=pos+vec3(instanceXZ.x,instanceRise,instanceXZ.y);
  d=distanceToEye(v)-depthOrigin;
  gl_PointSize=clamp(ceil(zoom*1.26*voxelStep),1.,8.);
  gl_Position=clip(floor(lens.xy+project(v)+.5)+1.+mod(gl_PointSize,2.)*.5,d);
  return;
 }
 d=distanceToEye(pos);
 gl_Position=clip(center+floor(project(pos)+.5)+(zoom>1.41?.5:1.),d);
 gl_PointSize=zoom>1.41?3.:2.;
}`
const voxelFragment=common+outputs+`
flat in vec4 tint;
flat in float d;
void main(){emit(tint,d);}`
const planeVertex=common+`
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`
const planeFragment=common+outputs+`
uniform highp sampler2D terrain;
uniform bool bounded;
uniform bool coastal;
uniform vec2 origin;
void main(){
 vec2 uv=(floor(gl_FragCoord.xy)-origin)/zoom;
 if(lens.w>0.){
  vec2 ray=(floor(gl_FragCoord.xy)-size*.5)/lens.w;
  float divisor=basis.z+basis.w*ray.y;
  // Solve y=0 without subtracting two very large eye distances.
  if(divisor<=0.){emit(vec4(0.),-2047.);return;}
  uv.y=(lens.y+ray.y*lens.z)/divisor;
  float range=lens.z-basis.w*uv.y;
  if(range>lens.w/zoom+740.||range<=0.){emit(vec4(0.),-2047.);return;}
  uv.x=lens.x+ray.x*range;
 }else uv.y/=basis.z;
 vec2 v=vec2(basis.y*uv.x+basis.x*uv.y,basis.y*uv.y-basis.x*uv.x);
 ivec2 texel=ivec2(floor(v+.5))+512;
 if(coastal&&texel.y<0)texel.y=(-1-texel.y)&127;
 if(coastal&&texel.y>1023)texel.y=1023-((texel.y-1024)&127);
 texel=bounded?clamp(texel,ivec2(0),ivec2(1023)):texel&ivec2(1023);
 emit(texelFetch(terrain,texel,0),basis.w*uv.y);
}`
const copyVertex=common+`
layout(location=3) in vec2 unitCorner;
layout(location=0) in vec2 offset;
layout(location=1) in vec4 rect;
layout(location=2) in vec2 anchor;
uniform vec2 origin;
flat out float d;
out vec2 texel;
void main(){
 vec2 corner=unitCorner*rect.zw;
 vec3 v=vec3(offset.x,0.,offset.y);
 d=distanceToEye(v);
 gl_Position=clip(floor(origin+project(v)+.5)-anchor+corner,d);
 texel=rect.xy+corner;
}`
const copyFragment=common+outputs+`
uniform highp sampler2D atlas;
uniform highp sampler2D distances;
flat in float d;
in vec2 texel;
void main(){
 ivec2 uv=ivec2(texel);
 vec4 col=texelFetch(atlas,uv,0);
 if(col.a<.5)discard;
 vec2 bits=round(texelFetch(distances,uv,0).rg*255.);
 emit(col,d+(bits.x+bits.y*256.-32768.)/16.);
}`
export function gpuRaster(w,h,{objects,terrain,bounded=false,coastal=false,render:tiles}){
 const gl=new OffscreenCanvas(w,h).getContext('webgl2',{antialias:false,alpha:false})
 if(!gl||gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]<2)throw Error('WebGL2 unavailable')
 function program(vert,frag){
  const p=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
   const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(p,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const u={}
  for(const name of ['basis','size','origin','zoom','atlas','distances','terrain','bounded','coastal','lens','instanceXZ','voxelStep','continuous','instanceRise','depthOrigin'])u[name]=gl.getUniformLocation(p,name)
  return {p,u}
 }
 const stamps=program(voxelVertex,voxelFragment),plane=program(planeVertex,planeFragment),copies=program(copyVertex,copyFragment)
 function texture(width,height,bytes=null){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
  return t
 }
 function target(width,height){
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
  const textures=[texture(width,height),texture(width,height)]
  textures.forEach((t,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,t,0))
  const z=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,z)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,width,height)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z)
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1])
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete voxel target')
  return {fb,textures,width,height}
 }
 const ground=tiles?null:texture(1024,1024,new Uint8Array(terrain.buffer))
 const models=new Map();let count=0,ax=0,ay=0,rowHeight=0
 // A 1536-wide shelf can exceed an 8192px device limit for the larger districts.
 const atlasWidth=objects.length>180?3072:1536
 for(const {sprite} of objects){
  if(models.has(sprite))continue
  let radius=0
  sprite.forEach(layer=>{count+=layer.length/3;for(let i=0;i<layer.length;i+=3)radius=Math.max(radius,layer[i]**2+layer[i+1]**2)})
  const pad=Math.ceil(Math.sqrt(radius)*1.96)+3,top=pad+Math.ceil(sprite.length*1.96)
  const width=pad*2,height=top+pad
  if(ax+width>atlasWidth){ax=0;ay+=rowHeight;rowHeight=0}
  models.set(sprite,[ax,ay,width,height,pad,top]);ax+=width;rowHeight=Math.max(rowHeight,height)
 }
 const atlas=tiles?null:target(atlasWidth,ay+rowHeight),frame=target(w,h)
 const fullCount=count
 const reduced=new Set()
 for(const {bounds} of objects)for(const level of bounds?.levels.slice(1)??[])reduced.add(level)
 for(const level of reduced)level.forEach(layer=>{count+=layer.length/3})
 const bytes=new ArrayBuffer(count*16),pos=new Int16Array(bytes),color=new Uint32Array(bytes)
 let n=0
 const ranges=new Map()
 function pack(sprite,x,y,cx,cy){
  const start=n
  sprite.forEach((layer,j)=>{
  for(let i=0;i<layer.length;i+=3,n++){
   pos[n*8]=layer[i];pos[n*8+1]=j;pos[n*8+2]=layer[i+1];color[n*4+2]=layer[i+2]
   pos[n*8+6]=x+cx;pos[n*8+7]=y+cy
  }
  })
  ranges.set(sprite,[start,n-start])
 }
 for(const [sprite,[x,y,,,cx,cy]] of models)pack(sprite,x,y,cx,cy)
 for(const sprite of reduced)pack(sprite,0,0,0,0)
 function vao(data){
  const id=gl.createVertexArray();gl.bindVertexArray(id)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
  return id
 }
 function attr(i,num,type,stride,offset,divisor=0){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,num,type,type===gl.UNSIGNED_BYTE,stride,offset);gl.vertexAttribDivisor(i,divisor)
 }
 const points=vao(bytes)
 attr(0,3,gl.SHORT,16,0);attr(1,4,gl.UNSIGNED_BYTE,16,8);attr(2,2,gl.SHORT,16,12)
 function instanceSet(list){
  const vertices=vao(new Float32Array(list.flatMap(({sprite,x,z})=>[x,z,...models.get(sprite)])))
  attr(0,2,gl.FLOAT,32,0,1);attr(1,4,gl.FLOAT,32,8,1);attr(2,2,gl.FLOAT,32,24,1)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW)
  attr(3,2,gl.FLOAT,8,0)
  return {vertices,count:list.length}
 }
 const instances=tiles?null:instanceSet(objects.filter(o=>o.bathLayer!==2))
 const closed=!tiles&&objects.some(o=>o.bathLayer)?instanceSet(objects.filter(o=>o.bathLayer!==1)):null
 const readback=new Uint8Array(w*h*4),overlay=tiles?new Uint32Array(w*h):null
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.DITHER)
 let previous=''
 return function render(cam,cache,depth){
  const {s,c,p,q,zoom,ox,oy,focal,x,y,z,eye}=cam
  function use({p:program,u},out,vertices){
   gl.bindFramebuffer(gl.FRAMEBUFFER,out.fb);gl.viewport(0,0,out.width,out.height)
   gl.useProgram(program);gl.bindVertexArray(vertices)
   gl.uniform2f(u.size,out.width,out.height);gl.uniform4f(u.basis,s,c,p,q)
   if(focal)gl.uniform4f(u.lens,x*c-z*s,p*(x*s+z*c)-q*y,eye,focal)
   else gl.uniform4f(u.lens,0,0,0,0)
   gl.uniform1f(u.zoom,zoom);gl.uniform2f(u.origin,ox,oy)
  }
  const key=[s,c,p,q,zoom].join(':')
  if(!tiles&&!focal&&previous!==key){
   use(stamps,atlas,points);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   gl.drawArrays(gl.POINTS,0,fullCount);previous=key
  }
  const active=tiles?tiles(cam,w,h,cache,depth):objects
  const shift=tiles?q*(cam.u*s+cam.v*c):0
  if(tiles){
   use(stamps,frame,points);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   gl.uniform1i(stamps.u.continuous,1);gl.uniform1f(stamps.u.depthOrigin,shift)
   if(!focal)gl.uniform4f(stamps.u.lens,ox,oy,0,0)
  }else{
  use(plane,frame,null);gl.uniform1i(plane.u.bounded,bounded?1:0);gl.uniform1i(plane.u.coastal,coastal?1:0);gl.clear(gl.DEPTH_BUFFER_BIT)
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,ground);gl.drawArrays(gl.TRIANGLES,0,3)
  }
  if(focal||tiles){
   if(!tiles)use(stamps,frame,points)
   for(const obj of active){
    if(obj.bathLayer===(cam.privateBath?1:2))continue
    if(!focal){
     const [u,v]=cam.project(obj.x,obj.rise??0,obj.z),r=obj.bounds.radius*zoom
     if(u< -r||u>w+r||v< -r||v>h+r+obj.sprite.length*zoom)continue
    }
    const step=focal?cam.visibleModel(obj):1
    if(!step)continue
    if(tiles)gl.uniform1f(stamps.u.instanceRise,obj.rise??0)
    gl.uniform1f(stamps.u.voxelStep,step)
    gl.uniform2f(stamps.u.instanceXZ,obj.x,obj.z)
    const [first,length]=ranges.get(step===1?obj.sprite:obj.bounds.levels[step===2?1:2])
    gl.drawArrays(gl.POINTS,first,length)
   }
  }else{
   const group=cam.privateBath?closed:instances
   use(copies,frame,group.vertices)
   atlas.textures.forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t)})
   gl.uniform1i(copies.u.distances,1);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,group.count)
  }
  // Offscreen coordinates intentionally run bottom-up, matching the CPU's scanline order.
  gl.readBuffer(gl.COLOR_ATTACHMENT0);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array((overlay??cache).buffer))
  gl.readBuffer(gl.COLOR_ATTACHMENT1);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,readback)
  if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL2 frame unavailable')
  for(let i=0;i<depth.length;i++){
   const d=shift+(readback[4*i]+256*readback[4*i+1]-32768)/16
   if(!tiles)depth[i]=d
   else if(overlay[i]&&d>=depth[i]){depth[i]=d;cache[i]=overlay[i]}
  }
 }
}
