// Authoritative multiplayer rooms for the continuous world.
// One shared world-life instance and one room pool span home, plaza and meadow.
import {createWorldLife, canHug} from './world-life-plan.js'
import {worldFree, worldStep, worldHeight, canReach, zoneAt, worldWidth} from './world-space.js'

export const WORLDS = Object.freeze(['home', 'plaza', 'meadow'])
const WORLD_ALIASES = Object.freeze({
  home: 'home', '13': 'home',
  plaza: 'plaza', '25': 'plaza',
  meadow: 'meadow', '01': 'meadow', '1': 'meadow',
})
export const normalizeWorld = value => WORLD_ALIASES[String(value ?? '')] ?? null

export const MOVE_TYPE = 1 // client -> server delta: [1, seq:u16, dx:f32, dz:f32]
export const BATCH_TYPE = 2 // server -> client: [2, count:u16, (id:u32,x:f32,z:f32,flags:u8)*]
export const CORRECTION_TYPE = 4 // server -> client: [4, seq:u16, x:f32, z:f32]

export const FLAG_MOVING = 1
export const FLAG_JUMPING = 2

export const CUDDLE_MS = 3120

const DEFAULTS = {
  maxPlayers: 64,
  maxSpeed: 82, // world units per second (do not raise)
  maxFrameDt: 0.25, // cap one client delta to 250ms of travel
  tickMs: 50,
  correctionThreshold: 0.6,
  residentMs: 250,
  actionLeadMs: 40,
  jumpBaseMs: 480,
  jumpPowerMs: 340,
  jumpCooldownMs: 80,
  chargeMs: 1000,
  patRange: 72,
  patCooldownMs: 250,
  patMs: 260,
  residentCooldownMs: 500,
  actionCooldownMs: 120,
  restoreTtlMs: 5 * 60 * 1000,
  maxJsonBytes: 512,
  moveBurst: 40,
  moveRate: 80,
  spawns: {
    home: {x: 0, z: -1335},
    plaza: {x: 0, z: -400},
    meadow: {x: 0, z: 2640},
  },
}

const finite = n => typeof n === 'number' && Number.isFinite(n)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

export const jumpDurationMs = power => DEFAULTS.jumpBaseMs + DEFAULTS.jumpPowerMs * clamp(power, 0, 1)
export const jumpLift = (power, f) => (16 + 33 * clamp(power, 0, 1)) * 4 * f * (1 - f) / 1.25

function encodeCorrection(seq, x, z) {
  const buf = new Uint8Array(11)
  const dv = new DataView(buf.buffer)
  buf[0] = CORRECTION_TYPE
  dv.setUint16(1, seq & 0xffff, true)
  dv.setFloat32(3, x, true)
  dv.setFloat32(7, z, true)
  return buf
}

// Build a movement batch, omitting the recipient's own entry.
function encodeBatch(entries, excludeId) {
  let count = 0
  for (const p of entries) if (p.uid !== excludeId) count++
  if (!count) return null
  const buf = new Uint8Array(3 + count * 13)
  const dv = new DataView(buf.buffer)
  buf[0] = BATCH_TYPE
  dv.setUint16(1, count, true)
  let off = 3
  for (const p of entries) {
    if (p.uid === excludeId) continue
    dv.setUint32(off, p.uid, true)
    dv.setFloat32(off + 4, p.x, true)
    dv.setFloat32(off + 8, p.z, true)
    dv.setUint8(off + 12, p.flags)
    off += 13
  }
  return buf
}

