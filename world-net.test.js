import {describe, test, expect, afterEach} from 'bun:test'
import {createWorldNet, jumpLift, jumpDurationMs} from './world-net.js'
import {createWorldClient} from './world-client.js'
import {worldFree as realFree, worldStep as realStep, worldWidth} from './world-space.js'

const cleanups = []
afterEach(async () => {
  while (cleanups.length) {
    const fn = cleanups.pop()
    try { await fn() } catch {}
  }
})

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function tick(net) { await sleep(15); net.tick(); await sleep(5) }
async function waitFor(fn, timeout = 2000, label = 'condition') {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    try { if (fn()) return } catch (e) { last = e }
    await sleep(5)
  }
  throw new Error(`waitFor timeout: ${label}${last ? ' (' + last.message + ')' : ''}`)
}

function makeResident(over = {}) {
  const base = {x: 5000, z: 5000, turn: 0, kind: 'idle', spot: null, posture: 'stand', phase: 'free', expression: 'calm', walking: false, stride: 0, zone: '25', plan: null, free: true}
  const out = {...base, ...over}
  if (over.free === undefined) out.free = out.phase === 'free' && out.posture === 'stand' && out.walking !== true && out.kind !== 'bath'
  return out
}

function makeLife(initial = makeResident()) {
  let state = {...initial}
  let updates = 0
  let lastNow = 0
  let lastPlayers = []
  return {
    update(now, players) { updates++; lastNow = now; lastPlayers = players ?? []; return {...state} },
    snapshot() { return {...state} },
    set(patch) { state = {...state, ...patch} },
    get updates() { return updates },
    get lastNow() { return lastNow },
    get lastPlayers() { return lastPlayers },
  }
}

async function fixture(overrides = {}) {
  let now = 1_000_000
  const control = {
    advance(ms) { now += ms },
    get now() { return now },
  }
  const life = overrides.life ?? makeLife()
  const net = createWorldNet({clock: () => now, tickMs: 1e9, life, ...overrides})
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(req, srv) {
      const u = new URL(req.url)
      if (u.pathname === '/ws') {
        const as = u.searchParams.get('as') || 'guest'
        const name = u.searchParams.get('name') || as
        if (net.upgrade(req, srv, {id: as, name})) return
        return new Response('no upgrade', {status: 400})
      }
      return new Response('not found', {status: 404})
    },
    websocket: net.websocket,
  })
  const url = `ws://127.0.0.1:${server.port}/ws`
  cleanups.push(async () => {
    net.stop()
    server.stop(true)
  })
  return {net, server, url, control, life}
}

function parseFrame(data) {
  if (typeof data === 'string') return JSON.parse(data)
  const bytes = new Uint8Array(data)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes[0] === 2) {
    const count = dv.getUint16(1, true)
    const entries = []
    let off = 3
    for (let i = 0; i < count; i++) {
      entries.push({id: dv.getUint32(off, true), x: dv.getFloat32(off + 4, true), z: dv.getFloat32(off + 8, true), flags: dv.getUint8(off + 12)})
      off += 13
    }
    return {type: 2, binary: true, entries}
  }
  if (bytes[0] === 4) {
    return {type: 4, binary: true, seq: dv.getUint16(1, true), x: dv.getFloat32(3, true), z: dv.getFloat32(7, true)}
  }
  return {type: bytes[0], binary: true, bytes}
}

function encodeMove(seq, dx, dz) {
  const buf = new Uint8Array(11)
  const dv = new DataView(buf.buffer)
  buf[0] = 1
  dv.setUint16(1, seq & 0xffff, true)
  dv.setFloat32(3, dx, true)
  dv.setFloat32(7, dz, true)
  return buf
}

function rawClient(url, query = '', protocols) {
  return new Promise((resolve, reject) => {
    const ws = protocols ? new WebSocket(url + query, protocols) : new WebSocket(url + query)
    ws.binaryType = 'arraybuffer'
    const queue = []
    let wake = null
    ws.addEventListener('message', ev => {
      queue.push(parseFrame(ev.data))
      if (wake) { const w = wake; wake = null; w() }
    })
    ws.addEventListener('error', () => reject(new Error('client socket error')))
    const api = {
      ws,
      queue,
      send(obj) { ws.send(JSON.stringify(obj)) },
      sendRaw(data) { ws.send(data) },
      move(seq, dx, dz) { ws.send(encodeMove(seq, dx, dz)) },
      async wait(pred, timeout = 2000) {
        const end = Date.now() + timeout
        while (true) {
          const i = queue.findIndex(pred)
          if (i >= 0) return queue.splice(i, 1)[0]
          const left = end - Date.now()
          if (left <= 0) throw new Error('timeout waiting for frame; queue=' + JSON.stringify(queue))
          await new Promise(r => {
            const t = setTimeout(r, left)
            wake = () => { clearTimeout(t); r() }
          })
        }
      },
      welcome() { return api.wait(m => m.type === 'welcome') },
      close() { try { ws.close() } catch {} },
      async closed() {
        if (ws.readyState === 3) return
        await new Promise(r => ws.addEventListener('close', () => r(), {once: true}))
      },
    }
    ws.addEventListener('open', () => resolve(api), {once: true})
  })
}

async function join(url, query) {
  const c = await rawClient(url, query)
  const welcome = await c.welcome()
  c.id = welcome.id
  c.welcomeData = welcome
  return c
}

