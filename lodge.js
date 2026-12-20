// Deterministic pixel-art alpine cabin voxel builder.
// Local origin at ground center (0, 0, 0), front faces +z.
// Bounds: x in [-39, 38] (width 78), z in [-25, 26] (depth 52), y in [0, 73] (height 74).

const MIN_X = -39, MAX_X = 38;
const MIN_Y = 0,   MAX_Y = 73;
const MIN_Z = -25, MAX_Z = 26;
const SX = MAX_X - MIN_X + 1; // 78
const SY = MAX_Y - MIN_Y + 1; // 74
const SZ = MAX_Z - MIN_Z + 1; // 52

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mixColor(a, b, t) {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

function scaleColor(c, mul) {
  const r = clamp(Math.round(((c >> 16) & 255) * mul), 0, 255);
  const g = clamp(Math.round(((c >> 8) & 255) * mul), 0, 255);
  const b = clamp(Math.round((c & 255) * mul), 0, 255);
  return (r << 16) | (g << 8) | b;
}

function roofBaseY(x) {
  return 62 - Math.abs(x);
}

// Sculpted multi-layer alpine roof snow thickness (terraced snowfall bands + gentle drifts)
function snowThickness(x, z) {
  const ax = Math.abs(x);
  const drift = Math.sin(z * 0.22 + ax * 0.14) * 0.75 + Math.cos(z * 0.41 - ax * 0.23) * 0.4;
  // Distinct layered snowfall terraces down the gable pitch
  const tier = Math.sin(ax * 0.36 + Math.sin(z * 0.20) * 1.1) > 0.15 ? 1 : 0;
  const ridgeCap = ax <= 5 ? Math.round((5 - ax) * 0.32) : 0;
  const eaveCurl = ax >= 33 ? 1 : 0;
  return clamp(Math.round(3.6 + drift + tier * 0.8 + ridgeCap + eaveCurl), 3, 6);
}

function snowColor(x, y, z, shadeBias = 0) {
  const n = (hash3(x, y, z) - 0.5) * 0.10;
  // Crisp directional alpine moonlight from upper front-right (+x, +y, +z)
  const slopeBias = x < -2 ? -0.15 : (x > 2 ? 0.10 : 0.04);
  const zBias = z > 4 ? 0.04 : (z < -10 ? -0.06 : 0);
  const v = slopeBias + zBias + shadeBias + n;
  if (v > 0.20) return 0xf8fcff;
  if (v > 0.10) return 0xe8f3fe;
  if (v > 0.00) return 0xd2e5f8;
  if (v > -0.12) return 0xb4d0ee;
  if (v > -0.24) return 0x8fb3db;
  if (v > -0.36) return 0x6e91bd;
  return 0x52719c;
}

function stoneColor(x, y, z, isMortar) {
  if (isMortar) return 0x2c323e;
  const blockX = Math.floor((x + (Math.floor(y / 2) & 1) * 2) / 3);
  const blockY = Math.floor(y / 2);
  const blockZ = Math.floor((z + (blockY & 1)) / 3);
  const r = hash3(blockX * 7, blockY * 13, blockZ * 19);
  const pal = [0x6e7886, 0x596270, 0x7e8590, 0x676b74, 0x4f5866, 0x7c7870];
  let c = pal[Math.floor(r * pal.length)];
  const micro = (hash3(x, y, z) - 0.5) * 0.14;
  const topHighlight = (y % 2 === 1) ? 0.08 : -0.07;
  const sideBias = x < 0 ? -0.06 : 0.05;
  return scaleColor(c, 1 + micro + topHighlight + sideBias);
}

function logColor(x, y, z, axis, shadeMul = 1) {
  // Cylindrical timber log courses (4 voxels tall per course)
  const localY = ((y - 6) % 4 + 4) % 4;
  const course = Math.floor((y - 6) / 4);
  const along = axis === 'x' ? x : z;
  const courseTint = (hash3(course, axis === 'x' ? 11 : 29, 3) - 0.5) * 0.18;
  const grain = (hash3(Math.floor(along / 3), y, course) - 0.5) * 0.11;
  const knot = hash3(Math.floor(along / 2), course * 5, axis === 'x' ? 7 : 17) > 0.93 && localY === 2;

  let base;
  if (localY === 0) {
    // Deep shadow seam with warm pale mortar chinking specks
    const chink = hash3(along, course, 41) > 0.64;
    base = chink ? 0x624b38 : 0x321c10;
  } else if (localY === 1) {
    base = 0x7c4824;
  } else if (localY === 2) {
    // Warm sunlit upper-mid crest of the round timber log
    base = 0xad6d3a;
  } else {
    // Top curve rolling into the crevice above
    base = 0x653a1d;
  }

  if (knot) base = 0x422412;
  if (courseTint > 0.03) base = mixColor(base, 0xc27e46, courseTint * 1.4);
  else if (courseTint < -0.03) base = mixColor(base, 0x4b2915, -courseTint * 1.4);

  return scaleColor(base, shadeMul * (1 + grain));
}

function logEndColor(localY, isCenter) {
  if (localY === 0) return 0x492a16;
  if (isCenter) return 0x764724;
  if (localY === 2) return 0xd9a468;
  return 0xbd834b;
}

function pineColor(x, y, z) {
  const r = hash3(x, y, z);
  if (r < 0.26) return 0x143826;
  if (r < 0.60) return 0x20573a;
  if (r < 0.86) return 0x2f744e;
  return 0x459162;
}

export function lodge(dot, light) {
  const grid = new Int32Array(SX * SY * SZ); // 0 = empty, else color + 1
  const kind = new Uint8Array(SX * SY * SZ); // 1 = snow, 2 = wood, 3 = stone, 4 = emissive, 5 = trim/foliage

  const idx = (x, y, z) => (x - MIN_X) + SX * ((z - MIN_Z) + SZ * (y - MIN_Y));
  const inBounds = (x, y, z) =>
    x >= MIN_X && x <= MAX_X && y >= MIN_Y && y <= MAX_Y && z >= MIN_Z && z <= MAX_Z;

  function set(x, y, z, color, k = 2) {
    x = x | 0; y = y | 0; z = z | 0;
    if (!inBounds(x, y, z)) return;
    const i = idx(x, y, z);
    grid[i] = (color & 0xffffff) + 1;
    kind[i] = k;
  }

  function clear(x, y, z) {
    x = x | 0; y = y | 0; z = z | 0;
    if (!inBounds(x, y, z)) return;
    const i = idx(x, y, z);
    grid[i] = 0;
    kind[i] = 0;
  }

  function get(x, y, z) {
    if (!inBounds(x, y, z)) return 0;
    return grid[idx(x, y, z)];
  }

  const BODY_W = 28;
  const BACK_Z = -20;
  const FRONT_Z = 14;
  const UPPER_Z = 19; // Classic overhanging alpine chalet gable over the porch!
  const PORCH_Z = 22;

  // =========================================================================
  // 1. STONE FOUNDATION & PORCH DECK (y = 0..5)
  // =========================================================================
  for (let y = 0; y <= 5; y++) {
    for (let x = -29; x <= 29; x++) {
      for (let z = -21; z <= PORCH_Z; z++) {
        const onOuterX = Math.abs(x) === 29 || (Math.abs(x) === 28 && y === 5);
        const onOuterZ = z === -21 || z === PORCH_Z || (z === FRONT_Z && y < 5);
        if (!onOuterX && !onOuterZ) continue;
        const mortar = (y % 2 === 0 && (x + z) % 4 === 0) || (y === 0 && hash3(x, y, z) > 0.74);
        const underPorch = z > FRONT_Z && y < 5 && Math.abs(x) < 26 && z === PORCH_Z;
        let c = stoneColor(x, y, z, mortar);
        if (underPorch) c = scaleColor(c, 0.78);
        set(x, y, z, c, 3);
      }
    }
  }

  // Timber lattice skirt beneath the front porch deck
  for (let y = 1; y <= 4; y++) {
    for (let x = -25; x <= 25; x++) {
      if (Math.abs(x) <= 8) continue;
      const isBeam = y === 4 || Math.abs(x) % 5 === 0;
      const c = isBeam ? 0x4b2c18 : ((x + y) % 2 === 0 ? 0x362012 : 0x26170e);
      set(x, y, PORCH_Z, c, 2);
    }
  }

  // Porch plank deck (y = 5, z = 14..22)
  for (let z = FRONT_Z; z <= PORCH_Z; z++) {
    for (let x = -28; x <= 28; x++) {
      const seam = z % 2 === 0;
      const plankVar = (hash3(Math.floor(x / 6), 5, z) - 0.5) * 0.14;
      let c = seam ? 0x5c371d : 0x7e4e2a;
      const depthFade = z < 17 ? 0.85 : 1.0;
      c = scaleColor(c, depthFade * (1 + plankVar));
      set(x, 5, z, c, 2);
      if (z >= 20 && Math.abs(x) >= 19 && hash3(x, 6, z) > 0.35) {
        set(x, 6, z, snowColor(x, 6, z, 0.06), 1);
      }
    }
  }

  // Front wooden porch steps (x in [-8, 8], z = 23..26)
  for (let x = -8; x <= 8; x++) {
    for (let z = 23; z <= 24; z++) {
      for (let y = 0; y <= 4; y++) {
        if (y < 3 && Math.abs(x) < 8 && z === 23) continue;
        const c = y === 4 ? (z === 24 ? 0x8f5b32 : 0x744725) : 0x4c2d17;
        set(x, y, z, c, 2);
      }
    }
    for (let z = 25; z <= 26; z++) {
      for (let y = 0; y <= 2; y++) {
        if (y < 2 && Math.abs(x) < 8 && z === 25) continue;
        const c = y === 2 ? (z === 26 ? 0x915d33 : 0x724523) : 0x492b16;
        set(x, y, z, c, 2);
      }
    }
    if (Math.abs(x) >= 6) {
      set(x, 5, 23, snowColor(x, 5, 23, 0.06), 1);
      set(x, 5, 24, snowColor(x, 5, 24, 0.10), 1);
      set(x, 3, 25, snowColor(x, 3, 25, 0.06), 1);
      set(x, 3, 26, snowColor(x, 3, 26, 0.10), 1);
    }
  }
  for (const sx of [-9, 9]) {
    for (let y = 0; y <= 4; y++) set(sx, y, 23, 0x452815, 2);
    for (let y = 0; y <= 3; y++) set(sx, y, 24, 0x452815, 2);
    for (let y = 0; y <= 2; y++) set(sx, y, 25, 0x452815, 2);
    for (let y = 0; y <= 1; y++) set(sx, y, 26, 0x452815, 2);
  }

  // =========================================================================
  // 2. TIMBER LOG WALLS (Ground Floor y = 6..32, Overhanging Chalet Gable y = 33..61)
  // =========================================================================
  // Ground-floor front wall (z = FRONT_Z, y = 6..32)
  for (let x = -BODY_W; x <= BODY_W; x++) {
    for (let y = 6; y <= 32; y++) {
      let shade = 0.98;
      if (y >= 28) shade *= 0.78; // Cozy shadow under overhanging chalet soffit
      if (x < -12) shade *= 0.92;
      set(x, y, FRONT_Z, logColor(x, y, FRONT_Z, 'x', shade), 2);
    }
  }

  // Overhanging upper chalet front gable wall (z = UPPER_Z, y = 33..61)
  for (let x = -BODY_W; x <= BODY_W; x++) {
    const maxY = Math.min(61, roofBaseY(x) - 1);
    for (let y = 33; y <= maxY; y++) {
      let shade = 1.02;
      const distToRoof = roofBaseY(x) - y;
      if (distToRoof <= 5) shade *= 0.76 + distToRoof * 0.04;
      if (x < -12) shade *= 0.93;
      set(x, y, UPPER_Z, logColor(x, y, UPPER_Z, 'x', shade), 2);
    }
  }

  // Porch ceiling soffit under overhanging upper gable (y = 33, z = FRONT_Z..UPPER_Z)
  for (let z = FRONT_Z; z <= UPPER_Z; z++) {
    for (let x = -BODY_W; x <= BODY_W; x++) {
      set(x, 33, z, z % 2 === 0 ? 0x3b2212 : 0x4a2b17, 2);
    }
  }

  // Side cheeks of the overhanging upper gable (x = ±BODY_W, z = FRONT_Z..UPPER_Z, y = 33..34)
  for (const xWall of [-BODY_W, BODY_W]) {
    const sideShade = xWall < 0 ? 0.78 : 0.94;
    for (let z = BACK_Z; z <= UPPER_Z; z++) {
      const yMin = z > FRONT_Z ? 32 : 6;
      const yMax = Math.min(34, roofBaseY(xWall) - 1);
      for (let y = yMin; y <= yMax; y++) {
        let shade = sideShade;
        if (y >= 30) shade *= 0.80;
        set(xWall, y, z, logColor(xWall, y, z, 'z', shade), 2);
      }
    }
  }

  // Back wall + back triangular gable (z = BACK_Z, y = 6..61)
  for (let x = -BODY_W; x <= BODY_W; x++) {
    const maxY = Math.min(61, roofBaseY(x) - 1);
    for (let y = 6; y <= maxY; y++) {
      let shade = 0.80;
      const distToRoof = roofBaseY(x) - y;
      if (distToRoof <= 5) shade *= 0.76 + distToRoof * 0.04;
      set(x, y, BACK_Z, logColor(x, y, BACK_Z, 'x', shade), 2);
    }
  }

  // Saddle-notch interlocking corner log ends (ground floor corners)
  for (let course = 0; course < 7; course++) {
    const y0 = 6 + course * 4;
    const protrudeX = (course % 2 === 0);
    for (let dy = 0; dy < 4; dy++) {
      const y = y0 + dy;
      if (y > 32) continue;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cz = sz > 0 ? FRONT_Z : BACK_Z;
          const cx = sx * BODY_W;
          if (protrudeX) {
            for (let d = 1; d <= 3; d++) {
              const x = cx + sx * d;
              const isEnd = d === 3;
              for (let dz = -1; dz <= 0; dz++) {
                const z = cz + (sz > 0 ? dz : -dz);
                const c = isEnd
                  ? logEndColor(dy, dy === 2 && dz === 0)
                  : logColor(x, y, z, 'x', sx < 0 ? 0.85 : 0.98);
                set(x, y, z, c, 2);
              }
            }
            if (dy === 3 && course < 6) {
              set(cx + sx * 2, y + 1, cz, snowColor(cx + sx * 2, y + 1, cz, 0.06), 1);
              set(cx + sx * 3, y + 1, cz, snowColor(cx + sx * 3, y + 1, cz, 0.10), 1);
            }
          } else {
            for (let d = 1; d <= 3; d++) {
              const z = cz + sz * d;
              const isEnd = d === 3;
              for (let dx = -1; dx <= 0; dx++) {
                const x = cx + (sx > 0 ? dx : -dx);
                const c = isEnd
                  ? logEndColor(dy, dy === 2 && dx === 0)
                  : logColor(x, y, z, 'z', sx < 0 ? 0.82 : 0.96);
                set(x, y, z, c, 2);
              }
            }
            if (dy === 3 && course < 6 && sz < 0) {
              set(cx, y + 1, cz - 2, snowColor(cx, y + 1, cz - 2, 0.04), 1);
              set(cx, y + 1, cz - 3, snowColor(cx, y + 1, cz - 3, 0.04), 1);
            }
          }
        }
      }
    }
  }

  // Decorative carved timber chalet frieze across the overhanging gable base (z = UPPER_Z + 1, y = 33..34)
  for (let x = -BODY_W; x <= BODY_W; x++) {
    set(x, 33, UPPER_Z + 1, 0x4c2d17, 2);
    set(x, 34, UPPER_Z + 1, (Math.abs(x) % 3 === 0) ? 0x764825 : 0x5d371c, 2);
  }

  // =========================================================================
  // 3. FRONT DOOR, WREATH & WARM PORCH LANTERN
  // =========================================================================
  for (let y = 6; y <= 27; y++) {
    for (const dx of [-7, -6, 6, 7]) {
      const outer = Math.abs(dx) === 7;
      set(dx, y, FRONT_Z + 1, outer ? 0x462815 : 0x5c361c, 2);
      set(dx, y, FRONT_Z, 0x3b2212, 2);
    }
  }
  for (let x = -8; x <= 8; x++) {
    set(x, 26, FRONT_Z + 1, 0x462815, 2);
    set(x, 27, FRONT_Z + 1, 0x5d371c, 2);
    set(x, 27, FRONT_Z + 2, 0x6f4323, 2);
  }

  for (let y = 6; y <= 25; y++) {
    for (let x = -5; x <= 5; x++) {
      const seam = (x + 5) % 2 === 0;
      let c = seam ? 0x3e2112 : 0x6a3b1f;
      if (y === 6 || y === 25) c = 0x351c0f;
      if ((y === 10 || y === 22) && x >= -5 && x <= -2) c = 0x24262b;
      set(x, y, FRONT_Z, c, 2);
    }
  }
  set(4, 14, FRONT_Z + 1, 0xebc056, 5);
  set(4, 15, FRONT_Z + 1, 0xc79234, 5);

  // Lit upper door window pane (x = -3..3, y = 18..23)
  for (let y = 18; y <= 23; y++) {
    for (let x = -3; x <= 3; x++) {
      if (x === 0 || y === 20) {
        set(x, y, FRONT_Z, 0x422414, 2);
      } else {
        const d = Math.hypot(x * 0.8, (y - 20.5) * 0.9) / 3.5;
        set(x, y, FRONT_Z, mixColor(0xfff6c4, 0xf29f38, clamp(d, 0, 1)), 4);
      }
    }
  }

  // Festive holly wreath on the front door
  for (let y = 11; y <= 16; y++) {
    for (let x = -3; x <= 3; x++) {
      const r = Math.hypot(x, y - 13.5);
      if (r >= 1.5 && r <= 3.1) {
        let c = pineColor(x, y, FRONT_Z + 1);
        if ((x === -2 && y === 15) || (x === 2 && y === 14) || (x === -1 && y === 12)) {
          c = 0xe22828;
        } else if ((x === 1 && y === 16) || (x === -2 && y === 13)) {
          c = 0xffe478;
        }
        set(x, y, FRONT_Z + 1, c, 5);
      }
    }
  }
  set(0, 11, FRONT_Z + 1, 0xe82a2e, 5);
  set(-1, 10, FRONT_Z + 1, 0xbc1e24, 5);
  set(1, 10, FRONT_Z + 1, 0xbc1e24, 5);

  // Hanging wrought-iron porch lantern beside front door (x = 9, y = 20..24, z = 16)
  set(9, 25, FRONT_Z + 1, 0x262930, 5);
  set(9, 25, FRONT_Z + 2, 0x262930, 5);
  set(9, 24, FRONT_Z + 2, 0x2e323b, 5);
  for (let y = 21; y <= 23; y++) {
    for (let dx = -1; dx <= 1; dx++) {
      const isCore = dx === 0 && y === 22;
      const isCorner = Math.abs(dx) === 1 && (y === 21 || y === 23);
      set(9 + dx, y, FRONT_Z + 2, isCorner ? 0x282c34 : (isCore ? 0xfff9d4 : 0xffd166), isCorner ? 5 : 4);
    }
  }
  set(9, 20, FRONT_Z + 2, 0x282c34, 5);

  // =========================================================================
  // 4. WARM GLOWING WINDOWS (Ground Front, Overhanging Attic Arch, Sides, Back)
  // =========================================================================
  function buildFrontWindow(cx, y0, y1, halfW, addShutters) {
    for (let y = y0; y <= y1; y++) {
      for (let x = cx - halfW; x <= cx + halfW; x++) {
        const isFrame = x === cx - halfW || x === cx + halfW || y === y0 || y === y1;
        const isMuntin = x === cx || y === Math.floor((y0 + y1) / 2);
        if (isFrame) {
          set(x, y, FRONT_Z + 1, 0x54321c, 2);
          set(x, y, FRONT_Z, 0x3b2212, 2);
        } else if (isMuntin) {
          set(x, y, FRONT_Z, 0x452715, 2);
        } else {
          const nx = (x - cx) / halfW;
          const ny = (y - (y0 + y1) * 0.45) / ((y1 - y0) * 0.55);
          const dist = Math.hypot(nx * 0.85, ny * 0.9);
          let col;
          if (dist < 0.36) col = mixColor(0xfffce4, 0xffe88c, dist / 0.36);
          else if (dist < 0.78) col = mixColor(0xffe88c, 0xf69e35, (dist - 0.36) / 0.42);
          else col = mixColor(0xf69e35, 0xc85c22, clamp((dist - 0.78) / 0.45, 0, 1));
          if (y >= y1 - 2 && Math.abs(x - cx) >= halfW - 2) {
            col = mixColor(col, 0x9e3521, 0.52);
          }
          set(x, y, FRONT_Z, col, 4);
        }
      }
    }

    // Thick projecting wooden window sill + plump snow pillow
    for (let x = cx - halfW - 1; x <= cx + halfW + 1; x++) {
      set(x, y0 - 1, FRONT_Z + 1, 0x4b2c18, 2);
      set(x, y0 - 1, FRONT_Z + 2, 0x643c21, 2);
      const edge = Math.abs(x - cx) === halfW + 1;
      set(x, y0, FRONT_Z + 2, snowColor(x, y0, FRONT_Z + 2, edge ? -0.04 : 0.12), 1);
      if (!edge && Math.abs(x - cx) <= halfW - 1) {
        set(x, y0 + 1, FRONT_Z + 2, snowColor(x, y0 + 1, FRONT_Z + 2, 0.16), 1);
      }
    }

    for (let x = cx - halfW - 1; x <= cx + halfW + 1; x++) {
      set(x, y1 + 1, FRONT_Z + 1, 0x5c361d, 2);
      set(x, y1 + 1, FRONT_Z + 2, 0x6e4223, 2);
    }

    // Cranberry-red alpine shutters with carved cream diamond emblems
    if (addShutters) {
      for (const side of [-1, 1]) {
        const sx0 = side < 0 ? cx - halfW - 3 : cx + halfW + 1;
        const sx1 = side < 0 ? cx - halfW - 1 : cx + halfW + 3;
        const midX = (sx0 + sx1) >> 1;
        const midY = (y0 + y1) >> 1;
        for (let y = y0; y <= y1; y++) {
          for (let x = sx0; x <= sx1; x++) {
            const border = x === sx0 || x === sx1 || y === y0 || y === y1;
            const cutout = x === midX && Math.abs(y - midY) <= 1;
            let c;
            if (cutout) c = 0xebd3ab;
            else if (border) c = 0x5e1a1c;
            else c = (y % 2 === 0) ? 0x942e30 : 0x7e2427;
            set(x, y, FRONT_Z + 1, c, 5);
          }
        }
      }
    }
  }

  buildFrontWindow(-18, 13, 24, 5, true);
  buildFrontWindow(18, 13, 24, 5, true);

  // Upper Overhanging Gable Arched Alpine Window (z = UPPER_Z, x in [-7, 7], y in [38, 50])
  // Sits proudly in front of the porch so it is 100% visible below the roof eave!
  for (let y = 38; y <= 51; y++) {
    const archTrim = y > 45 ? Math.floor((y - 45) * 1.05) : 0;
    const hw = 7 - archTrim;
    if (hw < 0) continue;
    for (let x = -hw; x <= hw; x++) {
      const isFrame = Math.abs(x) === hw || y === 38 || y >= 50;
      const isMuntin = x === 0 || y === 43;
      if (isFrame) {
        set(x, y, UPPER_Z + 1, 0x58341c, 2);
        set(x, y, UPPER_Z, 0x3c2312, 2);
      } else if (isMuntin) {
        set(x, y, UPPER_Z, 0x462815, 2);
      } else {
        const d = Math.hypot(x / 6.2, (y - 43.5) / 6.2);
        const col = d < 0.42
          ? mixColor(0xfffce6, 0xffe688, d / 0.42)
          : mixColor(0xffe688, 0xee912c, clamp((d - 0.42) / 0.62, 0, 1));
        set(x, y, UPPER_Z, col, 4);
      }
    }
  }
  // Small festive cranberry shutters flanking the attic window (y = 38..46)
  for (const side of [-1, 1]) {
    const sx0 = side < 0 ? -10 : 8;
    const sx1 = side < 0 ? -8 : 10;
    for (let y = 38; y <= 46; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const border = x === sx0 || x === sx1 || y === 38 || y === 46;
        const cutout = x === ((sx0 + sx1) >> 1) && y === 42;
        const c = cutout ? 0xebd3ab : (border ? 0x5e1a1c : (y % 2 === 0 ? 0x942e30 : 0x7d2326));
        set(x, y, UPPER_Z + 1, c, 5);
      }
    }
  }

  // Carved Alpine Gable Balcony / Flowerbox under the attic window (z = 20..22, y = 35..39)
  for (let x = -10; x <= 10; x++) {
    for (let z = UPPER_Z + 1; z <= UPPER_Z + 3; z++) {
      set(x, 35, z, z === UPPER_Z + 3 ? 0x6c4123 : 0x52301a, 2);
      if ((Math.abs(x) === 8 || Math.abs(x) === 3) && z <= UPPER_Z + 2) {
        set(x, 34, z, 0x412513, 2);
      }
    }
    for (let y = 36; y <= 38; y++) {
      const isPost = Math.abs(x) === 10 || Math.abs(x) === 5 || x === 0;
      const isRail = y === 38;
      if (isRail || isPost || (Math.abs(x) % 2 === 1 && y === 37)) {
        set(x, y, UPPER_Z + 3, isRail ? 0x704424 : 0x58341c, 2);
      }
    }
    // Fluffy snow + evergreen sprigs + tiny golden fairy lights on the balcony!
    set(x, 39, UPPER_Z + 3, snowColor(x, 39, UPPER_Z + 3, 0.14), 1);
    if (Math.abs(x) <= 8) {
      set(x, 36, UPPER_Z + 2, pineColor(x, 36, UPPER_Z + 2), 5);
      if (Math.abs(x) % 3 === 1) {
        set(x, 37, UPPER_Z + 2, 0xffdf6e, 4);
      } else {
        set(x, 37, UPPER_Z + 2, snowColor(x, 37, UPPER_Z + 2, 0.10), 1);
      }
    }
  }
  for (const bx of [-10, 10]) {
    for (let z = UPPER_Z + 1; z <= UPPER_Z + 2; z++) {
      set(bx, 38, z, 0x5e381e, 2);
      set(bx, 39, z, snowColor(bx, 39, z, 0.08), 1);
    }
  }

  // Side Wall Glowing Windows (x = ±28, z = -8..2, y = 14..24)
  for (const sx of [-1, 1]) {
    const wx = sx * BODY_W;
    const outX = wx + sx;
    for (let y = 14; y <= 24; y++) {
      for (let z = -8; z <= 2; z++) {
        const isFrame = z === -8 || z === 2 || y === 14 || y === 24;
        const isMuntin = z === -3 || y === 19;
        if (isFrame) {
          set(outX, y, z, 0x4c2d18, 2);
          set(wx, y, z, 0x3b2212, 2);
        } else if (isMuntin) {
          set(wx, y, z, 0x452715, 2);
        } else {
          const d = Math.hypot((z + 3) / 5, (y - 19) / 5);
          set(wx, y, z, mixColor(0xfff5c6, 0xee922d, clamp(d, 0, 1)), 4);
        }
      }
    }
    for (let z = -9; z <= 3; z++) {
      set(outX, 13, z, 0x56341c, 2);
      set(outX + sx, 13, z, 0x623b20, 2);
      set(outX + sx, 14, z, snowColor(outX + sx, 14, z, 0.08), 1);
    }
    for (const sz of [-10, -9, 3, 4]) {
      for (let y = 14; y <= 24; y++) {
        set(outX, y, sz, (y % 2 === 0) ? 0x8c2a2c : 0x722022, 5);
      }
    }
  }

  // Back Wall Cozy Window (z = BACK_Z, x = -5..5, y = 15..23)
  for (let y = 15; y <= 23; y++) {
    for (let x = -5; x <= 5; x++) {
      const isFrame = Math.abs(x) === 5 || y === 15 || y === 23;
      const isMuntin = x === 0 || y === 19;
      if (isFrame) set(x, y, BACK_Z - 1, 0x462815, 2);
      else if (isMuntin) set(x, y, BACK_Z, 0x3b2212, 2);
      else {
        const d = Math.hypot(x / 5, (y - 19) / 4.5);
        set(x, y, BACK_Z, mixColor(0xffeca4, 0xde8226, clamp(d, 0, 1)), 4);
      }
    }
  }

  // =========================================================================
  // 5. FRONT PORCH POSTS, X-RAILINGS, KNEE BRACES & FIREWOOD STACK
  // =========================================================================
  const postXs = [-26, -9, 9, 26];
  for (const px of postXs) {
    for (let y = 6; y <= 32; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let z = 21; z <= 22; z++) {
          const isBaseCap = y <= 7 || y >= 31;
          if (!isBaseCap && dx === -1 && Math.abs(px) === 26 && px > 0) continue;
          if (!isBaseCap && dx === 1 && Math.abs(px) === 26 && px < 0) continue;
          if (!isBaseCap && Math.abs(dx) === 1 && Math.abs(px) === 9 && (dx * px < 0)) continue;
          let c = z === 22 ? 0x804f29 : 0x5d371c;
          if (dx === -1) c = scaleColor(c, 0.85);
          if (isBaseCap) c = 0x492b16;
          set(px + dx, y, z, c, 2);
        }
      }
    }
  }

  // Porch Header Beam (x in [-28, 28], y = 31..33, z = 20..23)
  for (let x = -28; x <= 28; x++) {
    for (let y = 31; y <= 33; y++) {
      for (let z = 20; z <= 23; z++) {
        const c = y === 31 ? 0x432614 : (z === 23 ? 0x724524 : 0x5b351c);
        set(x, y, z, c, 2);
      }
    }
  }
  for (const sx of [-26, 26]) {
    for (let z = FRONT_Z + 1; z <= 21; z++) {
      for (let y = 31; y <= 33; y++) {
        set(sx, y, z, y === 31 ? 0x442614 : 0x60391d, 2);
        set(sx + (sx > 0 ? 1 : -1), y, z, 0x523019, 2);
      }
    }
  }

  // Diagonal Timber Knee Braces
  for (const px of postXs) {
    for (let step = 1; step <= 4; step++) {
      const y = 26 + step;
      if (px > -26) set(px - step, y, 22, 0x5c361c, 2);
      if (px < 26) set(px + step, y, 22, 0x673d20, 2);
    }
  }

  // Alpine X-Braced Porch Railings
  for (const [rx0, rx1] of [[-25, -10], [10, 25]]) {
    for (let x = rx0; x <= rx1; x++) {
      set(x, 7, 22, 0x4d2d18, 2);
      set(x, 13, 22, 0x6e4324, 2);
      if (hash3(x, 14, 22) > 0.14) {
        set(x, 14, 22, snowColor(x, 14, 22, 0.10), 1);
      }
      const local = (x - rx0) % 5;
      for (let y = 8; y <= 12; y++) {
        const dy = y - 8;
        if (local === 0 || dy === local || dy === 4 - local) {
          set(x, y, 22, local === 0 ? 0x5a351c : 0x6b4022, 2);
        }
      }
    }
  }
  for (const sx of [-26, 26]) {
    for (let z = FRONT_Z + 1; z <= 21; z++) {
      set(sx, 7, z, 0x4d2d18, 2);
      set(sx, 13, z, 0x6b4022, 2);
      set(sx, 14, z, snowColor(sx, 14, z, 0.08), 1);
      if (z % 2 === 1) {
        for (let y = 8; y <= 12; y++) set(sx, y, z, 0x5a351c, 2);
      }
    }
  }

  // Sheltered Split Firewood Stack on Left Porch
  for (let y = 6; y <= 10; y++) {
    const rowShrink = y >= 9 ? y - 8 : 0;
    for (let x = -23 + rowShrink; x <= -15 - rowShrink; x++) {
      for (let z = FRONT_Z + 1; z <= FRONT_Z + 3; z++) {
        const isEnd = z === FRONT_Z + 3;
        const logIdx = Math.floor((x + (y & 1)) / 2);
        const r = hash3(logIdx, y, 91);
        const c = isEnd
          ? (((x + y) % 2 === 0) ? (r > 0.5 ? 0xd4a068 : 0xbe8850) : 0x4e2d17)
          : 0x59341b;
        set(x, y, z, c, 2);
      }
    }
  }

  // =========================================================================
  // 6. PITCHED ALPINE GABLE ROOF, BARGEBOARDS, LAYERED SNOW & ICICLES
  // =========================================================================
  const ROOF_Z0 = -25;
  const ROOF_Z1 = 25;

  // Exposed dark walnut bargeboards & eave undersides (ONLY on visible edges/underside,
  // never as a thin sheet right beneath diagonal snow so zero brown ever bleeds through!)
  for (let z = ROOF_Z0; z <= ROOF_Z1; z++) {
    const isFrontBackFascia = z >= ROOF_Z1 - 2 || z <= ROOF_Z0 + 1;
    for (let x = -37; x <= 37; x++) {
      const ax = Math.abs(x);
      const isOuterEave = ax >= 29;
      if (!isFrontBackFascia && !isOuterEave) continue;
      const ry = roofBaseY(x);
      for (let dy = -1; dy <= 0; dy++) {
        const y = ry + dy;
        if (y < 0 || y > MAX_Y) continue;
        // On the top of the side eave (dy === 0), let snow occupy it instead of wood
        if (!isFrontBackFascia && dy === 0) continue;
        const isFrontEdge = z === ROOF_Z1 || z === ROOF_Z1 - 1;
        let c;
        if (isFrontEdge) {
          c = dy === 0 ? 0x5e381d : ((ax % 2 === 0) ? 0x7d4e2a : 0x462814);
        } else {
          const shingle = ((ax + (z >> 1)) % 3 === 0) ? 0x3b2214 : 0x4e2e1b;
          c = dy === -1 ? scaleColor(shingle, 0.78) : shingle;
        }
        set(x, y, z, c, 2);
      }
    }
  }

  // Alpine King-Post Truss & Carved Ridge Beam under front gable overhang (z = 23..25)
  for (let y = 53; y <= 61; y++) {
    set(0, y, 24, 0x6e4223, 2);
    set(0, y, 23, 0x523019, 2);
  }
  for (let x = -9; x <= 9; x++) {
    set(x, 53, 24, 0x6a4022, 2);
    set(x, 53, 23, 0x4e2d18, 2);
  }
  for (let d = 1; d <= 4; d++) {
    set(-d, 53 + d, 24, 0x5c361c, 2);
    set(d, 53 + d, 24, 0x5c361c, 2);
  }
  for (let z = UPPER_Z; z <= ROOF_Z1 + 1; z++) {
    set(0, 61, z, 0x5c361c, 2);
    set(0, 60, z, 0x422513, 2);
  }

  // Thick, Watertight, Multi-Layered Snow Blanket across the entire gable roof!
  for (let z = ROOF_Z0; z <= ROOF_Z1; z++) {
    for (let x = -38; x <= 38; x++) {
      const ax = Math.abs(x);
      const ry = roofBaseY(x);
      const thick = snowThickness(x, z);
      const yStart = ax === 38 ? ry : ry + 1;
      const yEnd = Math.min(MAX_Y, ry + thick);
      for (let y = yStart; y <= yEnd; y++) {
        const relH = y - ry;
        const isTop = y === yEnd;
        const isSecond = y === yEnd - 1;
        const isFrontLip = z === ROOF_Z1 && relH <= 2;
        const isOuterLip = ax >= 37 && relH <= 1;

        // Visible layered snowfall contour terraces across the roof pitch
        const waveVal = Math.sin(ax * 0.36 + Math.sin(z * 0.20) * 1.1);
        const strataEdge = isTop && Math.abs(waveVal - 0.15) < 0.24;
        const driftCrest = isTop && Math.sin(z * 0.22 + ax * 0.14) > 0.45;

        let bias = 0;
        if (isTop) bias += 0.14;
        else if (isSecond) bias += 0.04;
        else bias -= 0.08;
        if (strataEdge) bias -= 0.14;
        if (driftCrest) bias += 0.08;
        if (ax <= 3 && isTop) bias += 0.10;
        if (isFrontLip || isOuterLip) bias -= 0.20;

        set(x, y, z, snowColor(x, y, z, bias), 1);
      }
    }
  }

  // Sculpted scalloped snow overhang at front gable edge (z = 26) + left eave curl (x = -39)
  for (let x = -37; x <= 37; x++) {
    const ry = roofBaseY(x);
    if (Math.sin(x * 0.42) > -0.35) {
      const h = Math.sin(x * 0.26) > 0.15 ? 2 : 1;
      for (let dy = 1; dy <= h; dy++) {
        set(x, ry + dy, ROOF_Z1 + 1, snowColor(x, ry + dy, ROOF_Z1 + 1, dy === h ? 0.14 : -0.18), 1);
      }
    }
  }
  // Soft eave snow-drift lip along left eave (x = -39, establishes exact width = 78)
  for (let z = ROOF_Z0 + 2; z <= ROOF_Z1 - 2; z++) {
    if (Math.sin(z * 0.31) > -0.25) {
      const ry = roofBaseY(-38);
      set(-39, ry + 1, z, snowColor(-39, ry + 1, z, -0.06), 1);
      set(-39, ry, z, snowColor(-39, ry, z, -0.24), 1);
    }
  }

  // Glistening Icicles hanging from front gable & side eaves
  for (let x = -37; x <= 37; x++) {
    const r = hash3(x, 77, 25);
    if (Math.abs(x) < 4 || r < 0.72) continue;
    const len = r > 0.90 ? 4 : r > 0.82 ? 3 : 2;
    const ry = roofBaseY(x);
    for (let d = 1; d <= len; d++) {
      const y = ry - d;
      if (y <= 14) break;
      const icicleCol = d === 1 ? 0xe0f4ff : (d === len ? 0x86c0e8 : 0xb0dcf8);
      set(x, y, ROOF_Z1, icicleCol, 1);
    }
  }
  for (const sx of [-38, 38]) {
    for (let z = ROOF_Z0 + 2; z <= ROOF_Z1 - 2; z++) {
      const r = hash3(sx, 83, z);
      if (r < 0.76) continue;
      const len = r > 0.91 ? 4 : 2;
      const ry = roofBaseY(sx);
      for (let d = 1; d <= len; d++) {
        set(sx, ry - d, z, d === 1 ? 0xd6effe : 0x90c4e8, 1);
      }
    }
  }

  // =========================================================================
  // 7. CHUNKY ALPINE STONE CHIMNEY (left roof slope, rising cleanly to y = 73)
  // =========================================================================
  const CHIM_CX = -18;
  const CHIM_CZ = -6;

  for (let y = 38; y <= 71; y++) {
    const isFlaredBase = y <= 49;
    const isCrown = y === 69 || y === 70;
    const half = (isFlaredBase || isCrown) ? 4 : 3;
    for (let dx = -half; dx <= half; dx++) {
      for (let dz = -half; dz <= half; dz++) {
        const x = CHIM_CX + dx;
        const z = CHIM_CZ + dz;
        if (y < roofBaseY(x) - 1) continue;
        const inFlue = Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && y >= 50;
        if (inFlue) {
          if (y === 68) {
            set(x, y, z, (dx === 0 && dz === 0) ? 0x7c331c : 0x241d20, 4);
          } else if (y > 68) {
            clear(x, y, z);
          }
          continue;
        }
        const onShell = Math.abs(dx) === half || Math.abs(dz) === half || y >= 69;
        if (!onShell) continue;
        if (y === 71) {
          if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
          set(x, y, z, snowColor(x, y, z, 0.18), 1);
          if ((Math.abs(dx) === 3 || Math.abs(dz) === 3) && hash3(x, y, z) > 0.35) {
            set(x, 72, z, snowColor(x, 72, z, 0.22), 1);
          }
          continue;
        }
        const mortar = (y % 2 === 0 && (dx + dz) % 3 === 0);
        let c = stoneColor(x, y, z, mortar);
        if (isCrown) c = scaleColor(c, 1.08);
        set(x, y, z, c, 3);
      }
    }
  }

  // Terracotta chimney pot crowning the stone chimney at y = 73 (exact height = 74)
  for (let y = 70; y <= 73; y++) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const onRim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        if (!onRim || (Math.abs(dx) === 2 && Math.abs(dz) === 2)) continue;
        const x = CHIM_CX + dx;
        const z = CHIM_CZ + dz;
        const c = y === 73 ? 0xa86044 : (y === 72 ? 0x8b4a33 : 0x743c29);
        set(x, y, z, c, 3);
      }
    }
  }

  // Snug snowdrift banked on the upslope (+x) side of the chimney
  for (let z = CHIM_CZ - 4; z <= CHIM_CZ + 4; z++) {
    for (let x = CHIM_CX + 5; x <= CHIM_CX + 8; x++) {
      const ry = roofBaseY(x);
      const driftH = 7 - (x - (CHIM_CX + 4));
      for (let dy = 1; dy <= driftH; dy++) {
        set(x, ry + dy, z, snowColor(x, ry + dy, z, dy === driftH ? 0.16 : -0.02), 1);
      }
    }
  }

  // =========================================================================
  // 8. FESTIVE PINE GARLAND, CRIMSON BOWS & GLOWING FAIRY LIGHTS
  // =========================================================================
  const bulbPalette = [0xffe97d, 0xffad3b, 0xff4c5b, 0xfff6cf];

  function placeGarlandBlob(cx, cy, cz, stepIdx) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 1 && hash3(cx + dx, cy + dy, cz) > 0.45) continue;
        const x = cx + dx, y = cy + dy;
        if (dy === 1 && hash3(x, y, cz + 7) > 0.62) {
          set(x, y, cz, snowColor(x, y, cz, 0.12), 1);
        } else {
          set(x, y, cz, pineColor(x, y, cz), 5);
        }
      }
    }
    if (stepIdx % 4 === 2) {
      set(cx, cy, cz + 1, bulbPalette[(stepIdx >> 2) % bulbPalette.length], 4);
    }
  }

  function placeBow(cx, cy, cz) {
    set(cx, cy, cz, 0xec2b31, 5);
    set(cx - 1, cy + 1, cz, 0xd82329, 5);
    set(cx + 1, cy + 1, cz, 0xd82329, 5);
    set(cx - 1, cy, cz, 0xbc1c22, 5);
    set(cx + 1, cy, cz, 0xbc1c22, 5);
    set(cx - 1, cy - 1, cz, 0x9e161c, 5);
    set(cx + 1, cy - 1, cz, 0x9e161c, 5);
    set(cx - 1, cy - 2, cz, 0xbc1c22, 5);
    set(cx + 1, cy - 2, cz, 0xbc1c22, 5);
  }

  // A) Draped 3-Bay Front Porch Garland (z = 23..24)
  const porchSwags = [
    [-25, -9, 31.5, 3.6],
    [-9, 9, 31.5, 4.3],
    [9, 25, 31.5, 3.6],
  ];
  let gStep = 0;
  for (const [x0, x1, yTop, sag] of porchSwags) {
    const span = x1 - x0;
    for (let x = x0; x <= x1; x++) {
      const u = (x - x0) / span;
      const y = Math.round(yTop - Math.sin(u * Math.PI) * sag);
      placeGarlandBlob(x, y, 23, gStep++);
    }
  }
  for (const bx of postXs) {
    placeBow(bx, 31, 24);
  }

  // B) Upper Gable Eave Garland tracing cleanly under front rafters (x in [-24, 24], z = 24)
  let uStep = 0;
  for (let x = -24; x <= 24; x++) {
    const y = roofBaseY(x) - 2;
    placeGarlandBlob(x, y, 24, uStep++);
  }
  placeBow(0, 59, 25);
  set(0, 61, 25, 0xffe67a, 4);

  // =========================================================================
  // 9. GROUND SNOWDRIFTS BANKED AROUND THE STONE FOUNDATION
  // =========================================================================
  for (let x = -35; x <= 35; x++) {
    for (let z = -24; z <= 25; z++) {
      if (Math.abs(x) <= 28 && z >= -20 && z <= 22) continue;
      if (Math.abs(x) <= 9 && z >= 22) continue;
      const dx = Math.max(0, Math.abs(x) - 29);
      const dz = z < -21 ? (-21 - z) : (z > 22 ? z - 22 : 0);
      const dist = Math.hypot(dx, dz);
      if (dist > 5.5) continue;
      const noise = Math.sin(x * 0.29 + z * 0.37) * 1.1 + Math.cos(x * 0.17 - z * 0.23) * 0.7;
      const h = Math.round(3.4 - dist * 0.65 + noise);
      if (h < 0) continue;
      for (let y = 0; y <= h; y++) {
        if (get(x, y, z)) continue;
        set(x, y, z, snowColor(x, y, z, y === h ? 0.14 : -0.08), 1);
      }
    }
  }

  // =========================================================================
  // 10. WARM CANDLELIT BOUNCE ON NEARBY SNOW & TIMBER
  // =========================================================================
  const bounceSources = [
    [-18, 18, 16, 0xffb84d, 13, 0.34],
    [18, 18, 16, 0xffb84d, 13, 0.34],
    [0, 44, 21, 0xffc660, 14, 0.36],
    [9, 22, 16, 0xffcf6e, 14, 0.38],
    [0, 20, 16, 0xffbe55, 11, 0.28],
    [-29, 19, -3, 0xffb54c, 10, 0.28],
    [29, 19, -3, 0xffb54c, 10, 0.28],
  ];

  // =========================================================================
  // 11. EMIT ONLY VISIBLE SURFACE VOXELS (6-neighbor + sloped roof continuity)
  // =========================================================================
  for (let y = MIN_Y; y <= MAX_Y; y++) {
    for (let z = MIN_Z; z <= MAX_Z; z++) {
      for (let x = MIN_X; x <= MAX_X; x++) {
        const val = get(x, y, z);
        if (!val) continue;

        const k = kind[idx(x, y, z)];
        // Standard 6-neighbor interior occlusion check
        let enclosed =
          get(x - 1, y, z) && get(x + 1, y, z) &&
          get(x, y, z - 1) && get(x, y, z + 1) &&
          get(x, y + 1, z) && (y === MIN_Y || get(x, y - 1, z));

        // On 45-deg sloped snow surfaces, also keep immediate diagonal backing voxels
        // so point-sampled orthographic views stay 100% solid with zero diagonal cracks.
        if (enclosed && k === 1 && y >= 22) {
          if (!get(x - 1, y + 1, z) || !get(x + 1, y + 1, z)) {
            enclosed = false;
          }
        }
        if (enclosed) continue;

        let color = val - 1;
        if (k !== 4) {
          let warmT = 0;
          for (let s = 0; s < bounceSources.length; s++) {
            const src = bounceSources[s];
            const ddx = x - src[0], ddy = y - src[1], ddz = z - src[2];
            const r = src[4];
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 < r * r) {
              const f = 1 - Math.sqrt(d2) / r;
              warmT += f * f * src[5];
            }
          }
          if (warmT > 0.01) {
            const tint = k === 1 ? 0xffe2a8 : 0xffbe64;
            color = mixColor(color, tint, Math.min(warmT, k === 1 ? 0.36 : 0.42));
          }
        }

        dot(x, y, z, color);
      }
    }
  }

  // =========================================================================
  // 12. SCENE LIGHTS (warm window glows, porch lantern, garland & chimney)
  // =========================================================================
  light(-18, 18, 16, 0xffbd52, 22); // Left front window
  light(18, 18, 16, 0xffbd52, 22);  // Right front window
  light(0, 44, 21, 0xffc864, 24);   // Overhanging attic arched window
  light(4, 21, 17, 0xffd178, 24);   // Porch lantern & door window
  light(-17, 29, 25, 0xffb84d, 14); // Left porch garland glow
  light(0, 29, 25, 0xffc862, 15);   // Center porch garland glow
  light(17, 29, 25, 0xffb84d, 14);  // Right porch garland glow
  light(0, 58, 25, 0xffc25a, 16);   // Gable apex garland glow
  light(-30, 19, -3, 0xffb54c, 16); // Left side window glow
  light(30, 19, -3, 0xffb54c, 16);  // Right side window glow
  light(CHIM_CX, 73, CHIM_CZ, 0xff8a38, 10); // Warm hearth flue glow
}