export function createWorldNet(options = {}) {
  const opts = {...DEFAULTS, ...options}
  if (options.spawns) opts.spawns = {...DEFAULTS.spawns, ...options.spawns}
  const maxPlayers = Math.max(1, opts.maxPlayers | 0)
  const clock = options.clock ?? options.now ?? (() => Date.now())
  const life = options.life ?? createWorldLife()
  const space = options.space ?? {worldFree, worldStep}
  const freeAt = (x, z, obstacle = null) => {
    const p = space.worldFree(x, z, obstacle)
    if (!p || !finite(p.x) || !finite(p.z)) throw new Error('worldFree returned invalid position')
    return {x: p.x, z: p.z}
  }
  // While the resident bathes, the bathroom is closed to players.
  const bathObstacle = () => {
    const res = residentSnapshot()
    return res && res.kind === 'bath' ? {privateBath: true} : null
  }

  /** @type {Array<{key:string, players:Map<number, any>}>} */
  const roomList = []
  const rooms = new Map()
  const players = new Map() // uid -> player
  const restore = new Map() // identity key -> {world,x,z,at}
  let nextUid = 1
  let stopped = false
  let timer = null
  let lastResidentAt = 0
  let resident = null

  resident = life.update(clock(), [], false)

  function currentResident(nowMs) {
    const list = []
    for (const p of players.values()) list.push({id: p.uid, name: p.name, x: p.x, z: p.z, world: p.world})
    const value = life.update(nowMs, list, false)
    if (value) resident = value
    else if (resident === null && typeof life.snapshot === 'function') resident = life.snapshot()
    return resident
  }
  const residentSnapshot = () => {
    if (typeof life.snapshot === 'function') {
      const snap = life.snapshot()
      if (snap) resident = snap
    }
    return resident ?? null
  }

  function roomFor(index) {
    const key = `room-${index}`
    let room = rooms.get(key)
    if (!room) {
      room = {key, index, players: new Map(), residentBusyUntil: 0, residentBusyBy: 0}
      rooms.set(key, room)
      roomList.push(room)
    }
    return room
  }

  function firstOpenRoom() {
    for (const room of roomList) if (room.players.size < maxPlayers) return room
    return roomFor(roomList.length)
  }

  function findFriend(friend) {
    if (friend === null || friend === undefined || friend === '') return null
    const key = String(friend)
    for (const p of players.values()) {
      if (String(p.uid) === key || p.key === key) return p
    }
    return null
  }

  function safeSend(ws, payload) {
    try {
      if (ws && (ws.readyState === undefined || ws.readyState === 1)) ws.send(payload)
    } catch {
      // Broken sockets are cleaned up by the close handler.
    }
  }

  function reject(p, kind, reason) {
    safeSend(p.ws, JSON.stringify({type: 'reject', kind, reason}))
  }

  function peersOf(room, excludeUid) {
    const list = []
    for (const p of room.players.values()) {
      if (p.uid === excludeUid) continue
      list.push({id: p.uid, identityId: p.key, name: p.name, x: p.x, z: p.z, world: p.world, flags: p.flags})
    }
    return list
  }

  function welcomeFor(p, nowMs, extra = {}) {
    return {
      type: 'welcome',
      id: p.uid,
      identityId: p.key,
      name: p.name,
      world: p.world,
      room: p.room.key,
      x: p.x,
      z: p.z,
      clock: nowMs,
      resident: residentSnapshot(),
      peers: peersOf(p.room, p.uid),
      config: {
        tickMs: opts.tickMs,
        maxSpeed: opts.maxSpeed,
        maxPlayers,
        jumpBaseMs: opts.jumpBaseMs,
        jumpPowerMs: opts.jumpPowerMs,
        cuddleMs: CUDDLE_MS,
        chargeMs: opts.chargeMs,
        patMs: opts.patMs,
        actionLeadMs: opts.actionLeadMs,
      },
      ...extra,
    }
  }

  function leaveRoom(p, nowMs) {
    const room = p.room
    if (!room) return
    if (room.players.delete(p.uid)) {
      const msg = JSON.stringify({type: 'leave', id: p.uid})
      for (const other of room.players.values()) safeSend(other.ws, msg)
    }
    p.room = null
    if (p.uid) restore.set(p.key, {world: p.world, x: p.x, z: p.z, at: nowMs})
  }

  function spawnPosition(identityKey, world, explicitWorld, nowMs) {
    const saved = restore.get(identityKey)
    if (saved && saved.world === world && nowMs - saved.at <= opts.restoreTtlMs && (!explicitWorld || saved.world === world)) {
      try {
        const pos = freeAt(saved.x, saved.z, bathObstacle())
        return {x: pos.x, z: pos.z, restored: true}
      } catch {
        // Fall through to the world spawn.
      }
    }
    const spawn = opts.spawns[world] ?? opts.spawns.plaza
    try {
      const pos = freeAt(spawn.x, spawn.z, bathObstacle())
      return {x: pos.x, z: pos.z, restored: false}
    } catch {
      return {x: spawn.x, z: spawn.z, restored: false}
    }
  }

  // Use the same snapshot sent in welcome. Search from the resident's front
  // outwards, keeping a clear stopping distance and a free path when possible.
  function nearbySpawn(r,room) {
    if (!r || !finite(r.x) || !finite(r.z) || Math.abs(r.x)>worldWidth || r.z< -1698 || r.z>3552) return null
    const bath = r.kind === 'bath' ? {privateBath:true} : null
    const center = freeAt(r.x,r.z,bath)
    const zone = zoneAt(center.x,center.z)
    const occupied = [...room.players.values()]
    let fallback = null
    for (const radius of [46,70,32,94,118,142,166,190,214,238,262]) {
      const count = Math.floor(2*Math.PI*radius/22)
      for (let i=0;i<count;i++) {
        const a = (r.turn ?? 0) + 2*Math.PI*i/count
        const x = center.x + radius*Math.sin(a), z = center.z + radius*Math.cos(a)
        if (zoneAt(x,z)!==zone || Math.hypot(x-r.x,z-r.z)<28) continue
        if (occupied.some(p=>Math.hypot(p.x-x,p.z-z)<=21)) continue
        const point = freeAt(x,z,bath)
        if (point.x!==x || point.z!==z) continue
        const candidate = {x,z,world:normalizeWorld(zone)}
        if (radius<=72 && canReach(x,z,center)) return candidate
        fallback ??= candidate
      }
      if (radius>=72 && fallback) return fallback
    }
    return fallback
  }

  function joinWorld(p, requestedWorld, friendId, {explicitWorld = false} = {}) {
    const nowMs = clock()
    const friend = findFriend(friendId)
    let world = normalizeWorld(requestedWorld)
    if (world === null) {
      if (!explicitWorld) {
        const saved = restore.get(p.key)
        if (saved && nowMs - saved.at <= opts.restoreTtlMs) world = normalizeWorld(saved.world)
      }
      if (world === null || normalizeWorld(world) === null) world = friend ? friend.world : 'plaza'
    }
    let room
    let friendJoined = false
    if (friend && friend.room && friend.room.players.size < maxPlayers) {
      room = friend.room
      friendJoined = true
    } else {
      room = firstOpenRoom()
    }
    let pos = spawnPosition(p.key, world, explicitWorld, nowMs)
    const near = !explicitWorld && !friendJoined && !pos.restored && nearbySpawn(residentSnapshot(),room)
    if (near) {
      pos = near
      world = near.world
    } else if(opts.spread&&!pos.restored&&room.players.size){
      const occupied=[...room.players.values()]
      for(let i=0;i<=600;i++){
        const r=17*Math.sqrt(i),a=i*2.39996323
        const next=freeAt(pos.x+Math.cos(a)*r,pos.z+Math.sin(a)*r,bathObstacle())
        if(world==='home'&&(next.z< -1698||next.z> -1150||next.x< -275||next.x>365))continue
        if(occupied.every(o=>Math.hypot(o.x-next.x,o.z-next.z)>21)){
          pos.x=next.x;pos.z=next.z;break
        }
      }
    }
    p.world = world
    p.spawnWorld = world
    p.room = room
    p.x = pos.x
    p.z = pos.z
    p.sentX = pos.x
    p.sentZ = pos.z
    p.sentFlags = 0
    p.flags = 0
    p.seq = 0
    p.lastMoveAt = nowMs
    p.travelCredit = 0
    p.lastCorrX = pos.x
    p.lastCorrZ = pos.z
    p.moveTokens = opts.moveBurst
    p.moveTokenAt = nowMs
    p.jump = null
    p.jumpUntil = 0
    p.jumpCooldownUntil = 0
    p.chargeStartAt = 0
    p.chargeUntil = 0
    p.engagedUntil = 0
    p.engagedKind = ''
    p.cooldowns = {jump: 0, charge: 0, pat: 0}
    room.players.set(p.uid, p)
    const welcome = welcomeFor(p, nowMs, {friendJoined})
    safeSend(p.ws, JSON.stringify(welcome))
    for(const other of room.players.values()){
      if(other.event&&nowMs<other.event.startAt+other.event.duration)safeSend(p.ws,JSON.stringify(other.event))
    }
    const joined = JSON.stringify({
      type: 'join',
      player: {id: p.uid, identityId: p.key, name: p.name, x: p.x, z: p.z, world: p.world, flags: 0},
    })
    for (const other of room.players.values()) if (other.uid !== p.uid) safeSend(other.ws, joined)
    return welcome
  }

  function consumeMoveTokens(p, nowMs) {
    const elapsed = Math.max(0, (nowMs - p.moveTokenAt) / 1000)
    p.moveTokenAt = nowMs
    p.moveTokens = Math.min(opts.moveBurst, p.moveTokens + elapsed * opts.moveRate)
    if (p.moveTokens < 1) return false
    p.moveTokens -= 1
    return true
  }

  function currentLift(p, nowMs) {
    const j = p.jump
    if (!j) return 0
    const f = (nowMs - j.startAt) / j.duration
    if (f <= 0 || f >= 1) return 0
    return Math.max(0,jumpLift(j.power,f)+j.origin-worldHeight(p.x,p.z))
  }

  function sendCorrection(p) {
    p.lastCorrX = p.x
    p.lastCorrZ = p.z
    safeSend(p.ws, encodeCorrection(p.seq, p.x, p.z))
  }

  function handleMove(p, raw, nowMs) {
    if (raw.byteLength !== 11) return
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
    if (raw[0] !== MOVE_TYPE) return
    if (!consumeMoveTokens(p, nowMs)) return
    const seq = dv.getUint16(1, true)
    const dx = dv.getFloat32(3, true)
    const dz = dv.getFloat32(7, true)
    p.seq = seq
    const dt = Math.min(opts.maxFrameDt, Math.max(0, (nowMs - p.lastMoveAt) / 1000))
    p.lastMoveAt = nowMs
    if (!finite(dx) || !finite(dz)) {
      sendCorrection(p)
      return
    }
    const len = Math.hypot(dx, dz)
    if (len < 1e-4) {
      p.flags &= ~FLAG_MOVING
      return
    }
    // Cuddled / charged players are locked in place until the action ends.
    if (nowMs < p.engagedUntil) {
      p.travelCredit = 0
      sendCorrection(p)
      return
    }
    // Packets may arrive in a burst after a delayed frame. Carry unused travel,
    // never more than 250 ms total. An oversized single delta gets no credit.
    const cap = opts.maxSpeed * opts.maxFrameDt
    const earned = opts.maxSpeed * dt
    const stepAllow = len > cap ? earned : Math.min(cap, p.travelCredit + earned)
    const step = Math.min(len, stepAllow)
    p.travelCredit = stepAllow - step
    if (step <= 0) {
      sendCorrection(p)
      return
    }
    const obstacle = bathObstacle()
    if (obstacle) {
      try {
        const escaped = freeAt(p.x, p.z, obstacle)
        if (escaped.x !== p.x || escaped.z !== p.z) {
          p.x = escaped.x
          p.z = escaped.z
          p.flags &= ~FLAG_MOVING
          sendCorrection(p)
        }
      } catch { /* keep position; tick will retry */ }
    }
    const lift = currentLift(p, nowMs)
    let next
    try {
      next = space.worldStep(p.x, p.z, dx / len, dz / len, step, obstacle, lift)
    } catch {
      next = null
    }
    if (!next || !finite(next.x) || !finite(next.z)) {
      sendCorrection(p)
      return
    }
    const oldX = p.x, oldZ = p.z
    p.x = next.x
    p.z = next.z
    if (p.x !== oldX || p.z !== oldZ) p.flags |= FLAG_MOVING
    else p.flags &= ~FLAG_MOVING
    // Teleport guard: clipped deltas or world push-back get a correction.
    const drift = Math.hypot(oldX + dx - p.x, oldZ + dz - p.z)
    if (len > stepAllow + 1e-3 || drift > opts.correctionThreshold) sendCorrection(p)
  }

  function residentHug() {
    const res = residentSnapshot()
    if (!res) return null
    return canHug(res) === true ? res : null
  }

  function facingResident(p, res, maxDistance) {
    if (!res || !finite(res.x) || !finite(res.z)) return {ok: false, far: true}
    const vx = p.x - res.x
    const vz = p.z - res.z
    const dist = Math.hypot(vx, vz)
    if (dist > maxDistance) return {ok: false, far: true}
    const turn = finite(res.turn) ? res.turn : 0
    return {ok: vx * Math.sin(turn) + vz * Math.cos(turn) >= dist * 0.707 - 1e-6, far: false}
  }

  function broadcastRoom(room, payload) {
    if (!room) return
    const owner=room.players.get(payload.id)
    if(owner&&payload.type==='action'&&payload.kind!=='pat')owner.event=payload.kind==='cancel'?null:payload
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload)
    for (const p of room.players.values()) safeSend(p.ws, text)
  }

  function handleAction(p, msg, nowMs) {
    const kind = msg.kind
    const locked = () => nowMs < p.engagedUntil // cuddle / catch lock in place
    const room = p.room
    const roomResidentFree = () => nowMs >= room.residentBusyUntil
    const startAt = nowMs + opts.actionLeadMs

    if (kind === 'cancel') {
      let cancelled = false
      if (nowMs < p.engagedUntil) {
        if ((p.engagedKind === 'cuddle') && room && room.residentBusyBy === p.uid) {
          room.residentBusyUntil = 0
          room.residentBusyBy = 0
        }
        if (p.engagedKind) p.cooldowns[p.engagedKind] = 0
        p.engagedUntil = 0
        p.engagedKind = ''
        cancelled = true
      }
      if (p.jump || nowMs < p.jumpUntil) {
        p.jump = null
        p.jumpUntil = 0
        p.jumpCooldownUntil = 0
        cancelled = true
      }
      if (nowMs < p.chargeUntil) {
        p.chargeUntil = 0
        p.chargeStartAt = 0
        p.cooldowns.charge = 0
        cancelled = true
      }
      if (cancelled) broadcastRoom(p.room, {type: 'action', kind: 'cancel', id: p.uid, startAt: nowMs, duration: 0, power: 0})
      return
    }

    if (kind === 'jump') {
      // Jumping is allowed during charge; only an active jump or cuddle/catch lock blocks it.
      if (nowMs < p.jumpUntil) return reject(p, kind, 'busy')
      if (locked()) return reject(p, kind, 'busy')
      if (nowMs < p.jumpCooldownUntil) return reject(p, kind, 'cooldown')
      const rawPower = typeof msg.power === 'number' && Number.isFinite(msg.power) ? msg.power : 0
      const power = clamp(rawPower, 0, 1)
      const res = residentHug()
      const facing = res ? facingResident(p, res, 62) : {ok: false}
      if (facing.ok && roomResidentFree() && canReach(p.x,p.z,res)) {
        const duration = CUDDLE_MS
        const end = startAt + duration
        p.engagedUntil = end
        p.engagedKind = 'cuddle'
        p.jumpUntil = 0
        p.jump = null
        p.chargeUntil = 0
        p.chargeStartAt = 0
        room.residentBusyUntil = end + opts.residentCooldownMs
        room.residentBusyBy = p.uid
        broadcastRoom(room, {type: 'action', kind: 'cuddle', id: p.uid, startAt, duration, power})
        return
      }
      const duration = Math.round(opts.jumpBaseMs + opts.jumpPowerMs * power)
      p.jump = {startAt, duration, power,origin:worldHeight(p.x,p.z)}
      p.jumpUntil = startAt + duration
      p.jumpCooldownUntil = p.jumpUntil + opts.jumpCooldownMs
      broadcastRoom(p.room, {type: 'action', kind: 'jump', id: p.uid, startAt, duration, power})
      return
    }

    if (kind === 'charge' || kind === 'squeeze') {
      // Self compression only: no target, no proximity needed. Jump stays allowed.
      if (locked()) return reject(p, kind, 'busy')
      if (nowMs < p.chargeUntil) return reject(p, kind, 'busy')
      if (nowMs < (p.cooldowns.charge ?? 0)) return reject(p, kind, 'cooldown')
      const duration = opts.chargeMs
      const end = startAt + duration
      p.chargeStartAt = startAt
      p.chargeUntil = end
      p.cooldowns.charge = end + opts.actionCooldownMs
      broadcastRoom(p.room, {type: 'action', kind: 'charge', id: p.uid, startAt, duration, power: 0})
      return
    }

    if (locked()) return reject(p, kind, 'busy')
    if (nowMs < (p.cooldowns[kind] ?? 0)) return reject(p, kind, 'cooldown')

    if (kind === 'pat') {
      const res = residentSnapshot()
      if(!roomResidentFree() || res?.kind==='piano' || res?.kind==='bath' || res?.kind==='sleep')return reject(p,kind,'busy')
      if (!res || !finite(res.x) || !finite(res.z) || Math.hypot(res.x - p.x, res.z - p.z) > opts.patRange) {
        return reject(p, kind, 'range')
      }
      p.cooldowns.pat = nowMs + opts.patCooldownMs
      broadcastRoom(p.room, {type: 'action', kind: 'pat', id: p.uid, startAt, duration: opts.patMs, power: 0})
      return
    }

    reject(p, String(kind ?? ''), 'invalid')
  }

  function handleJson(p, text, nowMs) {
    if (typeof text !== 'string' || text.length > opts.maxJsonBytes) return
    if(nowMs-(p.actionWindow??-Infinity)>=1000){p.actionWindow=nowMs;p.actionCount=0}
    if(++p.actionCount>24)return
    let msg
    try { msg = JSON.parse(text) } catch { return }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return
    if (msg.type === 'action') handleAction(p, msg, nowMs)
    else if (msg.type === 'ping') safeSend(p.ws, JSON.stringify({type: 'pong', t: msg.t ?? null, clock: nowMs}))
  }

  function detach(p, nowMs) {
    if (!players.delete(p.uid)) return
    if (p.room) {
      const room = p.room
      if (room.players.delete(p.uid)) {
        const msg = JSON.stringify({type: 'leave', id: p.uid})
        for (const other of room.players.values()) safeSend(other.ws, msg)
      }
      if (room.residentBusyBy === p.uid) { room.residentBusyUntil = 0; room.residentBusyBy = 0 }
      restore.set(p.key, {world: p.world, x: p.x, z: p.z, at: nowMs})
      p.room = null
    }
    if (restore.size > 2048) {pruneRestore(nowMs);if(restore.size>2048)restore.delete(restore.keys().next().value)}
  }

  function pruneRestore(nowMs) {
    for (const [key, rec] of restore) {
      if (nowMs - rec.at > opts.restoreTtlMs) restore.delete(key)
    }
  }

  function tick() {
    if (stopped || players.size === 0) return
    const nowMs = clock()
    currentResident(nowMs)
    const obstacle = bathObstacle()
    for (const room of roomList) {
      if (room.players.size === 0) continue
      const entries = []
      for (const p of room.players.values()) {
        if (obstacle) {
          try {
            const escaped = freeAt(p.x, p.z, obstacle)
            if (escaped.x !== p.x || escaped.z !== p.z) {
              p.x = escaped.x
              p.z = escaped.z
              p.flags &= ~FLAG_MOVING
              sendCorrection(p)
            }
          } catch { /* keep position */ }
        }
        const airborne = p.jump !== null && nowMs >= p.jump.startAt && nowMs < p.jump.startAt + p.jump.duration
        if (airborne) p.flags |= FLAG_JUMPING
        else p.flags &= ~FLAG_JUMPING
        if (p.x !== p.sentX || p.z !== p.sentZ || p.flags !== p.sentFlags) entries.push(p)
      }
      if (entries.length) {
        for (const p of room.players.values()) {
          const buf = encodeBatch(entries, p.uid)
          if (buf) safeSend(p.ws, buf)
        }
        for (const p of entries) {
          p.sentX = p.x
          p.sentZ = p.z
          p.sentFlags = p.flags
          if (p.flags & FLAG_MOVING) p.flags &= ~FLAG_MOVING
        }
      }
    }
    if (nowMs - lastResidentAt >= opts.residentMs || lastResidentAt === 0) {
      lastResidentAt = nowMs
      const text = JSON.stringify({type: 'resident', resident: residentSnapshot(), clock: nowMs})
      for (const p of players.values()) safeSend(p.ws, text)
    }
  }

  const websocket = {
    maxPayloadLength: 1024,
    idleTimeout: 120,
    open(ws) {
      if (stopped) {
        try { ws.close(1013, 'Server stopping') } catch {}
        return
      }
      const data = ws.data ?? {}
      const identity = data.identity
      if (!identity || identity.id === undefined || identity.id === null || !String(identity.id).length) {
        try { ws.close(1008, 'Identity required') } catch {}
        return
      }
      const nowMs = clock()
      // The tick loop sleeps when empty. Resolve today’s actual pose before
      // selecting a spawn and sending the first welcome after an idle period.
      if (!players.size) currentResident(nowMs)
      const uid = nextUid++
      const key = String(identity.id)
      const name = String(identity.name ?? '').trim() || `旅人${uid}`
      const p = {
        uid, key, name, ws,
        room: null, world: 'plaza', x: 0, z: 0,
        sentX: 0, sentZ: 0, sentFlags: 0, flags: 0, seq: 0,
        lastMoveAt: nowMs,
        lastCorrX: 0, lastCorrZ: 0,
        moveTokens: opts.moveBurst, moveTokenAt: nowMs,
        jump: null, jumpUntil: 0, jumpCooldownUntil: 0,
        chargeStartAt: 0, chargeUntil: 0,
        engagedUntil: 0, engagedKind: '',
        cooldowns: {jump: 0, charge: 0, pat: 0},
        alive: true,
      }
      ws.data = {...data, playerUid: uid}
      players.set(uid, p)
      const explicitWorld = data.world !== undefined && data.world !== null && data.world !== '' && normalizeWorld(data.world) !== null
      joinWorld(p, explicitWorld ? data.world : undefined, data.friend, {explicitWorld})
    },
    message(ws, raw) {
      if (stopped) return
      const p = players.get(ws.data?.playerUid)
      if (!p || !p.alive) return
      const nowMs = clock()
      if (typeof raw === 'string') {
        handleJson(p, raw, nowMs)
      } else if (raw && typeof raw.byteLength === 'number') {
        handleMove(p, raw instanceof Uint8Array ? raw : new Uint8Array(raw), nowMs)
      }
    },
    close(ws) {
      const p = players.get(ws.data?.playerUid)
      if (!p) return
      p.alive = false
      detach(p, clock())
    },
    error(ws) {
      const p = players.get(ws.data?.playerUid)
      if (!p) return
      p.alive = false
      detach(p, clock())
    },
  }

  // Only the server membership check can change a connected player's name.
  function refreshIdentity(ws, identity) {
    const p = players.get(ws.data?.playerUid)
    if (!p || p.ws !== ws || !identity || identity.id !== p.key) return false
    const name = identity.name?.trim()
    if (name && name !== p.name) {
      p.name = name
      broadcastRoom(p.room, {type: 'nickname', id: p.uid, name})
    }
    return true
  }

  function upgrade(req, server, identity) {
    if (stopped) return false
    if (!identity || identity.id === undefined || identity.id === null || !String(identity.id).length) return false
    if (!server || typeof server.upgrade !== 'function') return false
    let url
    try { url = new URL(req.url, 'http://local') } catch { return false }
    const data = {
      identity: {id: String(identity.id), name: String(identity.name ?? identity.id)},
      world: url.searchParams.get('world') ?? undefined,
      friend: url.searchParams.get('friend') ?? undefined,
    }
    if (data.world === undefined) delete data.world
    if (data.friend === undefined) delete data.friend
    const upgradeOptions = {data}
    const requestedProtocols = String(req.headers?.get?.('sec-websocket-protocol') ?? '')
      .split(',').map(v => v.trim().toLowerCase())
    if (requestedProtocols.includes('world-auth')) {
      upgradeOptions.headers = {'Sec-WebSocket-Protocol': 'world-auth'}
    }
    return server.upgrade(req, upgradeOptions) === true
  }

  function stop() {
    if (stopped) return
    stopped = true
    if (timer !== null) { clearInterval(timer); timer = null }
    const nowMs = clock()
    for (const p of players.values()) {
      p.alive = false
      if (p.room) restore.set(p.key, {world: p.world, x: p.x, z: p.z, at: nowMs})
      try { p.ws.close(1001, 'Server stopping') } catch {}
    }
    players.clear()
    for (const room of roomList) room.players.clear()
    roomList.length = 0
    rooms.clear()
  }

  let lastFailure=-Infinity
  timer = setInterval(()=>{
    try{tick()}catch(error){
      if(clock()-lastFailure>5000){lastFailure=clock();console.error('World simulation failed',error.name)}
      for(const p of players.values())p.ws.close(1011,'World unavailable')
    }
  }, opts.tickMs)
  timer.unref?.()

  return {
    upgrade,
    refreshIdentity,
    websocket,
    stop,
    // Introspection for the embedding server and tests.
    tick,
    life,
    get rooms() { return rooms },
    get roomList() { return roomList },
    get players() { return players },
    get resident() { return players.size ? residentSnapshot() : currentResident(clock()) },
    get options() { return opts },
  }
}