describe('world-net rooms', () => {
  test('welcome snapshot, peer join, binary movement, teleport clamp, stop flag', async () => {
    const {url, net, control} = await fixture()
    const a = await join(url, '?as=alice&name=Alice&world=plaza')
    expect(a.welcomeData.name).toBe('Alice')
    expect(a.welcomeData.world).toBe('plaza')
    expect(a.welcomeData.peers).toEqual([])
    expect(typeof a.welcomeData.clock).toBe('number')
    expect(a.welcomeData.config.maxSpeed).toBe(82)
    expect(a.welcomeData.resident).toBeTruthy()

    const b = await join(url, '?as=bob&world=plaza')
    expect(b.welcomeData.peers.map(p => p.id)).toEqual([a.id])
    const joinMsg = await a.wait(m => m.type === 'join')
    expect(joinMsg.player.id).toBe(b.id)
    expect(joinMsg.player.name).toBe('bob')

    const x0 = a.welcomeData.x, z0 = a.welcomeData.z
    // Honest small move: dt=100ms allows 8.2 units; send 3.
    control.advance(100)
    a.move(1, 3, 0)
    await tick(net)
    const batch = await b.wait(m => m.type === 2 && m.entries.some(e => e.id === a.id))
    const me = batch.entries.find(e => e.id === a.id)
    expect(me.x).toBeCloseTo(x0 + 3, 3)
    expect(me.z).toBeCloseTo(z0, 3)
    expect(me.flags & 1).toBe(1)
    // No correction for an honest move.
    await sleep(30)
    expect(a.queue.filter(m => m.type === 4)).toHaveLength(0)

    // Teleport attempt: 500 units in 100ms is clipped to 82*0.1=8.2.
    control.advance(100)
    a.move(2, 500, 0)
    await tick(net)
    const corr = await a.wait(m => m.type === 4)
    expect(corr.seq).toBe(2)
    expect(corr.x - x0).toBeGreaterThan(3 + 8.2 - 0.01)
    expect(corr.x - x0).toBeLessThanOrEqual(3 + 8.2 + 0.01)
    const batch2 = await b.wait(m => m.type === 2 && m.entries.some(e => e.id === a.id))
    expect(batch2.entries.find(e => e.id === a.id).x).toBeCloseTo(corr.x, 3)

    // Stop announcement: zero delta publishes moving=0 once.
    control.advance(100)
    a.move(3, 0, 0)
    await tick(net)
    const batch3 = await b.wait(m => m.type === 2 && m.entries.some(e => e.id === a.id))
    expect(batch3.entries.find(e => e.id === a.id).flags & 1).toBe(0)
  })

  test('rate-independent delta cap: long pause cannot teleport', async () => {
    const {url, net, control} = await fixture()
    const a = await join(url, '?as=alice&world=plaza')
    const x0 = a.welcomeData.x
    control.advance(60_000) // a minute of silence still caps at maxFrameDt
    a.move(1, 400, 0)
    await tick(net)
    const corr = await a.wait(m => m.type === 4)
    expect(corr.x - x0).toBeCloseTo(82 * 0.25, 1)
  })

  test('bad frames, unknown actions and ignored join messages are safe', async () => {
    const {url, net, control} = await fixture()
    const a = await join(url, '?as=alice&world=plaza')
    const b = await join(url, '?as=bob&world=plaza')
    await a.wait(m => m.type === 'join')
    const x0 = a.welcomeData.x

    a.sendRaw('not json')
    a.sendRaw(JSON.stringify({type: 'join', world: 'home'}))
    a.sendRaw(JSON.stringify({type: 'action', kind: 'dance'}))
    a.sendRaw('x'.repeat(700)) // over maxJsonBytes, under socket payload cap -> ignored, socket stays open
    a.sendRaw(new Uint8Array(5))
    const bad = encodeMove(1, NaN, 0)
    a.sendRaw(bad)
    // NaN delta forces a correction; unknown action is rejected.
    const corr = await a.wait(m => m.type === 4)
    expect(corr.x).toBeCloseTo(x0, 5)
    const rej = await a.wait(m => m.type === 'reject')
    expect(rej).toEqual({type: 'reject', kind: 'dance', reason: 'invalid'})
    // The join message was ignored: still in the same room, no extra welcome.
    await sleep(30)
    expect(a.queue.filter(m => m.type === 'welcome')).toHaveLength(0)
    expect(net.players.get(a.id).room.players.size).toBe(2)
    expect(b.queue.filter(m => m.type === 'join')).toHaveLength(0)

    // Still functional afterwards.
    control.advance(100)
    a.move(2, 2, 0)
    await tick(net)
    const batch = await b.wait(m => m.type === 2 && m.entries.some(e => e.id === a.id))
    expect(batch.entries.find(e => e.id === a.id).x).toBeCloseTo(x0 + 2, 3)
  })

  test('64 cap auto split and join-friend room/world', async () => {
    const {url, net} = await fixture({maxPlayers: 2})
    const c1 = await join(url, '?as=p1&world=plaza')
    const c2 = await join(url, '?as=p2&world=plaza')
    const c3 = await join(url, '?as=p3&world=meadow')
    expect(c1.welcomeData.room).toBe('room-0')
    expect(c2.welcomeData.room).toBe('room-0')
    expect(c3.welcomeData.room).toBe('room-1')
    expect(c3.welcomeData.world).toBe('meadow')
    // Friend joins the friend's room (shared despite different spawn world).
    const c4 = await join(url, `?as=p4&friend=${c3.id}`)
    expect(c4.welcomeData.room).toBe('room-1')
    expect(c4.welcomeData.friendJoined).toBe(true)
    // Friend in meadow, no world given -> spawns in friend's world.
    expect(c4.welcomeData.world).toBe('meadow')
    expect(c4.welcomeData.peers.map(p => p.id)).toEqual([c3.id])
    expect(c3.queue.some(m => m.type === 'join' && m.player.id === c4.id)).toBe(true)
    // Friend's room is full -> next room opens instead.
    const c5 = await join(url, `?as=p5&friend=${c3.id}`)
    expect(c5.welcomeData.room).toBe('room-2')
    expect(c5.welcomeData.friendJoined).toBe(false)
    expect(net.rooms.get('room-0').players.size).toBe(2)
    expect(net.rooms.get('room-1').players.size).toBe(2)
    expect(net.rooms.get('room-2').players.size).toBe(1)
  })

  test('default 64 per room splits the 65th player', async () => {
    const {url, net} = await fixture()
    const clients = []
    for (let i = 0; i < 65; i++) clients.push(await rawClient(url, `?as=${'u' + i}`))
    for (const c of clients) await c.welcome()
    const rooms = net.roomList
    expect(rooms.length).toBe(2)
    expect(rooms[0].players.size).toBe(64)
    expect(rooms[1].players.size).toBe(1)
  })

  test('disconnect restores world and position, expires after TTL', async () => {
    const {url, net, control} = await fixture({restoreTtlMs: 1000})
    const a = await join(url, '?as=alice&world=home')
    expect(a.welcomeData.world).toBe('home')
    const x0 = a.welcomeData.x, z0 = a.welcomeData.z
    // Walk ten units over 250ms (cap 82*0.25=20.5).
    control.advance(250)
    a.move(1, 0, 10)
    await tick(net)
    await a.wait(m => m.type === 4 || m.type === 2).catch(() => {})
    await sleep(20)
    const savedX = net.players.get(a.id).x, savedZ = net.players.get(a.id).z
    expect(savedZ - z0).toBeCloseTo(10, 1)
    a.close()
    await a.closed()
    await waitFor(() => net.players.size === 0, 1000, 'player removed')

    control.advance(500)
    const back = await join(url, '?as=alice')
    expect(back.welcomeData.world).toBe('home')
    expect(back.welcomeData.x).toBeCloseTo(savedX, 1)
    expect(back.welcomeData.z).toBeCloseTo(savedZ, 1)

    // Explicit different spawn world discards the old position.
    back.close()
    await back.closed()
    await waitFor(() => net.players.size === 0, 1000, 'player removed again')
    const meadow = await join(url, '?as=alice&world=meadow')
    expect(meadow.welcomeData.world).toBe('meadow')
    expect(meadow.welcomeData.x).toBeCloseTo(0, 0)
    expect(meadow.welcomeData.z).toBeCloseTo(2640, 0)

    // Expired restore falls back to the default spawn.
    meadow.close()
    await meadow.closed()
    await waitFor(() => net.players.size === 0, 1000, 'player removed third time')
    control.advance(1500)
    const fresh = await join(url, '?as=alice')
    expect(fresh.welcomeData.world).toBe('plaza')
    expect(fresh.welcomeData.z).toBeCloseTo(-400, 0) // plaza spawn, not meadow
  })

  test('world-auth subprotocol is echoed only when requested; client protocols option', async () => {
    const {url} = await fixture()
    const plain = await rawClient(url, '?as=plain')
    await plain.wait(m => m.type === 'welcome')
    expect(plain.ws.protocol).toBe('')
    plain.close()

    const tagged = await rawClient(url, '?as=tagged', ['world-auth'])
    await tagged.wait(m => m.type === 'welcome')
    expect(tagged.ws.protocol).toBe('world-auth')
    tagged.close()

    const viaAdapter = createWorldClient({url, protocols: ['world-auth']})
    cleanups.push(() => viaAdapter.close())
    const snap = await viaAdapter.ready
    expect(snap.type).toBe('welcome')
    expect(viaAdapter.connected).toBe(true)
    viaAdapter.close()
  })

  test('spawns are safe fixed points in home, plaza and meadow', async () => {
    const {url} = await fixture()
    for (const [world, z] of [['home', -1335], ['plaza', -400], ['meadow', 2640]]) {
      const c = await join(url, `?as=spawn-${world}&world=${world}`)
      const {x: sx, z: sz} = c.welcomeData
      expect(c.welcomeData.world).toBe(world)
      expect(Number.isFinite(sx) && Number.isFinite(sz)).toBe(true)
      expect(sx).toBeCloseTo(0, 6)
      expect(sz).toBeCloseTo(z, 6)
      const safe = realFree(sx, sz)
      expect(safe.x).toBeCloseTo(sx, 6)
      expect(safe.z).toBeCloseTo(sz, 6)
      const bathing = realFree(sx, sz, {privateBath: true})
      expect(bathing.x).toBeCloseTo(sx, 6)
      expect(bathing.z).toBeCloseTo(sz, 6)
      c.close()
    }
  })

  test('cuddle lock is exclusive per room, not across rooms', async () => {
    const life = makeLife(makeResident({x: 5000, z: 5000}))
    const {url} = await fixture({life, maxPlayers: 1})
    const a = await join(url, '?as=a&world=plaza')
    const b = await join(url, '?as=b&world=plaza')
    expect(a.welcomeData.room).not.toBe(b.welcomeData.room)
    const {x, z} = a.welcomeData
    life.set(makeResident({x, z: z - 10, turn: 0, phase: 'free'}))
    a.send({type: 'action', kind: 'jump', power: 0})
    b.send({type: 'action', kind: 'jump', power: 0})
    const evA = await a.wait(m => m.type === 'action' && m.id === a.id)
    const evB = await b.wait(m => m.type === 'action' && m.id === b.id)
    expect(evA.kind).toBe('cuddle')
    expect(evB.kind).toBe('cuddle')
  })

  test('life.update failures surface instead of being hidden', async () => {
    let broken = false
    const life = makeLife()
    const inner = life.update
    life.update = (now, players) => {
      if (broken) throw new Error('life boom')
      return inner(now, players)
    }
    const {url, net} = await fixture({life})
    await join(url, '?as=a&world=plaza')
    broken = true
    expect(() => net.tick()).toThrow('life boom')
  })

  test('upgrade refuses bad identity and non-upgrade requests safely', async () => {
    const {net, server, url} = await fixture()
    expect(net.upgrade({url: '/ws'}, server, null)).toBe(false)
    expect(net.upgrade({url: '/ws'}, server, {id: ''})).toBe(false)
    const res = await fetch(`http://127.0.0.1:${server.port}/elsewhere`)
    expect(res.status).toBe(404)
    const ws = new WebSocket(url + '?as=alice')
    await new Promise(r => ws.addEventListener('open', r, {once: true}))
    ws.close()
  })
})

