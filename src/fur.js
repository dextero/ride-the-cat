import * as THREE from 'three';

export const COAT_INDEX = {
  orange: 0,
  black: 1,
  calico: 2,
  tuxedo: 3,
  white: 4,
  silver: 5,
  siamese: 6,
  tortie: 7,
};

let cachedStrandTex = null;
let cachedNoiseTex = null;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Smooth periodic bilinear sampler on a [gridW x gridH] tileable grid.
 */
function samplePeriodicGrid(grid, gridW, gridH, u, v) {
  const gx = u * gridW;
  const gy = v * gridH;
  const x0 = gx | 0;
  const y0 = gy | 0;
  const x1 = x0 + 1 === gridW ? 0 : x0 + 1;
  const y1 = y0 + 1 === gridH ? 0 : y0 + 1;
  let tx = gx - x0;
  let ty = gy - y0;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const row0 = y0 * gridW;
  const row1 = y1 * gridW;
  const a = grid[row0 + x0];
  const b = grid[row0 + x1];
  const c = grid[row1 + x0];
  const d = grid[row1 + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

function makePeriodicGrid(gridW, gridH, rng) {
  const arr = new Float32Array(gridW * gridH);
  for (let i = 0; i < arr.length; i++) arr[i] = rng();
  return arr;
}

/**
 * Precomputes a seamless 512×512 RGBA8 Silky Fur Strand DataTexture ONCE on startup (~20ms).
 *   R = smooth tapered strand height [0..1] (long silky streaks -> clean tapered hair shafts on shell slice)
 *   G = coherent clump/lock-correlated hair ID [0..1] (zero raw white noise -> silky feathered coat borders!)
 *   B, A = smooth hair-scale micro-normal (nx, ny) encoded in [0..1]
 */
function getFurStrandTexture() {
  if (cachedStrandTex) return cachedStrandTex;

  const size = 512;
  const mask = size - 1;
  const count = size * size;
  const rng = createRng(90210);

  // Coherent periodic fields elongated along V (grooming direction) so hairs group into soft locks
  const clumpCoarse = makePeriodicGrid(14, 6, rng);
  const clumpMid = makePeriodicGrid(28, 12, rng);
  const bendGrid = makePeriodicGrid(6, 4, rng);

  // Precompute coherent lookup fields + Float32 accumulation buffers
  const clumpMap = new Float32Array(count);
  const bendMap = new Float32Array(count);
  const bufH = new Float32Array(count);
  const bufG = new Float32Array(count);
  const bufNX = new Float32Array(count);
  const bufNY = new Float32Array(count);

  const invSize = 1 / size;
  // Soft plush underfur baseline (completely smooth coherent clump field, zero sandy white noise)
  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const c =
        samplePeriodicGrid(clumpCoarse, 14, 6, u, v) * 0.65 +
        samplePeriodicGrid(clumpMid, 28, 12, u, v) * 0.35;
      const b = (samplePeriodicGrid(bendGrid, 6, 4, u, v) - 0.5) * 2.0;
      const idx = row + x;
      clumpMap[idx] = c;
      bendMap[idx] = b;
      bufH[idx] = 0.20 + c * 0.13;
      bufG[idx] = 0.28 + c * 0.44;
      bufNX[idx] = b * 0.08;
      bufNY[idx] = -0.14;
    }
  }

  // Three overlapping layers of sleek, elongated silky hair streaks along V:
  //   Layer 0: plush secondary down hairs (velvety body & gap-free lower coverage)
  //   Layer 1: sleek mid-coat silky hairs (coherent flowing locks)
  //   Layer 2: fine luminous guard hairs (delicate tapered outer wisps & fast outer-shell early discard)
  const layers = [
    { count: 5200, rxMin: 1.85, rxSpan: 1.25, ryMin: 8.5, rySpan: 6.5, hMin: 0.36, hSpan: 0.26, idJitter: 0.20 },
    { count: 4800, rxMin: 1.30, rxSpan: 0.85, ryMin: 11.5, rySpan: 8.5, hMin: 0.54, hSpan: 0.26, idJitter: 0.26 },
    { count: 2600, rxMin: 0.95, rxSpan: 0.60, ryMin: 13.0, rySpan: 10.5, hMin: 0.74, hSpan: 0.26, idJitter: 0.32 },
  ];

  const TWO_PI = Math.PI * 2;
  for (let l = 0; l < layers.length; l++) {
    const spec = layers[l];
    for (let s = 0; s < spec.count; s++) {
      const u0 = rng();
      const v0 = rng();
      const sampleIdx = (((v0 * size) | 0) & mask) * size + (((u0 * size) | 0) & mask);
      const bend = bendMap[sampleIdx];
      const clump = clumpMap[sampleIdx];

      // Gentle lock-streamline clustering so neighboring hairs lie together like brushed silk
      const lockShiftX = bend * 3.0 + Math.sin(u0 * TWO_PI * 10 + Math.sin(v0 * TWO_PI * 4) * 1.4) * 1.5;
      const lockShiftY = Math.cos(v0 * TWO_PI * 6) * 1.2;
      let fx = (u0 * size + lockShiftX) % size;
      if (fx < 0) fx += size;
      let fy = (v0 * size + lockShiftY) % size;
      if (fy < 0) fy += size;

      const rx = spec.rxMin + rng() * spec.rxSpan;
      const ry = spec.ryMin + rng() * spec.rySpan;
      const invRy = 1 / ry;
      const peakHeight = spec.hMin + rng() * spec.hSpan;

      // Coherent clump-anchored strand ID: neighboring hairs share lock warmth/feathering
      let strandId = 0.16 + clump * 0.68 + (rng() - 0.5) * spec.idJitter;
      if (strandId < 0.04) strandId = 0.04;
      else if (strandId > 0.96) strandId = 0.96;

      const curveAmt = bend * 1.4;
      const minY = Math.floor(fy - ry);
      const maxY = Math.ceil(fy + ry);

      for (let py = minY; py <= maxY; py++) {
        const dy = (py - fy) * invRy;
        const dy2 = dy * dy;
        if (dy2 >= 1.0) continue;

        const rootY = Math.sqrt(1.0 - dy2);
        const along = rootY * (0.56 + 0.44 * rootY); // fast smooth ~pow(1-dy^2, 0.72)
        // Taper gracefully narrower toward the silky hair tip (+dy)
        const effRx = rx * (0.34 + 0.66 * rootY) * (1.0 - 0.14 * dy);
        if (effRx < 0.25) continue;

        const invEffRx = 1 / effRx;
        const rowCx = fx + curveAmt * (dy2 - 0.35);
        const minX = Math.floor(rowCx - effRx);
        const maxX = Math.ceil(rowCx + effRx);

        const rowOffset = (py & mask) * size;
        const peakAlong = peakHeight * along;
        const nyVal = dy * 0.52 - 0.12;

        for (let px = minX; px <= maxX; px++) {
          const dx = (px - rowCx) * invEffRx;
          const dx2 = dx * dx;
          if (dx2 >= 1.0) continue;

          // Smooth rounded hair shaft cross-section -> silky tapered shell slices
          const cross = 1.0 - dx2;
          const crossProfile = Math.sqrt(cross) * (0.72 + 0.28 * cross); // fast smooth ~pow(cross, 0.62)
          const hVal = peakAlong * crossProfile;
          const idx = rowOffset + (px & mask);

          const curH = bufH[idx];
          const delta = hVal - curH;
          if (delta > -0.055) {
            let t = (delta + 0.055) * 8.0;
            if (t > 1.0) t = 1.0;
            const w = t * t * (3.0 - 2.0 * t);
            if (hVal > curH) bufH[idx] = hVal;
            bufG[idx] += (strandId - bufG[idx]) * w;
            bufNX[idx] += (dx * 0.82 - bufNX[idx]) * w;
            bufNY[idx] += (nyVal - bufNY[idx]) * w;
          }
        }
      }
    }
  }

  // Subtle 3-tap directional anti-aliasing along V (hair flow axis) eliminates close-up texel grain
  // while keeping crisp parallel silky hair separation across U.
  const data = new Uint8Array(count * 4);
  for (let y = 0; y < size; y++) {
    const yPrev = ((y - 1) & mask) * size;
    const yCur = y * size;
    const yNext = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const iP = yPrev + x;
      const iC = yCur + x;
      const iN = yNext + x;

      const h = bufH[iP] * 0.08 + bufH[iC] * 0.84 + bufH[iN] * 0.08;
      const g = bufG[iP] * 0.14 + bufG[iC] * 0.72 + bufG[iN] * 0.14;
      const nx = bufNX[iP] * 0.14 + bufNX[iC] * 0.72 + bufNX[iN] * 0.14;
      const ny = bufNY[iP] * 0.14 + bufNY[iC] * 0.72 + bufNY[iN] * 0.14;

      const out = iC * 4;
      data[out] = Math.max(0, Math.min(255, Math.round(h * 255)));
      data[out + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      data[out + 2] = Math.max(0, Math.min(255, Math.round(128 + nx * 108)));
      data[out + 3] = Math.max(0, Math.min(255, Math.round(128 + ny * 108)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedStrandTex = tex;
  return tex;
}

/**
 * Precomputes a seamless 128×128 multi-octave tileable smooth noise DataTexture for ultra-fast
 * hardware-interpolated 3D biological coat markings in GLSL (~3ms startup):
 *   R, G = smooth macro biological patch fields (Calico patches, broad tabby warp)
 *   B    = medium organic cloud / mottling field (stripe modulation, Siamese/Tortie clouds)
 *   A    = finer organic brindle / ticking field (Tortoiseshell marbling, subtle agouti clouding)
 */
function getSeamlessNoiseTexture() {
  if (cachedNoiseTex) return cachedNoiseTex;

  const size = 128;
  const invSize = 1 / size;
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(314159);

  const channelSpecs = [
    [
      { g: 6, w: 0.62 },
      { g: 12, w: 0.26 },
      { g: 24, w: 0.12 },
    ],
    [
      { g: 6, w: 0.62 },
      { g: 12, w: 0.26 },
      { g: 24, w: 0.12 },
    ],
    [
      { g: 10, w: 0.55 },
      { g: 20, w: 0.30 },
      { g: 40, w: 0.15 },
    ],
    [
      { g: 16, w: 0.50 },
      { g: 32, w: 0.35 },
      { g: 48, w: 0.15 },
    ],
  ];

  const chBuf = new Float32Array(size * size);
  for (let ch = 0; ch < 4; ch++) {
    const octaves = channelSpecs[ch].map((o) => ({
      g: o.g,
      w: o.w,
      arr: makePeriodicGrid(o.g, o.g, rng),
    }));

    let minV = 1.0;
    let maxV = 0.0;
    for (let y = 0; y < size; y++) {
      const v = y * invSize;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * invSize;
        let val = 0;
        for (let k = 0; k < octaves.length; k++) {
          const oct = octaves[k];
          val += samplePeriodicGrid(oct.arr, oct.g, oct.g, u, v) * oct.w;
        }
        chBuf[row + x] = val;
        if (val < minV) minV = val;
        if (val > maxV) maxV = val;
      }
    }

    const invSpan = maxV > minV + 1e-5 ? 1.0 / (maxV - minV) : 1.0;
    for (let i = 0; i < size * size; i++) {
      const norm = (chBuf[i] - minV) * invSpan;
      data[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(norm * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedNoiseTex = tex;
  return tex;
}

const FUR_VERTEX_SHADER = /* glsl */ `
attribute vec3 aCatPos;
attribute vec3 aFurFlow;
attribute float aFurLen;
attribute float aShellH;
#ifdef IS_TAIL
attribute vec3 aTailCoord;
uniform vec3 uTailPos[8];
uniform vec3 uTailRight[8];
uniform vec3 uTailUp[8];
uniform vec3 uTailForward[8];
#endif

uniform float uFurHeight;
uniform float uCombStrength;
uniform float uTime;
uniform float uPetWave;
uniform float uZoomies;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying vec3 vCatPos;
varying vec2 vStrandUv;
varying float vShellH;
varying float vFogDepth;

#ifdef IS_TAIL
void sampleTailFrame(float s, out vec3 center, out vec3 rightV, out vec3 upV, out vec3 fwdV) {
  float scaled = clamp(s, 0.0, 1.0) * 7.0;
  int idx = int(floor(scaled));
  int idxNext = min(idx + 1, 7);
  float frac = scaled - float(idx);

  vec3 p0 = uTailPos[0]; vec3 p1 = uTailPos[0];
  vec3 r0 = uTailRight[0]; vec3 r1 = uTailRight[0];
  vec3 u0 = uTailUp[0]; vec3 u1 = uTailUp[0];
  vec3 f0 = uTailForward[0]; vec3 f1 = uTailForward[0];

  for (int i = 0; i < 8; i++) {
    if (i == idx) {
      p0 = uTailPos[i]; r0 = uTailRight[i]; u0 = uTailUp[i]; f0 = uTailForward[i];
    }
    if (i == idxNext) {
      p1 = uTailPos[i]; r1 = uTailRight[i]; u1 = uTailUp[i]; f1 = uTailForward[i];
    }
  }
  center = mix(p0, p1, frac);
  rightV = normalize(mix(r0, r1, frac));
  upV = normalize(mix(u0, u1, frac));
  fwdV = normalize(mix(f0, f1, frac));
}
#endif

void main() {
  float h = aShellH;
  vShellH = h;
  vStrandUv = uv;
  vCatPos = aCatPos;

  vec3 pos = position;
  vec3 norm = normalize(normal);
  vec3 flow = normalize(aFurFlow);

  #ifdef IS_TAIL
    vec3 tCenter, tRight, tUp, tFwd;
    sampleTailFrame(aTailCoord.z, tCenter, tRight, tUp, tFwd);
    pos = tCenter + tRight * aTailCoord.x + tUp * aTailCoord.y;
    norm = normalize(tRight * normal.x + tUp * normal.y + tFwd * normal.z);
    flow = normalize(tRight * aFurFlow.x + tUp * aFurFlow.y + tFwd * aFurFlow.z);
  #endif

  float petWave = sin(aCatPos.z * 8.5 - uTime * 8.0) * 0.72 + sin(aCatPos.z * 14.0 - uTime * 11.5) * 0.28;
  float petRipple = uPetWave * petWave * 0.0085 * h;
  float zoomPuff = 1.0 + uZoomies * 0.22;

  float localHeight = uFurHeight * aFurLen * zoomPuff;
  vec3 combedOffset = norm * (h * localHeight)
                    + flow * (h * h * localHeight * uCombStrength + petRipple);
  pos += combedOffset;

  vec4 localPos = vec4(pos, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;

  mat3 normalMat = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    normalMat = normalMat * mat3(instanceMatrix);
  #endif
  vWorldNormal = normalize(normalMat * norm);
  vWorldTangent = normalize(normalMat * flow);

  vec4 mvPosition = viewMatrix * worldPos;
  vFogDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FUR_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uStrandMap;
uniform sampler2D uNoiseMap;
uniform int uCoatId;
uniform vec2 uTileScale;
uniform float uIsTail;
uniform float uIsBase;
uniform float uShellCount;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;
uniform vec3 uAmbientColor;
uniform float uAmbientIntensity;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uSunbeamBoost;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying vec3 vCatPos;
varying vec2 vStrandUv;
varying float vShellH;
varying float vFogDepth;

// Fast hardware-filtered 3D-projected noise via a single 2D texture fetch
vec4 fastNoise3(vec3 p) {
  return texture2D(uNoiseMap, p.xz * 0.22 + vec2(p.y * 0.18, -p.y * 0.14));
}

vec3 evaluateCoatColor(vec3 catPos, float clumpId, float strandHeight, float tipFactor, int coatId, float isTail) {
  // Coherent directional hair-lock feathering (linear along grooming flow — zero trig wrapping or stipple!)
  float clumpBias = clumpId - 0.5;
  float tipFeather = (strandHeight - 0.5) * 0.012;
  vec3 p = catPos + vec3(clumpBias * 0.014, clumpBias * 0.008, -clumpBias * 0.030 - tipFeather);

  vec4 nLow = fastNoise3((p + vec3(4.5, 0.0, 1.5)) * 1.22);
  vec4 nHi = fastNoise3(p * 2.75 + vec3(2.3, 1.7, 4.1));
  vec3 warp = (nLow.xyz - 0.5) * 0.21 + (nHi.xyz - 0.5) * 0.055;
  vec3 wp = p + warp;

  // Agouti hair-shaft banding: soft rich root -> luminous banded mid-shaft -> delicate ticked tip
  float agoutiMid = sin(clamp(tipFactor, 0.0, 1.0) * 3.14159265);
  float agoutiTip = smoothstep(0.42, 1.0, tipFactor);
  float hairTone = clumpBias * 0.16 + (nHi.a - 0.5) * 0.08;

  // Organic mackerel tabby markings: sweeping flank ribs + dorsal spine + symmetrical crown 'M' + ringed tail
  float flankDrop = smoothstep(0.06, 0.44, abs(wp.x));
  float ribWave = sin(wp.z * 11.2 - flankDrop * 2.25 + warp.x * 2.4);
  float ribStripe = smoothstep(0.14, 0.72, ribWave);
  float mottle = nLow.b * 0.55 + nHi.a * 0.45;
  ribStripe *= smoothstep(0.10, 0.54, mottle + 0.28);

  float dorsal = smoothstep(0.17, 0.025, abs(wp.x)) * smoothstep(-1.05, 0.76, p.z) * smoothstep(0.36, 0.78, p.y);
  float onHead = smoothstep(0.54, 0.88, p.z);
  float crownSpan = smoothstep(0.32, 0.04, abs(wp.x));
  float crownCurve = abs(wp.x) * 33.0 - smoothstep(0.70, 1.18, wp.z) * 4.2 + warp.y * 1.45;
  float crownLines = smoothstep(0.18, 0.74, cos(crownCurve)) * crownSpan;

  float tailRings = smoothstep(0.08, 0.64, sin(p.z * 20.0 + warp.x * 1.3));
  float tailTipDark = smoothstep(-1.78, -2.02, p.z);

  float tabby = max(ribStripe, dorsal * 0.88);
  tabby = mix(tabby, max(crownLines * 0.86, dorsal * 0.74), onHead);
  tabby = mix(tabby, max(tailRings * 0.90, tailTipDark * 0.88), isTail);

  float bellyMask = smoothstep(0.48, 0.24, p.y) * smoothstep(0.26, 0.0, abs(p.x) - 0.14);
  float chestBib = smoothstep(0.48, 0.86, p.z) * smoothstep(0.68, 0.34, p.y) * smoothstep(0.32, 0.08, abs(wp.x));
  float chinCream = smoothstep(0.96, 1.20, p.z) * smoothstep(0.96, 0.78, p.y) * smoothstep(0.24, 0.05, abs(wp.x));

  if (coatId == 0) {
    // Orange Tabby — warm agouti marmalade with sunlit honey mid-shafts & toasted cinnamon stripes
    vec3 gingerRoot = vec3(0.72, 0.34, 0.105);
    vec3 gingerMid = vec3(0.88, 0.49, 0.175);
    vec3 gingerTip = vec3(0.97, 0.71, 0.37);
    vec3 gingerStripe = vec3(0.46, 0.175, 0.042);
    vec3 stripeTip = vec3(0.60, 0.25, 0.075);
    vec3 creamBelly = vec3(0.96, 0.88, 0.75);

    vec3 agouti = mix(gingerRoot, gingerMid, clamp(0.38 + agoutiMid * 0.48 + hairTone, 0.0, 1.0));
    agouti = mix(agouti, gingerTip, clamp(agoutiTip * 0.42 + clumpBias * 0.18, 0.0, 1.0));
    vec3 stripeCol = mix(gingerStripe, stripeTip, agoutiTip * 0.35 + max(0.0, clumpBias) * 0.16);

    vec3 col = mix(agouti, stripeCol, tabby * 0.86);
    float lightZone = max(bellyMask * 0.72, max(chestBib * 0.58, chinCream * 0.55));
    col = mix(col, creamBelly, lightZone);
    return col;
  } else if (coatId == 1) {
    // Black Cat — deep velvety obsidian with warm espresso mid-shafts & faint ghost-tabby shimmer
    vec3 obsidianRoot = vec3(0.055, 0.055, 0.068);
    vec3 obsidianBody = vec3(0.082, 0.078, 0.092);
    vec3 espressoTip = vec3(0.148, 0.128, 0.126);

    float ghost = tabby * 0.14;
    vec3 col = mix(obsidianRoot, obsidianBody, clamp(0.35 + agoutiMid * 0.45 + mottle * 0.20, 0.0, 1.0));
    col = mix(col, espressoTip, clamp(agoutiTip * 0.48 + clumpBias * 0.24 - ghost, 0.0, 1.0));
    return col;
  } else if (coatId == 2) {
    // Calico — snow-cream plush pelt with large silky-feathered ginger-tabby & velvety charcoal patches
    vec3 creamRoot = vec3(0.87, 0.83, 0.77);
    vec3 creamTip = vec3(0.97, 0.945, 0.90);
    vec3 cream = mix(creamRoot, creamTip, clamp(0.45 + agoutiTip * 0.42 + hairTone * 0.35, 0.0, 1.0));

    // Soft clump-feathered biological patch boundaries (silky overlapping locks, zero stipple!)
    float patchFeather = (nHi.b - 0.5) * 0.14 + clumpBias * 0.072 + (strandHeight - 0.5) * 0.028;
    float oMask = smoothstep(0.51, 0.63, nLow.r + patchFeather);
    float bMask = smoothstep(0.54, 0.66, nLow.g + patchFeather);

    vec3 orangeBase = mix(vec3(0.84, 0.44, 0.155), vec3(0.54, 0.22, 0.062), tabby * 0.52);
    orangeBase = mix(orangeBase, vec3(0.95, 0.67, 0.34), agoutiTip * 0.30 + max(0.0, clumpBias) * 0.14);

    vec3 blackPatch = mix(vec3(0.072, 0.070, 0.082), vec3(0.145, 0.132, 0.138), clamp(agoutiTip * 0.42 + clumpBias * 0.18, 0.0, 1.0));

    vec3 col = mix(cream, orangeBase, oMask);
    col = mix(col, blackPatch, bMask);
    float whiteKeep = max(chestBib * 0.86, max(bellyMask * 0.62, chinCream * 0.72));
    col = mix(col, cream, whiteKeep);
    return col;
  } else if (coatId == 3) {
    // Tuxedo — sleek glossy black with silky-feathered white chest bib, belly & paws
    vec3 blackCol = mix(
      vec3(0.065, 0.068, 0.082),
      vec3(0.152, 0.154, 0.172),
      clamp(agoutiTip * 0.44 + clumpBias * 0.20 + mottle * 0.12, 0.0, 1.0)
    );
    vec3 whiteCol = mix(
      vec3(0.87, 0.855, 0.825),
      vec3(0.975, 0.965, 0.94),
      clamp(0.45 + agoutiTip * 0.44 + hairTone * 0.30, 0.0, 1.0)
    );
    float bib = smoothstep(0.40, 0.78, p.z) * smoothstep(0.68, 0.36, p.y) * smoothstep(0.29, 0.11, abs(wp.x));
    float bellyWhite = smoothstep(0.39, 0.22, p.y) * smoothstep(0.23, 0.06, abs(wp.x));
    float pawSocks = smoothstep(0.25, 0.10, p.y);
    float hachiChin = smoothstep(0.95, 1.18, p.z) * smoothstep(0.95, 0.78, p.y) * smoothstep(0.22, 0.06, abs(wp.x));
    float whiteField = max(max(bib, bellyWhite), max(pawSocks, hachiChin * 0.85));
    float whiteMask = smoothstep(0.34, 0.56, whiteField + clumpBias * 0.075 + (strandHeight - 0.5) * 0.025);
    return mix(blackCol, whiteCol, whiteMask);
  } else if (coatId == 4) {
    // White Cat — luminous pearl-white with warm champagne-ivory shadowed undercoat depth
    vec3 warmUnder = vec3(0.86, 0.83, 0.79);
    vec3 silkyMid = vec3(0.955, 0.94, 0.915);
    vec3 pearlTip = vec3(0.995, 0.99, 0.975);
    vec3 col = mix(warmUnder, silkyMid, clamp(0.38 + agoutiMid * 0.42 + mottle * 0.16, 0.0, 1.0));
    col = mix(col, pearlTip, clamp(agoutiTip * 0.58 + clumpBias * 0.18, 0.0, 1.0));
    return col;
  } else if (coatId == 5) {
    // Silver Tabby — frosted pewter-silver agouti with crisp charcoal mackerel stripes & crown markings
    vec3 silverRoot = vec3(0.56, 0.59, 0.64);
    vec3 silverMid = vec3(0.72, 0.75, 0.80);
    vec3 silverTip = vec3(0.88, 0.90, 0.93);
    vec3 charcoal = vec3(0.175, 0.195, 0.235);
    vec3 charcoalTip = vec3(0.26, 0.285, 0.33);
    vec3 paleBelly = vec3(0.88, 0.90, 0.925);

    vec3 agouti = mix(silverRoot, silverMid, clamp(0.40 + agoutiMid * 0.44 + hairTone, 0.0, 1.0));
    agouti = mix(agouti, silverTip, clamp(agoutiTip * 0.46 + clumpBias * 0.18, 0.0, 1.0));
    vec3 stripeCol = mix(charcoal, charcoalTip, agoutiTip * 0.34);

    vec3 col = mix(agouti, stripeCol, tabby * 0.84);
    float lightZone = max(bellyMask * 0.68, max(chestBib * 0.52, chinCream * 0.50));
    col = mix(col, paleBelly, lightZone);
    return col;
  } else if (coatId == 6) {
    // Siamese — velvety temperature-gradient colorpoint (warm ivory cream -> toasted fawn spine -> seal chocolate points)
    vec3 creamBody = vec3(0.93, 0.885, 0.80);
    vec3 creamTip = vec3(0.965, 0.93, 0.865);
    vec3 toastedBack = vec3(0.75, 0.66, 0.54);
    vec3 sealRoot = vec3(0.18, 0.125, 0.098);
    vec3 sealTip = vec3(0.28, 0.21, 0.165);

    vec3 baseCream = mix(creamBody, creamTip, agoutiTip * 0.35 + max(0.0, clumpBias) * 0.12);
    float backToast = smoothstep(0.52, 0.96, p.y) * smoothstep(0.38, 0.0, abs(p.x)) * smoothstep(-0.95, 0.60, p.z) * 0.58;
    vec3 col = mix(baseCream, toastedBack, clamp(backToast + mottle * 0.14, 0.0, 0.78));

    // Smooth generous seal-point temperature gradients across ears, facial diamond mask, paws, and tail
    float earPoint = smoothstep(1.10, 1.28, p.y) * smoothstep(0.60, 0.96, p.z) * smoothstep(0.05, 0.17, abs(p.x));
    float maskCore = smoothstep(0.98, 1.24, p.z) * smoothstep(0.30, 0.05, abs(wp.x)) * smoothstep(1.22, 0.92, p.y);
    float pawPoint = smoothstep(0.40, 0.10, p.y);
    float tailPoint = isTail * smoothstep(-0.88, -1.36, p.z);
    float pointRaw = max(max(earPoint, maskCore), max(pawPoint, tailPoint));
    float pointMask = smoothstep(0.10, 0.84, pointRaw + warp.x * 0.09 + clumpBias * 0.065);

    vec3 sealCol = mix(sealRoot, sealTip, clamp(agoutiTip * 0.42 + clumpBias * 0.16, 0.0, 1.0));
    col = mix(col, sealCol, pointMask);
    return col;
  } else {
    // Tortoiseshell — finely blended brushed brindle marbling of velvety espresso, burnished copper & honey-gold
    float brindle =
      0.48 +
      (nLow.b - 0.5) * 0.56 +
      (nHi.r - 0.5) * 0.62 +
      (nHi.a - 0.5) * 0.44 +
      clumpBias * 0.34 +
      (strandHeight - 0.5) * 0.10;

    vec3 dark = mix(vec3(0.085, 0.072, 0.068), vec3(0.15, 0.122, 0.108), agoutiTip * 0.40);
    vec3 copper = mix(vec3(0.68, 0.32, 0.10), vec3(0.80, 0.42, 0.14), agoutiMid * 0.45);
    vec3 gold = mix(vec3(0.88, 0.59, 0.24), vec3(0.96, 0.74, 0.38), agoutiTip * 0.48);

    vec3 col = mix(dark, copper, smoothstep(0.40, 0.60, brindle));
    col = mix(col, gold, smoothstep(0.62, 0.84, brindle));
    // Subtle ginger-tabby modulation inside lighter copper/gold patches
    col = mix(col, col * 0.80, tabby * smoothstep(0.45, 0.70, brindle) * 0.35);
    return col;
  }
}

void main() {
  float h = vShellH;
  vec4 strand = texture2D(uStrandMap, vStrandUv * uTileScale);
  float strandHeight = strand.r;
  float clumpId = strand.g;

  float alpha = 1.0;
  float strandTip = h;
  float effH = h;

  if (uIsBase < 0.5) {
    // Smooth adaptive alpha feathering: slightly wider edge on 4-5 software shells so zero slicing appears
    float edge = uShellCount < 7.0 ? 0.135 : 0.105;
    alpha = smoothstep(h - edge, h + edge, strandHeight);
    alpha = clamp(alpha + smoothstep(0.30, 0.0, h) * 0.42, 0.0, 1.0);
    alpha *= mix(1.0, 0.86, smoothstep(0.72, 1.0, h));
    // Early discard BEFORE coat pattern fetches and lighting math!
    if (alpha < 0.06) discard;
    strandTip = clamp(h / max(strandHeight, 0.28), 0.0, 1.0);
    effH = clamp(mix(0.30, 1.0, h) * (0.86 + 0.14 * strandHeight), 0.24, 1.0);
  } else {
    // Seamless undercoat-to-shell continuity:
    // If mesh has 0 shells (e.g., software-mode legs), render full plush surface depth;
    // otherwise smoothly match the root-to-lower-mid fur bed directly beneath shell 0.
    if (uShellCount < 0.5) {
      strandTip = clamp(strandHeight * 0.85, 0.0, 1.0);
      effH = 0.54 + strandHeight * 0.42;
    } else {
      strandTip = strandHeight * 0.38;
      effH = mix(0.24, 0.48, strandHeight);
    }
  }

  vec3 rawSrgb = evaluateCoatColor(vCatPos, clumpId, strandHeight, strandTip, uCoatId, uIsTail);
  // Convert perceptual sRGB coat palette into physical linear RGB before lighting & ACES tone mapping
  vec3 albedo = pow(max(rawSrgb, vec3(0.0005)), vec3(2.2));

  // Safe orthonormal tangent frame (guards against NaN at poles/ear tips where flow || N)
  vec3 N = normalize(vWorldNormal);
  vec3 rawT = vWorldTangent - N * dot(vWorldTangent, N);
  float tLen = length(rawT);
  vec3 T = tLen > 0.001
    ? rawT / tLen
    : normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 B = normalize(cross(N, T));

  // Smooth tactile hair-scale micro-normal perturbation (matched seamlessly between base & shells)
  vec2 microN = (strand.ba * 2.0 - 1.0) * (0.34 + 0.34 * effH);
  vec3 hairN = normalize(N + B * microN.x + T * microN.y * 0.42);

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Velvety wrap-diffuse lighting (soft fur multi-scattering)
  float ndl = dot(hairN, L);
  float wrapDiff = clamp((ndl + 0.52) / 1.52, 0.0, 1.0);
  float sunFactor = wrapDiff * uSunIntensity * (0.43 + uSunbeamBoost * 0.14);

  // Hemisphere + warm room ambient
  float hemiBlend = hairN.y * 0.5 + 0.5;
  vec3 hemiLight = mix(uHemiGround, uHemiSky, hemiBlend) * uHemiIntensity * 0.58;
  vec3 ambLight = uAmbientColor * uAmbientIntensity * 0.48;

  // Dual-lobe Kajiya-Kay anisotropic silky hair sheen along the grooming flow:
  //   Modulated by sun-facing normal alignment & soft half-vector dome so sheen hugs curved sunlit silk
  //   rather than flooding flatly wherever T is perpendicular to H (e.g. steep downward neck views).
  vec3 H = normalize(L + V);
  float lockShift = (clumpId - 0.5) * 0.14;
  vec3 T1 = normalize(T + hairN * (0.24 + lockShift));
  vec3 T2 = normalize(T + hairN * (-0.10 + lockShift * 0.7));
  float sinTH1 = sqrt(max(0.0, 1.0 - dot(T1, H) * dot(T1, H)));
  float sinTH2 = sqrt(max(0.0, 1.0 - dot(T2, H) * dot(T2, H)));

  float sunFacing = smoothstep(-0.08, 0.58, ndl) * pow(clamp(dot(N, L) * 0.72 + 0.28, 0.0, 1.0), 1.6);
  float ndhDome = 0.35 + 0.65 * pow(max(0.0, dot(hairN, H)), 5.0);
  float isGlossyDark = (uCoatId == 1 || uCoatId == 3) ? 1.0 : 0.0;
  float spec1 = pow(sinTH1, mix(48.0, 64.0, isGlossyDark)) * sunFacing * ndhDome;
  float spec2 = pow(sinTH2, 18.0) * sunFacing * (0.45 + 0.55 * max(0.0, dot(hairN, H)));

  float primaryGain = mix(0.022, 0.036, isGlossyDark);
  float secondaryGain = mix(0.032, 0.016, isGlossyDark);
  float tipSheenWeight = 0.25 + 0.75 * effH;
  vec3 specCol =
    uSunColor * uSunIntensity * (
      vec3(1.0) * spec1 * primaryGain +
      albedo * 1.15 * spec2 * secondaryGain
    ) * tipSheenWeight;

  // Restrained sky/moonlight top luster so dark coats keep subtle velvety form without chalky neck wash
  vec3 Hsky = normalize(vec3(0.0, 1.0, 0.0) + V);
  float sinTHSky = sqrt(max(0.0, 1.0 - dot(T1, Hsky) * dot(T1, Hsky)));
  float skyDome = pow(max(0.0, N.y), 1.6) * (0.35 + 0.65 * pow(max(0.0, dot(hairN, Hsky)), 4.0));
  vec3 skySheen = uHemiSky * uHemiIntensity * pow(sinTHSky, 28.0) * mix(0.010, 0.022, isGlossyDark) * tipSheenWeight * skyDome;

  // Tight grazing backlit silhouette halo (power 4.2 keeps interior neck/shoulder surfaces clean & unbleached)
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
  float backLight = 0.42 + 0.58 * max(0.0, dot(V, -L) * 0.5 + 0.5);
  float seamSoften = smoothstep(-0.30, 0.50, dot(N, L) * 0.55 + N.y * 0.45);
  vec3 envRim = mix(uSunColor, uHemiSky, 0.35);
  vec3 rimColor = mix(albedo * 1.15 + vec3(0.012), envRim * 0.42, mix(0.28, 0.38, isGlossyDark));
  vec3 rimLight = rimColor * fresnel * backLight * seamSoften * (0.12 + 0.52 * effH) * (0.14 + 0.10 * uSunIntensity);

  // Physically inspired subsurface multi-scattering root-to-tip AO (rich warm depth, never muddy gray!)
  float ao = mix(0.36, 1.0, pow(effH, 0.54));
  vec3 deepSubsurface = albedo * mix(albedo, vec3(0.44), 0.40) * 0.60;
  vec3 aoAlbedo = mix(deepSubsurface, albedo, pow(effH, 0.54));

  vec3 lit = aoAlbedo * (ambLight + hemiLight + uSunColor * sunFactor) + (specCol + skySheen) * ao + rimLight;

  // Match scene FogExp2
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  lit = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(lit, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFurUniforms(initialCoatId = 'orange') {
  const tailPos = [];
  const tailRight = [];
  const tailUp = [];
  const tailForward = [];
  for (let i = 0; i < 8; i++) {
    tailPos.push(new THREE.Vector3(0, 0.68, -0.96 - i * 0.14));
    tailRight.push(new THREE.Vector3(1, 0, 0));
    tailUp.push(new THREE.Vector3(0, 1, 0));
    tailForward.push(new THREE.Vector3(0, 0, -1));
  }

  return {
    uStrandMap: { value: getFurStrandTexture() },
    uNoiseMap: { value: getSeamlessNoiseTexture() },
    uCoatId: { value: COAT_INDEX[initialCoatId] ?? 0 },
    uFurHeight: { value: 0.042 },
    uCombStrength: { value: 0.78 },
    uTileScale: { value: new THREE.Vector2(4.0, 3.0) },
    uIsTail: { value: 0.0 },
    uIsBase: { value: 0.0 },
    uShellCount: { value: 14.0 },
    uTime: { value: 0.0 },
    uPetWave: { value: 0.0 },
    uZoomies: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(14, 24, -34).normalize() },
    uSunColor: { value: new THREE.Color(0xfff0cc) },
    uSunIntensity: { value: 2.3 },
    uHemiSky: { value: new THREE.Color(0xdceeff) },
    uHemiGround: { value: new THREE.Color(0xb68d62) },
    uHemiIntensity: { value: 0.72 },
    uAmbientColor: { value: new THREE.Color(0xfff5e4) },
    uAmbientIntensity: { value: 0.85 },
    uFogColor: { value: new THREE.Color(0xe9e1d4) },
    uFogDensity: { value: 0.0095 },
    uSunbeamBoost: { value: 0.6 },
    uTailPos: { value: tailPos },
    uTailRight: { value: tailRight },
    uTailUp: { value: tailUp },
    uTailForward: { value: tailForward },
  };
}

/**
 * Builds a pair of meshes (opaque undercoat base + multi-shell InstancedMesh fur)
 * for any smooth geometry equipped with aCatPos, aFurFlow, and aFurLen attributes.
 */
export function createShellFurObject(
  geometry,
  sharedUniforms,
  {
    shells = 16,
    furHeight = 0.042,
    combStrength = 0.78,
    tileU = 4.0,
    tileV = 3.0,
    isTail = false,
    renderOrder = 10,
    castShadow = true,
  } = {}
) {
  const group = new THREE.Group();

  const baseGeo = geometry.clone();
  const vertCount = baseGeo.attributes.position.count;
  baseGeo.setAttribute('aShellH', new THREE.BufferAttribute(new Float32Array(vertCount), 1));

  const makeUniforms = (isBase) => ({
    uStrandMap: sharedUniforms.uStrandMap,
    uNoiseMap: sharedUniforms.uNoiseMap,
    uCoatId: sharedUniforms.uCoatId,
    uFurHeight: { value: furHeight },
    uCombStrength: { value: combStrength },
    uTileScale: { value: new THREE.Vector2(tileU, tileV) },
    uIsTail: { value: isTail ? 1.0 : 0.0 },
    uIsBase: { value: isBase ? 1.0 : 0.0 },
    uShellCount: { value: shells },
    uTime: sharedUniforms.uTime,
    uPetWave: sharedUniforms.uPetWave,
    uZoomies: sharedUniforms.uZoomies,
    uSunDir: sharedUniforms.uSunDir,
    uSunColor: sharedUniforms.uSunColor,
    uSunIntensity: sharedUniforms.uSunIntensity,
    uHemiSky: sharedUniforms.uHemiSky,
    uHemiGround: sharedUniforms.uHemiGround,
    uHemiIntensity: sharedUniforms.uHemiIntensity,
    uAmbientColor: sharedUniforms.uAmbientColor,
    uAmbientIntensity: sharedUniforms.uAmbientIntensity,
    uFogColor: sharedUniforms.uFogColor,
    uFogDensity: sharedUniforms.uFogDensity,
    uSunbeamBoost: sharedUniforms.uSunbeamBoost,
    ...(isTail
      ? {
          uTailPos: sharedUniforms.uTailPos,
          uTailRight: sharedUniforms.uTailRight,
          uTailUp: sharedUniforms.uTailUp,
          uTailForward: sharedUniforms.uTailForward,
        }
      : {}),
  });

  const defines = isTail ? { IS_TAIL: '' } : {};

  const baseMat = new THREE.ShaderMaterial({
    vertexShader: FUR_VERTEX_SHADER,
    fragmentShader: FUR_FRAGMENT_SHADER,
    uniforms: makeUniforms(true),
    defines,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.castShadow = castShadow;
  baseMesh.receiveShadow = true;
  baseMesh.frustumCulled = !isTail;
  group.add(baseMesh);

  if (shells > 0) {
    const shellGeo = geometry.clone();
    const shellHeights = new Float32Array(shells);
    for (let i = 0; i < shells; i++) {
      const t = (i + 1) / shells;
      // Slightly denser shells near the base eliminate base-to-shell seams at grazing angles
      shellHeights[i] = Math.pow(t, 1.12);
    }
    shellGeo.setAttribute('aShellH', new THREE.InstancedBufferAttribute(shellHeights, 1));

    const shellMat = new THREE.ShaderMaterial({
      vertexShader: FUR_VERTEX_SHADER,
      fragmentShader: FUR_FRAGMENT_SHADER,
      uniforms: makeUniforms(false),
      defines,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const instMesh = new THREE.InstancedMesh(shellGeo, shellMat, shells);
    const identity = new THREE.Matrix4();
    for (let i = 0; i < shells; i++) {
      instMesh.setMatrixAt(i, identity);
    }
    instMesh.instanceMatrix.needsUpdate = true;
    instMesh.renderOrder = renderOrder;
    instMesh.frustumCulled = !isTail;
    group.add(instMesh);
  }

  return group;
}
