// Outer-ring Christmas world expansion for Echonion Grove.
// Expands playable area to x ∈ [-440, 440], z ∈ [-420, 420] on the 1024x1024 terrain
// (little-endian 0xffBBGGRR, centered at 512) without disturbing the existing forest.

const { sin, cos, round, floor, min, max, abs, hypot, PI } = Math

const SIZE = 1024
const HALF = 512

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const smooth = t => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}

// Little-endian RGBA (0xffBBGGRR) matching ground.js / scene.js
const packLE = (r, g, b) =>
  (0xff000000 | ((clamp(b | 0, 0, 255) & 255) << 16) | ((clamp(g | 0, 0, 255) & 255) << 8) | (clamp(r | 0, 0, 255) & 255)) >>> 0

// 4x4 Bayer matrix in [-0.5, 0.5) for crisp painterly 16-bit transitions
const BAYER4 = new Float32Array([
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
].map(v => v / 16 - 0.5))

// Palettes harmonized with ground.js
const ICE_RAMP = [
  [ 11,  30,  54],
  [ 16,  47,  78],
  [ 21,  68, 104],
  [ 27,  93, 129],
  [ 37, 122, 154],
  [ 53, 154, 180],
  [ 79, 187, 206],
  [122, 216, 228],
  [176, 238, 245],
  [232, 253, 255],
].map(([r, g, b]) => packLE(r, g, b))

const BANK_RAMP = [
  [20, 28, 48],
  [31, 43, 68],
  [46, 62, 90],
  [65, 84, 114],
].map(([r, g, b]) => packLE(r, g, b))

const SNOW_WARM = [
  [ 42,  28,  58],
  [ 64,  43,  72],
  [ 92,  60,  82],
  [124,  82,  88],
  [158, 108,  94],
  [190, 136, 102],
  [218, 165, 110],
  [238, 192, 122],
  [248, 215, 142],
  [254, 232, 170],
  [255, 244, 204],
  [255, 251, 232],
]

// Exact frozen stream geometry from ground.js so bridge, pond creek & perimeter trees align
function streamInfo(z) {
  const raw = 160 + 0.22 * z
  const d = raw - 144
  const base = 144 + 0.5 * (d + Math.sqrt(d * d + 520))
  const meander =
    8.5 * sin(z * 0.0155 + 0.35) +
    4.0 * sin(z * 0.036 - 1.15) +
    1.7 * sin(z * 0.078 + 2.1)
  const hw =
    20.0 +
    3.0 * Math.tanh(z / 195) +
    2.9 * sin(z * 0.023 + 1.1) +
    1.4 * sin(z * 0.059 - 0.7)
  let cx = base + meander
  const minCx = 120 + hw
  if (cx < minCx) cx = minCx + (cx - minCx) * 0.14
  return [cx, hw]
}

// Fast deterministic integer hash in [0, 1)
function hash2(x, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function vnoise(x, z) {
  const xi = floor(x), zi = floor(z)
  const fx = x - xi, fz = z - zi
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const aa = hash2(xi, zi), ba = hash2(xi + 1, zi)
  const ab = hash2(xi, zi + 1), bb = hash2(xi + 1, zi + 1)
  const x1 = aa + (ba - aa) * u
  return x1 + (ab + (bb - ab) * u - x1) * v
}

function segDist(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az
  const len2 = abx * abx + abz * abz
  const t = len2 > 0 ? clamp(((px - ax) * abx + (pz - az) * abz) / len2, 0, 1) : 0
  return hypot(px - (ax + abx * t), pz - (az + abz * t))
}

function polylineDist(px, pz, pts) {
  let best = 1e9
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
    if (d < best) best = d
  }
  return best
}

// Landmark coordinates exported for reference/tooling if needed
export const LANDMARKS = {
  westMarket: { x: -365, z: 0 },
  northSkatingPond: { x: 0, z: -378 },
  eastSnowmenCircle: { x: 388, z: 0 },
  southLanternAvenue: { x: 0, z: 382 },
  streamBridge: { x: 168, z: 5 },
}