describe('world-net actions', () => {
  test('jump power duration, busy reject without queue, charge allows jump, cancel', async () => {
    const {url, net, control} = await fixture()
    const a = await join(url, '?as=alice&world=plaza')
    const b = await join(url, '?as=bob&world=plaza')
    await a.wait(m => m.type === 'join')

    // Plain jump (resident far away).
    a.send({type: 'action', kind: 'jump', power: 0.5})
    const ev = await a.wait(m => m.type === 'action')
    expect(ev.kind).toBe('jump')
    expect(ev.id).toBe(a.id)
    expect(ev.power).toBeCloseTo(0.5, 5)
    expect(ev.duration).toBe(jumpDurationMs(0.5))
    expect(ev.startAt).toBe(control.now + 40)
    const peerEv = await b.wait(m => m.type === 'action')
    expect(peerEv.kind).toBe('jump')

    // Second jump while airborne is rejected instantly (never queued).
    a.send({type: 'action', kind: 'jump', power: 1})
    const rej = await a.wait(m => m.type === 'reject')
    expect(rej).toEqual({type: 'reject', kind: 'jump', reason: 'busy'})
    control.advance(1000)
    await tick(net)
    await sleep(30)
    expect(a.queue.filter(m => m.type === 'action' && m.kind === 'jump')).toHaveLength(0)

    // Power is clamped both ways.
    a.send({type: 'action', kind: 'jump', power: 9})
    const ev2 = await a.wait(m => m.type === 'action' && m.kind === 'jump')
    expect(ev2.power).toBe(1)
    expect(ev2.duration).toBe(jumpDurationMs(1))
    a.send({type: 'action', kind: 'cancel'})
    await a.wait(m => m.type === 'action' && m.kind === 'cancel')
    await b.wait(m => m.type === 'action' && m.kind === 'cancel')

    // Charge is a self-only action, works with no one nearby, repeats rejected busy.
    const far = await fixture()
    const solo = await join(far.url, '?as=solo&world=home')
    solo.send({type: 'action', kind: 'charge'})
    const chargeEv = await solo.wait(m => m.type === 'action')
    expect(chargeEv.kind).toBe('charge')
    expect(chargeEv.id).toBe(solo.id)
    expect(chargeEv.duration).toBe(1000)
    expect(chargeEv.startAt).toBe(far.control.now + 40)
    solo.send({type: 'action', kind: 'charge'})
    expect(await solo.wait(m => m.type === 'reject')).toEqual({type: 'reject', kind: 'charge', reason: 'busy'})

    // Jump is allowed during charge, and movement continues while charging.
    far.control.advance(100)
    solo.send({type: 'action', kind: 'jump', power: 0})
    const duringCharge = await solo.wait(m => m.type === 'action' && m.kind === 'jump')
    expect(duringCharge.kind).toBe('jump')
    const sx = solo.welcomeData.x
    far.control.advance(100)
    solo.move(1, 5, 0)
    await tick(far.net)
    expect(far.net.players.get(solo.id).x).toBeCloseTo(sx + 5, 1)

    // Cancel clears jump/charge so a new jump works immediately.
    solo.send({type: 'action', kind: 'cancel'})
    await solo.wait(m => m.type === 'action' && m.kind === 'cancel')
    solo.send({type: 'action', kind: 'jump', power: 0})
    expect((await solo.wait(m => m.type === 'action' && m.kind === 'jump')).kind).toBe('jump')

    // Cancel with nothing active is a quiet no-op.
    const c = await join(far.url, '?as=idle&world=plaza')
    c.send({type: 'action', kind: 'cancel'})
    await sleep(30)
    expect(c.queue.filter(m => m.kind === 'cancel')).toHaveLength(0)
  })

  test('cuddle auto-granted in front, resident busy rejects double cuddle, movement locked', async () => {
    const life = makeLife()
    const {url, net, control} = await fixture({life})
    const a = await join(url, '?as=alice&world=plaza')
    const b = await join(url, '?as=bob&world=plaza')
    await a.wait(m => m.type === 'join')
    const ax = a.welcomeData.x, az = a.welcomeData.z

    // Resident 10 units behind the player (-z), facing +z: player is in front.
    life.set(makeResident({x: ax, z: az - 10, turn: 0}))
    a.send({type: 'action', kind: 'jump', power: 0.4})
    const ev = await a.wait(m => m.type === 'action')
    expect(ev.kind).toBe('cuddle')
    expect(ev.duration).toBe(3120)
    expect(ev.id).toBe(a.id)
    expect(ev.power).toBeCloseTo(0.4, 5)
    expect(ev.startAt).toBe(control.now + 40)
    expect((await b.wait(m => m.type === 'action')).kind).toBe('cuddle')

    // Second player (also within range) cannot double-cuddle: falls back to plain jump.
    b.send({type: 'action', kind: 'jump', power: 0})
    const evB = await b.wait(m => m.type === 'action' && m.id === b.id)
    expect(evB.kind).toBe('jump')
    expect(await a.wait(m => m.type === 'action' && m.id === b.id)).toMatchObject({kind: 'jump'})

    // Movement is locked in place during the cuddle.
    const lockedX = net.players.get(a.id).x, lockedZ = net.players.get(a.id).z
    control.advance(200)
    a.move(1, 20, 0)
    const corr = await a.wait(m => m.type === 4)
    expect(corr.x).toBeCloseTo(lockedX, 5)
    expect(corr.z).toBeCloseTo(lockedZ, 5)
    expect(net.players.get(a.id).x).toBeCloseTo(lockedX, 5)
    // A jump during the cuddle lock is rejected busy.
    a.send({type: 'action', kind: 'jump', power: 0})
    expect(await a.wait(m => m.type === 'reject')).toEqual({type: 'reject', kind: 'jump', reason: 'busy'})

    // After 3.12s + lead + resident cooldown, another cuddle is possible.
    control.advance(3120 + 40 + 600)
    b.queue.length = 0
    a.queue.length = 0
    a.send({type: 'action', kind: 'jump', power: 0})
    const again = await a.wait(m => m.type === 'action' && m.id === a.id)
    expect(again.kind).toBe('cuddle')
  })

  test('cuddle needs resident free and in front; otherwise plain jump', async () => {
    const life = makeLife()
    const {url, control, net} = await fixture({life})
    const a = await join(url, '?as=alice&world=plaza')
    const {x, z} = a.welcomeData

    // Behind the resident (resident facing +z, player at +z from resident): dot < 0.707*dist.
    life.set(makeResident({x, z: z + 10, turn: 0}))
    a.send({type: 'action', kind: 'jump', power: 0})
    expect((await a.wait(m => m.type === 'action')).kind).toBe('jump')
    a.send({type: 'action', kind: 'cancel'})
    await a.wait(m => m.kind === 'cancel')

    // Not free (busy phase) -> plain jump even when in front.
    life.set(makeResident({x, z: z - 10, turn: 0, phase: 'busy'}))
    a.send({type: 'action', kind: 'jump', power: 0})
    expect((await a.wait(m => m.type === 'action')).kind).toBe('jump')
    a.send({type: 'action', kind: 'cancel'})
    await a.wait(m => m.kind === 'cancel')

    // Too far (63 > 62) -> plain jump.
    life.set(makeResident({x, z: z - 63, turn: 0, phase: 'free'}))
    a.send({type: 'action', kind: 'jump', power: 0})
    expect((await a.wait(m => m.type === 'action')).kind).toBe('jump')
    a.send({type: 'action', kind: 'cancel'})
    await a.wait(m => m.kind === 'cancel')

    // Resident turned sideways (turn = PI/2 faces +x): player at -z is behind.
    life.set(makeResident({x, z: z - 10, turn: Math.PI / 2, phase: 'free'}))
    a.send({type: 'action', kind: 'jump', power: 0})
    expect((await a.wait(m => m.type === 'action')).kind).toBe('jump')
    a.send({type: 'action', kind: 'cancel'})
    await a.wait(m => m.kind === 'cancel')

    // In front, free, facing (-z direction): cuddle.
    life.set(makeResident({x, z: z + 10, turn: Math.PI, phase: 'free'}))
    a.send({type: 'action', kind: 'jump', power: 0})
    expect((await a.wait(m => m.type === 'action')).kind).toBe('cuddle')
    expect(net.players.get(a.id).engagedUntil).toBe(control.now + 40 + 3120)
  })

  test('no direct grab or queue, a late join replays only the active hug', async () => {
    const life=makeLife(),{url,control}=await fixture({life})
    const a=await join(url,'?as=alice'),b=await join(url,'?as=bob')
    const {x,z}=a.welcomeData
    life.set(makeResident({x,z:z-22,turn:0}))
    a.send({type:'action',kind:'catch'})
    expect((await a.wait(m=>m.type==='reject')).reason).toBe('invalid')
    a.send({type:'action',kind:'jump',power:1})
    const hug=await a.wait(m=>m.kind==='cuddle')
    b.send({type:'action',kind:'jump',power:1})
    expect((await b.wait(m=>m.type==='action'&&m.id===b.id)).kind).toBe('jump')
    const c=await join(url,'?as=carol')
    expect(await c.wait(m=>m.kind==='cuddle')).toEqual(hug)
    control.advance(4500)
    c.send({type:'action',kind:'pat'})
    expect((await c.wait(m=>m.kind==='pat')).type).toBe('action')
    expect(c.queue.some(m=>m.kind==='cuddle'&&m.id===b.id)).toBe(false)
  })
})

