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
 * Precomputes a seamless 512×512 RGBA8 Fur Strand DataTexture ONCE on startup (~10ms).
 *   R = smooth tapered strand height [0..1] (dome per hair -> thresholding by shell h tapers every hair cleanly!)
 *   G = coherent per-hair random ID [0..1] (for agouti sheen & hair-by-hair feathered pattern borders)
 *   B, A = hair-scale micro-normal (nx, ny) in [0..1]
 */
function getFurStrandTexture() {
  if (cachedStrandTex) return cachedStrandTex;

  const size = 512;
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(90210);

  // Initialize soft dense underfur baseline so root layers never show gaps
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 42;
    data[i * 4 + 1] = Math.floor(rng() * 255);
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 128;
  }

  // Splat ~26,000 fine overlapping tapered hairs (elongated along V for silky feline fur flow!)
  const strandCount = 26000;
  for (let s = 0; s < strandCount; s++) {
    const cx = rng() * size;
    const cy = rng() * size;
    // Slight macro lock clustering via smooth periodic wave
    const lockShiftX = Math.sin((cx / size) * Math.PI * 2 * 14 + Math.sin((cy / size) * Math.PI * 2 * 9)) * 2.2;
    const lockShiftY = Math.cos((cy / size) * Math.PI * 2 * 12) * 1.4;
    const fx = (cx + lockShiftX + size) % size;
    const fy = (cy + lockShiftY + size) % size;

    const isGuardHair = rng() > 0.72;
    const rx = isGuardHair ? 1.55 + rng() * 0.95 : 1.75 + rng() * 1.15;
    const ry = rx * (1.65 + rng() * 0.65); // sleek elongation along grooming direction
    const peakHeight = isGuardHair ? 0.72 + rng() * 0.28 : 0.36 + rng() * 0.44;
    const strandId = Math.floor(rng() * 255);

    const minX = Math.floor(fx - rx - 1);
    const maxX = Math.ceil(fx + rx + 1);
    const minY = Math.floor(fy - ry - 1);
    const maxY = Math.ceil(fy + ry + 1);

    for (let py = minY; py <= maxY; py++) {
      const dy = (py - fy) / ry;
      const dy2 = dy * dy;
      if (dy2 >= 1.0) continue;
      const wy = ((py % size) + size) % size;

      for (let px = minX; px <= maxX; px++) {
        const dx = (px - fx) / rx;
        const d2 = dx * dx + dy2;
        if (d2 >= 1.0) continue;

        // Smooth rounded cone dome -> shell slicing yields silky tapered hair shafts!
        const hVal = Math.round(peakHeight * Math.pow(1.0 - Math.sqrt(d2), 0.78) * 255);
        const wx = ((px % size) + size) % size;
        const idx = (wy * size + wx) * 4;

        if (hVal > data[idx]) {
          data[idx] = hVal;
          data[idx + 1] = strandId;
          data[idx + 2] = Math.max(0, Math.min(255, Math.round(128 + dx * 96)));
          data[idx + 3] = Math.max(0, Math.min(255, Math.round(128 + dy * 96)));
        }
      }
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
 * Precomputes a seamless 128×128 tileable smooth noise DataTexture for ultra-fast
 * hardware-interpolated 3D biological coat pattern warping in GLSL (~2ms startup).
 */
function getSeamlessNoiseTexture() {
  if (cachedNoiseTex) return cachedNoiseTex;

  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(314159);

  // Generate 4 independent smoothly blurred periodic noise fields
  for (let ch = 0; ch < 4; ch++) {
    const grid = 16;
    const coarse = new Float32Array(grid * grid);
    for (let i = 0; i < grid * grid; i++) coarse[i] = rng();

    const grid2 = 32;
    const fine = new Float32Array(grid2 * grid2);
    for (let i = 0; i < grid2 * grid2; i++) fine[i] = rng();

    const sampleBilerp = (arr, g, u, v) => {
      const gx = u * g;
      const gy = v * g;
      const x0 = Math.floor(gx) % g;
      const y0 = Math.floor(gy) % g;
      const x1 = (x0 + 1) % g;
      const y1 = (y0 + 1) % g;
      let tx = gx - Math.floor(gx);
      let ty = gy - Math.floor(gy);
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const a = arr[y0 * g + x0];
      const b = arr[y0 * g + x1];
      const c = arr[y1 * g + x0];
      const d = arr[y1 * g + x1];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    };

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const val = sampleBilerp(coarse, grid, u, v) * 0.68 + sampleBilerp(fine, grid2, u, v) * 0.32;
        data[(y * size + x) * 4 + ch] = Math.round(val * 255);
      }
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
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

  float petRipple = uPetWave * sin(aCatPos.z * 9.0 - uTime * 8.5) * 0.008 * h;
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

// Fast hardware-sampled 3D-projected noise via a single 2D texture fetch
vec4 fastNoise3(vec3 p) {
  return texture2D(uNoiseMap, p.xz * 0.23 + vec2(p.y * 0.19, -p.y * 0.15));
}

vec3 evaluateCoatColor(vec3 catPos, float strandRand, float tipFactor, int coatId, float isTail) {
  // Per-strand root jitter feathers every stripe & patch edge hair-by-hair!
  float ang = strandRand * 6.2831853;
  vec3 p = catPos + vec3(cos(ang), sin(ang * 1.7), sin(ang)) * 0.024;

  vec4 nLow = fastNoise3(p * 1.15);
  vec4 nHi = fastNoise3(p * 3.2 + vec3(2.3, 1.7, 4.1));
  vec3 warp = (nLow.xyz - 0.5) * 0.22 + (nHi.xyz - 0.5) * 0.06;
  vec3 wp = p + warp;

  // Organic mackerel tabby stripes sweeping down the flanks + dorsal spine + crown 'M' + ringed tail
  float flankDrop = smoothstep(0.08, 0.42, abs(wp.x));
  float ribStripe = smoothstep(0.16, 0.72, sin(wp.z * 11.4 - flankDrop * 2.1 + warp.x * 2.6));
  float mottle = nHi.w;
  ribStripe *= smoothstep(0.12, 0.52, mottle + 0.25);

  float dorsal = smoothstep(0.16, 0.02, abs(wp.x)) * smoothstep(-1.05, 0.74, p.z) * smoothstep(0.35, 0.78, p.y);
  float onHead = smoothstep(0.58, 0.86, p.z);
  float crownLines = smoothstep(0.18, 0.72, sin(abs(wp.x) * 32.0 - wp.z * 8.5 + warp.y * 2.0));
  float tailRings = smoothstep(0.06, 0.62, sin(p.z * 20.5 + warp.x * 1.5));

  float tabby = max(ribStripe, dorsal * 0.86);
  tabby = mix(tabby, max(crownLines * 0.88, dorsal * 0.72), onHead);
  tabby = mix(tabby, tailRings * 0.94, isTail);

  float bellyMask = smoothstep(0.48, 0.24, p.y) * smoothstep(0.26, 0.0, abs(p.x) - 0.14);
  float chestBib = smoothstep(0.50, 0.86, p.z) * smoothstep(0.68, 0.34, p.y) * smoothstep(0.32, 0.08, abs(p.x));
  float hairVar = strandRand - 0.5;

  if (coatId == 0) {
    // Orange Tabby — rich marmalade ginger with golden ticked tips & cinnamon stripes
    vec3 gingerBase = vec3(0.84, 0.41, 0.13);
    vec3 gingerLight = vec3(0.95, 0.62, 0.26);
    vec3 gingerStripe = vec3(0.44, 0.15, 0.035);
    vec3 creamBelly = vec3(0.96, 0.86, 0.71);

    vec3 baseCol = mix(gingerBase, gingerLight, 0.22 + tipFactor * 0.30 + hairVar * 0.20);
    vec3 col = mix(baseCol, gingerStripe, tabby * 0.88);
    col = mix(col, creamBelly, max(bellyMask * 0.75, chestBib * 0.55));
    return col;
  } else if (coatId == 1) {
    // Black Cat — deep velvety obsidian with warm espresso-charcoal sheen
    vec3 obsidian = vec3(0.075, 0.075, 0.092);
    vec3 warmTip = vec3(0.145, 0.132, 0.138);
    return mix(obsidian, warmTip, clamp(tipFactor * 0.45 + hairVar * 0.34 + mottle * 0.18, 0.0, 1.0));
  } else if (coatId == 2) {
    // Calico — snow-cream base with organic ginger-tabby & charcoal-black patches
    vec3 cream = vec3(0.94, 0.91, 0.85) + hairVar * 0.05;
    float oMask = smoothstep(0.47, 0.55, nLow.r + (nHi.r - 0.5) * 0.14 + hairVar * 0.045);
    float bMask = smoothstep(0.50, 0.58, nLow.g + (nHi.g - 0.5) * 0.14 + hairVar * 0.045);

    vec3 orangeCol = mix(vec3(0.83, 0.43, 0.15), vec3(0.54, 0.22, 0.06), tabby * 0.55);
    orangeCol = mix(orangeCol, vec3(0.93, 0.62, 0.31), tipFactor * 0.24);
    vec3 blackCol = mix(vec3(0.085, 0.082, 0.095), vec3(0.15, 0.14, 0.15), tipFactor * 0.35 + hairVar * 0.2);

    vec3 col = mix(cream, orangeCol, oMask);
    col = mix(col, blackCol, bMask);
    col = mix(col, cream, chestBib * 0.85);
    return col;
  } else if (coatId == 3) {
    // Tuxedo — sleek glossy black with soft-feathered white chest bib & mittens
    vec3 blackCol = mix(vec3(0.085, 0.088, 0.105), vec3(0.15, 0.15, 0.17), tipFactor * 0.38 + hairVar * 0.22);
    vec3 whiteCol = vec3(0.95, 0.94, 0.91) + hairVar * 0.04;
    float bib = smoothstep(0.42, 0.78, p.z) * smoothstep(0.66, 0.36, p.y) * smoothstep(0.28, 0.12, abs(wp.x));
    float bellyWhite = smoothstep(0.38, 0.22, p.y) * smoothstep(0.22, 0.06, abs(wp.x));
    float pawSocks = smoothstep(0.24, 0.10, p.y);
    float whiteMask = clamp(max(max(bib, bellyWhite), pawSocks) + hairVar * 0.06, 0.0, 1.0);
    return mix(blackCol, whiteCol, smoothstep(0.35, 0.58, whiteMask));
  } else if (coatId == 4) {
    // White Cat — luminous creamy-white with soft champagne depth
    vec3 warmWhite = vec3(0.94, 0.91, 0.86);
    vec3 pureTip = vec3(0.99, 0.98, 0.96);
    return mix(warmWhite, pureTip, clamp(tipFactor * 0.65 + hairVar * 0.22 + mottle * 0.15, 0.0, 1.0));
  } else if (coatId == 5) {
    // Silver Tabby — pewter-silver agouti with dark charcoal mackerel stripes
    vec3 silverBase = vec3(0.66, 0.69, 0.74);
    vec3 silverTip = vec3(0.84, 0.87, 0.90);
    vec3 charcoal = vec3(0.20, 0.23, 0.27);
    vec3 paleBelly = vec3(0.86, 0.88, 0.91);

    vec3 baseCol = mix(silverBase, silverTip, 0.25 + tipFactor * 0.42 + hairVar * 0.22);
    vec3 col = mix(baseCol, charcoal, tabby * 0.82);
    col = mix(col, paleBelly, max(bellyMask * 0.7, chestBib * 0.5));
    return col;
  } else if (coatId == 6) {
    // Siamese — smooth temperature-gradient colorpoint (cream body -> seal-chocolate ears/mask/paws/tail)
    vec3 creamBody = vec3(0.92, 0.87, 0.78);
    vec3 toastedBack = vec3(0.80, 0.72, 0.60);
    vec3 sealPoint = vec3(0.21, 0.15, 0.12);

    float backToast = smoothstep(0.55, 0.95, p.y) * smoothstep(0.35, 0.0, abs(p.x)) * 0.55;
    vec3 col = mix(creamBody, toastedBack, backToast + mottle * 0.15);

    float earPoint = smoothstep(1.04, 1.22, p.y) * smoothstep(0.65, 0.95, p.z);
    float maskPoint = smoothstep(1.06, 1.30, p.z) * smoothstep(0.26, 0.05, abs(p.x));
    float pawPoint = smoothstep(0.36, 0.08, p.y);
    float tailPoint = isTail * smoothstep(-0.92, -1.32, p.z);
    float pointMask = clamp(max(max(earPoint, maskPoint), max(pawPoint, tailPoint)) + warp.x * 0.12, 0.0, 1.0);

    col = mix(col, sealPoint, smoothstep(0.12, 0.82, pointMask));
    return col + hairVar * 0.035;
  } else {
    // Tortoiseshell — fine hair-by-hair brindle marbling of espresso black, copper & honey-gold
    float brindle = nHi.r * 0.52 + nLow.b * 0.30 + hairVar * 0.28 + (nHi.g - 0.5) * 0.22;
    vec3 dark = vec3(0.11, 0.09, 0.085);
    vec3 copper = vec3(0.70, 0.33, 0.11);
    vec3 gold = vec3(0.90, 0.62, 0.27);

    vec3 col = mix(dark, copper, smoothstep(0.42, 0.62, brindle));
    col = mix(col, gold, smoothstep(0.64, 0.84, brindle));
    return mix(col, col * 1.16, tipFactor * 0.35);
  }
}

void main() {
  float h = vShellH;
  vec4 strand = texture2D(uStrandMap, vStrandUv * uTileScale);
  float strandHeight = strand.r;
  float strandRand = strand.g;

  float alpha = 1.0;
  float strandTip = h;

  if (uIsBase < 0.5) {
    // Instant early discard on empty pixels between outer hair tips!
    alpha = smoothstep(h - 0.10, h + 0.10, strandHeight);
    alpha = clamp(alpha + smoothstep(0.24, 0.0, h) * 0.38, 0.0, 1.0);
    alpha *= mix(1.0, 0.84, smoothstep(0.70, 1.0, h));
    if (alpha < 0.08) discard;
    strandTip = clamp(h / max(strandHeight, 0.25), 0.0, 1.0);
  } else {
    // Base layer shows rich micro-strand undercoat shading even at root depth
    strandTip = strandHeight * 0.35;
  }

  vec3 rawSrgb = evaluateCoatColor(vCatPos, strandRand, strandTip, uCoatId, uIsTail);
  // Convert perceptual sRGB coat palette into physical linear RGB before lighting & ACES tone mapping
  vec3 albedo = pow(max(rawSrgb, vec3(0.0005)), vec3(2.2));

  // Tactile hair-scale normal perturbation from baked micro-normal map
  vec3 N = normalize(vWorldNormal);
  vec3 T = normalize(vWorldTangent - N * dot(vWorldTangent, N));
  vec3 B = normalize(cross(N, T));
  vec2 microN = (strand.ba * 2.0 - 1.0) * (0.42 + 0.36 * h);
  vec3 hairN = normalize(N + B * microN.x + T * microN.y * 0.45);

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Velvety wrap-diffuse lighting
  float ndl = dot(hairN, L);
  float wrapDiff = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);
  float sunFactor = wrapDiff * uSunIntensity * (0.44 + uSunbeamBoost * 0.14);

  // Hemisphere + warm room ambient
  float hemiBlend = hairN.y * 0.5 + 0.5;
  vec3 hemiLight = mix(uHemiGround, uHemiSky, hemiBlend) * uHemiIntensity * 0.56;
  vec3 ambLight = uAmbientColor * uAmbientIntensity * 0.46;

  // Kajiya-Kay anisotropic silky hair sheen along the grooming flow
  vec3 H = normalize(L + V);
  vec3 shiftedT = normalize(T + hairN * (0.28 + (strandRand - 0.5) * 0.18));
  float tdh = dot(shiftedT, H);
  float sinTH = sqrt(max(0.0, 1.0 - tdh * tdh));
  float hairSpec = pow(sinTH, 26.0) * smoothstep(-0.15, 0.45, ndl);
  float sheenStrength = (uCoatId == 1 || uCoatId == 3) ? 0.22 : 0.14;
  vec3 specCol = uSunColor * uSunIntensity * hairSpec * sheenStrength * (0.3 + 0.7 * max(h, strandHeight * 0.5));

  // Warm backlit rim / fuzzy silhouette halo along ears, crown & shoulders
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  float backLight = 0.48 + 0.52 * max(0.0, dot(V, -L) * 0.5 + 0.5);
  vec3 rimTint = mix(albedo * 1.45 + vec3(0.06), uSunColor * 0.65, 0.45);
  vec3 rimLight = rimTint * fresnel * backLight * (0.22 + 0.44 * h) * (0.32 + 0.22 * uSunIntensity);

  // Warm rich root-to-tip self-shadowing AO (plus micro-strand depth on base layer!)
  float effH = uIsBase > 0.5 ? strandHeight * 0.45 : h;
  float ao = mix(0.32, 1.0, pow(effH, 0.55));
  vec3 aoTint = mix(albedo * 0.30, albedo, pow(effH, 0.52));

  vec3 lit = aoTint * (ambLight + hemiLight + uSunColor * sunFactor) + specCol * ao + rimLight;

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
      shellHeights[i] = Math.pow(t, 0.92);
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
