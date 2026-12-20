import {createWorldNet} from './world-net.js'
import {createWorldAuth} from './world-auth.js'
import {join} from 'node:path'
const assets=new Set(['world.html','style.css','clouds.png','world-sdk.js'])
for(const name of `world-game world-login world-client world-space world-art world-life-plan world-life
scene weather house orbit music maps meadow geography movement behavior sky-effects botany blooms canopy
expansion ground lodge town sunfield worlds panorama perspective starry lake xiaolei-b xiaolei-looks life places gpu`.split(/\s+/))assets.add(name+'.js')
export function startWorld({host='127.0.0.1',port=3162,auth=createWorldAuth(),net={},dir=import.meta.dir}={}){
 if(/^(1|true|yes|on)$/i.test(process.env.WORLD_AUTH_DEV??'')&&!['localhost','::1','127.0.0.1'].includes(host))throw Error('Development authentication requires loopback')
 const rooms=createWorldNet({spread:true,spawns:{home:{x:104,z:-1506},plaza:{x:12,z:122},meadow:{x:17,z:3160}},...net})
 const sessions=new WeakMap()
 const websocket={...rooms.websocket,backpressureLimit:256*1024,closeOnBackpressureLimit:true,
  open(ws){
   rooms.websocket.open(ws)
   const verify=ws.data.verify
   if(!verify)return
   const check=setInterval(async()=>{
    try{if(!rooms.refreshIdentity(ws,await verify()))ws.close(1008,'Membership expired')}
    catch{ws.close(1011,'Membership unavailable')}
   },305000)
   check.unref?.();sessions.set(ws,check)
  },
  close(ws,...args){clearInterval(sessions.get(ws));sessions.delete(ws);rooms.websocket.close(ws,...args)}
 }
 const server=Bun.serve({hostname:host,port,websocket,maxRequestBodySize:8192,
  async fetch(req,server){
   const url=new URL(req.url)
   if(url.pathname==='/health')return new Response('ok')
   if(url.pathname==='/internal/location'){
    if(process.env.NODE_ENV==='production'&&(!process.env.WORLD_LOCATION_KEY||req.headers.get('authorization')!==`Bearer ${process.env.WORLD_LOCATION_KEY}`))return new Response('Not found',{status:404})
    const r=rooms.resident
    const location=r.home||r.zone==='home'?'home':Math.abs(r.z)<=510?'plaza':r.zone==='01'&&r.z>=2560?'meadow':'trail'
    return Response.json({location},{headers:{'Cache-Control':'no-store'}})
   }
   if(url.pathname==='/ws'){
    if(!req.headers.has('origin'))return new Response('Missing origin',{status:403})
    const user=await auth.identity(req)
    if(!user)return new Response('Membership required',{status:401})
    // Keep just the handshake headers for revalidation, never the live request body.
    const handshake=user.dev?null:new Request(req.url,{headers:req.headers})
    const adapter={upgrade(request,options){
     if(handshake)options.data.verify=()=>auth.identity(handshake)
     return server.upgrade(request,options)
    }}
    if(rooms.upgrade(req,adapter,user))return
    return new Response('Upgrade required',{status:426})
   }
   const response=await auth.handle(req);if(response)return response
   const file=url.pathname==='/'?'world.html':url.pathname.slice(1)
   if(!assets.has(file)||!['GET','HEAD'].includes(req.method))return new Response('Not found',{status:404})
   const asset=Bun.file(join(dir,file))
   if(!await asset.exists())return new Response('Not found',{status:404})
   const headers={'X-Content-Type-Options':'nosniff','Cache-Control':file.endsWith('.png')?'public,max-age=3600':'no-cache','Referrer-Policy':'no-referrer'}
   if(file.endsWith('.js'))headers['Content-Type']='text/javascript; charset=utf-8'
   return new Response(asset,{headers})
  },error(err){console.error('world request failed:',err.name);return new Response('Service unavailable',{status:503})}
 })
 return {server,stop(){rooms.stop();server.stop(true)}}
}
if(import.meta.main){
 const {server,stop}=startWorld({host:process.env.HOST??'127.0.0.1',port:Number(process.env.PORT??3162)})
 console.log('EchoNion World listening',server.url.href)
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{stop();process.exit()})
}