describe('world-net physics and shared clock', () => {
  test('movement continues during jump and passes lift to worldStep', async () => {
    const calls = []
    const space = {
      worldFree: (x, z, o) => realFree(x, z, o),
      worldStep: (x, z, dx, dz, step, obstacle, lift) => {
        calls.push({x, z, dx, dz, step, obstacle, lift})
        return {x: x + dx * step, z: z + dz * step}
      },
    }
    const {url, net, control} = await fixture({space})
    const a = await join(url, '?as=alice&world=plaza')
    const b = await join(url, '?as=bob&world=plaza')
    await a.wait(m => m.type === 'join')
    const {x, z} = a.welcomeData

    a.send({type: 'action', kind: 'jump', power: 0.5})
    const ev = await a.wait(m => m.type === 'action')
    const dur = ev.duration
    expect(dur).toBe(650)
    // Mid-air: elapsed = startAt + dur/2.
    control.advance(40 + dur / 2)
    await tick(net)
    const airborne = await b.wait(m => m.type === 2 && m.entries.some(e => e.id === a.id))
    expect(airborne.entries.find(e => e.id === a.id).flags & 2).toBe(2)

    control.advance(100)
    a.move(1, 4, 0)
    await tick(net)
    expect(calls.length).toBe(1)
    const f = (control.now - ev.startAt) / ev.duration
    expect(f).toBeGreaterThan(0.5)
    expect(f).toBeLessThan(0.8)
    expect(calls[0].lift).toBeCloseTo(jumpLift(0.5, f), 4)
    expect(net.players.get(a.id).x).toBeCloseTo(x + 4, 3)
    expect(net.players.get(a.id).z).toBeCloseTo(z, 3)
    // No correction for clean airborne movement.
    await sleep(30)
    expect(a.queue.filter(m => m.type === 4)).toHaveLength(0)
  })

  test('bath resident closes the bathroom with {privateBath:true} and ejects players inside', async () => {
    const life = makeLife(makeResident({x: 5000, z: 5000}))
    const seen = {step: [], free: []}
    const space = {
      worldFree: (x, z, o) => { seen.free.push(o); return realFree(x, z, o) },
      worldStep: (x, z, dx, dz, step, o, lift) => { seen.step.push(o); return realStep(x, z, dx, dz, step, o, lift) },
    }
    const {url, net, control} = await fixture({life, space, spawns: {home: {x: -200, z: -1500}}})
    // Spawn while bath is not active would clamp out; force an in-bath position instead.
    const a = await join(url, '?as=alice&world=home')
    const p = net.players.get(a.id)
    p.x = -220; p.z = -1500
    p.sentX = p.x; p.sentZ = p.z

    // Resident starts bathing: tick ejects the player and corrects the owner.
    life.set({kind: 'bath', phase: 'busy'})
    control.advance(50)
    await tick(net)
    const corr = await a.wait(m => m.type === 4)
    expect(corr.x).toBeCloseTo(-146, 3)
    expect(corr.z).toBeCloseTo(-1522, 3)
    expect(seen.free.at(-1)).toEqual({privateBath: true})

    // Movement during bath passes the obstacle to worldStep and cannot re-enter.
    control.advance(250)
    a.move(1, -50, 0)
    await tick(net)
    expect(seen.step.at(-1)).toEqual({privateBath: true})
    await settleCorrection(a)
    expect(net.players.get(a.id).x).toBeGreaterThanOrEqual(-147.001)
    expect(net.players.get(a.id).z).toBeGreaterThanOrEqual(-1620)
    expect(net.players.get(a.id).z).toBeLessThanOrEqual(-1428)

    // Once the bath ends, movement has no obstacle again.
    life.set({kind: 'walk', phase: 'free'})
    await tick(net)
    control.advance(250)
    a.move(2, 10, 0)
    await tick(net)
    expect(seen.step.at(-1)).toBe(null)
  })

  test('one shared life clock across rooms; resident broadcast reaches every room', async () => {
    const life = makeLife()
    const {url, net, control} = await fixture({life, maxPlayers: 2})
    const a = await join(url, '?as=p1&world=home')
    const b = await join(url, '?as=p2&world=plaza')
    const c = await join(url, '?as=p3&world=meadow')
    expect(net.roomList.length).toBe(2)
    // Drain welcome-time resident frames if any.
    await sleep(20)
    a.queue.length = 0; b.queue.length = 0; c.queue.length = 0

    const before = life.updates
    control.advance(300)
    await tick(net)
    expect(life.updates).toBe(before + 1)
    expect(life.lastNow).toBe(control.now)
    expect(life.lastPlayers).toHaveLength(3)
    expect(new Set(life.lastPlayers.map(p => p.id)).size).toBe(3)

    for (const client of [a, b, c]) {
      const res = await client.wait(m => m.type === 'resident')
      expect(res.clock).toBe(control.now)
      expect(res.resident).toEqual(life.snapshot())
    }

    // Next tick within residentMs only advances life, no extra resident spam.
    control.advance(50)
    await tick(net)
    expect(life.updates).toBe(before + 2)
    await sleep(30)
    expect(a.queue.filter(m => m.type === 'resident')).toHaveLength(0)
  })

  test('no periodic corrections when the player is idle or moving honestly', async () => {
    const {url, net, control} = await fixture()
    const a = await join(url, '?as=alice&world=plaza')
    await sleep(20)
    a.queue.length = 0
    for (let i = 0; i < 6; i++) {
      control.advance(50)
      a.move(i + 1, 2, 0)
      await tick(net)
      await sleep(10)
    }
    control.advance(5000)
    await tick(net)
    await sleep(30)
    expect(a.queue.filter(m => m.type === 4)).toHaveLength(0)
    // Wall collision pushes the player differently -> correction is sent.
    const p = net.players.get(a.id)
    p.x = worldWidth - .5; p.z = 0
    control.advance(200)
    a.move(99, 20, 0)
    await tick(net)
    const corr = await a.wait(m => m.type === 4)
    expect(corr.x).toBeLessThanOrEqual(worldWidth)
  })
})

