// Painterly 16-bit JRPG winter night ground texture (1024x1024, packed 0xffBBGGRR)
// Coordinates: x = gx - 512, z = gz - 512, index = (z + 512) * 1024 + (x + 512)

const SIZE = 1024
const HALF = 512
const SEED = 0x51a7c0de

// Little-endian RGBA (0xffBBGGRR)
const pack = (r, g, b) =>
 (0xff000000 | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const smooth = t => t * t * (3 - 2 * t)

// 4x4 Bayer matrix normalized to [-0.5, 0.5) — used sparingly for soft painterly transitions
const BAYER4 = new Float32Array([
  0,  8,  2, 10,
 12,  4, 14,  6,
  3, 11,  1,  9,
 15,  7, 13,  5,
].map(v => v / 16 - 0.5))

// Hue-shifted 16-bit JRPG winter night snow ramp (midnight indigo -> periwinkle -> moonlit ice)
const SNOW_COOL = [
 [ 18,  24,  54], // 0 deepest canopy core / crevice
 [ 26,  35,  74], // 1 deep midnight indigo
 [ 36,  50,  98], // 2 rich cobalt shadow
 [ 50,  69, 128], // 3 twilight periwinkle shadow
 [ 66,  90, 156], // 4 soft periwinkle shadow
 [ 84, 113, 180], // 5 cool lavender-blue snow
 [105, 138, 202], // 6 shaded moonlit snow
 [128, 163, 220], // 7 base winter night snow
 [153, 187, 234], // 8 bright moonlit snow
 [180, 210, 245], // 9 lit snow drift slope
 [208, 230, 252], // 10 crisp moonlit crest
 [234, 246, 255], // 11 peak frost highlight
]

// Warm golden light ramp (velvety plum -> dusty peach -> honey gold -> glowing ivory)
const SNOW_WARM = [
 [ 42,  28,  58], // 0 warm plum shadow
 [ 64,  43,  72], // 1 twilight mauve
 [ 92,  60,  82], // 2 warm dusk rose
 [124,  82,  88], // 3 muted amber-rose
 [158, 108,  94], // 4 warm peach-ochre
 [190, 136, 102], // 5 warm apricot
 [218, 165, 110], // 6 golden honey
 [238, 192, 122], // 7 lantern gold snow
 [248, 215, 142], // 8 radiant warm gold
 [254, 232, 170], // 9 luminous butter-gold
 [255, 244, 204], // 10 warm cream glow
 [255, 251, 232], // 11 glowing ivory core
]

// Turquoise frozen stream ramp (deep midnight teal -> vivid winter turquoise -> frosted cyan)
const ICE_RAMP = [
 [ 11,  30,  54], // 0 deep dark channel
 [ 16,  47,  78], // 1 midnight teal
 [ 21,  68, 104], // 2 deep winter turquoise
 [ 27,  93, 129], // 3 rich cerulean-turquoise
 [ 37, 122, 154], // 4 vivid turquoise ice
 [ 53, 154, 180], // 5 bright turquoise
 [ 79, 187, 206], // 6 luminous shallow turquoise
 [122, 216, 228], // 7 translucent shallow cyan
 [176, 238, 245], // 8 frosted shelf ice / sheen
 [232, 253, 255], // 9 specular ice glint
]

// Exposed shoreline slate / frozen soil lip
const BANK_RAMP = [
 [ 20,  28,  48],
 [ 31,  43,  68],
 [ 46,  62,  90],
 [ 65,  84, 114],
]

// Deterministic Mulberry32 PRNG
function makeRng(seed) {
 let a = seed >>> 0
 return () => {
  a = (a + 0x6d2b79f5) >>> 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
 }
}

// Fast seeded 2D value noise
function makeNoise(seed) {
 const rng = makeRng(seed)
 const perm = new Uint8Array(512)
 const vals = new Float32Array(256)
 for (let i = 0; i < 256; i++) {
  perm[i] = i
  vals[i] = rng()
 }
 for (let i = 255; i > 0; i--) {
  const j = (rng() * (i + 1)) | 0
  const tmp = perm[i]
  perm[i] = perm[j]
  perm[j] = tmp
 }
 for (let i = 0; i < 256; i++) perm[i + 256] = perm[i]

 return (x, y) => {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const X = xi & 255
  const Y = yi & 255
  const pX = perm[X]
  const pX1 = perm[X + 1]
  const aa = vals[perm[pX + Y]]
  const ba = vals[perm[pX1 + Y]]
  const ab = vals[perm[pX + Y + 1]]
  const bb = vals[perm[pX1 + Y + 1]]
  const x1 = aa + (ba - aa) * u
  return x1 + (ab + (bb - ab) * u - x1) * v
 }
}

// Point-to-segment squared distance
function segDist2(px, pz, ax, az, bx, bz) {
 const abx = bx - ax
 const abz = bz - az
 const apx = px - ax
 const apz = pz - az
 const t = clamp((apx * abx + apz * abz) / (abx * abx + abz * abz), 0, 1)
 const dx = apx - abx * t
 const dz = apz - abz * t
 return dx * dx + dz * dz
}

// World landmarks (no trees/houses drawn — only their ground shadows & light pools)
const LANTERNS = [
 [-87,  30],
 [ 87,  30],
 [-87, -70],
 [ 87, -70],
]

const CABIN = { x: -138, z: -93 }

// Cohesive cabin hearth & window spill lobes (blended smoothly so they read as one warm yard pool)
const CABIN_SPILLS = [
 [-132, -80, 68, 0.78], // main south-east hearth glow
 [-116, -77, 46, 0.72], // east window spill toward path
 [-142, -68, 42, 0.74], // front porch / doorway glow
]

let cached = null

function generateGround() {
 const buf = new Uint32Array(SIZE * SIZE)
 const n1 = makeNoise(SEED)
 const n2 = makeNoise(SEED ^ 0x9e3779b9)
 const n3 = makeNoise(SEED ^ 0x243f6a88)

 // Prepack pure cool snow & ice palettes
 const COOL_PACKED = new Uint32Array(SNOW_COOL.length)
 for (let i = 0; i < SNOW_COOL.length; i++) {
  COOL_PACKED[i] = pack(SNOW_COOL[i][0], SNOW_COOL[i][1], SNOW_COOL[i][2])
 }
 const ICE_PACKED = new Uint32Array(ICE_RAMP.length)
 for (let i = 0; i < ICE_RAMP.length; i++) {
  ICE_PACKED[i] = pack(ICE_RAMP[i][0], ICE_RAMP[i][1], ICE_RAMP[i][2])
 }
 const BANK_PACKED = new Uint32Array(BANK_RAMP.length)
 for (let i = 0; i < BANK_RAMP.length; i++) {
  BANK_PACKED[i] = pack(BANK_RAMP[i][0], BANK_RAMP[i][1], BANK_RAMP[i][2])
 }

 // Precompute meandering ice stream centerline & half-width per z row.
 // Follows x ≈ 160 + 0.22*z through the scene while keeping the left shoreline outside x=115.
 const streamX = new Float32Array(SIZE)
 const streamW = new Float32Array(SIZE)
 for (let gz = 0; gz < SIZE; gz++) {
  const z = gz - HALF
  const raw = 160 + 0.22 * z
  const d = raw - 144
  const base = 144 + 0.5 * (d + Math.sqrt(d * d + 520))
  const meander =
   8.5 * Math.sin(z * 0.0155 + 0.35) +
   4.0 * Math.sin(z * 0.036 - 1.15) +
   1.7 * Math.sin(z * 0.078 + 2.1)
  const hw =
   20.0 +
   3.0 * Math.tanh(z / 195) +
   2.9 * Math.sin(z * 0.023 + 1.1) +
   1.4 * Math.sin(z * 0.059 - 0.7)
  let cx = base + meander
  const minCx = 120 + hw
  if (cx < minCx) cx = minCx + (cx - minCx) * 0.14
  streamX[gz] = cx
  streamW[gz] = hw
 }

 // Warm golden light intensity [0..1] from lanterns, cabin, and central fir base
 function sampleWarmth(x, z, edgeJitter) {
  let w = 0

  // 1. Four lanterns at (±87, 30), (±87, -70)
  for (let i = 0; i < 4; i++) {
   const dx = x - LANTERNS[i][0]
   const dz = z - LANTERNS[i][1]
   const d2 = dx * dx + dz * dz
   if (d2 < 3025) { // 55^2
    const d = Math.sqrt(d2) + edgeJitter * 2.0
    const t = clamp(1 - d / 52, 0, 1)
    const glow = t * t * (1.26 - 0.26 * t) * 0.96
    w = 1 - (1 - w) * (1 - glow)
   }
  }

  // 2. Cohesive warm golden yard pool around cabin (-138, -93)
  if (x > -225 && x < -45 && z > -175 && z < 0) {
   let cw = 0
   for (let i = 0; i < CABIN_SPILLS.length; i++) {
    const [cx, cz, rad, str] = CABIN_SPILLS[i]
    const dx = x - cx
    const dz = z - cz
    const d2 = dx * dx + dz * dz
    if (d2 < (rad + 4) * (rad + 4)) {
     const d = Math.sqrt(d2) + edgeJitter * 2.6
     const t = clamp(1 - d / rad, 0, 1)
     const g = t * t * (1.3 - 0.3 * t) * str
     cw = 1 - (1 - cw) * (1 - g)
    }
   }
   cw = Math.min(cw, 0.95)
   w = 1 - (1 - w) * (1 - cw)
  }

  // 3. Central fir base warm light pool (broad scalloped glow spilling from boughs around r=48..98)
  const r2 = x * x + z * z
  if (r2 < 10404) { // 102^2
   const r = Math.sqrt(r2)
   const ang = Math.atan2(z, x)
   // Organic evergreen bough-filtered light lobes
   const lobe =
    0.84 +
    0.11 * Math.sin(ang * 6 + 0.5) +
    0.07 * Math.cos(ang * 11 - 0.8) +
    0.04 * Math.sin(ang * 17 + 1.4)
   const outerR = 96 * lobe
   let tw = 0
   if (r < outerR) {
    // Broad soft falloff from tree skirt (r~50) outward to ~96; gentle taper under inner core
    const outerFade = clamp(1 - Math.max(0, r - 44) / Math.max(18, outerR - 44), 0, 1)
    const innerFade = r < 48 ? clamp((r - 16) / 32, 0.16, 1) : 1
    tw = outerFade * outerFade * (1.35 - 0.35 * outerFade) * innerFade * 0.78
   }
   w = 1 - (1 - w) * (1 - tw)
  }

  return clamp(w, 0, 1)
 }

 // Blend cool snow shade with warm golden pool using crisp painterly quantization
 function shadeSnow(shadeVal, warmth, bayer) {
  // Subtle Bayer only near band boundaries (0.42 keeps painterly clustered masses clean)
  const s = clamp(Math.floor(shadeVal + bayer * 0.44), 0, 11)
  if (warmth <= 0.025) return COOL_PACKED[s]

  // Softly stepped warm light rings (8 rich steps) for authentic 16-bit golden falloff
  const wq = clamp(Math.floor(warmth * 8 + 0.5 + bayer * 0.62) / 8, 0, 1)
  if (wq <= 0) return COOL_PACKED[s]

  // Warm light lifts shadowed snow gracefully while keeping drift shapes readable
  const sWarm = clamp(Math.floor(shadeVal + wq * 3.2 + bayer * 0.42), 0, 11)
  const c0 = SNOW_COOL[s]
  const c1 = SNOW_WARM[sWarm]
  const mix = wq * wq * (3 - 2 * wq)
  return pack(
   (c0[0] + (c1[0] - c0[0]) * mix) | 0,
   (c0[1] + (c1[1] - c0[1]) * mix) | 0,
   (c0[2] + (c1[2] - c0[2]) * mix) | 0,
  )
 }

 // Subtle trodden snow clearing loop & branch to cabin
 function pathWeight(x, z, nVal) {
  const jitter = (nVal - 0.5) * 8.5
  const r = Math.hypot(x, z) + jitter
  let p = 0
  const ringDist = Math.abs(r - 84)
  if (ringDist < 11.5) p = Math.max(p, 1 - smooth(ringDist / 11.5))
  if (x < -42 && x > -150 && z < -20 && z > -104) {
   const d = Math.sqrt(segDist2(x, z, -76, -54, -126, -74)) + jitter * 0.42
   if (d < 10.5) p = Math.max(p, 1 - smooth(d / 10.5))
  }
  if (x > 66 && x < 126 && z > -14 && z < 40) {
   const d = Math.sqrt(segDist2(x, z, 83, 18, 114, 12)) + jitter * 0.35
   if (d < 9.0) p = Math.max(p, (1 - smooth(d / 9.0)) * 0.8)
  }
  return p
 }

 // Precompute row-by-row organic snow heightfield into a small rolling buffer
 // (3x faster than re-evaluating 3x per pixel, and allows organic domain-warped drifts!)
 function evalHeightRow(gz, out) {
  const z = gz - HALF
  for (let gx = 0; gx < SIZE; gx++) {
   const x = gx - HALF
   // Gentle domain warp breaks up straight stripes into painterly organic snow banks
   const wx = (n1(x * 0.011 + 19.3, z * 0.011 - 11.7) - 0.5) * 26
   const wz = (n2(x * 0.011 - 8.4, z * 0.011 + 15.2) - 0.5) * 26
   const ux = x + wx
   const uz = z + wz

   // Broad rolling winter hills + soft pillowy snow drifts (no repetitive parallel bands)
   const macro = n1(ux * 0.0082 + 4.1, uz * 0.0082 - 6.3)
   const drift = n2(ux * 0.019 + uz * 0.007 + 11.2, uz * 0.025 - ux * 0.006 + 3.4)
   const pillow = n3(x * 0.044 - 7.1, z * 0.044 + 9.8)
   out[gx] = macro * 0.48 + drift * 0.36 + pillow * 0.16
  }
 }

 let rowCur = new Float32Array(SIZE)
 let rowNext = new Float32Array(SIZE)
 evalHeightRow(0, rowCur)

 // ============================================================================
 // PASS 1: Painterly Snow Terrain, Shadows, Golden Light Pools & Turquoise Stream
 // ============================================================================
 for (let gz = 0; gz < SIZE; gz++) {
  const z = gz - HALF
  const rowOff = gz * SIZE
  const bRow = (gz & 3) << 2
  const cx = streamX[gz]
  const hw = streamW[gz]
  const slopeX = (streamX[gz < SIZE - 1 ? gz + 1 : gz] - streamX[gz > 0 ? gz - 1 : gz]) * 0.5

  if (gz + 1 < SIZE) evalHeightRow(gz + 1, rowNext)
  else rowNext.set(rowCur)

  for (let gx = 0; gx < SIZE; gx++) {
   const x = gx - HALF
   const bayer = BAYER4[bRow + (gx & 3)]

   const dxStream = x - cx
   const nearStream = Math.abs(dxStream) < hw + 28
   let sd = 999
   if (nearStream) {
    const edgeN =
     (n2(x * 0.062 + 1.7, z * 0.062 - 3.1) - 0.5) * 6.2 +
     (n3(x * 0.18 - 4.2, z * 0.18 + 2.8) - 0.5) * 2.1
    sd = Math.abs(dxStream) - hw + edgeN
   }

   // === FROZEN TURQUOISE STREAM ===
   if (sd < 0) {
    const depth = -sd
    const u = dxStream / hw
    const flowAlong = z * 0.03
    const flowAcross = u * 3.6 + n1(x * 0.034, z * 0.034) * 1.45
    const flowBand = n2(flowAcross + 2.1, flowAlong + 7.4)
    const iceFine = n3(x * 0.14 + 3.1, z * 0.14 - 5.2)

    // Translucent turquoise shallow edge -> deep midnight teal center
    const depthNorm = clamp(depth / (hw * 0.88), 0, 1)
    let iceVal = 7.4 - smooth(depthNorm) * 5.2 + (flowBand - 0.5) * 1.7 + (iceFine - 0.5) * 0.55

    // Scalloped frosted shelf ice hugging the shoreline
    const shelfNoise = n3(x * 0.21 + 9.4, z * 0.21 - 1.3)
    const isShelf = depth < 2.2 + shelfNoise * 2.4
    if (isShelf) {
     iceVal = Math.max(iceVal, 7.7 + (1 - depth / 4.6) * 1.4 + (shelfNoise - 0.5) * 0.85)
    }

    // Submerged river pebbles faintly visible through shallow aqua ice
    if (!isShelf && depth < 8.5) {
     const peb = n2(x * 0.33 + 6.2, z * 0.33 - 4.8)
     if (peb > 0.77) iceVal -= (peb - 0.77) * 8.2 * (1 - depth / 9)
    }

    // Overhanging left snowbank shadow cast onto the water/ice (moon from upper-left)
    if (dxStream < 0 && depth < 6.5) {
     iceVal -= (1 - depth / 6.5) * 2.2
    }

    // Painterly diagonal moonlight sheen ribbons across frozen ice
    const diag = (x * 0.72 + z * 0.50) * 0.064 + (flowBand - 0.5) * 1.25
    const sheenWave = Math.sin(diag * 3.14159)
    const sheenMask = n1(x * 0.024 - 6.3, z * 0.024 + 4.1)
    if (sheenWave > 0.76 && sheenMask > 0.4 && depth > 2.0) {
     const sheenStr = clamp((sheenWave - 0.76) / 0.24, 0, 1) * clamp((sheenMask - 0.4) / 0.45, 0, 1)
     iceVal += sheenStr * 3.1
    }

    // Subtle trapped frost bubbles
    if (iceFine > 0.92 && depth > 3 && depth < 14) iceVal += 1.4

    const idx = clamp(Math.floor(iceVal + bayer * 0.48), 0, 9)
    buf[rowOff + gx] = ICE_PACKED[idx]
    continue
   }

   // === EXPOSED SHORELINE BANK LEDGE ===
   const bankLip = 1.6 + n3(x * 0.27 + 1.2, z * 0.27 + 5.7) * 1.8
   if (sd < bankLip) {
    const snowOver = n2(x * 0.16 - 2.4, z * 0.16 + 8.3)
    if (snowOver < 0.64) {
     const litBank = dxStream > 0 ? 1.8 : 0.2
     const bIdx = clamp(Math.floor(litBank + snowOver * 2.1 + bayer * 0.45), 0, 3)
     buf[rowOff + gx] = BANK_PACKED[bIdx]
     continue
    }
   }

   // === PAINTERLY SNOW TERRAIN ===
   const h = rowCur[gx]
   const hx = rowCur[gx + 2 < SIZE ? gx + 2 : SIZE - 1] - h
   const hz = rowNext[gx] - h
   // Directional moonlight shading (moon from upper-left: -x, -z)
   const slopeLight = (-hx * 0.62 - hz * 1.55) * 20.0

   // Clustered painterly snow pillows & crisp pixel-art shade pockets
   const tuft = n2(x * 0.072 - 12.4, z * 0.072 + 6.7)
   const micro = n3(x * 0.16 + 4.1, z * 0.16 - 9.2)
   // Quantize tuft slightly so neighboring pixels form painterly color clusters instead of noise
   const tuftCluster = Math.floor(tuft * 5) / 5 - 0.4

   let shade = 7.1 + (h - 0.5) * 4.2 + slopeLight + tuftCluster * 1.65 + (micro - 0.5) * 0.42

   // Cozy clearing framing: subtle dusk vignette outside playable clearing
   const distOrigin = Math.hypot(x, z)
   if (distOrigin > 132) {
    const outer = clamp((distOrigin - 132) / 360, 0, 1)
    shade -= outer * 1.25
   }

   // Sculpted snowy riverbanks along the stream
   if (nearStream && sd < 23) {
    const bankT = 1 - sd / 23
    const rim = Math.exp(-((sd - 5.8) * (sd - 5.8)) / 20)
    if (dxStream < 0) {
     if (sd < 5.5) shade -= (1 - sd / 5.5) * 2.8
     else shade += rim * 1.65
    } else {
     if (sd < 7.2) shade += (1 - sd / 7.2) * 2.3
     else shade -= bankT * 0.6
    }
    shade += (dxStream > 0 ? -slopeX : slopeX) * bankT * 0.75
   }

   // Subtle compacted snow path (softly recessed cool track + faint bright snow rim)
   const pw = pathWeight(x, z, tuft)
   if (pw > 0.02) {
    const edgeRim = pw * (1 - pw) * 4.0
    shade -= pw * 0.95
    shade += edgeRim * 0.62
   }

   // Central fir canopy shadow around (0, 0), radius ~57 (scalloped evergreen bough silhouette)
   if (distOrigin < 72) {
    const sx = x - 4
    const sz = z - 3
    const sr = Math.hypot(sx, sz)
    const ang = Math.atan2(sz, sx)
    const bough =
     53.0 +
     4.4 * Math.sin(ang * 9 + 0.3) +
     2.5 * Math.cos(ang * 15 - 1.1) +
     (tuft - 0.5) * 3.8
    if (sr < bough) {
     const t = clamp((bough - sr) / 15, 0, 1)
     shade -= smooth(t) * 3.3
     if (sr < 26) shade -= (1 - sr / 26) * 1.2
    }
   }

   // Grounded contact shadow beneath the cabin footprint at (-138, -93)
   if (x > -174 && x < -102 && z > -124 && z < -66) {
    const cdx = (x - (CABIN.x + 2)) / 24
    const cdz = (z - (CABIN.z + 2)) / 16
    const qx = Math.max(Math.abs(cdx) - 0.55, 0)
    const qz = Math.max(Math.abs(cdz) - 0.45, 0)
    const boxD = Math.hypot(qx, qz)
    if (boxD < 0.75) shade -= (1 - smooth(boxD / 0.75)) * 2.4
   }

   // Grounded post contact shadow right beneath each lantern
   for (let i = 0; i < 4; i++) {
    const ldx = x - (LANTERNS[i][0] + 1.5)
    const ldz = z - (LANTERNS[i][1] + 1.0)
    const ld2 = ldx * ldx + ldz * ldz
    if (ld2 < 20) shade -= (1 - ld2 / 20) * 1.9
   }

   const warmth = sampleWarmth(x, z, tuft - 0.5)

   // Rare crisp 1px moonlit snow-crystal sparkle on exposed bright crests
   if (
    shade > 9.4 &&
    warmth < 0.25 &&
    micro > 0.88 &&
    (((gx * 73856093) ^ (gz * 19349663)) & 63) === 0
   ) {
    buf[rowOff + gx] = COOL_PACKED[11]
    continue
   }

   buf[rowOff + gx] = shadeSnow(shade, warmth, bayer)
  }

  // Swap rolling height rows
  const tmp = rowCur
  rowCur = rowNext
  rowNext = tmp
 }

 // ============================================================================
 // PASS 2: Crisp 16-bit Pixel-Art Ice Cracks & Micro-Details
 // ============================================================================
 const rng = makeRng(SEED ^ 0x7f4a7c15)

 function isDryLand(x, z, margin = 4) {
  const gz = clamp((z + HALF) | 0, 0, SIZE - 1)
  return Math.abs(x - streamX[gz]) > streamW[gz] + margin
 }

 function isInsideIce(x, z, margin = 2.5) {
  const gz = clamp((z + HALF) | 0, 0, SIZE - 1)
  return Math.abs(x - streamX[gz]) < streamW[gz] - margin
 }

 function plot(x, z, r, g, b, warmth, alpha = 1) {
  const gx = Math.round(x) + HALF
  const gz = Math.round(z) + HALF
  if (gx < 0 || gx >= SIZE || gz < 0 || gz >= SIZE) return
  if (warmth > 0.02) {
   const w = warmth * 0.62
   r = clamp(r + (248 - r) * w * 0.5 + 22 * w, 0, 255)
   g = clamp(g + (206 - g) * w * 0.4 + 10 * w, 0, 255)
   b = clamp(b * (1 - w * 0.36) + 96 * w * 0.22, 0, 255)
  }
  const idx = gz * SIZE + gx
  if (alpha >= 0.99) {
   buf[idx] = pack(r | 0, g | 0, b | 0)
  } else {
   const dst = buf[idx]
   const dr = dst & 255
   const dg = (dst >>> 8) & 255
   const db = (dst >>> 16) & 255
   buf[idx] = pack(
    (dr + (r - dr) * alpha) | 0,
    (dg + (g - dg) * alpha) | 0,
    (db + (b - db) * alpha) | 0,
   )
  }
 }

 function stampSprite(cx, cz, rows, pal, flipX = false) {
  const w = sampleWarmth(cx, cz, 0)
  const h = rows.length
  const rw = rows[0].length
  const ox = Math.floor(cx - rw / 2)
  const oz = Math.floor(cz - h / 2)
  for (let py = 0; py < h; py++) {
   const row = rows[py]
   for (let px = 0; px < rw; px++) {
    const ch = row[flipX ? rw - 1 - px : px]
    if (ch === '.') continue
    const col = pal[ch]
    if (!col) continue
    plot(ox + px, oz + py, col[0], col[1], col[2], w, col[3] ?? 1)
   }
  }
 }

 // 2A. Organic jagged pixel-art ice fractures & specular highlights on the frozen stream
 function drawCrack(x0, z0, ang, len, depth) {
  let x = x0
  let z = z0
  let a = ang
  for (let s = 0; s < len; s++) {
   if (!isInsideIce(x, z, 2.2)) break
   const bright = s < len * 0.7 ? 0.78 : 0.48
   // Crisp pale-cyan frost fracture + 1px dark teal underside for 3D depth
   plot(x, z + 1, 14, 46, 76, 0, 0.45 * bright)
   plot(x, z, 196, 244, 250, 0, bright)
   if (s === 0 && depth === 0) plot(x, z, 236, 253, 255, 0, 0.95)
   // Occasional sharp fork
   if (depth === 0 && s > 4 && s < len - 4 && rng() < 0.14) {
    drawCrack(x, z, a + (rng() < 0.5 ? 0.65 : -0.65) + (rng() - 0.5) * 0.25, (len * 0.45) | 0, 1)
   }
   a += (rng() - 0.5) * 0.34
   x += Math.cos(a)
   z += Math.sin(a)
  }
 }

 for (let gz = 16; gz < SIZE - 16; gz += 18) {
  const z = gz - HALF + (rng() - 0.5) * 12
  const iz = clamp(Math.round(z) + HALF, 0, SIZE - 1)
  const cx = streamX[iz]
  const hw = streamW[iz]

  // Branching frost fracture
  if (rng() < 0.68) {
   const startX = cx + (rng() - 0.5) * hw * 1.1
   const baseAng = (rng() < 0.5 ? 0.35 : 2.75) + (rng() - 0.5) * 0.9
   drawCrack(startX, z, baseAng, 9 + ((rng() * 14) | 0), 0)
  }

  // Crisp diagonal moonlit ice glint streak (classic 16-bit JRPG water/ice sparkle)
  if (rng() < 0.55) {
   const gx0 = cx + (rng() - 0.5) * hw * 1.05
   const glen = 4 + ((rng() * 7) | 0)
   for (let k = 0; k < glen; k++) {
    const px = gx0 + k
    const pz = z - k * 0.5
    if (!isInsideIce(px, pz, 3.0)) break
    const t = 1 - Math.abs(k / (glen - 1) - 0.5) * 2
    plot(px, pz, 224, 250, 255, 0, 0.35 + t * 0.55)
   }
  }

  // Star-shaped ice sparkle
  if (rng() < 0.32) {
   const ix = cx + (rng() - 0.5) * hw * 1.05
   const izW = z + (rng() - 0.5) * 8
   if (isInsideIce(ix, izW, 3.5)) {
    plot(ix, izW, 244, 254, 255, 0, 1)
    plot(ix - 1, izW, 174, 238, 246, 0, 0.78)
    plot(ix + 1, izW, 174, 238, 246, 0, 0.78)
    plot(ix, izW - 1, 174, 238, 246, 0, 0.68)
    plot(ix, izW + 1, 174, 238, 246, 0, 0.68)
   }
  }
 }

 // --- Pixel-art micro-sprite library ---
 const STONE_PAL = {
  s: [ 36,  48,  82, 0.52],
  d: [ 44,  56,  84, 1.00],
  m: [ 72,  88, 120, 1.00],
  l: [110, 128, 162, 1.00],
  n: [204, 224, 248, 0.95],
 }
 const STONE_SPRITES = [
  ['.nl.', 'lmd.', '.dds', '..s.'],
  ['.nll..', 'lmmd..', '.ddds.'],
  ['.l.', 'mds'],
  ['..nnl..', '.llmmd.', 'dmmddds', '.sddss.'],
 ]

 const STEP_STONE_PAL = {
  s: [ 42,  58,  96, 0.44],
  d: [ 58,  74, 108, 0.88],
  m: [ 86, 105, 140, 0.88],
  l: [122, 144, 178, 0.88],
  n: [194, 216, 244, 0.84],
 }
 const STEP_SPRITES = [
  ['..nlln..', '.llmmmd.', 'lmmmddds', '.sdddds.'],
  ['.nlln.', 'lmmmds', '.sdds.'],
 ]

 const HERB_PAL = {
  s: [ 34,  48,  82, 0.45],
  d: [ 24,  54,  62, 1.00],
  m: [ 38,  84,  84, 1.00],
  l: [ 68, 122, 114, 1.00],
  f: [188, 220, 244, 0.95],
 }
 const HERB_SPRITES = [
  ['f...f.', '.l.l.f', '.mmdm.', '..dds.'],
  ['.f..f', 'l.ml.', '.dmd.', '.sds.'],
  ['..f..', 'f.l.f', '.dmd.', '..ds.'],
  ['f..f..f', '.l.m.l.', '..dmd..', '..sds..'],
 ]

 const BERRY_RED_PAL = {
  s: [ 34,  46,  80, 0.48],
  d: [ 22,  50,  56, 1.00],
  m: [ 36,  78,  76, 1.00],
  l: [ 62, 112, 104, 1.00],
  r: [176,  44,  64, 1.00],
  b: [228,  74,  86, 1.00],
  h: [255, 168, 156, 1.00],
 }
 const BERRY_BLUE_PAL = {
  s: [ 34,  46,  80, 0.48],
  d: [ 24,  52,  64, 1.00],
  m: [ 42,  82,  92, 1.00],
  l: [ 72, 118, 126, 1.00],
  r: [ 58, 102, 178, 1.00],
  b: [108, 162, 232, 1.00],
  h: [204, 236, 255, 1.00],
 }
 const BERRY_SPRITES = [
  ['.l.h..', 'dmbm.l', '.drbd.', '..sds.'],
  ['..hl..', 'l.bm.d', '.drd..', '..ss..'],
  ['.hl.h.', 'dmbmb.', '.drdd.', '..sss.'],
 ]

 const REED_PAL = {
  s: [ 28,  42,  74, 0.48],
  d: [ 34,  58,  74, 1.00],
  m: [ 58,  92, 104, 1.00],
  l: [ 96, 134, 146, 1.00],
  f: [198, 228, 246, 0.95],
 }
 const REED_SPRITES = [
  ['f...f', 'l..l.', '.m.m.', '.dmd.', '..ss.'],
  ['.f..f.', '.l..l.', 'f.m.m.', '.ddmd.', '..sss.'],
 ]

 // 2B. Subtle snow-dusted stepping stones along clearing loop & cabin branch
 const ringSteps = 20
 for (let i = 0; i < ringSteps; i++) {
  const ang = (i / ringSteps) * Math.PI * 2 + (rng() - 0.5) * 0.16
  const rad = 83 + (rng() - 0.5) * 7
  const sx = Math.cos(ang) * rad
  const sz = Math.sin(ang) * rad
  if (!isDryLand(sx, sz, 11)) continue
  let nearLantern = false
  for (let k = 0; k < 4; k++) {
   if (Math.hypot(sx - LANTERNS[k][0], sz - LANTERNS[k][1]) < 10) nearLantern = true
  }
  if (nearLantern || rng() < 0.28) continue
  stampSprite(sx, sz, STEP_SPRITES[(rng() * STEP_SPRITES.length) | 0], STEP_STONE_PAL, rng() < 0.5)
 }
 for (let i = 1; i <= 5; i++) {
  const t = i / 6
  const sx = -76 + (-124 + 76) * t + (rng() - 0.5) * 4.5
  const sz = -54 + (-73 + 54) * t + (rng() - 0.5) * 3.5
  stampSprite(sx, sz, STEP_SPRITES[(rng() * STEP_SPRITES.length) | 0], STEP_STONE_PAL, rng() < 0.5)
 }

 // 2C. Soft clustered fallen pine needles hugging the fir canopy drip-line (r = 46..63)
 for (let i = 0; i < 85; i++) {
  const ang = rng() * Math.PI * 2
  const rad = 46 + rng() * 17
  const px = Math.cos(ang) * rad
  const pz = Math.sin(ang) * rad
  const w = sampleWarmth(px, pz, 0)
  const dir = rng() < 0.5 ? 1 : -1
  plot(px, pz, 30, 52, 68, w, 0.58)
  plot(px + dir, pz + (rng() < 0.5 ? 0 : 1), 42, 68, 82, w, 0.48)
 }

 // 2D. Clustered ground herbs, winter berries, and tiny stones across the snow
 const cell = 24
 for (let gz = 12; gz < SIZE - 12; gz += cell) {
  const baseZ = gz - HALF
  for (let gx = 12; gx < SIZE - 12; gx += cell) {
   const baseX = gx - HALF
   const cx = baseX + (rng() - 0.5) * cell * 0.84
   const cz = baseZ + (rng() - 0.5) * cell * 0.84

   if (!isDryLand(cx, cz, 7)) continue
   const r = Math.hypot(cx, cz)
   if (r < 50) continue
   if (Math.abs(cx - CABIN.x) < 23 && Math.abs(cz - CABIN.z) < 17) continue

   // Keep lanterns clear right under their posts
   let onLantern = false
   for (let k = 0; k < 4; k++) {
    if (Math.hypot(cx - LANTERNS[k][0], cz - LANTERNS[k][1]) < 8) onLantern = true
   }
   if (onLantern) continue

   const pw = pathWeight(cx, cz, 0.5)
   const nearTreeRim = r >= 54 && r <= 76
   const nearCabin = Math.hypot(cx - CABIN.x, cz - CABIN.z) < 76
   const gzIdx = clamp((cz + HALF) | 0, 0, SIZE - 1)
   const nearBank = Math.abs(cx - streamX[gzIdx]) < streamW[gzIdx] + 24

   let chance = 0.25
   if (nearTreeRim || nearCabin || nearBank) chance = 0.58
   else if (r < 115) chance = 0.34
   if (pw > 0.42) chance *= 0.22

   if (rng() > chance) continue

   const kind = rng()
   if (kind < 0.44) {
    const count = rng() < 0.45 ? 2 : 1
    for (let k = 0; k < count; k++) {
     const ox = cx + (k ? (rng() - 0.5) * 9 : 0)
     const oz = cz + (k ? (rng() - 0.5) * 7 : 0)
     if (!isDryLand(ox, oz, 5.5)) continue
     stampSprite(ox, oz, HERB_SPRITES[(rng() * HERB_SPRITES.length) | 0], HERB_PAL, rng() < 0.5)
    }
   } else if (kind < 0.70) {
    const pal = rng() < 0.64 ? BERRY_RED_PAL : BERRY_BLUE_PAL
    stampSprite(cx, cz, BERRY_SPRITES[(rng() * BERRY_SPRITES.length) | 0], pal, rng() < 0.5)
    if (rng() < 0.35) {
     const ox = cx + (rng() < 0.5 ? -5 : 5)
     const oz = cz + (rng() - 0.5) * 4
     if (isDryLand(ox, oz, 5.5)) {
      stampSprite(ox, oz, STONE_SPRITES[2], STONE_PAL, rng() < 0.5)
     }
    }
   } else {
    const count = rng() < 0.45 ? 2 : 1
    for (let k = 0; k < count; k++) {
     const ox = cx + (k ? (rng() - 0.5) * 8 : 0)
     const oz = cz + (k ? (rng() - 0.5) * 6 : 0)
     if (!isDryLand(ox, oz, 5.5)) continue
     const si = k === 0 ? (rng() * STONE_SPRITES.length) | 0 : 2
     stampSprite(ox, oz, STONE_SPRITES[si], STONE_PAL, rng() < 0.5)
    }
   }
  }
 }

 // 2E. Organic clustered shoreline reeds & frost-dusted creek stones
 for (let gz = 14; gz < SIZE - 14; gz += 15) {
  for (let side = -1; side <= 1; side += 2) {
   if (rng() > 0.56) continue
   const clusterN = rng() < 0.35 ? 2 : 1
   for (let k = 0; k < clusterN; k++) {
    const bz = gz - HALF + (rng() - 0.5) * 13
    const iz = clamp(Math.round(bz) + HALF, 0, SIZE - 1)
    const bx = streamX[iz] + side * (streamW[iz] + 2.5 + rng() * 6.5)
    if (rng() < 0.58) {
     stampSprite(bx, bz, REED_SPRITES[(rng() * REED_SPRITES.length) | 0], REED_PAL, side > 0)
    } else {
     stampSprite(bx, bz, STONE_SPRITES[(rng() * 3) | 0], STONE_PAL, rng() < 0.5)
    }
   }
  }
 }

 return buf
}

export function ground() {
 if (!cached) cached = generateGround()
 return cached
}