export function expand({ terrain, place, model, spruces, lamps, rnd, lodge }) {
  void lodge

  function setPx(x, z, col) {
    const gx = (x | 0) + HALF, gz = (z | 0) + HALF
    if (gx < 0 || gx >= SIZE || gz < 0 || gz >= SIZE) return
    terrain[gz * SIZE + gx] = col
  }

  // Blend warm golden light onto existing terrain pixel (preserves existing tree shadows)
  function addWarmth(x, z, w) {
    if (w <= 0.02) return
    const gx = (x | 0) + HALF, gz = (z | 0) + HALF
    if (gx < 0 || gx >= SIZE || gz < 0 || gz >= SIZE) return
    const k = gz * SIZE + gx
    const v = terrain[k]
    const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255
    const bayer = BAYER4[((gz & 3) << 2) + (gx & 3)]
    const lum = (r * 0.25 + g * 0.45 + b * 0.30) / 255
    const wq = clamp(floor(w * 8 + 0.5 + bayer * 0.55) / 8, 0, 1)
    if (wq <= 0) return
    const idx = clamp(floor(lum * 8.5 + wq * 3.4 + bayer * 0.4), 0, 11)
    const target = SNOW_WARM[idx]
    const mix = wq * wq * (3 - 2 * wq)
    terrain[k] = packLE(
      r + (target[0] - r) * mix,
      g + (target[1] - g) * mix,
      b + (target[2] - b) * mix
    )
  }

  // Paint a soft trodden-snow path tint onto existing terrain without erasing tree shadows
  function tintPath(x, z, strength, warmTint = 0.22) {
    if (strength <= 0.02) return
    const gx = (x | 0) + HALF, gz = (z | 0) + HALF
    if (gx < 0 || gx >= SIZE || gz < 0 || gz >= SIZE) return
    const k = gz * SIZE + gx
    const v = terrain[k]
    const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255
    // Keep frozen turquoise river untouched (stream has high g/b relative to r)
    if (r < 85 && g > r * 1.45 && b > 100) return
    const bayer = BAYER4[((gz & 3) << 2) + (gx & 3)]
    const s = clamp(strength + bayer * 0.14, 0, 1)
    // Trodden winter snow: slightly compacted cool-slate center with crisp pale rim
    const nr = r * (1 - s * 0.18) + (116 + warmTint * 60) * s * 0.28
    const ng = g * (1 - s * 0.16) + (136 + warmTint * 36) * s * 0.28
    const nb = b * (1 - s * 0.12) + (176 - warmTint * 18) * s * 0.28
    terrain[k] = packLE(nr, ng, nb)
  }

  function paintWarmPool(cx, cz, radius, power) {
    const r = Math.ceil(radius + 3)
    for (let j = -r; j <= r; j++) {
      const z = cz + j
      if (z < -HALF || z >= HALF) continue
      for (let i = -r; i <= r; i++) {
        const x = cx + i
        if (x < -HALF || x >= HALF) continue
        const d2 = i * i + j * j
        if (d2 >= radius * radius) continue
        const n = (vnoise(x * 0.08 + 3.1, z * 0.08 - 2.7) - 0.5) * 3.2
        const t = clamp(1 - (Math.sqrt(d2) + n) / radius, 0, 1)
        addWarmth(x, z, t * t * (1.28 - 0.28 * t) * power)
      }
    }
  }

  function paintTrail(pts, halfWidth, warmTint = 0.2) {
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9
    for (const [px, pz] of pts) {
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    const pad = Math.ceil(halfWidth + 8)
    const x0 = max(-HALF, floor(minX - pad)), x1 = min(HALF - 1, Math.ceil(maxX + pad))
    const z0 = max(-HALF, floor(minZ - pad)), z1 = min(HALF - 1, Math.ceil(maxZ + pad))
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const d = polylineDist(x, z, pts)
        if (d > halfWidth + 6) continue
        const jitter = (vnoise(x * 0.075 + 1.3, z * 0.075 - 4.2) - 0.5) * 5.2
        const ef = d + jitter
        if (ef < halfWidth) {
          const t = 1 - smooth(ef / halfWidth)
          // Subtle compacted boot-track center + snow berm edge
          const foot = vnoise(x * 0.24 - 2.1, z * 0.24 + 5.7)
          tintPath(x, z, t * (0.68 + foot * 0.28), warmTint)
        }
      }
    }
  }

  // =========================================================================
  // 1. VISUAL PATHS LEADING FROM CENTRAL GROVE TO OUTER DESTINATIONS
  // =========================================================================
  const westPath = [[-88, -22], [-152, -32], [-235, -16], [-312, -4], [-375, 0]]
  const northPath = [[0, -90], [-14, -182], [-8, -276], [0, -346]]
  const eastPath = [[86, 12], [142, 6], [192, 5], [278, 4], [350, 0], [388, 0]]
  const southPath = [[0, 94], [0, 210], [0, 355], [0, 386]]
  const southCross = [[-96, 386], [0, 386], [96, 386]]

  paintTrail(westPath, 11.5, 0.34)
  paintTrail(northPath, 10.5, 0.14)
  paintTrail(eastPath, 11.0, 0.24)
  paintTrail(southPath, 14.0, 0.42)
  paintTrail(southCross, 12.5, 0.42)

  // Subtle wooden plank footbridge over the frozen turquoise stream on the East Path
  {
    const [cx, hw] = streamInfo(5)
    const bx0 = round(cx - hw - 4), bx1 = round(cx + hw + 4)
    for (let z = -3; z <= 13; z++) {
      for (let x = bx0; x <= bx1; x++) {
        const isRail = z === -3 || z === 13
        const isSeam = ((x - bx0) % 4) === 0
        const snowDust = vnoise(x * 0.19, z * 0.19) > 0.74 && (z < -1 || z > 11)
        if (snowDust) {
          setPx(x, z, packLE(196, 222, 248))
        } else if (isRail) {
          setPx(x, z, isSeam ? packLE(64, 38, 22) : packLE(112, 70, 38))
        } else {
          const grain = (hash2(x >> 1, z) - 0.5) * 18
          if (isSeam) setPx(x, z, packLE(54, 32, 20))
          else setPx(x, z, packLE(136 + grain, 88 + grain * 0.7, 52 + grain * 0.4))
        }
      }
    }
  }

  // =========================================================================
  // 2. DESTINATION GROUND PAINTING (PLAZAS, SKATING POND, SNOW GLADE, WARMTH)
  // =========================================================================

  // 2A. West Christmas Market Plaza centered near (-378, 0)
  for (let z = -84; z <= 84; z++) {
    for (let x = -436; x <= -336; x++) {
      const nx = (x + 384) / 48, nz = z / 74
      const d = hypot(nx, nz) + (vnoise(x * 0.06, z * 0.06) - 0.5) * 0.16
      if (d < 1.0) {
        const t = 1 - smooth(d)
        // Subtle warm cobblestone hint peeking through packed snow
        const stone = ((floor(x / 5) + floor(z / 4)) & 1) ? 0.12 : 0
        tintPath(x, z, t * (0.72 + stone), 0.55)
      }
    }
  }
  paintWarmPool(-372, 0, 56, 0.88)
  paintWarmPool(-388, -56, 44, 0.76)
  paintWarmPool(-388, 56, 44, 0.76)
  paintWarmPool(-414, -22, 42, 0.74)
  paintWarmPool(-414, 24, 42, 0.74)
  paintWarmPool(-348, -34, 38, 0.68)
  paintWarmPool(-348, 34, 38, 0.68)

  // 2B. North Frozen Skating Pond centered at (0, -378) + eastern feeder creek to stream
  {
    const pcx = 0, pcz = -378, rx = 68, rz = 33
    const [streamAtNorth] = streamInfo(-376)
    for (let z = -422; z <= -332; z++) {
      const gz = z + HALF
      const bRow = (gz & 3) << 2
      for (let x = -84; x <= round(streamAtNorth) + 6; x++) {
        const gx = x + HALF
        const bayer = BAYER4[bRow + (gx & 3)]
        // Organic pond signed distance
        const ex = (x - pcx) / rx, ez = (z - pcz) / rz
        const edgeN =
          (vnoise(x * 0.055 + 2.3, z * 0.055 - 1.9) - 0.5) * 0.16 +
          (vnoise(x * 0.14 - 5.1, z * 0.14 + 3.7) - 0.5) * 0.05
        const pondDist = (hypot(ex, ez) - 1 + edgeN) * 34

        // Narrow frozen feeder creek linking pond east tip (62, -378) to main stream
        let creekDist = 999
        if (x > 52 && x < streamAtNorth + 4) {
          const creekZ = -378 + sin(x * 0.065) * 5.5
          const cW = 5.5 + (vnoise(x * 0.12, z * 0.12) - 0.5) * 2.2
          creekDist = abs(z - creekZ) - cW
        }

        const sd = min(pondDist, creekDist)
        if (sd < 0) {
          const depth = -sd
          const depthNorm = clamp(depth / 26, 0, 1)
          const flow = vnoise(x * 0.038 + 4.1, z * 0.044 - 2.3)
          const fine = vnoise(x * 0.16 - 1.7, z * 0.16 + 6.4)
          let iceVal = 7.3 - smooth(depthNorm) * 4.7 + (flow - 0.5) * 1.4 + (fine - 0.5) * 0.5

          // Frosted shelf ice rim
          if (depth < 2.6 + fine * 2.2) {
            iceVal = max(iceVal, 7.8 + (1 - depth / 4.8) * 1.3)
          }

          // Painterly diagonal moonlight sheen
          const sheenWave = sin((x * 0.68 + z * 0.52) * 0.068 + (flow - 0.5) * 1.2)
          if (sheenWave > 0.74 && depth > 2.2) {
            iceVal += clamp((sheenWave - 0.74) / 0.26, 0, 1) * 2.7
          }

          // Crisp figure-8 skate blade etchings across the main pond ice
          if (pondDist < -4) {
            const loopA = abs(hypot((x + 22) * 0.9, (z - pcz) * 1.35) - 21)
            const loopB = abs(hypot((x - 22) * 0.9, (z - pcz) * 1.35) - 21)
            const outerLoop = abs(hypot(x * 0.58, (z - pcz) * 1.22) - 26)
            if (loopA < 0.85 || loopB < 0.85 || (outerLoop < 0.75 && fine > 0.35)) {
              iceVal = max(iceVal + 2.1, 7.9)
            }
          }

          setPx(x, z, ICE_RAMP[clamp(floor(iceVal + bayer * 0.45), 0, 9)])
        } else if (sd < 2.4) {
          const n = vnoise(x * 0.18 + 3.2, z * 0.18 - 6.1)
          if (n < 0.62) {
            setPx(x, z, BANK_RAMP[clamp(floor((z > pcz ? 1.8 : 0.4) + n * 2.1 + bayer * 0.4), 0, 3)])
          }
        } else if (pondDist >= 2.4 && pondDist < 14) {
          // Groomed snow spectator rim around the pond
          tintPath(x, z, (1 - smooth((pondDist - 2.4) / 11.6)) * 0.52, 0.18)
        }
      }
    }
  }
  paintWarmPool(-74, -354, 46, 0.82)
  paintWarmPool(-66, -346, 36, 0.70)
  paintWarmPool(66, -346, 36, 0.70)
  paintWarmPool(-54, -408, 34, 0.66)
  paintWarmPool(54, -408, 34, 0.66)

  // 2C. East Snowmen Circle Glade centered at (388, 0)
  for (let z = -56; z <= 56; z++) {
    for (let x = 334; x <= 442; x++) {
      const d = hypot(x - 388, z)
      if (d < 50) {
        const ring = abs(d - 34) < 5.5 ? 0.32 : 0
        const t = (1 - smooth(d / 50)) * 0.68 + ring
        tintPath(x, z, clamp(t, 0, 0.92), 0.28)
      }
    }
  }
  paintWarmPool(388, 0, 56, 0.92)
  paintWarmPool(346, -26, 36, 0.68)
  paintWarmPool(346, 26, 36, 0.68)
  paintWarmPool(140, -6, 34, 0.62)
  paintWarmPool(194, -6, 34, 0.62)

  // 2D. South Lantern Avenue Promenade & Plaza centered at (0, 382)
  for (let z = 348; z <= 418; z++) {
    for (let x = -106; x <= 106; x++) {
      const dx = max(0, abs(x) - 82), dz = max(0, abs(z - 384) - 22)
      const d = hypot(dx, dz)
      if (d < 16) {
        tintPath(x, z, (1 - smooth(d / 16)) * 0.72, 0.48)
      }
    }
  }
  paintWarmPool(0, 366, 52, 0.88)
  for (const [lx, lz] of [
    [-84, 368], [-48, 368], [48, 368], [84, 368],
    [-84, 404], [-48, 404], [48, 404], [84, 404],
    [-24, 408], [24, 408],
    [-34, 162], [34, 162], [-34, 210], [34, 210],
  ]) {
    paintWarmPool(lx, lz, 36, 0.72)
  }

  // =========================================================================
  // 3. COMPACT, REUSABLE PIXEL-ART VOXEL MODELS
  // =========================================================================

  // Reusable festive lantern post (11x11x39, r=5)
  const lanternPost = model(dot => {
    for (let y = 0; y < 39; y++) {
      const r = y < 4 || y === 27 || y === 36 ? 4 : y >= 37 ? 39 - y : y >= 28 ? 3 : 1
      for (let u = -r; u <= r; u++) {
        for (let v = -r; v <= r; v++) {
          if (y >= 37 && abs(u) + abs(v) > 39 - y + 1) continue
          let col
          if (y >= 37) col = u < 0 ? 0xb4d6f4 : 0xeef9ff // snow cap
          else if (y > 27 && y < 36) {
            const frame = abs(u) === 3 && abs(v) === 3
            col = frame ? 0x262442 : (abs(u) <= 1 && abs(v) <= 1 ? 0xfff6be : 0xffcf5c)
          } else if (y < 4) {
            col = u < 0 ? 0x424a62 : 0x6c758c // stone base
          } else {
            col = u < 0 ? 0x563524 : 0x865436 // dark cedar post
          }
          dot(u, y, v, col)
        }
      }
    }
    // Red festive ribbon bow wrapped below lantern head
    for (let u = -2; u <= 2; u++) {
      dot(u, 25, 2, 0xe83254)
      dot(u, 25, -2, 0xb82242)
    }
    dot(0, 24, 2, 0xffcf5c)
  })

  // Market stall factory: candy-red or evergreen-gold striped awning, snow roof, warm counter
  function makeMarketStall(stripeA, stripeB, trimCol, waresPal) {
    return model(dot => {
      // Ground sill & plank floor (y = 0..1)
      for (let x = -12; x <= 12; x++) {
        for (let z = -8; z <= 8; z++) {
          dot(x, 0, z, (x + z) & 1 ? 0x4e2d1a : 0x693e24)
        }
      }
      // Corner timber posts (y = 1..22)
      for (const px of [-11, 11]) {
        for (const pz of [-7, 7]) {
          for (let y = 1; y <= 22; y++) {
            for (let dx = 0; dx <= 1; dx++) {
              const cx = px < 0 ? px + dx : px - dx
              dot(cx, y, pz, cx < 0 ? 0x623920 : 0x8f5934)
            }
          }
        }
      }
      // Cozy wooden back wall & side half-walls (y = 1..19)
      for (let y = 1; y <= 19; y++) {
        const seam = y % 4 === 0
        for (let x = -11; x <= 11; x++) {
          const backCol = seam ? 0x3b2114 : (y > 10 ? 0x6b3e23 : 0x59321b)
          dot(x, y, -7, backCol)
        }
        if (y <= 10) {
          for (let z = -7; z <= 7; z++) {
            dot(-11, y, z, seam ? 0x3b2114 : 0x5d351e)
            dot(11, y, z, seam ? 0x4b2a17 : 0x8a5430)
          }
        }
      }
      // Front wooden counter & glowing shelf (y = 1..10, z = 5..8)
      for (let y = 1; y <= 10; y++) {
        for (let x = -11; x <= 11; x++) {
          const panel = abs(x) % 5 === 0 || y === 1 || y === 9
          dot(x, y, 7, panel ? 0x522e19 : 0x996038)
          if (y === 10) {
            for (let z = 4; z <= 8; z++) dot(x, y, z, z === 8 ? 0xc78b54 : 0xa96d3f)
          }
        }
      }
      // Festive wares on counter: cocoa mugs, gift boxes, ornaments (y = 11..14)
      for (let i = -8; i <= 8; i += 4) {
        const wc = waresPal[abs(i) % waresPal.length]
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (let dy = 11; dy <= 13; dy++) {
              dot(i + dx, dy, 6 + dz, dx === 0 && dy === 13 ? 0xffe88c : wc)
            }
          }
        }
      }
      // Back shelf & warm hanging brass lantern inside stall (y = 14..18)
      for (let x = -8; x <= 8; x++) dot(x, 14, -6, 0x8a5430)
      for (let y = 16; y <= 21; y++) dot(0, y, 0, y <= 18 ? 0xfff4b8 : 0x322844)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          dot(dx, 17, dz, dx === 0 && dz === 0 ? 0xffffff : 0xffc84a)
          dot(dx, 18, dz, 0xffe484)
        }
      }
      // Striped sloped awning roof + scalloped front valance + thick snow cap (y = 20..30)
      for (let z = -9; z <= 9; z++) {
        const slopeY = 27 - round((z + 9) * 0.34)
        for (let x = -13; x <= 13; x++) {
          const stripe = (floor((x + 15) / 3) & 1) === 0 ? stripeA : stripeB
          dot(x, slopeY, z, stripe)
          dot(x, slopeY - 1, z, stripe === stripeA ? trimCol : 0xd9c7ad)
          // Thick winter snow blanket atop roof
          const snowDepth = (z < 6 ? 2 : 1) + ((abs(x) % 5 === 0) ? 1 : 0)
          for (let sy = 1; sy <= snowDepth; sy++) {
            const top = sy === snowDepth
            const sc = top ? (x < -3 ? 0xcce4fa : 0xf4fbff) : (x < -3 ? 0x8bb0da : 0xb8d4f2)
            dot(x, slopeY + sy, z, sc)
          }
        }
      }
      // Scalloped front valence & fairy bulbs along eaves
      for (let x = -13; x <= 13; x++) {
        const scallop = (abs(x) % 4) < 2 ? 20 : 19
        const stripe = (floor((x + 15) / 3) & 1) === 0 ? stripeA : stripeB
        for (let y = scallop; y <= 21; y++) dot(x, y, 9, stripe)
        if (abs(x) % 4 === 1) dot(x, 19, 9, abs(x) % 8 === 1 ? 0xffe678 : 0xff5a7a)
      }
      // Evergreen wreath on front counter fascia
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const d = hypot(dx, dy)
          if (d >= 1.2 && d <= 2.4) dot(dx, 5 + dy, 8, (dx + dy) & 1 ? 0x16805c : 0x2ca372)
        }
      }
      dot(0, 7, 8, 0xff3659)
    })
  }

  const stallRed = makeMarketStall(0xd92b48, 0xf7ecd6, 0x9c1b34, [0xffbf32, 0x32ece2, 0xff59ad, 0xff7344])
  const stallGreen = makeMarketStall(0x167856, 0xf2d072, 0x0e523c, [0xff3659, 0xffbf32, 0xff7344, 0x32ece2])

  // Cast-iron glowing hearth brazier for West Market center (15x15x20, r=8)
  const brazier = model(dot => {
    for (let y = 0; y <= 14; y++) {
      const r = y < 3 ? 6 : y < 8 ? 3 : y < 12 ? 3 + (y - 7) : 7
      for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) {
          const d = hypot(x, z)
          if (d > r + 0.2) continue
          if (y >= 11 && d < r - 1.4) {
            // Glowing embers inside bowl
            dot(x, y, z, y === 14 ? 0xffe878 : (d < 2.4 ? 0xff9a2e : 0xd94422))
          } else {
            dot(x, y, z, y < 3 ? (x < 0 ? 0x454e66 : 0x6d7790) : (x < 0 ? 0x26263c : 0x454662))
          }
        }
      }
    }
    // Stylized pixel-art dancing flame tongues (y = 15..20)
    for (let y = 15; y <= 20; y++) {
      const fr = max(1, round((21 - y) * 0.72))
      for (let x = -fr; x <= fr; x++) {
        for (let z = -fr; z <= fr; z++) {
          if (hypot(x, z) > fr) continue
          const col = y >= 19 ? 0xfff8c4 : (y >= 17 ? 0xffd046 : 0xff6e28)
          dot(x, y, z, col)
        }
      }
    }
  })

  // Stone-ringed winter bonfire for East Snowmen Circle center (19x19x19, r=9)
  const bonfire = model(dot => {
    // Stone fire ring (y = 0..4)
    for (let y = 0; y <= 4; y++) {
      for (let x = -8; x <= 8; x++) {
        for (let z = -8; z <= 8; z++) {
          const d = hypot(x, z)
          if (d >= 5.6 && d <= 8.3 && (y < 4 || ((x + z) & 1))) {
            dot(x, y, z, y === 4 ? 0xd9ecff : (x < 0 ? 0x465068 : 0x737d94))
          } else if (d < 5.6 && y <= 2) {
            dot(x, y, z, d < 3 ? 0xff7824 : 0x3b231b)
          }
        }
      }
    }
    // Crossed timber logs (y = 2..8)
    for (let t = -5; t <= 5; t++) {
      for (let w = -1; w <= 1; w++) {
        const y = 3 + round(abs(t) * 0.65)
        dot(t, y, w, w < 0 ? 0x4b2916 : 0x7a4824)
        dot(w, y, t, w < 0 ? 0x4b2916 : 0x875029)
      }
    }
    // Warm pixel-art flames (y = 6..18)
    for (let y = 6; y <= 18; y++) {
      const fr = max(0, round((19 - y) * 0.42))
      const sway = round(sin(y * 0.7) * 0.8)
      for (let x = -fr; x <= fr; x++) {
        for (let z = -fr; z <= fr; z++) {
          if (hypot(x, z) > fr + 0.3) continue
          const col = y > 14 ? 0xfff8c8 : (y > 10 ? 0xffcb42 : 0xff6224)
          dot(x + sway, y, z, col)
        }
      }
    }
  })

  // Plump 3-tier pixel-art snowman factory (r=9)
  function makeSnowman(style) {
    return model(dot => {
      function snowBall(cy, r) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              const d = hypot(dx, dy, dz)
              if (d > r + 0.15) continue
              const shade = (dx * 0.35 + dy * 0.45 + dz * 0.25) / max(1, r)
              const col = shade > 0.35 ? 0xf7fcff : shade > 0.05 ? 0xd9ecfb : shade > -0.25 ? 0xa9c9ec : 0x7398c8
              dot(dx, cy + dy, dz, col)
            }
          }
        }
      }
      snowBall(6, 7)
      snowBall(15, 5)
      snowBall(22, 4)

      // Coal buttons & eyes & carrot nose (facing +z)
      dot(0, 14, 5, 0x201d32)
      dot(0, 17, 5, 0x201d32)
      dot(-2, 23, 4, 0x1b172b)
      dot(2, 23, 4, 0x1b172b)
      for (let nz = 4; nz <= 7; nz++) dot(0, 22, nz, nz === 7 ? 0xff9238 : 0xf26422)

      // Cozy scarf around neck (y = 18..19) + dangling tail
      const scarfA = style === 'hat' ? 0xe02c48 : 0xff59ad
      const scarfB = style === 'hat' ? 0xffd25a : 0x32ece2
      for (let x = -5; x <= 5; x++) {
        for (let z = -5; z <= 5; z++) {
          const d = hypot(x, z)
          if (d >= 3.4 && d <= 4.9) {
            dot(x, 18, z, ((x + z) & 1) ? scarfA : scarfB)
            dot(x, 19, z, scarfA)
          }
        }
      }
      for (let y = 13; y <= 17; y++) {
        dot(3, y, 4, (y & 1) ? scarfA : scarfB)
        dot(4, y, 4, scarfA)
      }

      // Twig arms
      for (let i = 1; i <= 5; i++) {
        dot(-4 - i, 15 + round(i * 0.55), 0, 0x5c361e)
        dot(4 + i, 15 + round(i * 0.55), 0, 0x6e4225)
      }

      if (style === 'hat') {
        // Classic charcoal top hat with gold ribbon & snow dusting (y = 25..31)
        for (let x = -5; x <= 5; x++) {
          for (let z = -5; z <= 5; z++) {
            if (hypot(x, z) <= 5.2) dot(x, 25, z, 0x26233a)
          }
        }
        for (let y = 26; y <= 30; y++) {
          for (let x = -3; x <= 3; x++) {
            for (let z = -3; z <= 3; z++) {
              if (hypot(x, z) <= 3.4) {
                dot(x, y, z, y === 26 ? 0xffbf32 : (x < 0 ? 0x1e1c30 : 0x353352))
              }
            }
          }
        }
        for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) dot(x, 31, z, 0xeef9ff)
      } else {
        // Knitted turquoise & cream winter beanie with fluffy pom-pom (y = 25..29)
        for (let y = 25; y <= 28; y++) {
          const r = 4 - (y - 25) * 0.65
          for (let x = -4; x <= 4; x++) {
            for (let z = -4; z <= 4; z++) {
              if (hypot(x, z) <= r) {
                dot(x, y, z, y === 25 ? 0xf7f2e4 : (y === 27 ? 0xffe488 : 0x28b8c4))
              }
            }
          }
        }
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) dot(dx, 29, dz, 0xfff8f0)
      }
    })
  }

  const snowmanHat = makeSnowman('hat')
  const snowmanBeanie = makeSnowman('beanie')

  // Open timber warming gazebo for the North Skating Pond (29x23x35, r=16)
  const gazebo = model(dot => {
    // Raised timber plank deck & stone plinth (y = 0..2)
    for (let x = -13; x <= 13; x++) {
      for (let z = -10; z <= 10; z++) {
        dot(x, 0, z, (x + z) & 1 ? 0x454f68 : 0x5c667e)
        dot(x, 1, z, (z & 1) ? 0x623b22 : 0x875432)
        if (abs(x) >= 12 || abs(z) >= 9) dot(x, 2, z, 0xb8d6f4)
      }
    }
    // 4 heavy corner posts & low rail on back/sides (y = 2..22)
    for (const px of [-11, 11]) {
      for (const pz of [-8, 8]) {
        for (let y = 2; y <= 22; y++) {
          for (let dx = 0; dx <= 1; dx++) {
            const cx = px < 0 ? px + dx : px - dx
            dot(cx, y, pz, cx < 0 ? 0x5c361e : 0x8d5833)
          }
        }
      }
    }
    for (let x = -10; x <= 10; x++) {
      dot(x, 7, -8, 0x8f5934)
      dot(x, 4, -8, 0x653b21)
      if (abs(x) % 4 === 0) for (let y = 2; y <= 7; y++) dot(x, y, -8, 0x774829)
    }
    // Interior skate-lacing bench (y = 2..6)
    for (let x = -8; x <= 8; x++) {
      for (let z = -5; z <= -2; z++) dot(x, 5, z, z === -2 ? 0xc28650 : 0x996138)
      if (abs(x) === 6) for (let y = 2; y <= 4; y++) dot(x, y, -4, 0x5c351e)
    }
    // Hanging warm center lantern (y = 17..23)
    for (let y = 20; y <= 23; y++) dot(0, y, 0, 0x2d2945)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        dot(dx, 18, dz, dx === 0 && dz === 0 ? 0xffffff : 0xffcb4c)
        dot(dx, 19, dz, 0xffe88c)
      }
    }
    // Pitched snow-draped alpine pavilion roof (y = 22..34)
    for (let step = 0; step <= 11; step++) {
      const y = 22 + step
      const rx = 14 - step, rz = 11 - round(step * 0.72)
      for (let x = -rx; x <= rx; x++) {
        for (let z = -rz; z <= rz; z++) {
          const edge = abs(x) >= rx - 1 || abs(z) >= rz - 1 || step === 11
          if (!edge) continue
          dot(x, y, z, step === 0 ? 0x6b3d22 : (x < -2 ? 0xa3c4ea : 0xeaf6ff))
          if (step > 0) dot(x, y + 1, z, x < -2 ? 0xc2dcf7 : 0xf7fcff)
        }
      }
    }
  })

  // Grand Lantern Archway for South Lantern Avenue (49x11x45, r=22)
  const archway = model(dot => {
    // Twin stone plinths & heavy cedar pillars at x = ±19 (y = 0..38)
    for (const side of [-1, 1]) {
      const cx = side * 19
      for (let y = 0; y <= 38; y++) {
        const r = y < 5 ? 4 : 2
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const col = y < 5
              ? (dx < 0 ? 0x454e66 : 0x737e96)
              : (dx < 0 ? 0x5c341e : 0x925934)
            dot(cx + dx, y, dz, col)
          }
        }
      }
    }
    // Lower tie beam & upper curved alpine gable beam (y = 33..44)
    for (let x = -24; x <= 24; x++) {
      const archLift = round(max(0, 1 - (x / 24) ** 2) * 3)
      // Lower crossbeam (y = 34..35)
      if (abs(x) <= 21) {
        for (let dz = -2; dz <= 2; dz++) {
          dot(x, 34, dz, 0x6d3f23)
          dot(x, 35, dz, 0x995e36)
        }
      }
      // Upper eaves beam + snow crest (y = 38..44)
      const topY = 39 + archLift
      for (let dz = -4; dz <= 4; dz++) {
        dot(x, topY - 1, dz, abs(dz) === 4 ? 0x4a2916 : 0x7e4a28)
        dot(x, topY, dz, abs(dz) >= 3 ? 0xaac8eb : 0xeef8ff)
        if (abs(dz) <= 2) dot(x, topY + 1, dz, x < -4 ? 0xc8e1f8 : 0xf8fcff)
      }
      // Evergreen garland & red berries draped beneath the lower beam
      if (abs(x) <= 17) {
        const sag = round(sin((x + 17) / 34 * PI * 3) * 1.4)
        const gy = 33 - abs(sag)
        dot(x, gy, 2, (x & 1) ? 0x157d5a : 0x2aa070)
        dot(x, gy, -2, 0x0f5c44)
        if (abs(x) % 5 === 2) dot(x, gy - 1, 2, 0xff3659)
      }
    }
    // Three glowing hanging lanterns under the arch at x = -10, 0, 10
    for (const lx of [-10, 0, 10]) {
      const baseY = lx === 0 ? 31 : 30
      dot(lx, 33, 0, 0x2d2842)
      for (let y = baseY - 2; y <= baseY + 2; y++) {
        const r = y === baseY ? 2 : 1
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const col = (y === baseY - 2 || y === baseY + 2)
              ? 0x2b2540
              : (dx === 0 && dz === 0 ? 0xfffad0 : 0xffbe3b)
            dot(lx + dx, y, dz, col)
          }
        }
      }
    }
  })

  // Snow-dusted wooden park/skating bench (19x9x11, r=9)
  const bench = model(dot => {
    for (const lx of [-7, 7]) {
      for (let y = 0; y <= 4; y++) {
        dot(lx, y, -2, 0x3b2630)
        dot(lx, y, 2, 0x4c313b)
      }
      for (let y = 5; y <= 10; y++) dot(lx, y, -3, 0x4c313b)
    }
    for (let x = -9; x <= 9; x++) {
      for (let z = -2; z <= 3; z++) dot(x, 5, z, z === 3 ? 0xb57c48 : 0x875430)
      dot(x, 7, -3, 0x875430)
      dot(x, 9, -3, 0xa86e3e)
      dot(x, 10, -3, x < -2 ? 0xbad6f4 : 0xf0f9ff) // snow along backrest top
    }
  })

  // Stacked festive wooden gift crates & cider barrel (13x11x13, r=6)
  const crate = model(dot => {
    // Wooden crate
    for (let y = 0; y <= 7; y++) {
      for (let x = -6; x <= 1; x++) {
        for (let z = -4; z <= 3; z++) {
          const border = x === -6 || x === 1 || z === -4 || z === 3 || y === 0 || y === 7
          dot(x, y, z, border ? 0x5e371f : 0x9b643b)
        }
      }
    }
    // Red-and-gold gift atop crate
    for (let y = 8; y <= 12; y++) {
      for (let x = -4; x <= 0; x++) {
        for (let z = -2; z <= 2; z++) {
          const ribbon = x === -2 || z === 0
          dot(x, y, z, ribbon ? 0xffe27a : 0xe33052)
        }
      }
    }
    // Cider barrel beside crate
    for (let y = 0; y <= 8; y++) {
      const r = y === 0 || y === 8 ? 2 : 3
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (hypot(dx, dz) > r + 0.2) continue
          const hoop = y === 2 || y === 6
          dot(4 + dx, y, dz, hoop ? 0x2e2e46 : (dx < 0 ? 0x6b3e22 : 0x996038))
        }
      }
    }
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (hypot(dx, dz) <= 2.2) dot(4 + dx, 9, dz, 0xe8f6ff)
    }
  })

  // =========================================================================
  // 4. PLACE DESTINATIONS & LAMPS
  // =========================================================================
  function placeLantern(x, z, col = 0xffb83d, rad = 18) {
    const ix = round(x), iz = round(z)
    place(ix, iz, lanternPost, 5)
    lamps.push([ix, 32, iz + 2, col, rad])
  }

  // --- 4A. WEST: Lighted Christmas Market Stalls at (-365, 0) ---
  const marketStalls = [
    [-388, -58, stallRed],
    [-414, -22, stallGreen],
    [-414,  24, stallRed],
    [-388,  60, stallGreen],
  ]
  for (const [sx, sz, sprite] of marketStalls) {
    place(sx, sz, sprite, 15)
    lamps.push([sx, 18, sz + 3, 0xffbe42, 16])
  }
  place(-372, 0, brazier, 8)
  lamps.push([-372, 17, 0, 0xff9233, 20])
  placeLantern(-348, -34, 0xffbc3f, 18)
  placeLantern(-348, 34, 0xffbc3f, 18)
  place(-368, -62, crate, 6)
  place(-368, 62, crate, 6)

  // --- 4B. NORTH: Frozen Skating Pond at (0, -378) ---
  place(-74, -354, gazebo, 16)
  lamps.push([-74, 19, -354, 0xffc24a, 19])
  place(76, -366, bench, 9)
  place(-52, -414, bench, 9)
  place(76, -390, snowmanHat, 9)
  placeLantern(-66, -344, 0xffc24d, 17)
  placeLantern(66, -344, 0xffc24d, 17)
  placeLantern(-54, -408, 0xffc24d, 16)
  placeLantern(54, -408, 0xffc24d, 16)
  // Soft moonlit ice-glint sparkle accents
  lamps.push([-24, 2, -378, 0x7ce8f5, 9])
  lamps.push([24, 2, -378, 0x7ce8f5, 9])

  // --- 4C. EAST: Snowmen Circle at (388, 0) + Stream Footbridge ---
  place(388, 0, bonfire, 9)
  lamps.push([388, 12, 0, 0xff8629, 22])
  lamps.push([388, 17, 0, 0xffe488, 11])
  for (let i = 0; i < 6; i++) {
    const ang = (i * 60 + 30) * PI / 180
    const sx = round(388 + cos(ang) * 34)
    const sz = round(sin(ang) * 34)
    place(sx, sz, i % 2 === 0 ? snowmanHat : snowmanBeanie, 9)
  }
  placeLantern(346, -26, 0xffb83d, 17)
  placeLantern(346, 26, 0xffb83d, 17)
  place(408, -44, crate, 6)
  // Stream footbridge lanterns (inside the tree-free stream corridor)
  placeLantern(140, -6, 0xffb83d, 16)
  placeLantern(194, -6, 0xffb83d, 16)

  // --- 4D. SOUTH: Lantern Avenue at (0, 382) ---
  place(0, 366, archway, 22)
  lamps.push([-10, 30, 366, 0xffbc3a, 15])
  lamps.push([0, 31, 366, 0xffe07d, 17])
  lamps.push([10, 30, 366, 0xffbc3a, 15])
  for (const [lx, lz] of [
    [-84, 368], [-48, 368], [48, 368], [84, 368],
    [-84, 404], [-48, 404], [48, 404], [84, 404],
    [-24, 408], [24, 408],
    // Welcome lantern posts inside the already-open southern clearing
    [-34, 162], [34, 162], [-34, 210], [34, 210],
  ]) {
    placeLantern(lx, lz, 0xffb638, 17)
  }
  place(-66, 386, bench, 9)
  place(66, 386, bench, 9)

  // =========================================================================
  // 5. SPARSE OUTER PERIMETER FOREST (REUSING EXISTING SPRUCES)
  // =========================================================================

}