async function settleCorrection(client) {
  await sleep(20)
  const i = client.queue.findIndex(m => m.type === 4)
  if (i >= 0) client.queue.splice(i, 1)
}

describe('world-client adapter', () => {
  test('ready, peers, predicted move, correction, events, serverNow', async () => {
    const {url, net, control, life} = await fixture()
    const snapshots = [], peersSeen = [], events = [], corrections = [], rejects = []
    const c1 = createWorldClient({
      url, world: 'meadow',
      onSnapshot: s => snapshots.push(s),
      onPeers: p => peersSeen.push(p),
      onEvent: e => events.push(e),
      onCorrection: o => corrections.push(o),
      onReject: r => rejects.push(r),
    })
    cleanups.push(() => c1.close())
    const snap = await c1.ready
    expect(snap.type).toBe('welcome')
    expect(snapshots.length).toBe(1)
    expect(c1.connected).toBe(true)
    expect(c1.world).toBe('meadow')
    expect(c1.x).toBeCloseTo(snap.x, 4)
    expect(c1.z).toBeCloseTo(snap.z, 4)
    expect(c1.clock).toBe(snap.clock)
    expect(c1.serverNow()).toBeCloseTo(snap.clock, 0)

    const events2 = []
    const c2 = createWorldClient({url, friend: c1.id, onEvent: e => events2.push(e)})
    cleanups.push(() => c2.close())
    const snap2 = await c2.ready
    expect(snap2.friendJoined).toBe(true)
    expect(c2.room).toBe(c1.room)
    expect(c2.world).toBe('meadow')
    await waitFor(() => c1.peers.length === 1, 1500, 'peer list')
    expect(c1.peers[0].id).toBe(c2.id)
    expect(c1.peers[0].name).toBe(c2.name)

    // Local prediction + server accept + peer update.
    control.advance(100)
    const predicted = c1.sendMove(4, 0)
    expect(predicted.x).toBeCloseTo(snap.x + 4, 3)
    expect(c1.x).toBeCloseTo(snap.x + 4, 3)
    await tick(net)
    await waitFor(() => Math.abs(c2.peers[0].x - (snap.x + 4)) < 0.01, 1500, 'peer binary delta')
    expect(c2.peers[0].flags & 1).toBe(1)
    await sleep(30)
    expect(corrections).toHaveLength(0)

    // Teleport attempt: server clips and adapter reconciles via onCorrection({x,z}).
    control.advance(100)
    c1.sendMove(400, 0)
    await tick(net)
    await waitFor(() => corrections.length === 1, 1500, 'correction')
    expect(Object.keys(corrections[0]).sort()).toEqual(['seq', 'x', 'z'])
    expect(c1.x).toBeCloseTo(corrections[0].x, 4)
    expect(c1.x - (snap.x + 4)).toBeLessThan(9)

    // Plain jump (resident far), then charge.
    events.length = 0; events2.length = 0
    c1.jump(0.3)
    await waitFor(() => events.length === 1 && events2.length === 1, 1500, 'jump event')
    expect(events[0].kind).toBe('jump')
    expect(events[0].power).toBeCloseTo(0.3, 5)
    expect(events[0].duration).toBe(jumpDurationMs(0.3))
    c1.charge()
    await waitFor(() => events.some(e => e.kind === 'charge') && events2.some(e => e.kind === 'charge'), 1500, 'charge event')
    // Reject surfaces through onReject.
    c1.charge()
    await waitFor(() => rejects.length === 1, 1500, 'reject')
    expect(rejects[0]).toEqual({type: 'reject', kind: 'charge', reason: 'busy'})
    c1.cancel()
    await waitFor(() => events.some(e => e.kind === 'cancel') && events2.some(e => e.kind === 'cancel'), 1500, 'cancel event')

    // Resident updates reach the adapter.
    const residentSeen = []
    const c3 = createWorldClient({url, onResident: (r, clk) => residentSeen.push({r, clk})})
    cleanups.push(() => c3.close())
    await c3.ready
    life.set(makeResident({x: 123, z: 456, kind: 'walk'}))
    control.advance(300)
    await tick(net)
    await waitFor(() => residentSeen.length >= 1, 1500, 'resident update')
    expect(c3.resident).toEqual(life.snapshot())
    expect(c3.clock).toBe(control.now)
    expect(c3.serverNow()).toBeGreaterThanOrEqual(control.now)
    expect(c3.serverNow()).toBeLessThan(control.now + 80)

    // Leave notification shrinks the peer list.
    c3.close()
    await waitFor(() => !c1.peers.some(p => p.id === c3.id), 1500, 'leave peer')
    c1.close(); c2.close()
    await waitFor(() => !c1.connected, 1500, 'closed')
  })

  test('custom predict hook and squeeze alias', async () => {
    const {url, net, control} = await fixture()
    const events = []
    const client = createWorldClient({
      url, world: 'plaza',
      predict: (x, z, dx, dz) => ({x: x + dx * 0.5, z: z + dz * 0.5}),
      onEvent: e => events.push(e),
    })
    cleanups.push(() => client.close())
    const snap = await client.ready
    control.advance(100)
    const out = client.sendMove(4, 2)
    expect(out.x).toBeCloseTo(snap.x + 2, 3)
    expect(out.z).toBeCloseTo(snap.z + 1, 3)
    await tick(net)
    await waitFor(() => Math.abs(net.players.get(client.id).x - (snap.x + 4)) < 0.01 || true, 300)
    await sleep(30)
    client.squeeze()
    await waitFor(() => events.some(e => e.kind === 'charge'), 1500, 'squeeze -> charge')
  })
})

