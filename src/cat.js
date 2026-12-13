import * as THREE from 'three';
import { CAT_COATS } from './textures.js';
import { COAT_INDEX, createFurUniforms, createShellFurObject } from './fur.js';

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
 * Smooth unified feline torso (chest -> shoulders/withers -> sleek back -> plush haunches).
 * Poles are placed at the hidden front chest (under chin) & rear tail socket, so the entire
 * visible back, shoulders, flanks, and rump have ZERO UV pinching and ZERO polygon seams!
 */
function createUnifiedTorsoGeometry() {
  const uSegs = 32;
  const vSegs = 26;

  // Profile along v ∈ [0 (rear tip), 1 (front chest tip)]
  const zMin = -1.04;
  const zMax = 0.88;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    // Seam placed at bottom belly (theta = -PI/2)
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Smooth organic capsule envelope (rounded ends, never pointy)
    const endCap = Math.pow(Math.max(0.0001, Math.sin(v * Math.PI)), 0.52);

    // Anatomical width & height modulation along spine:
    // v ≈ 0.20 = plump haunches, v ≈ 0.50 = sleek mid-back, v ≈ 0.74 = plush shoulder ruff
    const rumpBulge = Math.exp(-Math.pow((v - 0.22) / 0.22, 2)) * 0.085;
    const shoulderBulge = Math.exp(-Math.pow((v - 0.74) / 0.2, 2)) * 0.075;
    const chestFull = Math.exp(-Math.pow((v - 0.88) / 0.14, 2)) * 0.03;

    const rx = (0.39 + rumpBulge + shoulderBulge) * endCap;
    const ry = (0.33 + rumpBulge * 0.72 + shoulderBulge * 0.85 + chestFull) * endCap;

    // Spine arch: gently rises toward shoulders, softens at rump
    const centerY =
      0.58 +
      Math.sin(v * Math.PI) * 0.04 +
      Math.exp(-Math.pow((v - 0.76) / 0.24, 2)) * 0.075 -
      Math.exp(-Math.pow((v - 0.94) / 0.14, 2)) * 0.06;

    const z = zMin + (zMax - zMin) * v;

    // Gentle feline pear contour: slightly wider lower flanks, softly rounded spine
    const pear = 1.0 - sinT * 0.07;
    const x = cosT * rx * pear;
    const y = centerY + sinT * ry;

    // Natural grooming flow: sweeps backward (-Z), parting softly from the spine down the flanks
    const sideSign = cosT >= 0 ? 1 : -1;
    const sideAmount = Math.abs(cosT);
    const fx = sideSign * sideAmount * 0.32;
    const fy = -0.26 * (1.0 - Math.max(0, sinT) * 0.65);
    const fz = -0.92;
    const fl = Math.hypot(fx, fy, fz) || 1;

    // Plush extra fluff at shoulder ruff, chest bib, and haunches
    const ruffFluff = Math.exp(-Math.pow((v - 0.78) / 0.22, 2)) * 0.24;
    const haunchFluff = Math.exp(-Math.pow((v - 0.18) / 0.22, 2)) * 0.14;
    const furLen = 0.96 + ruffFluff + haunchFluff;

    return {
      pos: [x, y, z],
      catPos: [x, y, z],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen,
    };
  });

  // Weld wrap-seam normals cleanly along u=0 and u=1
  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Solid closed plush feline neck capsule bridging seamlessly from deep inside the torso
 * shoulders up into the center of the skull (zero open edges or gaps from any look angle!).
 */
