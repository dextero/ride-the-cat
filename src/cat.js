import * as THREE from 'three';
import { CAT_COATS } from './textures.js';
import { COAT_INDEX, createFurUniforms, createShellFurObject } from './fur.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Helper to create an indexed smooth grid BufferGeometry with custom fur attributes.
 */
function buildParametricFurGeometry(uSegs, vSegs, sampleFn, { flipWinding = false } = {}) {
  const rowStride = uSegs + 1;
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const catPositions = new Float32Array(vertCount * 3);
  const furFlows = new Float32Array(vertCount * 3);
  const furLens = new Float32Array(vertCount);

  let idx = 0;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const s = sampleFn(u, v);

      positions[idx * 3] = s.pos[0];
      positions[idx * 3 + 1] = s.pos[1];
      positions[idx * 3 + 2] = s.pos[2];

      if (s.normal) {
        normals[idx * 3] = s.normal[0];
        normals[idx * 3 + 1] = s.normal[1];
        normals[idx * 3 + 2] = s.normal[2];
      }

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      catPositions[idx * 3] = s.catPos[0];
      catPositions[idx * 3 + 1] = s.catPos[1];
      catPositions[idx * 3 + 2] = s.catPos[2];

      furFlows[idx * 3] = s.flow[0];
      furFlows[idx * 3 + 1] = s.flow[1];
      furFlows[idx * 3 + 2] = s.flow[2];

      furLens[idx] = s.furLen;
      idx++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = (iv + 1) * rowStride + iu;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else {
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aCatPos', new THREE.BufferAttribute(catPositions, 3));
  geo.setAttribute('aFurFlow', new THREE.BufferAttribute(furFlows, 3));
  geo.setAttribute('aFurLen', new THREE.BufferAttribute(furLens, 1));
  geo.setIndex(indices);

  if (sampleFn(0.5, 0.5).normal) {
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    geo.computeVertexNormals();
  }

  return geo;
}

/**
 * Shared feline neck/trapezius Cubic Bezier spine & sculpted cross-section evaluator in neckPivot
 * local space. Starts nearly tangential to the dorsal shoulder deck so normals & fur flow blend
 * smoothly out of the torso with zero V-shaped crease, and curves gracefully into the skull center.
 */
const NECK_PIVOT_REST = { x: 0, y: 0.72, z: 0.56 };
const NECK_SPINE_P0 = new THREE.Vector3(0, -0.14, -0.42);
const NECK_SPINE_P1 = new THREE.Vector3(0, -0.10, -0.10);
const NECK_SPINE_P2 = new THREE.Vector3(0, 0.20, 0.14);
const NECK_SPINE_P3 = new THREE.Vector3(0, 0.28, 0.28);

// Collar center station along neck spine & drape tilt (higher on nape, dipping gently toward throat)
const COLLAR_V_CENTER = 0.58;
const COLLAR_V_DRAPE = 0.030;
const COLLAR_INNER_OFFSET = 0.012;
const COLLAR_OUTER_OFFSET = 0.027;

function evalNeckSpine(t) {
  const it = 1 - t;
  const it2 = it * it;
  const t2 = t * t;
  const x = 0;
  const y =
    it2 * it * NECK_SPINE_P0.y +
    3 * it2 * t * NECK_SPINE_P1.y +
    3 * it * t2 * NECK_SPINE_P2.y +
    t2 * t * NECK_SPINE_P3.y;
  const z =
    it2 * it * NECK_SPINE_P0.z +
    3 * it2 * t * NECK_SPINE_P1.z +
    3 * it * t2 * NECK_SPINE_P2.z +
    t2 * t * NECK_SPINE_P3.z;

  const dy =
    3 * it2 * (NECK_SPINE_P1.y - NECK_SPINE_P0.y) +
    6 * it * t * (NECK_SPINE_P2.y - NECK_SPINE_P1.y) +
    3 * t2 * (NECK_SPINE_P3.y - NECK_SPINE_P2.y);
  const dz =
    3 * it2 * (NECK_SPINE_P1.z - NECK_SPINE_P0.z) +
    6 * it * t * (NECK_SPINE_P2.z - NECK_SPINE_P1.z) +
    3 * t2 * (NECK_SPINE_P3.z - NECK_SPINE_P2.z);
  const len = Math.hypot(dy, dz) || 1;
  return { x, y, z, ty: dy / len, tz: dz / len };
}

function evalNeckSurface(v, theta, radialOffset = 0) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const sp = evalNeckSpine(v);

  // Smooth plateau across visible trapezius/nape, closing cleanly inside torso (v -> 0) & skull (v -> 1)
  const baseCap = smoothstep(0.0, 0.20, v);
  const headCap = smoothstep(1.0, 0.93, v);
  const endCap = Math.pow(Math.max(0.0002, baseCap * headCap), 0.44);

  // Broad muscular trapezius flare merging tangentially into the shoulder blades
  const shoulderFlare = Math.exp(-Math.pow((v - 0.28) / 0.24, 2));
  const dorsalMask = smoothstep(-0.2, 0.85, sinT);
  const ventralMask = smoothstep(0.2, -0.85, sinT);

  // Plush continuous feline width profile: wide trapezius (~0.38) -> full nape (~0.32) -> occiput tuck (~0.295)
  const gentleContour = Math.exp(-Math.pow((v - 0.60) / 0.18, 2)) * 0.009;
  const occiputTuck = smoothstep(0.64, 0.92, v) * 0.032;
  const baseRx = 0.320 + shoulderFlare * 0.056 - gentleContour - occiputTuck;
  const trapWidth = shoulderFlare * (0.015 * Math.abs(cosT) + 0.010 * dorsalMask);

  // High nuchal/dorsal nape arch flowing cleanly up to the skull's occipital crest; ventral throat tucks softly
  const napeFull =
    dorsalMask * (0.020 + Math.exp(-Math.pow((v - 0.66) / 0.26, 2)) * 0.024);
  const throatShape = ventralMask * (shoulderFlare * 0.028 - smoothstep(0.56, 0.88, v) * 0.034);

  const rx = (baseRx + trapWidth) * endCap + radialOffset;
  const ry = (0.278 + shoulderFlare * 0.042 + napeFull + throatShape - occiputTuck * 0.32) * endCap + radialOffset;

  // Cross-section basis perpendicular to spine tangent (0, ty, tz):
  // Right = (1, 0, 0), Up = (0, tz, -ty) so Right × Up = (0, ty, tz) = Forward
  const x = sp.x + cosT * rx;
  const y = sp.y + sinT * ry * sp.tz;
  const z = sp.z - sinT * ry * sp.ty;

  const nx = cosT;
  const ny = sinT * sp.tz;
  const nz = -sinT * sp.ty;
  const nLen = Math.hypot(nx, ny, nz) || 1;

  return {
    x,
    y,
    z,
    nx: nx / nLen,
    ny: ny / nLen,
    nz: nz / nLen,
    ty: sp.ty,
    tz: sp.tz,
  };
}

/**
 * Smooth unified feline torso (chest -> sculpted shoulder blades/withers -> sleek lumbar -> plush haunches).
 * Poles sit at the hidden front chest & rear tail socket so the visible back, shoulders, flanks,
 * and rump have zero UV pinching and zero polygon seams.
 */