export const forest=[]
{
 let seed=732
 const rnd=()=> (seed=seed*16807%2147483647)/2147483647
 for(let z=-330;z<=330;z+=34)for(let x=-330;x<=330;x+=35){
  const u=round(x+rnd()*24),v=round(z+rnd()*24)
  if(abs(u)<49||abs(v)<49||v< -255&&abs(u)<100)continue
  if(hypot(u+142,v+40)<38||hypot(u,v)<147||hypot(u+138,v+93)<77||abs(u-160-v*.22)<35||v>0&&v<229&&abs(u)<128)continue
  forest.push([u,v,floor(rnd()*5)])
 }
  function isClearForOuterTree(u, v) {
    // Stay strictly outside the existing forest core
    if (u >= -348 && u <= 344 && v >= -348 && v <= 356) return false
    // Stay safely inside terrain bounds (with radius 28 shadow margin)
    if (u < -478 || u > 478 || v < -472 || v > 472) return false
    // Keep frozen stream clear
    const [sx, shw] = streamInfo(v)
    if (abs(u - sx) < shw + 26) return false
    // Keep West Christmas Market clear
    if (u < -328 && abs(v) < 102) return false
    // Keep North Skating Pond + feeder creek clear
    if (v < -328 && u > -106 && u < 118) return false
    // Keep East Snowmen Circle clear
    if (u > 328 && abs(v) < 82) return false
    // Keep South Lantern Avenue clear
    if (v > 332 && abs(u) < 122) return false
    return true
  }

  for (let z = -468; z <= 468; z += 52) {
    for (let x = -472; x <= 472; x += 54) {
      const u = round(x + (rnd() - 0.5) * 28)
      const v = round(z + (rnd() - 0.5) * 28)
      if (!isClearForOuterTree(u, v)) continue
      forest.push([u,v,floor(rnd()*5)])
    }
  }
}