test('default joins follow the resident, not the plaza anchor; keep space and restore on reconnect',async()=>{
 const life=makeLife(makeResident({x:66,z:62}))
 const {url,net}=await fixture({life,spread:true})
 const positions=[]
 for(let i=0;i<64;i++){
  const {welcomeData:p}=await join(url,'?as=near'+i)
  expect(p.world).toBe('plaza')
  const d=Math.hypot(p.x-66,p.z-62)
  expect(d).toBeGreaterThanOrEqual(28);expect(d).toBeLessThan(210)
  expect(realFree(p.x,p.z)).toEqual({x:p.x,z:p.z})
  expect(positions.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>21)).toBe(true)
  positions.push(p)
 }
 life.set({zone:'01',x:0,z:3118})
 const meadow=await join(url,'?as=visitor')
 const p=meadow.welcomeData
 expect(p.world).toBe('meadow');expect(Math.hypot(p.x,p.z-3118)).toBeLessThan(73)
 meadow.close();await meadow.closed();await waitFor(()=>!net.players.has(meadow.id),1000,'saved')
 life.set({zone:'home',home:true,x:-50,z:-1578,kind:'sleep'})
 const back=(await join(url,'?as=visitor')).welcomeData
 expect([back.world,back.x,back.z]).toEqual(['meadow',p.x,p.z])
 const room=(await join(url,'?as=bedside')).welcomeData
 expect(room.world).toBe('home');expect(Math.hypot(room.x+50,room.z+1578)).toBeLessThan(73)
 life.set({kind:'bath',x:-237,z:-1547})
 const bath=(await join(url,'?as=door')).welcomeData
 expect(bath.world).toBe('home');expect(bath.x).toBeGreaterThanOrEqual(-147)
 expect(Math.hypot(bath.x+146,bath.z+1522)).toBeLessThan(74)
})