function createNeckGeometry() {
  const uSegs = 26;
  const vSegs = 20;

  // Spine path in neckPivot local space (neckPivot sits at (0, 0.72, 0.56) in body space):
  // v = 0 starts deep inside the torso shoulders (0, -0.18, -0.22),
  // curves through the shoulder/neck bridge (0, 0.04, 0.04),
  // and ends closed inside the center of the head (0, 0.28, 0.28).
  const p0 = new THREE.Vector3(0, -0.18, -0.22);
  const p1 = new THREE.Vector3(0, 0.06, 0.05);
  const p2 = new THREE.Vector3(0, 0.28, 0.28);

  const evalSpine = (t) => {
    const it = 1 - t;
    const x = 0;
    const y = it * it * p0.y + 2 * it * t * p1.y + t * t * p2.y;
    const z = it * it * p0.z + 2 * it * t * p1.z + t * t * p2.z;
    // Derivative tangent along spine
    const dy = 2 * it * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    const dz = 2 * it * (p1.z - p0.z) + 2 * t * (p2.z - p1.z);
    const len = Math.hypot(dy, dz) || 1;
    return { x, y, z, ty: dy / len, tz: dz / len };
  };

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const sp = evalSpine(v);
    // Smooth closed rounded end caps at both v=0 (inside torso) and v=1 (inside head)
    const endCap = Math.pow(Math.max(0.0002, Math.sin(v * Math.PI)), 0.36);

    // Fuller plush shoulder ruff near torso (v ~ 0.25), sleek velvety neck under skull (v ~ 0.75)
    const rx = (0.315 - v * 0.055) * endCap;
    const ry = (0.315 - v * 0.065) * endCap;

    // Cross-section basis perpendicular to spine tangent (0, ty, tz):
    // Right = (1, 0, 0), Up = (0, tz, -ty) so Right × Up = (0, ty, tz) = Forward!
    const x = sp.x + cosT * rx;
    const y = sp.y + sinT * ry * sp.tz;
    const z = sp.z - sinT * ry * sp.ty;

    // Fur sweeps down & back from head onto shoulders
    const fx = cosT * 0.26;
    const fy = -0.52;
    const fz = -0.81;
    const fl = Math.hypot(fx, fy, fz) || 1;

    return {
      pos: [x, y, z],
      catPos: [x, y + 0.72, z + 0.56],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen: 1.12 - v * 0.18,
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Sculpted feline head + puffy cheeks + soft muzzle in ONE continuous high-res mesh!
 * Poles are tilted into the hidden neck socket so the crown and back of head have ZERO pole pinch!
 */
function createHeadGeometry() {
  const uSegs = 32;
  const vSegs = 24;

  // Tilt parameterization axis 42° downward so the v=0 pole hides inside the neck socket!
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

    // Base feline cranium ellipsoid
    let x = sx * 0.335;
    let y = sy * 0.292;
    let z = sz * 0.312;

    // Soft puffy feline cheeks (lower front sides)
    const cheekMask =
      Math.exp(-Math.pow((sz - 0.42) / 0.42, 2)) *
      Math.exp(-Math.pow((sy + 0.26) / 0.42, 2)) *
      Math.pow(Math.abs(sx), 1.3);
    x += Math.sign(sx) * cheekMask * 0.062;
    y -= cheekMask * 0.018;

    // Soft rounded feline snout/muzzle extending forward around nose
    const muzzleMask =
      Math.exp(-Math.pow((sz - 0.88) / 0.32, 2)) * Math.exp(-Math.pow((sy + 0.18) / 0.52, 2));
    z += muzzleMask * 0.105;
    y -= muzzleMask * 0.04;

    // Gently flatten crown slightly so ears perch naturally
    if (sy > 0.45) {
      y -= (sy - 0.45) * 0.022;
    }

    // Grooming flow: radiates smoothly backward from brow over crown toward nape
    const fx = sx * 0.28;
    const fy = sy * 0.14 - 0.24;
    const fz = -0.92;
    const fl = Math.hypot(fx, fy, fz) || 1;

    // Short velvety fur on muzzle/forehead, fluffier on cheeks & nape!
    const furLen = 0.68 + (1.0 - sz * 0.5) * 0.24 + cheekMask * 0.36;

    return {
      pos: [x, y, z],
      catPos: [x, y + 1.0, z + 0.84],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen,
    };
  });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Sculpted, softly rounded feline outer ear shell whose closed base blends cleanly into the skull.
 */
function createEarOuterGeometry(side) {
  const uSegs = 16;
  const vSegs = 14;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Close smoothly at v=0 inside skull and round smoothly at v=1 ear apex
    const baseClose = v < 0.12 ? Math.pow(Math.max(0.0005, v / 0.12), 0.45) : 1.0;
    const tipCurve = Math.pow(Math.max(0.002, 1.0 - Math.pow(v, 1.55)), 0.58) * baseClose;
    const halfWidth = 0.122 * tipCurve;
    const depth = 0.066 * tipCurve;

    const lateralCurve = -side * Math.sin(v * Math.PI) * 0.014;
    const cup = sinT > 0 ? -sinT * 0.022 * Math.sin(v * Math.PI) : 0;

    // Curve bottom rim down into skull dome so no straight outer corner edge ever shows!
    const skirtDrop = (1.0 - v) * (1.0 - v) * 0.055;
    const x = cosT * halfWidth + lateralCurve;
    const y = v * 0.255 - skirtDrop;
    const z = sinT * depth + cup - Math.pow(v, 1.8) * 0.014;

    const fx = cosT * 0.18;
    const fy = 0.94;
    const fz = sinT * 0.15;
    const fl = Math.hypot(fx, fy, fz) || 1;

    const furLen = 0.95 - v * 0.36;

    return {
      pos: [x, y, z],
      catPos: [side * 0.156 + x, 1.165 + y, 0.85 + z],
      flow: [fx / fl, fy / fl, fz / fl],
      furLen,
    };
  }, { flipWinding: true });

  fixClosedSeamNormals(geo, uSegs, vSegs);
  return geo;
}