function createUnifiedTorsoGeometry() {
  const uSegs = 40;
  const vSegs = 34;

  const zMin = -1.04;
  const zMax = 0.90;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    // Seam hidden along bottom belly (theta = -PI/2)
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Smooth rounded capsule envelope with generous fullness into shoulders & rump
    const endCap = Math.pow(Math.max(0.0001, Math.sin(v * Math.PI)), 0.48);

    // Longitudinal feline silhouette: plump haunches -> supple waist -> broad shoulder deck -> chest brisket
    const rumpBulge = Math.exp(-Math.pow((v - 0.22) / 0.21, 2)) * 0.088;
    const waistDip = -Math.exp(-Math.pow((v - 0.46) / 0.16, 2)) * 0.022;
    const shoulderBulge = Math.exp(-Math.pow((v - 0.78) / 0.22, 2)) * 0.090;
    const chestFull = Math.exp(-Math.pow((v - 0.89) / 0.15, 2)) * 0.048;

    const rx = (0.388 + rumpBulge + waistDip + shoulderBulge + chestFull * 0.48) * endCap;
    const ry = (0.322 + rumpBulge * 0.72 + waistDip * 0.42 + shoulderBulge * 0.82 + chestFull * 0.72) * endCap;

    // Gentle feline spine arch rising smoothly forward into the withers/trapezius so torso & neck meet tangentially
    const centerY =
      0.574 +
      Math.sin(v * Math.PI) * 0.034 +
      Math.exp(-Math.pow((v - 0.78) / 0.24, 2)) * 0.072 -
      Math.exp(-Math.pow((v - 0.95) / 0.13, 2)) * 0.052;

    const z = zMin + (zMax - zMin) * v;

    // Subtle feline muscular contours: pear flanks, twin scapular fullness, thigh swell, soft dorsal groove
    const pear = 1.0 - sinT * 0.072;
    const scapMask =
      Math.exp(-Math.pow((v - 0.75) / 0.14, 2)) *
      Math.exp(-Math.pow((Math.abs(cosT) - 0.54) / 0.34, 2)) *
      smoothstep(0.05, 0.75, sinT);
    const thighFlare =
      Math.exp(-Math.pow((v - 0.23) / 0.16, 2)) *
      Math.exp(-Math.pow((sinT + 0.10) / 0.48, 2)) *
      Math.pow(Math.abs(cosT), 1.35) *
      0.030;
    const trapRise =
      Math.exp(-Math.pow((v - 0.84) / 0.16, 2)) *
      smoothstep(-0.1, 0.85, sinT) *
      0.042;
    const spineGroove =
      Math.exp(-Math.pow(cosT / 0.26, 2)) *
      smoothstep(0.62, 1.0, sinT) *
      Math.sin(v * Math.PI) *
      0.008;

    const x = cosT * (rx * pear + thighFlare + scapMask * 0.014);
    const y = centerY + sinT * ry + trapRise + scapMask * 0.011 - spineGroove;

    // Natural grooming flow: sweeps backward (-Z), parting softly from spine down the flanks
    const sideSign = cosT >= 0 ? 1 : -1;
    const sideAmount = Math.abs(cosT);
    const fx = sideSign * sideAmount * 0.29;
    const fy = -0.25 * (1.0 - Math.max(0, sinT) * 0.62);
    const fz = -0.92;
    const fl = Math.hypot(fx, fy, fz) || 1;

    // Plush extra fluff at shoulder ruff & haunches; gently feather anterior crown where trapezius overlaps
    const ruffFluff = Math.exp(-Math.pow((v - 0.76) / 0.20, 2)) * 0.16;
    const haunchFluff = Math.exp(-Math.pow((v - 0.18) / 0.22, 2)) * 0.14;
    const anteriorFeather = 1.0 - smoothstep(0.84, 0.98, v) * smoothstep(-0.2, 0.7, sinT) * 0.45;
    const furLen = (0.96 + ruffFluff + haunchFluff) * anteriorFeather;

    return {
      pos: [x, y, z],
      catPos: [x, y, z],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen,
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Solid closed plush feline trapezius & neck mantle bridging tangentially from deep inside the
 * shoulders up into the skull. Fur length compresses smoothly underneath the snug collar band
 * and feathers softly into both the torso and occiput seams.
 */
function createNeckGeometry() {
  const uSegs = 36;
  const vSegs = 36;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const p = evalNeckSurface(v, theta, 0);

    // Match torso grooming flow seamlessly at shoulders (v -> 0) and skull flow at occiput (v -> 1)
    const sideAmount = Math.abs(cosT);
    const fx = Math.sign(cosT) * sideAmount * 0.28;
    const torsoFy = -0.25 * (1.0 - Math.max(0, sinT) * 0.62);
    const napeFy = -0.32 + Math.max(0, sinT) * 0.10;
    const fy = torsoFy + (napeFy - torsoFy) * smoothstep(0.20, 0.58, v);
    const fz = -0.90;
    const fl = Math.hypot(fx, fy, fz) || 1;

    // Feather fur length smoothly where neck enters torso (v < 0.30) and tucks inside skull (v > 0.78)
    const shoulderFeather = 0.26 + 0.74 * smoothstep(0.08, 0.34, v);
    const skullFeather = 0.28 + 0.72 * smoothstep(0.95, 0.76, v);
    const ruffBoost = Math.exp(-Math.pow((v - 0.38) / 0.18, 2)) * 0.12;
    let furLen = (1.00 + ruffBoost - v * 0.08) * shoulderFeather * skullFeather;

    // Press fur smoothly flat across the entire collar strap width + forward combing reach
    // so zero neck fur shells ever slice through the red collar (even at 3 AM Zoomies 1.22x puff!).
    const vCollar = COLLAR_V_CENTER + sinT * COLLAR_V_DRAPE;
    const dCollar = v - (vCollar + 0.018);
    const flatTrough = Math.exp(-Math.pow(dCollar / 0.094, 4));
    const softShoulder = Math.exp(-Math.pow(dCollar / 0.122, 2));
    const collarPress = Math.max(flatTrough, softShoulder * 0.76);
    furLen *= 1.0 - collarPress * 0.90;

    return {
      pos: [p.x, p.y, p.z],
      catPos: [p.x, p.y + NECK_PIVOT_REST.y, p.z + NECK_PIVOT_REST.z],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen: Math.max(0.09, furLen),
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Tailored flat-beveled woven/leather cat collar strap conforming snugly to the sculpted neck
 * cross-section above the compressed under-strap fur bed without pinching the silhouette.
 */
function createCollarStrapGeometry() {
  const uSegs = 48;
  const vSegs = 14;
  const rowStride = uSegs + 1;
  const vertCount = (uSegs + 1) * (vSegs + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const bandHalfW = 0.023;

  let idx = 0;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    const phi = v * Math.PI * 2;
    // Superellipse (rounded flat strap cross-section instead of a fat donut tube)
    const cPhi = Math.cos(phi);
    const sPhi = Math.sin(phi);
    const roundedAxis = Math.sign(cPhi) * Math.pow(Math.abs(cPhi), 0.55) * bandHalfW;
    const roundedRad = Math.sign(sPhi) * Math.pow(Math.abs(sPhi), 0.65);
    const radial =
      COLLAR_INNER_OFFSET + (roundedRad * 0.5 + 0.5) * (COLLAR_OUTER_OFFSET - COLLAR_INNER_OFFSET);

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      const sinT = Math.sin(theta);

      // Drape gently higher on dorsal nape, dipping subtly forward toward the chest/throat
      const vNeck = COLLAR_V_CENTER + sinT * COLLAR_V_DRAPE;
      const surf = evalNeckSurface(vNeck, theta, radial);

      positions[idx * 3] = surf.x;
      positions[idx * 3 + 1] = surf.y + surf.ty * roundedAxis;
      positions[idx * 3 + 2] = surf.z + surf.tz * roundedAxis;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      idx++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = (iv + 1) * rowStride + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Sculpted feline head + smooth occiput-to-nape skirt + zygomatic cheekbones + brow ridges
 * + whisker pads + petite muzzle. Poles tilt into the hidden neck socket.
 */
function createHeadGeometry() {
  const uSegs = 40;
  const vSegs = 30;

  // Tilt parameterization axis 42° downward so the v=0 pole hides cleanly inside the neck socket
  const tilt = -0.74;
  const cosTilt = Math.cos(tilt);
  const sinTilt = Math.sin(tilt);

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const sx = sinP * cosT;
    const syRaw = sinP * sinT;
    const szRaw = -cosP;
    const sy = syRaw * cosTilt - szRaw * sinTilt;
    const sz = syRaw * sinTilt + szRaw * cosTilt;

    // Base feline cranium dome
    let x = sx * 0.332;
    let y = sy * 0.292;
    let z = sz * 0.318;

    // Smooth occipital-to-nape transition curving tangentially down into the upper nape (zero sharp horizontal edge)
    const occiputBlend = smoothstep(0.16, -0.78, sz) * smoothstep(0.56, -0.45, sy);
    x += Math.sign(sx) * Math.abs(sx) * occiputBlend * 0.022;
    z -= occiputBlend * 0.048;
    y -= occiputBlend * 0.032;

    // Plush zygomatic cheekbones & fluffy lower cheek ruffs
    const cheekRuff =
      Math.exp(-Math.pow((sz - 0.30) / 0.42, 2)) *
      Math.exp(-Math.pow((sy + 0.23) / 0.40, 2)) *
      Math.pow(Math.abs(sx), 1.25);
    x += Math.sign(sx) * cheekRuff * 0.068;
    y -= cheekRuff * 0.016;

    // Subtle supraorbital brow ridges & orbital temple contour for realistic 3/4 side silhouette
    const browRidge =
      Math.exp(-Math.pow((sz - 0.64) / 0.28, 2)) *
      Math.exp(-Math.pow((sy - 0.32) / 0.24, 2)) *
      Math.exp(-Math.pow((Math.abs(sx) - 0.38) / 0.32, 2));
    z += browRidge * 0.022;
    y += browRidge * 0.014;

    const templeHollow =
      Math.exp(-Math.pow((sz - 0.58) / 0.24, 2)) *
      Math.exp(-Math.pow((sy - 0.04) / 0.22, 2)) *
      Math.exp(-Math.pow((Math.abs(sx) - 0.62) / 0.24, 2));
    x -= Math.sign(sx) * templeHollow * 0.016;

    // Refined triangular feline snout/muzzle tapering gracefully toward the nose
    const muzzleMask =
      Math.exp(-Math.pow((sz - 0.88) / 0.30, 2)) *
      Math.exp(-Math.pow((sy + 0.16) / 0.46, 2));
    x *= 1.0 - muzzleMask * 0.15;
    z += muzzleMask * 0.102;
    y -= muzzleMask * 0.036;

    // Soft twin whisker pads flanking the upper lip
    const whiskerPad =
      Math.exp(-Math.pow((sz - 0.86) / 0.22, 2)) *
      Math.exp(-Math.pow((sy + 0.28) / 0.24, 2)) *
      Math.exp(-Math.pow((Math.abs(sx) - 0.28) / 0.22, 2));
    z += whiskerPad * 0.024;
    x += Math.sign(sx) * whiskerPad * 0.018;

    // Subtle soft feline chin
    const chinMask =
      Math.exp(-Math.pow((sz - 0.82) / 0.24, 2)) *
      Math.exp(-Math.pow((sy + 0.56) / 0.22, 2)) *
      Math.exp(-Math.pow(sx / 0.34, 2));
    z += chinMask * 0.024;
    y -= chinMask * 0.012;

    // Gently flatten inter-ear crown slightly so ears perch naturally
    if (sy > 0.42) {
      y -= (sy - 0.42) * 0.024;
    }

    // Grooming flow: radiates smoothly backward from brow over crown toward nape (matches neck flow!)
    const fx = sx * 0.28;
    const fy = sy * 0.08 - 0.26 - occiputBlend * 0.06;
    const fz = -0.92;
    const fl = Math.hypot(fx, fy, fz) || 1;

    // Short velvety fur on muzzle/brow, plush on cheeks & seamless occiput-to-nape height match;
    // gently feather the very bottom-back socket edge so it blends seamlessly over the upper nape.
    const socketFeather = 1.0 - smoothstep(-0.35, -0.82, sy) * smoothstep(-0.15, -0.70, sz) * 0.48;
    const furLen =
      (0.56 + (1.0 - sz * 0.5) * 0.24 + cheekRuff * 0.34 + occiputBlend * 0.16 - muzzleMask * 0.12) *
      socketFeather;

    return {
      pos: [x, y, z],
      catPos: [x, y + 1.0, z + 0.84],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen: Math.max(0.40, furLen),
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Sculpted, asymmetrically cupped rounded feline outer ear shell with broad flared base
 * and subtle lateral Henry's pocket contour blending cleanly into the skull dome.
 */
function createEarOuterGeometry(side) {
  const uSegs = 24;
  const vSegs = 20;

  const geo = buildParametricFurGeometry(
    uSegs,
    vSegs,
    (u, v) => {
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Smoothly close bottom inside skull (v -> 0) and round gently into apex (v -> 1)
      const baseClose = v < 0.14 ? Math.pow(Math.max(0.0005, v / 0.14), 0.42) : 1.0;
      const tipCurve = Math.pow(Math.max(0.002, 1.0 - Math.pow(v, 1.48)), 0.56) * baseClose;

      // Subtle broad skirt flare where ear roots melt into cranium
      const rootFlare = Math.exp(-Math.pow((v - 0.16) / 0.14, 2)) * 0.018 * baseClose;
      // Asymmetric feline outer margin (fuller convex lateral edge + Henry's pocket hint)
      const outerEdge = Math.max(0, cosT * side);
      const lateralFlare =
        outerEdge * Math.exp(-Math.pow((v - 0.28) / 0.22, 2)) * 0.024 * baseClose;

      const halfWidth = 0.124 * tipCurve + rootFlare + lateralFlare;
      const depth = (0.068 + (1.0 - v) * 0.014) * tipCurve + rootFlare * 0.45;

      // Organic feline pinna sweep & concave front auricle cup framed by rolled rim
      const lateralCurve = -side * Math.sin(v * Math.PI) * 0.015 + side * Math.pow(1.0 - v, 2.0) * 0.010;
      const cup = sinT > 0 ? -Math.pow(sinT, 1.25) * 0.032 * Math.sin(v * Math.PI) : 0;
      const tipSweepZ = -Math.pow(v, 1.8) * 0.010 + Math.sin(v * Math.PI) * 0.008;

      // Deep rounded base skirt tucked inside the skull dome so airplane-ear rotation never reveals a gap
      const skirtDrop = Math.pow(1.0 - v, 2.2) * 0.066;

      const x = cosT * halfWidth + lateralCurve;
      const y = v * 0.262 - skirtDrop;
      const z = sinT * depth + cup + tipSweepZ;

      const fx = cosT * 0.20 + side * 0.06;
      const fy = 0.94;
      const fz = sinT * 0.14;
      const fl = Math.hypot(fx, fy, fz) || 1;

      // Plush at ear base transitioning smoothly to short velvety fur at the rounded apex
      const furLen = 1.02 - v * 0.50;

      return {
        pos: [x, y, z],
        catPos: [side * 0.156 + x, 1.165 + y, 0.85 + z],
        flow: [fx / fl, fy / fl, fz / fl],
        furLen,
      };
    },
    { flipWinding: true }
  );

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Contoured concave inner ear lining (auricle) nestled seamlessly inside the scooped front opening.
 */
function createEarInnerGeometry(side) {
  const uSegs = 16;
  const vSegs = 14;
  const rowStride = uSegs + 1;
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let idx = 0;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs; // 0 = lower inner bowl, 1 = upper inner apex
    const vEar = 0.12 + v * 0.74;
    const tipCurve = Math.pow(Math.max(0.002, 1.0 - Math.pow(vEar, 1.48)), 0.56);
    const width = 0.088 * tipCurve * Math.sin(Math.max(0.05, v) * Math.PI * 0.92 + 0.12);
    const lateralCurve = -side * Math.sin(vEar * Math.PI) * 0.015;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const s = u * 2 - 1; // -1 (one rim) .. +1 (other rim)
      const rimArch = 1.0 - s * s; // 1 in center of bowl, 0 at left/right rim

      const x = s * width + lateralCurve - side * 0.004;
      const y = vEar * 0.252 - Math.pow(1.0 - vEar, 2.2) * 0.048;
      // Gently concave pocket sitting cleanly in front of the outer shell's scooped front face
      const cupZ = 0.042 * tipCurve - rimArch * 0.018 * Math.sin(v * Math.PI) + 0.004;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = cupZ;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      idx++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = (iv + 1) * rowStride + iu;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth tapered tube along a 3D spline — used for lifelike tapered whiskers, brow vibrissae,
 * and delicate curved ear furnishing wisps.
 */
function createTaperedTubeGeometry(curve, tubularSegs, rStart, rEnd, radialSegs = 5) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const rowStride = radialSegs + 1;
  const vertCount = (tubularSegs + 1) * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const pt = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  let idx = 0;
  for (let iv = 0; iv <= tubularSegs; iv++) {
    const t = iv / tubularSegs;
    curve.getPointAt(t, pt);
    n.copy(frames.normals[iv]);
    b.copy(frames.binormals[iv]);
    // Smooth organic taper to a fine hair tip
    const r = rStart + (rEnd - rStart) * Math.pow(t, 0.85);

    for (let iu = 0; iu <= radialSegs; iu++) {
      const u = iu / radialSegs;
      const ang = u * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);

      positions[idx * 3] = pt.x + r * (c * n.x + s * b.x);
      positions[idx * 3 + 1] = pt.y + r * (c * n.y + s * b.y);
      positions[idx * 3 + 2] = pt.z + r * (c * n.z + s * b.z);
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
      idx++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < tubularSegs; iv++) {
    for (let iu = 0; iu < radialSegs; iu++) {
      const a = iv * rowStride + iu;
      const bIdx = a + 1;
      const c = (iv + 1) * rowStride + iu;
      const d = c + 1;
      indices.push(a, c, bIdx);
      indices.push(bIdx, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Seamless GPU-skinned continuous tapered feline tail (watertight root-to-tip, zero capsule joints).
 */
function createTailGeometry() {
  const uSegs = 22;
  const vSegs = 40;
  const rowStride = uSegs + 1;
  const vertCount = (uSegs + 1) * (vSegs + 1);

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const catPositions = new Float32Array(vertCount * 3);
  const furFlows = new Float32Array(vertCount * 3);
  const furLens = new Float32Array(vertCount);
  const tailCoords = new Float32Array(vertCount * 3);

  let idx = 0;
  for (let iv = 0; iv <= vSegs; iv++) {
    const s = iv / vSegs;
    // Watertight root cap inside rump + graceful feline taper + soft rounded tip dome
    const rootClose = s < 0.05 ? Math.sqrt(Math.max(0.0004, s / 0.05)) : 1.0;
    const tipRound =
      s > 0.89 ? Math.sqrt(Math.max(0.0004, 1.0 - Math.pow((s - 0.89) / 0.11, 2))) : 1.0;
    const rootFlare = Math.pow(1.0 - s, 3.2) * 0.022;
    const baseRadius = 0.084 + rootFlare - s * 0.036;
    const radius = baseRadius * rootClose * tipRound;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const lx = cosT * radius;
      const ly = sinT * radius;

      // Placeholder rest pose in bounding space
      positions[idx * 3] = lx;
      positions[idx * 3 + 1] = 0.64 + ly;
      positions[idx * 3 + 2] = -0.90 - s * 1.24;

      // Local normal in tail frame (x=right, y=up, z=forward along tail)
      const endNz = s > 0.89 ? (s - 0.89) / 0.11 : s < 0.05 ? -(0.05 - s) / 0.05 : 0.0;
      const radialNorm = Math.sqrt(Math.max(0.0004, 1.0 - endNz * endNz));
      const nx = cosT * radialNorm;
      const ny = sinT * radialNorm;
      const nl = Math.hypot(nx, ny, endNz) || 1;
      normals[idx * 3] = nx / nl;
      normals[idx * 3 + 1] = ny / nl;
      normals[idx * 3 + 2] = endNz / nl;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = s;

      // Continuous 3D cat-space position so tabby rings & Siamese tail tip shade smoothly
      catPositions[idx * 3] = lx;
      catPositions[idx * 3 + 1] = 0.64 + ly;
      catPositions[idx * 3 + 2] = -0.90 - s * 1.24;

      // Fur flows sleekly down the tail toward the tip (+Z in local tail frame)
      furFlows[idx * 3] = cosT * 0.18;
      furFlows[idx * 3 + 1] = sinT * 0.18;
      furFlows[idx * 3 + 2] = 0.97;

      // Lush plush tail fur (puffs up naturally during 3 AM Zoomies!)
      furLens[idx] = 0.98 + Math.sin(s * Math.PI) * 0.24;

      tailCoords[idx * 3] = lx;
      tailCoords[idx * 3 + 1] = ly;
      tailCoords[idx * 3 + 2] = s;
      idx++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = (iv + 1) * rowStride + iu;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aCatPos', new THREE.BufferAttribute(catPositions, 3));
  geo.setAttribute('aFurFlow', new THREE.BufferAttribute(furFlows, 3));
  geo.setAttribute('aFurLen', new THREE.BufferAttribute(furLens, 1));
  geo.setAttribute('aTailCoord', new THREE.BufferAttribute(tailCoords, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Smooth velvety cat leg + muscular upper limb + rounded paw in one continuous watertight mesh.
 */
function createLegGeometry(sideX, baseZ) {
  const uSegs = 18;
  const vSegs = 16;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // v = 0 (closed upper socket inside torso) -> v = 1 (bottom of rounded paw)
    const topCap = v < 0.08 ? Math.sqrt(Math.max(0.001, v / 0.08)) : 1.0;
    const pawCap = v > 0.86 ? Math.sqrt(Math.max(0.001, 1.0 - Math.pow((v - 0.86) / 0.14, 2))) : 1.0;
    const upperMuscle = Math.exp(-Math.pow((v - 0.22) / 0.22, 2)) * 0.022;
    const pawBulge = Math.exp(-Math.pow((v - 0.86) / 0.09, 2)) * 0.026;
    const rx = (0.106 + upperMuscle - v * 0.028 + pawBulge) * topCap * pawCap;
    const rz = (0.114 + upperMuscle * 1.15 - v * 0.024 + pawBulge * 1.48) * topCap * pawCap;

    const x = cosT * rx;
    const y = -v * 0.50;
    const z = sinT * rz + Math.pow(v, 2.8) * 0.048;

    return {
      pos: [x, y, z],
      catPos: [sideX + x, 0.50 + y, baseZ + z],
      flow: [cosT * 0.12, -0.96, sinT * 0.12],
      furLen: 0.92 - v * 0.36,
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Averages vertex normals across the closed periodic u=0 / u=1 seam so lighting is 100% seamless.
 */
function fixClosedSeamNormals(geo, uSegs, vSegs) {
  const norm = geo.attributes.normal;
  const stride = uSegs + 1;
  for (let iv = 0; iv <= vSegs; iv++) {
    const i0 = iv * stride;
    const i1 = i0 + uSegs;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
}

/**
 * First-person ridable 3D house cat rig with plush multi-shell volumetric fur.
 * Coordinate convention:
 *   +Z = forward (cat faces +Z)
 *   +Y = up
 *   Rider sits snugly behind the plush shoulder blades looking over the furry crown & ears,
 *   and can turn 360° to admire the seamless back and swishing fluffy tail.
 */
export class CatRig {
  constructor(initialCoatId = 'orange', { quality = 'high' } = {}) {
    this.root = new THREE.Group();
    // Apply yaw before local slope pitch so uphill/downhill never induces sideways roll!
    this.root.rotation.order = 'YXZ';

    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.quality = quality;
    this.shellSpec =
      quality === 'software'
        ? { torso: 5, neck: 4, head: 5, ear: 4, tail: 5, leg: 0 }
        : { torso: 14, neck: 10, head: 14, ear: 10, tail: 12, leg: 4 };

    this.coatId = initialCoatId;
    this.chonk = 1.0;
    this.petTimer = 0;
    this.earTwitchLeft = 0;
    this.earTwitchRight = 0;
    this.nextEarTwitch = 1.8;
    this.gaitTime = 0;
    this.loafBlend = 1.0;
    this.zoomiesBlend = 0.0;
    this.tailWeights = { loaf: 1.0, prowl: 0.0, trot: 0.0, zoomies: 0.0 };

    // Shared volumetric shell-fur shader uniforms
    this.furUniforms = createFurUniforms(initialCoatId);

    // Non-fur accent materials (inner ears, ear furnishings, nose, whiskers, collar & brass bell)
    this.earInnerMat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.0,
    });
    this.earTuftMat = new THREE.MeshStandardMaterial({
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
    });
    this.noseMat = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.04,
    });
    this.whiskerMat = new THREE.MeshStandardMaterial({
      color: 0xfaf5ec,
      roughness: 0.42,
      transparent: true,
      opacity: 0.84,
    });

    // Reusable scratch vectors for smooth parallel-transport GPU tail skinning
    this._tailDir = new THREE.Vector3();
    this._tailUpHint = new THREE.Vector3();
    this._tailRight = new THREE.Vector3();
    this._tailUp = new THREE.Vector3();

    this._buildBody();
    this._buildHead();
    this._buildLegs();
    this._buildTail();
    this._buildRiderAnchor();

    this.setCoat(initialCoatId);
    this.setChonk(1.0);
    this._updateTailCurve(0, 'loaf', 0, 1.0);
  }

  _buildBody() {
    const torsoGeo = createUnifiedTorsoGeometry();
    this.torso = createShellFurObject(torsoGeo, this.furUniforms, {
      shells: this.shellSpec.torso,
      furHeight: 0.036,
      combStrength: 0.84,
      tileU: 5.0,
      tileV: 4.0,
      renderOrder: 10,
      castShadow: true,
    });
    this.bodyGroup.add(this.torso);
  }

  _buildHead() {
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(NECK_PIVOT_REST.x, NECK_PIVOT_REST.y, NECK_PIVOT_REST.z);
    this.bodyGroup.add(this.neckPivot);

    // Solid closed plush trapezius & neck mantle bridging shoulders seamlessly into the skull
    const neckGeo = createNeckGeometry();
    this.neck = createShellFurObject(neckGeo, this.furUniforms, {
      shells: this.shellSpec.neck,
      furHeight: 0.032,
      combStrength: 0.84,
      tileU: 4.4,
      tileV: 2.3,
      renderOrder: 11,
      castShadow: true,
    });
    this.neckPivot.add(this.neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.28, 0.28);
    this.neckPivot.add(this.headGroup);

    // Sculpted feline skull + occiput + brow + cheekbones + whisker pads + petite muzzle
    const headGeo = createHeadGeometry();
    this.skull = createShellFurObject(headGeo, this.furUniforms, {
      shells: this.shellSpec.head,
      furHeight: 0.030,
      combStrength: 0.84,
      tileU: 4.4,
      tileV: 2.8,
      renderOrder: 12,
      castShadow: true,
    });
    this.headGroup.add(this.skull);

    // Cute soft triangular-rounded feline nose leather
    const noseGeo = new THREE.SphereGeometry(0.035, 16, 12);
    noseGeo.scale(1.24, 0.74, 0.68);
    const nose = new THREE.Mesh(noseGeo, this.noseMat);
    nose.position.set(0, -0.052, 0.376);
    this.headGroup.add(nose);

    // Sculpted cupped rounded-tip ears with independent pivots for expressive swiveling & twitching
    this.leftEar = this._makeEar(1);
    this.leftEar.position.set(0.156, 0.165, 0.01);
    this.headGroup.add(this.leftEar);

    this.rightEar = this._makeEar(-1);
    this.rightEar.position.set(-0.156, 0.165, 0.01);
    this.headGroup.add(this.rightEar);

    // Gracefully tapered cheek whiskers fanning cleanly from the whisker pads + delicate brow vibrissae
    this.whiskerGroup = new THREE.Group();
    this.whiskerGroup.position.set(0, -0.068, 0.275);
    this.headGroup.add(this.whiskerGroup);

    for (const side of [-1, 1]) {
      // 5 staggered cheek whiskers per side
      for (let i = 0; i < 5; i++) {
        const row = i % 2;
        const spreadY = (i - 2) * 0.015;
        const rootZ = 0.036 - row * 0.012;
        const lengthScale = 0.90 + (1.0 - Math.abs(i - 2) * 0.16) * 0.18;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.098, spreadY, rootZ),
          new THREE.Vector3(
            side * (0.255 * lengthScale),
            spreadY + 0.010 - i * 0.005,
            rootZ - 0.016 - i * 0.008
          ),
          new THREE.Vector3(
            side * (0.435 * lengthScale),
            spreadY - 0.022 - i * 0.008,
            rootZ - 0.072 - i * 0.014
          ),
        ]);
        const wGeo = createTaperedTubeGeometry(curve, 10, 0.0028, 0.0005, 5);
        const whisker = new THREE.Mesh(wGeo, this.whiskerMat);
        this.whiskerGroup.add(whisker);
      }

      // 2 delicate superciliary (eyebrow) vibrissae curving gracefully upward & outward
      for (let j = 0; j < 2; j++) {
        const browCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * (0.11 + j * 0.024), 0.182 - j * 0.012, -0.045 + j * 0.01),
          new THREE.Vector3(side * (0.18 + j * 0.03), 0.245 - j * 0.014, -0.015),
          new THREE.Vector3(side * (0.245 + j * 0.032), 0.282 - j * 0.02, -0.018 - j * 0.01),
        ]);
        const bGeo = createTaperedTubeGeometry(browCurve, 8, 0.0019, 0.0004, 4);
        const browWhisker = new THREE.Mesh(bGeo, this.whiskerMat);
        this.whiskerGroup.add(browWhisker);
      }
    }

    // Tailored cozy red-terracotta woven collar strap conforming snugly to the sculpted neck
    this.collarGroup = new THREE.Group();
    this.neckPivot.add(this.collarGroup);

    const collarGeo = createCollarStrapGeometry();
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xb84634,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.collarMesh = new THREE.Mesh(collarGeo, collarMat);
    this.collarGroup.add(this.collarMesh);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe6be5a,
      roughness: 0.24,
      metalness: 0.84,
    });

    // Subtle brass clasp keeper on the left side of the strap
    const claspSurf = evalNeckSurface(COLLAR_V_CENTER, 0, COLLAR_OUTER_OFFSET + 0.001);
    const claspGeo = new THREE.BoxGeometry(0.012, 0.048, 0.024);
    const clasp = new THREE.Mesh(claspGeo, brassMat);
    clasp.position.set(claspSurf.x, claspSurf.y, claspSurf.z);
    clasp.rotation.x = Math.atan2(claspSurf.ty, claspSurf.tz) - Math.PI * 0.5;
    this.collarGroup.add(clasp);

    // Exact ventral throat attachment point on outer collar perimeter for the brass D-ring & bell
    const throatSurf = evalNeckSurface(
      COLLAR_V_CENTER - COLLAR_V_DRAPE,
      -Math.PI * 0.5,
      COLLAR_OUTER_OFFSET
    );
    this._bellRestPos = new THREE.Vector3(throatSurf.x, throatSurf.y - 0.006, throatSurf.z + 0.006);

    const dRingGeo = new THREE.TorusGeometry(0.014, 0.0032, 8, 18);
    const dRing = new THREE.Mesh(dRingGeo, brassMat);
    dRing.position.copy(this._bellRestPos);
    dRing.rotation.y = Math.PI * 0.5;
    this.neckPivot.add(dRing);
    this.collarDRing = dRing;

    this.bellPivot = new THREE.Group();
    this.bellPivot.position.copy(this._bellRestPos);
    this.neckPivot.add(this.bellPivot);

    // Tiny brass loop + sculpted jingle bell with equatorial ridge & dark acoustic slit
    const bellLoopGeo = new THREE.TorusGeometry(0.009, 0.0024, 6, 14);
    const bellLoop = new THREE.Mesh(bellLoopGeo, brassMat);
    bellLoop.position.set(0, -0.012, 0);
    this.bellPivot.add(bellLoop);

    const bellGeo = new THREE.SphereGeometry(0.037, 18, 14);
    const bellMesh = new THREE.Mesh(bellGeo, brassMat);
    bellMesh.position.set(0, -0.048, 0);
    this.bellPivot.add(bellMesh);

    const bellSeamGeo = new THREE.TorusGeometry(0.0375, 0.0026, 8, 22);
    bellSeamGeo.rotateX(Math.PI * 0.5);
    const bellSeam = new THREE.Mesh(bellSeamGeo, brassMat);
    bellSeam.position.set(0, -0.048, 0);
    this.bellPivot.add(bellSeam);

    const slitMat = new THREE.MeshStandardMaterial({ color: 0x1b150e, roughness: 0.9 });
    const slitGeo = new THREE.BoxGeometry(0.032, 0.005, 0.007);
    const slit = new THREE.Mesh(slitGeo, slitMat);
    slit.position.set(0, -0.083, 0);
    this.bellPivot.add(slit);
  }

  _makeEar(side) {
    const pivot = new THREE.Group();
    pivot.rotation.z = -side * 0.24;
    pivot.rotation.x = 0.08;

    // Cupped rounded organic outer ear with velvety shell fur
    const outerGeo = createEarOuterGeometry(side);
    const outerFur = createShellFurObject(outerGeo, this.furUniforms, {
      shells: this.shellSpec.ear,
      furHeight: 0.019,
      combStrength: 0.72,
      tileU: 2.0,
      tileV: 1.8,
      renderOrder: 13,
      castShadow: true,
    });
    pivot.add(outerFur);

    // Contoured concave warm pink/peach inner ear lining nestled smoothly inside the cup
    const innerGeo = createEarInnerGeometry(side);
    const inner = new THREE.Mesh(innerGeo, this.earInnerMat);
    pivot.add(inner);

    // Delicate gracefully curved wispy ear furnishings sweeping outward from the inner medial rim
    for (let i = 0; i < 4; i++) {
      const f = i / 3;
      const baseY = 0.042 + f * 0.086;
      const span = 0.072 - f * 0.018;
      const tuftCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-side * (0.048 - f * 0.010), baseY, 0.038),
        new THREE.Vector3(-side * (0.012 - f * 0.008) + side * span * 0.28, baseY + 0.018, 0.046),
        new THREE.Vector3(side * (span * 0.56 - f * 0.014), baseY + 0.024 + f * 0.010, 0.048),
      ]);
      const tuftGeo = createTaperedTubeGeometry(tuftCurve, 6, 0.0085 - f * 0.0014, 0.001, 5);
      const tuft = new THREE.Mesh(tuftGeo, this.earTuftMat);
      pivot.add(tuft);
    }

    return pivot;
  }

  _buildLegs() {
    this.legs = [];
    const legSpecs = [
      { x: 0.23, z: 0.50, phase: 0 }, // front-left
      { x: -0.23, z: 0.50, phase: Math.PI }, // front-right
      { x: 0.24, z: -0.56, phase: Math.PI * 0.5 }, // back-left
      { x: -0.24, z: -0.56, phase: Math.PI * 1.5 }, // back-right
    ];

    for (const spec of legSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(spec.x, 0.50, spec.z);

      const legGeo = createLegGeometry(spec.x, spec.z);
      const legFur = createShellFurObject(legGeo, this.furUniforms, {
        shells: this.shellSpec.leg,
        furHeight: 0.018,
        combStrength: 0.72,
        tileU: 1.5,
        tileV: 1.5,
        renderOrder: 8,
        castShadow: true,
      });
      pivot.add(legFur);

      this.bodyGroup.add(pivot);
      this.legs.push({ pivot, phase: spec.phase, isFront: spec.z > 0 });
    }
  }

  _buildTail() {
    const tailGeo = createTailGeometry();
    this.tail = createShellFurObject(tailGeo, this.furUniforms, {
      shells: this.shellSpec.tail,
      furHeight: 0.038,
      combStrength: 0.76,
      tileU: 2.0,
      tileV: 3.5,
      isTail: true,
      renderOrder: 11,
      castShadow: true,
    });
    this.bodyGroup.add(this.tail);
  }

  _buildRiderAnchor() {
    // Camera seat sits snugly right behind the plush shoulder blades
    this.cameraAnchor = new THREE.Group();
    this.cameraAnchor.position.set(0, 1.44, 0.04);
    this.bodyGroup.add(this.cameraAnchor);
  }

  setCoat(coatId) {
    const coat = CAT_COATS.find((c) => c.id === coatId) || CAT_COATS[0];
    this.coatId = coat.id;

    this.furUniforms.uCoatId.value = COAT_INDEX[coat.id] ?? 0;
    this.earInnerMat.color.set(coat.earInner);
    this.earTuftMat.color.set(coat.belly);
    this.noseMat.color.set(coat.nose);
  }

  /**
   * Synchronizes the custom fur shader lighting with ApartmentWorld's active mood & sunbeam!
   */
  syncLighting(world, sunbeamBoost = 0.0) {
    this.furUniforms.uSunDir.value.copy(world.sunLight.position).normalize();
    this.furUniforms.uSunColor.value.copy(world.sunLight.color);
    this.furUniforms.uSunIntensity.value = world.sunLight.intensity;
    this.furUniforms.uHemiSky.value.copy(world.hemiLight.color);
    this.furUniforms.uHemiGround.value.copy(world.hemiLight.groundColor);
    this.furUniforms.uHemiIntensity.value = world.hemiLight.intensity;
    this.furUniforms.uAmbientColor.value.copy(world.ambientLight.color);
    this.furUniforms.uAmbientIntensity.value = world.ambientLight.intensity;
    if (world.scene.fog) {
      this.furUniforms.uFogColor.value.copy(world.scene.fog.color);
      this.furUniforms.uFogDensity.value = world.scene.fog.density;
    }
    this.furUniforms.uSunbeamBoost.value = sunbeamBoost;
  }

  setChonk(factor) {
    this.chonk = THREE.MathUtils.clamp(factor, 0.82, 1.32);
    const torsoScaleY = 0.96 + (this.chonk - 1.0) * 0.30;
    this.torso.scale.set(this.chonk, torsoScaleY, 1.0);

    // Subtly adapt trapezius/neck & collar contour to chonk so shoulders flow seamlessly into nape
    const neckChonkX = 1.0 + (this.chonk - 1.0) * 0.44;
    const neckChonkY = 1.0 + (this.chonk - 1.0) * 0.14;
    this.neck.scale.set(neckChonkX, neckChonkY, 1.0);
    this.collarGroup.scale.set(neckChonkX, neckChonkY, 1.0);

    // Keep dorsal shoulder-to-nape alignment smooth across sleek (0.85) to chonky (1.28)
    this.neckPivot.position.y = NECK_PIVOT_REST.y + (this.chonk - 1.0) * 0.12;

    // Keep D-ring & hanging bell cleanly anchored to the scaled collar's ventral edge
    const bellY = this._bellRestPos.y * neckChonkY;
    this.collarDRing.position.set(this._bellRestPos.x, bellY, this._bellRestPos.z);
    this.bellPivot.position.set(this._bellRestPos.x, bellY, this._bellRestPos.z);
  }

  triggerPet() {
    this.petTimer = 1.65;
  }

  /**
   * Computes 8 smooth spline points and twist-free parallel-transport orthonormal frames
   * for the GPU-skinned tapered plush tail, blending smoothly between gaits.
   */
  _updateTailCurve(time, gait, petFactor = 0, blendAlpha = 0.16) {
    const pts = this.furUniforms.uTailPos.value;
    const rights = this.furUniforms.uTailRight.value;
    const ups = this.furUniforms.uTailUp.value;
    const fwds = this.furUniforms.uTailForward.value;

    const gaits = ['loaf', 'prowl', 'trot', 'zoomies'];
    const targetGait = gaits.includes(gait) ? gait : 'zoomies';
    let weightSum = 0;
    for (const g of gaits) {
      this.tailWeights[g] = THREE.MathUtils.lerp(
        this.tailWeights[g],
        g === targetGait ? 1.0 : 0.0,
        blendAlpha
      );
      weightSum += this.tailWeights[g];
    }
    const invSum = weightSum > 0.0001 ? 1.0 / weightSum : 1.0;
    const wLoaf = this.tailWeights.loaf * invSum;
    const wProwl = this.tailWeights.prowl * invSum;
    const wTrot = this.tailWeights.trot * invSum;
    const wZoom = this.tailWeights.zoomies * invSum;

    const segLen = 0.178;
    // Anchor root cleanly inside the rump across all chonk levels
    let x = 0;
    let y = 0.60 + (this.chonk - 1.0) * 0.10;
    let z = -0.84;

    pts[0].set(x, y, z);

    for (let i = 1; i < 8; i++) {
      const s = i / 7;

      // 1. Loaf: cozy relaxed curve sweeping softly around right haunch on cushion/floor
      const loafPitch = -0.56 + s * 0.50;
      const loafYaw = 0.42 + s * 1.18 + Math.sin(time * 1.45 - s * 2.2) * (0.05 + s * 0.12);

      // 2. Prowl: low focused stalking sweep with gentle upward tip curl & hypnotic flick
      const prowlPitch = -0.26 + Math.pow(s, 1.7) * 0.48;
      const prowlYaw = Math.sin(time * 2.5 - s * 3.1) * (0.10 + s * 0.24);

      // 3. Trot: happy proud upright question-mark tail with charming curved hook at tip
      const trotPitch = 0.72 + Math.sin(s * Math.PI * 0.72) * 0.56 - Math.pow(s, 2.4) * 0.92;
      const trotYaw = Math.sin(this.gaitTime * 0.5 - s * 2.3) * (0.09 + s * 0.15);

      // 4. Zoomies: spirited arched banner streaming behind with lively high-frequency wave
      const zoomPitch = 0.18 + Math.sin(s * Math.PI * 1.15) * 0.22;
      const zoomYaw = Math.sin(time * 10.2 - s * 3.4) * (0.14 + s * 0.22);

      // Blend gait postures smoothly + affectionate upward quiver when petted
      let pitch =
        wLoaf * loafPitch +
        wProwl * prowlPitch +
        wTrot * trotPitch +
        wZoom * zoomPitch +
        petFactor * (0.28 * (1.0 - wLoaf) * (0.4 + 0.6 * s));

      const yaw =
        wLoaf * loafYaw +
        wProwl * prowlYaw +
        wTrot * trotYaw +
        wZoom * zoomYaw +
        petFactor * Math.sin(time * 14.0 - s * 2.5) * 0.06 * s;

      pitch = THREE.MathUtils.clamp(pitch, -1.15, 1.42);

      const cosP = Math.cos(pitch);
      const dx = Math.sin(yaw) * cosP * segLen;
      const dy = Math.sin(pitch) * segLen;
      const dz = -Math.cos(yaw) * cosP * segLen;

      x += dx;
      // Keep tail resting softly on top of floor/cushion during loaf without clipping underneath
      const minY = 0.275 - (1.0 - this.loafBlend) * 0.03;
      y = Math.max(minY, y + dy);
      z += dz;
      pts[i].set(x, y, z);
    }

    // Build smooth twist-free parallel-transport (Bishop) orthonormal frames along all 8 points
    for (let i = 0; i < 8; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(7, i + 1)];
      this._tailDir.subVectors(next, prev).normalize();

      if (i === 0) {
        this._tailUpHint.set(0, 1, 0);
        if (Math.abs(this._tailDir.y) > 0.92) {
          this._tailUpHint.set(0, 0, -1);
        }
        this._tailRight.crossVectors(this._tailUpHint, this._tailDir).normalize();
      } else {
        // Transport previous right vector smoothly perpendicular to the new tangent (zero sudden flips!)
        this._tailRight.copy(rights[i - 1]);
        const dot = this._tailRight.dot(this._tailDir);
        this._tailRight.addScaledVector(this._tailDir, -dot);
        if (this._tailRight.lengthSq() < 1e-6) {
          this._tailUpHint.set(1, 0, 0);
          this._tailRight.crossVectors(this._tailUpHint, this._tailDir);
        }
        this._tailRight.normalize();
      }

      this._tailUp.crossVectors(this._tailDir, this._tailRight).normalize();

      fwds[i].copy(this._tailDir);
      rights[i].copy(this._tailRight);
      ups[i].copy(this._tailUp);
    }
  }

  /**
   * Animate breathing, ears, head look-ahead, legs, fluffy tail, and loaf posture.
   * Returns { stepTriggered, strideBob, strideRoll } for camera & audio sync.
   */
  update(dt, { gait, speed, speedScale = 1.0, turnRate, time }) {
    const targetLoaf = gait === 'loaf' ? 1.0 : 0.0;
    this.loafBlend = THREE.MathUtils.lerp(this.loafBlend, targetLoaf, Math.min(1, dt * 4.5));

    const targetZoom = gait === 'zoomies' ? 1.0 : 0.0;
    this.zoomiesBlend = THREE.MathUtils.lerp(this.zoomiesBlend, targetZoom, Math.min(1, dt * 5.0));

    // Stride cadence depends on gait and scales up smoothly when pet-boosted
    const cadenceMap = {
      loaf: 0,
      prowl: 4.8,
      trot: 8.6,
      zoomies: 15.2,
    };
    const cadence = (cadenceMap[gait] || 0) * speedScale;
    const prevCycle = Math.floor((this.gaitTime / Math.PI) * 2);
    this.gaitTime += dt * cadence;
    const nextCycle = Math.floor((this.gaitTime / Math.PI) * 2);
    const stepTriggered = cadence > 0 && nextCycle !== prevCycle;

    // Breathing rhythm (slower & deeper while loafing)
    const breathFreq = gait === 'zoomies' ? 4.5 : gait === 'loaf' ? 1.65 : 2.6;
    const breathAmp = gait === 'loaf' ? 0.018 : 0.013;
    const breath = Math.sin(time * breathFreq) * breathAmp;

    // Body height & stride bounce (loafDrop=0.20 settles belly right on floor/rug without clipping!)
    const loafDrop = this.loafBlend * 0.20;
    const strideBob =
      gait === 'loaf'
        ? breath * 0.55
        : gait === 'prowl'
          ? Math.abs(Math.sin(this.gaitTime)) * 0.026
          : gait === 'trot'
            ? Math.abs(Math.sin(this.gaitTime)) * 0.058
            : Math.sin(this.gaitTime * 1.15) * 0.084;

    const strideRoll =
      gait === 'loaf'
        ? 0
        : gait === 'prowl'
          ? Math.sin(this.gaitTime) * 0.022
          : gait === 'trot'
            ? Math.sin(this.gaitTime) * 0.030
            : Math.sin(this.gaitTime * 0.85) * 0.044;

    const stridePitch =
      gait === 'zoomies'
        ? Math.cos(this.gaitTime * 1.15) * 0.048 - 0.024
        : gait === 'prowl'
          ? 0.042
          : 0;

    this.bodyGroup.position.y = -loafDrop + strideBob;
    this.bodyGroup.rotation.z = THREE.MathUtils.lerp(
      this.bodyGroup.rotation.z,
      strideRoll - THREE.MathUtils.clamp(turnRate * 0.14, -0.18, 0.18),
      Math.min(1, dt * 10)
    );
    this.bodyGroup.rotation.x = THREE.MathUtils.lerp(
      this.bodyGroup.rotation.x,
      stridePitch,
      Math.min(1, dt * 8)
    );

    // Subtle chest breathing expansion
    const breathScale = 1 + breath;
    this.torso.scale.y = (0.96 + (this.chonk - 1.0) * 0.30) * breathScale;

    // Head look-ahead into turns + prowl crouch + blissful petting duck & fur ripple!
    if (this.petTimer > 0) this.petTimer = Math.max(0, this.petTimer - dt);
    const petFactor = this.petTimer > 0 ? Math.sin((this.petTimer / 1.65) * Math.PI) : 0;

    this.furUniforms.uTime.value = time;
    this.furUniforms.uPetWave.value = petFactor;
    this.furUniforms.uZoomies.value = this.zoomiesBlend;

    const targetHeadYaw = THREE.MathUtils.clamp(-turnRate * 0.4, -0.4, 0.4) + Math.sin(time * 0.7) * 0.035;
    const targetHeadPitch =
      (gait === 'prowl' ? 0.15 : gait === 'zoomies' ? -0.06 : gait === 'loaf' ? 0.04 : 0.02) +
      petFactor * 0.13 +
      Math.sin(this.gaitTime) * (gait === 'trot' ? 0.032 : 0.012);
    const targetHeadRoll =
      THREE.MathUtils.clamp(turnRate * 0.05, -0.07, 0.07) + Math.sin(time * 0.9) * 0.012 + petFactor * 0.04;

    // Distribute cervical (neckPivot) and atlanto-occipital (headGroup) rotation organically so the
    // trapezius/shoulder transition stays silky smooth even during sharp turns & blissful petting!
    const neckLerpY = Math.min(1, dt * 6);
    const neckLerpX = Math.min(1, dt * 7);
    this.neckPivot.rotation.y = THREE.MathUtils.lerp(this.neckPivot.rotation.y, targetHeadYaw * 0.42, neckLerpY);
    this.neckPivot.rotation.x = THREE.MathUtils.lerp(this.neckPivot.rotation.x, targetHeadPitch * 0.45, neckLerpX);

    this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, targetHeadYaw * 0.58, neckLerpY);
    this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, targetHeadPitch * 0.55, neckLerpX);
    this.headGroup.rotation.z = THREE.MathUtils.lerp(this.headGroup.rotation.z, targetHeadRoll, neckLerpX);

    // Gentle damped bell pendulum swing on stride
    const swingAmpBell = Math.min(0.42, speed * 0.045);
    this.bellPivot.rotation.z = Math.sin(this.gaitTime * 1.2) * swingAmpBell;
    this.bellPivot.rotation.x = Math.cos(this.gaitTime * 1.2) * swingAmpBell * 0.45;

    // Independent ear swivels & occasional feline twitches
    this.nextEarTwitch -= dt;
    if (this.nextEarTwitch <= 0) {
      if (Math.random() > 0.5) this.earTwitchLeft = 1.0;
      else this.earTwitchRight = 1.0;
      this.nextEarTwitch = 1.6 + Math.random() * 3.4;
    }
    this.earTwitchLeft = Math.max(0, this.earTwitchLeft - dt * 5.5);
    this.earTwitchRight = Math.max(0, this.earTwitchRight - dt * 5.5);

    // Airplane ears during zoomies or blissful head-petting (base skirt stays cleanly embedded in skull)
    const airplane = (gait === 'zoomies' ? 0.40 : 0) + petFactor * 0.44;
    const earScan = Math.sin(time * 1.1) * 0.075;
    const turnSwivel = THREE.MathUtils.clamp(-turnRate * 0.12, -0.14, 0.14);

    this.leftEar.rotation.z = -0.24 - airplane - Math.sin(this.earTwitchLeft * Math.PI) * 0.30;
    this.leftEar.rotation.x = 0.08 - airplane * 0.56;
    this.leftEar.rotation.y = earScan + turnSwivel;

    this.rightEar.rotation.z = 0.24 + airplane + Math.sin(this.earTwitchRight * Math.PI) * 0.30;
    this.rightEar.rotation.x = 0.08 - airplane * 0.56;
    this.rightEar.rotation.y = -earScan * 0.7 + turnSwivel;

    // Legs tuck smoothly under body when loafing, stride otherwise
    for (const leg of this.legs) {
      if (gait === 'loaf') {
        leg.pivot.rotation.x = THREE.MathUtils.lerp(
          leg.pivot.rotation.x,
          leg.isFront ? 1.22 : -1.22,
          Math.min(1, dt * 5)
        );
      } else {
        const swingAmp = gait === 'prowl' ? 0.46 : gait === 'trot' ? 0.62 : 0.92;
        const phase = gait === 'zoomies' ? (leg.isFront ? 0 : Math.PI * 0.85) : leg.phase;
        leg.pivot.rotation.x = Math.sin(this.gaitTime + phase) * swingAmp;
      }
    }

    // Update seamless GPU-skinned plush tail curve with smooth gait blending
    this._updateTailCurve(time, gait, petFactor, Math.min(1, dt * 4.2));

    return { stepTriggered, strideBob, strideRoll };
  }
}