test('server-verified guild names stay intact and update peers without rejoining',async()=>{
 const {url,net}=await fixture()
 const long='服务器里的昵称'.repeat(4)
 const a=createWorldClient({url:url+'?as=alice&name='+encodeURIComponent(long)})
 const b=createWorldClient({url:url+'?as=bob'})
 try{
  const [first]=await Promise.all([a.ready,b.ready]);expect(first.name).toBe(long)
  await waitFor(()=>b.peers[0]?.name===long,1000,'long nickname')
  const ws=net.players.get(first.id).ws
  expect(net.refreshIdentity(ws,{id:'mallory',name:'冒名'})).toBe(false)
  expect(net.refreshIdentity(ws,{id:'alice',name:'改名后'})).toBe(true)
  await waitFor(()=>a.name==='改名后'&&b.peers[0]?.name==='改名后',1000,'rename broadcast')
  const c=await join(url,'?as=carol');expect(c.welcomeData.peers.find(p=>p.id===first.id).name).toBe('改名后')
  c.close()
 }finally{a.close();b.close()}
})

test('72 units/s: jitter and three coalesced packets do not rewind a walking player',async()=>{
 const {url,net,control}=await fixture()
 const a=await join(url,'?as=walker&world=plaza')
 const x=a.welcomeData.x
 for(const [i,delay] of [80,20,150,0,0,55,45,92,8,50].entries()){
  control.advance(delay);a.move(i+1,3.6,0);await tick(net)
 }
 const corrections=a.queue.filter(m=>m.type===4)
 expect(corrections.length).toBe(0)
 expect(net.players.get(a.id).x-x).toBeCloseTo(36,3)
})

