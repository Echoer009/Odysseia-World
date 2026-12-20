// Browser-side world socket adapter. No Node imports so it runs in the page.
export const MOVE_TYPE = 1
export const BATCH_TYPE = 2
export const CORRECTION_TYPE = 4
export const FLAG_MOVING = 1
export const FLAG_JUMPING = 2

const OPEN = 1

const finite = n => typeof n === 'number' && Number.isFinite(n)

export function normalizeWorld(value) {
  const v = String(value ?? '')
  if (v === 'home' || v === '13') return 'home'
  if (v === 'plaza' || v === '25') return 'plaza'
  if (v === 'meadow' || v === '01' || v === '1') return 'meadow'
  return null
}

function encodeMove(seq, dx, dz) {
  const buf = new Uint8Array(11)
  const dv = new DataView(buf.buffer)
  buf[0] = MOVE_TYPE
  dv.setUint16(1, seq & 0xffff, true)
  dv.setFloat32(3, dx, true)
  dv.setFloat32(7, dz, true)
  return buf
}

function buildUrl(input, world, friend) {
  let url
  if (!input) {
    if (typeof location !== 'undefined') {
      url = (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws'
    } else {
      url = 'ws://localhost/ws'
    }
  } else if (input.startsWith('/') && typeof location !== 'undefined') {
    url = (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + input
  } else {
    url = input
  }
  const params = []
  if (world && normalizeWorld(world)) params.push('world=' + encodeURIComponent(normalizeWorld(world)))
  if (friend !== undefined && friend !== null && friend !== '') params.push('friend=' + encodeURIComponent(String(friend)))
  if (!params.length) return url
  return url + (url.includes('?') ? '&' : '?') + params.join('&')
}

export function createWorldClient(options = {}) {
  const WS = options.WebSocket ?? globalThis.WebSocket
  if (typeof WS !== 'function') throw new Error('WebSocket implementation required')
  const localNow = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
  const url = buildUrl(options.url, options.world, options.friend)

  let ws = null
  let joined = false
  let seq = 0
  // No per-frame acknowledgements: retain only the last ~3 seconds at 20 Hz.
  const history = new Array(64)
  const replay = options.replay ?? options.predict ?? ((x,z,dx,dz) => ({x:x+dx,z:z+dz}))
  let closedByUser = false
  let resolveReady
  let localClockAt = localNow()
  const peerMap = new Map()

  const client = {
    ready: null,
    id: null,
    identityId: null,
    name: '',
    x: 0,
    z: 0,
    world: normalizeWorld(options.world) ?? 'plaza',
    room: null,
    peers: [],
    resident: null,
    clock: 0,
    connected: false,
    lastEvent: null,
    lastReject: null,
    config: null,
  }

  client.ready = new Promise(resolve => { resolveReady = resolve })

  function notifyPeers() {
    client.peers = Array.from(peerMap.values()).map(p => ({...p}))
    options.onPeers?.(client.peers)
  }

  function setClock(clock) {
    if (!finite(clock)) return
    client.clock = clock
    localClockAt = localNow()
  }
  client.serverNow = () => client.clock + (localNow() - localClockAt)

  function sendRaw(data) {
    if (!ws || ws.readyState !== OPEN) return false
    try { ws.send(data); return true } catch { return false }
  }

  // Binary movement delta; dx,dz are the local predicted displacement.
  client.sendMove = (dx, dz) => {
    if (!finite(dx) || !finite(dz) || !joined) return null
    const nextSeq = (seq + 1) & 0xffff
    if (!sendRaw(encodeMove(nextSeq, dx, dz))) return null
    seq = nextSeq
    history[seq % history.length] = {dx, dz}
    let next
    if (typeof options.predict === 'function') {
      next = options.predict(client.x, client.z, dx, dz)
      if (!next || !finite(next.x) || !finite(next.z)) next = {x: client.x + dx, z: client.z + dz}
    } else {
      next = {x: client.x + dx, z: client.z + dz}
    }
    client.x = next.x
    client.z = next.z
    return {x: client.x, z: client.z}
  }

  client.sendAction = (kind, extra = {}) => {
    if (!joined) return false
    return sendRaw(JSON.stringify({type: 'action', kind, ...extra}))
  }
  client.jump = (power = 0) => client.sendAction('jump', {power})
  client.charge = () => client.sendAction('charge')
  client.squeeze = client.charge
  client.cancel = () => client.sendAction('cancel')
  client.pat = () => client.sendAction('pat')

  client.close = () => {
    closedByUser = true
    try { ws?.close(1000, 'bye') } catch {}
  }

  function finishClose(ev) {
    client.connected = false
    joined = false
    if (!closedByUser) options.onClose?.(ev)
    resolveReady?.(null)
    resolveReady = null
  }

  function onText(text) {
    let msg
    try { msg = JSON.parse(text) } catch { return }
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'welcome') {
      history.fill(null)
      seq = 0
      client.id = msg.id
      client.identityId = msg.identityId ?? null
      client.name = msg.name ?? ''
      client.x = msg.x
      client.z = msg.z
      client.world = msg.world
      client.room = msg.room
      client.resident = msg.resident ?? null
      client.config = msg.config ?? null
      peerMap.clear()
      for (const p of msg.peers ?? []) peerMap.set(p.id, {...p})
      setClock(msg.clock)
      client.connected = true
      joined = true
      notifyPeers()
      options.onSnapshot?.(msg)
      options.onResident?.(client.resident, client.clock)
      resolveReady?.(msg)
      resolveReady = null
    } else if (msg.type === 'join') {
      if (msg.player && msg.player.id !== client.id) {
        peerMap.set(msg.player.id, {...msg.player})
        notifyPeers()
      }
    } else if (msg.type === 'nickname' && typeof msg.name === 'string') {
      if (msg.id === client.id) client.name = msg.name
      const peer = peerMap.get(msg.id)
      if (peer) {
        peer.name = msg.name
        notifyPeers()
      }
    } else if (msg.type === 'leave') {
      if (peerMap.delete(msg.id)) notifyPeers()
    } else if (msg.type === 'resident') {
      client.resident = msg.resident ?? null
      setClock(msg.clock)
      options.onResident?.(client.resident, client.clock)
    } else if (msg.type === 'action') {
      client.lastEvent = msg
      options.onEvent?.(msg)
    } else if (msg.type === 'reject') {
      client.lastReject = msg
      options.onReject?.(msg)
    } else if (msg.type === 'pong') {
      options.onPong?.(msg)
    }
  }

  function onBinary(data) {
    let bytes
    if (data instanceof ArrayBuffer) bytes = new Uint8Array(data)
    else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    else return
    if (!bytes.byteLength) return
    const type = bytes[0]
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (type === BATCH_TYPE) {
      if (bytes.byteLength < 3) return
      const count = dv.getUint16(1, true)
      if (bytes.byteLength < 3 + count * 13) return
      let changed = false
      let off = 3
      for (let i = 0; i < count; i++) {
        const id = dv.getUint32(off, true)
        const x = dv.getFloat32(off + 4, true)
        const z = dv.getFloat32(off + 8, true)
        const flags = dv.getUint8(off + 12)
        off += 13
        if (id === client.id) continue
        let peer = peerMap.get(id)
        if (!peer) {
          peer = {id, identityId: null, name: '', x, z, world: client.world, flags}
          peerMap.set(id, peer)
        }
        peer.x = x
        peer.z = z
        peer.flags = flags
        changed = true
      }
      if (changed) notifyPeers()
    } else if (type === CORRECTION_TYPE) {
      if (bytes.byteLength < 11) return
      const correctionSeq = dv.getUint16(1, true)
      const x = dv.getFloat32(3, true)
      const z = dv.getFloat32(7, true)
      if (!finite(x) || !finite(z)) return
      const previous = {x:client.x, z:client.z}
      const pending = (seq - correctionSeq) & 0xffff
      let pos = {x,z}
      // A correction describes the end of its own move, not the current frame.
      // For a stall beyond our ring, fall back to the authoritative position.
      if (pending <= history.length) {
        for (let i=1; i<=pending; i++) {
          const move = history[(correctionSeq+i) % history.length]
          if (!move) { pos = {x,z}; break }
          const next = replay(pos.x,pos.z,move.dx,move.dz)
          if (!next || !finite(next.x) || !finite(next.z)) { pos = {x,z}; break }
          pos = next
        }
      }
      client.x = pos.x
      client.z = pos.z
      options.onCorrection?.({x:pos.x, z:pos.z, seq:correctionSeq},previous)
    }
  }

  try {
    const protocols = Array.isArray(options.protocols) ? options.protocols.filter(p => typeof p === 'string' && p) : []
    ws = protocols.length ? new WS(url, protocols) : new WS(url)
    ws.binaryType = 'arraybuffer'
  } catch (error) {
    resolveReady?.(null)
    options.onClose?.(error)
    return client
  }
  if (typeof ws.addEventListener === 'function') {
    ws.addEventListener('open', () => { options.onOpen?.() })
    ws.addEventListener('message', event => {
      if (typeof event.data === 'string') onText(event.data)
      else onBinary(event.data)
    })
    ws.addEventListener('close', event => finishClose(event))
    ws.addEventListener('error', event => { options.onError?.(event) })
  } else {
    ws.onopen = () => options.onOpen?.()
    ws.onmessage = event => {
      if (typeof event.data === 'string') onText(event.data)
      else onBinary(event.data)
    }
    ws.onclose = event => finishClose(event)
    ws.onerror = event => options.onError?.(event)
  }

  return client
}