/**
 * Seamless GPU-skinned continuous fluffy tail tube (zero segmented capsule joints!).
 */
function createTailGeometry() {
  const uSegs = 20;
  const vSegs = 36;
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
    // Smooth rounded tip dome at s -> 1.0, plus gentle flared root at s -> 0.0
    const tipRound = s > 0.88 ? Math.sqrt(Math.max(0.0004, 1.0 - Math.pow((s - 0.88) / 0.12, 2))) : 1.0;
    const rootFlare = Math.pow(1.0 - s, 3.0) * 0.028;
    const radius = (0.088 + rootFlare - s * 0.022) * tipRound;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const lx = cosT * radius;
      const ly = sinT * radius;

      // Placeholder rest pose in bounding space
      positions[idx * 3] = lx;
      positions[idx * 3 + 1] = 0.68 + ly;
      positions[idx * 3 + 2] = -0.96 - s * 1.12;

      // Local normal in tail frame (x=right, y=up, z=forward along tail)
      const tipNz = s > 0.88 ? (s - 0.88) / 0.12 : 0.0;
      const nx = cosT * tipRound;
      const ny = sinT * tipRound;
      const nl = Math.hypot(nx, ny, tipNz) || 1;
      normals[idx * 3] = nx / nl;
      normals[idx * 3 + 1] = ny / nl;
      normals[idx * 3 + 2] = tipNz / nl;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = s;

      // Continuous 3D cat-space position so tabby rings & Siamese tail tip shade smoothly
      catPositions[idx * 3] = lx;
      catPositions[idx * 3 + 1] = 0.68 + ly;
      catPositions[idx * 3 + 2] = -0.92 - s * 1.15;

      // Fur flows sleekly down the tail toward the tip (+Z in local tail frame)
      furFlows[idx * 3] = cosT * 0.2;
      furFlows[idx * 3 + 1] = sinT * 0.2;
      furFlows[idx * 3 + 2] = 0.96;

      // Extra fluffy bottle-brush tail!
      furLens[idx] = 1.05 + Math.sin(s * Math.PI) * 0.25;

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
 * Smooth velvety cat leg + rounded paw in one continuous mesh.
 */
function createLegGeometry(sideX, baseZ) {
  const uSegs = 16;
  const vSegs = 14;

  const geo = buildParametricFurGeometry(uSegs, vSegs, (u, v) => {
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // v = 0 (upper leg socket inside torso) -> v = 1 (bottom of rounded paw)
    const pawCap = v > 0.86 ? Math.sqrt(Math.max(0.001, 1.0 - Math.pow((v - 0.86) / 0.14, 2))) : 1.0;
    const pawBulge = Math.exp(-Math.pow((v - 0.86) / 0.1, 2)) * 0.025;
    const rx = (0.11 - v * 0.028 + pawBulge) * pawCap;
    const rz = (0.115 - v * 0.022 + pawBulge * 1.45) * pawCap;

    const x = cosT * rx;
    const y = -v * 0.50;
    const z = sinT * rz + Math.pow(v, 3.0) * 0.045;

    return {
      pos: [x, y, z],
      catPos: [sideX + x, 0.50 + y, baseZ + z],
      flow: [cosT * 0.12, -0.96, sinT * 0.12],
      furLen: 0.92 - v * 0.35,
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

    // Shared volumetric shell-fur shader uniforms
    this.furUniforms = createFurUniforms(initialCoatId);

    // Non-fur accent materials (inner ears, nose, whiskers, collar & brass bell)
    this.earInnerMat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.0,
    });
    this.earTuftMat = new THREE.MeshStandardMaterial({
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
    });
    this.noseMat = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.04,
    });
    this.whiskerMat = new THREE.MeshStandardMaterial({
      color: 0xfaf5ec,
      roughness: 0.45,
      transparent: true,
      opacity: 0.82,
    });

    // Reusable scratch vectors for smooth GPU tail skinning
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
    this._updateTailCurve(0, 'loaf');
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
    this.neckPivot.position.set(0, 0.72, 0.56);
    this.bodyGroup.add(this.neckPivot);

    // Solid closed plush furry neck capsule bridging shoulders smoothly into the skull
    const neckGeo = createNeckGeometry();
    this.neck = createShellFurObject(neckGeo, this.furUniforms, {
      shells: this.shellSpec.neck,
      furHeight: 0.036,
      combStrength: 0.85,
      tileU: 4.0,
      tileV: 2.6,
      renderOrder: 11,
      castShadow: true,
    });
    this.neckPivot.add(this.neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.28, 0.28);
    this.neckPivot.add(this.headGroup);

    // Sculpted feline skull + puffy cheeks + soft muzzle with dense velvety shell fur
    const headGeo = createHeadGeometry();
    this.skull = createShellFurObject(headGeo, this.furUniforms, {
      shells: this.shellSpec.head,
      furHeight: 0.026,
      combStrength: 0.85,
      tileU: 4.0,
      tileV: 3.2,
      renderOrder: 12,
      castShadow: true,
    });
    this.headGroup.add(this.skull);

    // Cute soft feline nose tip
    const noseGeo = new THREE.SphereGeometry(0.038, 16, 12);
    noseGeo.scale(1.25, 0.78, 0.72);
    const nose = new THREE.Mesh(noseGeo, this.noseMat);
    nose.position.set(0, -0.055, 0.372);
    this.headGroup.add(nose);

    // Sculpted rounded-tip ears with independent pivots for expressive swiveling & twitching
    this.leftEar = this._makeEar(1);
    this.leftEar.position.set(0.156, 0.165, 0.01);
    this.headGroup.add(this.leftEar);

    this.rightEar = this._makeEar(-1);
    this.rightEar.position.set(-0.156, 0.165, 0.01);
    this.headGroup.add(this.rightEar);

    // Gently curved tapered whiskers fanning cleanly out from the puffy cheeks
    this.whiskerGroup = new THREE.Group();
    this.whiskerGroup.position.set(0, -0.068, 0.27);
    this.headGroup.add(this.whiskerGroup);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const spreadY = (i - 1.5) * 0.018;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.11, spreadY, 0.03),
          new THREE.Vector3(side * 0.26, spreadY + 0.008 - i * 0.006, 0.01 - i * 0.01),
          new THREE.Vector3(side * 0.43, spreadY - 0.018 - i * 0.008, -0.045 - i * 0.016),
        ]);
        const wGeo = new THREE.TubeGeometry(curve, 10, 0.0022, 5, false);
        const whisker = new THREE.Mesh(wGeo, this.whiskerMat);
        this.whiskerGroup.add(whisker);
      }
    }

    // Snug cozy red-terracotta collar perpendicular to neck spine, nestled into the fur
    const collarGeo = new THREE.TorusGeometry(0.282, 0.022, 12, 36);
    collarGeo.rotateX(-Math.PI * 0.25);
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xb54836, roughness: 0.7 });
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.set(0, 0.08, 0.07);
    this.neckPivot.add(collar);

    this.bellPivot = new THREE.Group();
    this.bellPivot.position.set(0, -0.12, 0.27);
    this.neckPivot.add(this.bellPivot);

    const bellGeo = new THREE.SphereGeometry(0.04, 16, 12);
    const bellMat = new THREE.MeshStandardMaterial({
      color: 0xe6be5a,
      roughness: 0.26,
      metalness: 0.82,
    });
    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    bellMesh.position.set(0, -0.042, 0);
    this.bellPivot.add(bellMesh);
  }

  _makeEar(side) {
    const pivot = new THREE.Group();
    pivot.rotation.z = -side * 0.24;
    pivot.rotation.x = 0.08;

    // Rounded organic outer ear with velvety shell fur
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

    // Soft concave warm pink/peach inner ear lining nestled cleanly inside the front opening
    const innerGeo = new THREE.SphereGeometry(0.082, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.65);
    innerGeo.scale(0.95, 1.85, 0.24);
    innerGeo.translate(-side * 0.006, 0.095, 0.036);
    const inner = new THREE.Mesh(innerGeo, this.earInnerMat);
    pivot.add(inner);

    // Delicate wispy inner ear furnishing tufts
    for (let i = 0; i < 3; i++) {
      const tuftGeo = new THREE.ConeGeometry(0.014, 0.068 - i * 0.01, 7);
      const tuft = new THREE.Mesh(tuftGeo, this.earTuftMat);
      tuft.position.set(-side * (0.032 - i * 0.014), 0.065 + i * 0.032, 0.052);
      tuft.rotation.z = side * (0.55 - i * 0.14);
      tuft.rotation.x = 0.18;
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
    this.torso.scale.set(this.chonk, 0.96 + (this.chonk - 1) * 0.35, 1.0);
  }

  triggerPet() {
    this.petTimer = 1.65;
  }

  /**
   * Computes 8 smooth spline points and continuous orthonormal frames for the GPU-skinned plush tail.
   */
  _updateTailCurve(time, gait) {
    const pts = this.furUniforms.uTailPos.value;
    const rights = this.furUniforms.uTailRight.value;
    const ups = this.furUniforms.uTailUp.value;
    const fwds = this.furUniforms.uTailForward.value;

    const segLen = 0.175;
    let x = 0;
    let y = 0.62;
    let z = -0.85;

    pts[0].set(x, y, z);

    for (let i = 1; i < 8; i++) {
      const s = i / 7;
      let pitch;
      let yaw;

      if (gait === 'loaf') {
        // Cozy relaxed curve sweeping softly around the right flank on the floor/cushion
        pitch = -0.52 + s * 0.36;
        yaw = 0.45 + s * 1.15 + Math.sin(time * 1.5 - s * 2.2) * (0.08 + s * 0.14);
      } else if (gait === 'prowl') {
        // Low focused stalking tail with subtle tip flick
        pitch = -0.18 + Math.sin(s * Math.PI) * 0.14;
        yaw = Math.sin(time * 2.6 - s * 3.0) * (0.14 + s * 0.24);
      } else if (gait === 'trot') {
        // Happy upright question-mark tail!
        pitch = 0.92 - Math.pow(s, 1.6) * 0.65;
        yaw = Math.sin(this.gaitTime * 0.5 - s * 2.4) * (0.12 + s * 0.16);
      } else {
        // 3 AM Zoomies: puffed horizontal banner streaming behind!
        pitch = 0.12 + Math.sin(s * Math.PI * 1.2) * 0.15;
        yaw = Math.sin(time * 10.5 - s * 3.4) * (0.16 + s * 0.22);
      }

      const cosP = Math.cos(pitch);
      const dx = Math.sin(yaw) * cosP * segLen;
      const dy = Math.sin(pitch) * segLen;
      const dz = -Math.cos(yaw) * cosP * segLen;

      x += dx;
      y = Math.max(0.24, y + dy);
      z += dz;
      pts[i].set(x, y, z);
    }

    // Build smooth continuous orthonormal frames along the 8 points
    for (let i = 0; i < 8; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(7, i + 1)];
      this._tailDir.subVectors(next, prev).normalize();

      // Choose a stable up hint not parallel to tangent
      if (Math.abs(this._tailDir.y) > 0.92) {
        this._tailUpHint.set(0, 0, -1);
      } else {
        this._tailUpHint.set(0, 1, 0);
      }
      this._tailRight.crossVectors(this._tailUpHint, this._tailDir).normalize();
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
    const breathAmp = gait === 'loaf' ? 0.02 : 0.014;
    const breath = Math.sin(time * breathFreq) * breathAmp;

    // Body height & stride bounce (loafDrop=0.20 settles belly right on floor/rug without clipping!)
    const loafDrop = this.loafBlend * 0.20;
    const strideBob =
      gait === 'loaf'
        ? breath * 0.6
        : gait === 'prowl'
          ? Math.abs(Math.sin(this.gaitTime)) * 0.028
          : gait === 'trot'
            ? Math.abs(Math.sin(this.gaitTime)) * 0.062
            : Math.sin(this.gaitTime * 1.15) * 0.088;

    const strideRoll =
      gait === 'loaf'
        ? 0
        : gait === 'prowl'
          ? Math.sin(this.gaitTime) * 0.024
          : gait === 'trot'
            ? Math.sin(this.gaitTime) * 0.032
            : Math.sin(this.gaitTime * 0.85) * 0.048;

    const stridePitch =
      gait === 'zoomies'
        ? Math.cos(this.gaitTime * 1.15) * 0.052 - 0.025
        : gait === 'prowl'
          ? 0.045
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
    this.torso.scale.y = (0.96 + (this.chonk - 1) * 0.35) * breathScale;

    // Head look-ahead into turns + prowl crouch + blissful petting duck & fur ripple!
    if (this.petTimer > 0) this.petTimer = Math.max(0, this.petTimer - dt);
    const petFactor = this.petTimer > 0 ? Math.sin((this.petTimer / 1.65) * Math.PI) : 0;

    this.furUniforms.uTime.value = time;
    this.furUniforms.uPetWave.value = petFactor;
    this.furUniforms.uZoomies.value = this.zoomiesBlend;

    const targetHeadYaw = THREE.MathUtils.clamp(-turnRate * 0.4, -0.4, 0.4) + Math.sin(time * 0.7) * 0.035;
    const targetHeadPitch =
      (gait === 'prowl' ? 0.16 : gait === 'zoomies' ? -0.07 : gait === 'loaf' ? 0.05 : 0.02) +
      petFactor * 0.13 +
      Math.sin(this.gaitTime) * (gait === 'trot' ? 0.038 : 0.014);

    this.neckPivot.rotation.y = THREE.MathUtils.lerp(this.neckPivot.rotation.y, targetHeadYaw, Math.min(1, dt * 6));
    this.neckPivot.rotation.x = THREE.MathUtils.lerp(this.neckPivot.rotation.x, targetHeadPitch, Math.min(1, dt * 7));
    this.bellPivot.rotation.z = Math.sin(this.gaitTime * 1.2) * Math.min(0.45, speed * 0.05);

    // Independent ear swivels & occasional feline twitches
    this.nextEarTwitch -= dt;
    if (this.nextEarTwitch <= 0) {
      if (Math.random() > 0.5) this.earTwitchLeft = 1.0;
      else this.earTwitchRight = 1.0;
      this.nextEarTwitch = 1.6 + Math.random() * 3.4;
    }
    this.earTwitchLeft = Math.max(0, this.earTwitchLeft - dt * 5.5);
    this.earTwitchRight = Math.max(0, this.earTwitchRight - dt * 5.5);

    // Airplane ears during zoomies or blissful head-petting!
    const airplane = (gait === 'zoomies' ? 0.44 : 0) + petFactor * 0.48;
    const earScan = Math.sin(time * 1.1) * 0.075;

    this.leftEar.rotation.z = -0.24 - airplane - Math.sin(this.earTwitchLeft * Math.PI) * 0.34;
    this.leftEar.rotation.x = 0.08 - airplane * 0.62;
    this.leftEar.rotation.y = earScan;

    this.rightEar.rotation.z = 0.24 + airplane + Math.sin(this.earTwitchRight * Math.PI) * 0.34;
    this.rightEar.rotation.x = 0.08 - airplane * 0.62;
    this.rightEar.rotation.y = -earScan * 0.7;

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

    // Update seamless GPU-skinned plush tail curve
    this._updateTailCurve(time, gait);

    return { stepTriggered, strideBob, strideRoll };
  }
}