test('delayed correction keeps all newer moves including across sequence rollover',async()=>{
 let socket
 class Socket {readyState=1;constructor(){socket=this} send(){} }
 const c=createWorldClient({url:'ws://test/ws',WebSocket:Socket})
 socket.onmessage({data:JSON.stringify({type:'welcome',id:1,x:0,z:0})});await c.ready
 function correct(seq,x){const f=encodeMove(seq,x,0);f[0]=4;socket.onmessage({data:f.buffer})}
 for(let n=0;n<6;n++)c.sendMove(3,0)
 correct(2,5);expect(c.x).toBe(17)
 correct(4,10);expect(c.x).toBe(16)
 for(let n=6;n<65538;n++)c.sendMove(3,0)
 correct(65535,20);expect(c.x).toBe(29)
 correct(2,21);expect(c.x).toBe(21)
})

test('coalesced inputs cannot bank unlimited distance or sustain overspeed',async()=>{
 const {url,net,control}=await fixture();const a=await join(url,'?as=runner&world=plaza');const x=a.welcomeData.x
 control.advance(8000);for(let i=1;i<=15;i++)a.move(i,4,0)
 await tick(net);expect(net.players.get(a.id).x-x).toBeLessThanOrEqual(20.501)
 for(let i=1;i<=10;i++){control.advance(10);a.move(15+i,4,0);await tick(net)}
 expect(net.players.get(a.id).x-x).toBeLessThanOrEqual(28.701)
})

test('replay respects walls, keeps the turn and separates unsent movement',async()=>{
 let socket,previous
 class Socket {readyState=1;constructor(){socket=this} send(){} }
 const c=createWorldClient({url:'ws://test/ws',WebSocket:Socket,
  replay:(x,z,dx,dz)=>({x:Math.min(5,x+dx),z:z+dz}),onCorrection:(_,prev)=>previous=prev})
 socket.onmessage({data:JSON.stringify({type:'welcome',id:1,x:0,z:0})});await c.ready
 c.sendMove(5,0);c.sendMove(3,0);c.sendMove(0,3)
 const f=encodeMove(1,4,0);f[0]=4;socket.onmessage({data:f.buffer})
 expect(previous).toEqual({x:8,z:3});expect([c.x,c.z]).toEqual([5,3])
})
