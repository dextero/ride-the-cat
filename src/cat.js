import * as THREE from 'three';
import { CAT_COATS, getCatFurTexture } from './textures.js';

/**
 * First-person ridable 3D house cat rig.
 * Coordinate convention:
 *   +Z = forward (cat faces +Z)
 *   +Y = up
 *   Rider sits near (0, 1.04, 0.05) looking toward +Z over the neck & ears,
 *   and can look back (-Z) to see the articulated tail swishing behind!
 */
export class CatRig {
  constructor(initialCoatId = 'orange') {
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.coatId = initialCoatId;
    this.chonk = 1.0; // 0.85 (slim) .. 1.28 (chonk)
    this.petTimer = 0;
    this.earTwitchLeft = 0;
    this.earTwitchRight = 0;
    this.nextEarTwitch = 1.8;
    this.gaitTime = 0;
    this.loafBlend = 1.0; // 1 = loafing/settled, 0 = upright walking/running

    // Shared materials updated dynamically when switching coat
    this.furMat = new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0.0,
    });
    this.pointMat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.0,
    });
    this.bellyMat = new THREE.MeshStandardMaterial({
      roughness: 0.94,
      metalness: 0.0,
    });
    this.earInnerMat = new THREE.MeshStandardMaterial({
      roughness: 0.88,
      metalness: 0.0,
    });
    this.noseMat = new THREE.MeshStandardMaterial({
      roughness: 0.45,
      metalness: 0.05,
    });
    this.whiskerMat = new THREE.MeshBasicMaterial({
      color: 0xf7f2e8,
      transparent: true,
      opacity: 0.85,
    });

    this._buildBody();
    this._buildHead();
    this._buildLegs();
    this._buildTail();
    this._buildRiderAnchor();
    this.setCoat(initialCoatId);
  }

  _buildBody() {
    // Main plush torso capsule-like ellipsoid
    const torsoGeo = new THREE.SphereGeometry(0.46, 28, 22);
    torsoGeo.scale(0.95, 0.82, 1.95);
    this.torso = new THREE.Mesh(torsoGeo, this.furMat);
    this.torso.position.set(0, 0.62, -0.05);
    this.torso.castShadow = true;
    this.torso.receiveShadow = true;
    this.bodyGroup.add(this.torso);

    // Shoulder/withers ruff right beneath the tiny rider
    const ruffGeo = new THREE.SphereGeometry(0.39, 24, 18);
    ruffGeo.scale(1.06, 0.9, 1.15);
    this.ruff = new THREE.Mesh(ruffGeo, this.furMat);
    this.ruff.position.set(0, 0.72, 0.42);
    this.ruff.castShadow = true;
    this.bodyGroup.add(this.ruff);

    // Soft chest bib (shows white on tuxedo, cream on orange/calico)
    const chestGeo = new THREE.SphereGeometry(0.3, 18, 14);
    chestGeo.scale(0.9, 1.0, 0.95);
    this.chest = new THREE.Mesh(chestGeo, this.bellyMat);
    this.chest.position.set(0, 0.56, 0.74);
    this.bodyGroup.add(this.chest);

    // Rear haunches / fluffy rump visible when looking backward
    const rumpGeo = new THREE.SphereGeometry(0.42, 22, 16);
    rumpGeo.scale(1.04, 0.9, 1.05);
    this.rump = new THREE.Mesh(rumpGeo, this.furMat);
    this.rump.position.set(0, 0.64, -0.68);
    this.rump.castShadow = true;
    this.bodyGroup.add(this.rump);

    // Cozy tiny woven red-terracotta saddle blanket / bandana for our tiny borrower rider!
    const blanketGeo = new THREE.CylinderGeometry(0.43, 0.45, 0.44, 24, 1, true, -Math.PI * 0.46, Math.PI * 0.92);
    blanketGeo.rotateZ(Math.PI * 0.5);
    blanketGeo.rotateY(Math.PI * 0.5);
    const blanketMat = new THREE.MeshStandardMaterial({
      color: 0xc25b3f,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    this.blanket = new THREE.Mesh(blanketGeo, blanketMat);
    this.blanket.position.set(0, 0.62, 0.04);
    this.blanket.scale.set(1.04, 0.92, 1.0);
    this.bodyGroup.add(this.blanket);
  }

  _buildHead() {
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 0.76, 0.66);
    this.bodyGroup.add(this.neckPivot);

    // Plush furry neck bridge connecting shoulders to head
    const neckGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.44, 20);
    neckGeo.rotateX(Math.PI * 0.34);
    const neckMesh = new THREE.Mesh(neckGeo, this.furMat);
    neckMesh.position.set(0, 0.11, 0.14);
    neckMesh.castShadow = true;
    this.neckPivot.add(neckMesh);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.27, 0.34);
    this.neckPivot.add(this.headGroup);

    // Cranium (slightly wide & soft feline dome)
    const skullGeo = new THREE.SphereGeometry(0.31, 26, 20);
    skullGeo.scale(1.09, 0.94, 1.02);
    this.skull = new THREE.Mesh(skullGeo, this.furMat);
    this.skull.castShadow = true;
    this.headGroup.add(this.skull);

    // Soft puffy cheeks
    const cheekGeo = new THREE.SphereGeometry(0.15, 16, 12);
    const leftCheek = new THREE.Mesh(cheekGeo, this.furMat);
    leftCheek.position.set(0.16, -0.07, 0.16);
    leftCheek.scale.set(1.1, 0.85, 1.0);
    this.headGroup.add(leftCheek);

    const rightCheek = leftCheek.clone();
    rightCheek.position.x = -0.16;
    this.headGroup.add(rightCheek);

    // Snout / muzzle (uses pointMat so Siamese cats get their chocolate face mask!)
    const snoutGeo = new THREE.SphereGeometry(0.145, 18, 14);
    snoutGeo.scale(1.15, 0.8, 1.1);
    this.snout = new THREE.Mesh(snoutGeo, this.pointMat);
    this.snout.position.set(0, -0.075, 0.25);
    this.headGroup.add(this.snout);

    // Little triangular pink/dark nose
    const noseGeo = new THREE.SphereGeometry(0.042, 12, 10);
    noseGeo.scale(1.2, 0.8, 0.8);
    const nose = new THREE.Mesh(noseGeo, this.noseMat);
    nose.position.set(0, -0.035, 0.375);
    this.headGroup.add(nose);

    // Ears (independent left/right pivots for expressive swiveling & twitching!)
    this.leftEar = this._makeEar(1);
    this.leftEar.position.set(0.17, 0.2, 0.02);
    this.headGroup.add(this.leftEar);

    this.rightEar = this._makeEar(-1);
    this.rightEar.position.set(-0.17, 0.2, 0.02);
    this.headGroup.add(this.rightEar);

    // Subtle ear-tuft fur puffs
    const tuftGeo = new THREE.ConeGeometry(0.032, 0.09, 6);
    const leftTuft = new THREE.Mesh(tuftGeo, this.bellyMat);
    leftTuft.position.set(0.02, 0.07, 0.02);
    leftTuft.rotation.z = -0.25;
    this.leftEar.add(leftTuft);

    const rightTuft = leftTuft.clone();
    rightTuft.position.x = -0.02;
    rightTuft.rotation.z = 0.25;
    this.rightEar.add(rightTuft);

    // Whiskers fanning cleanly from both sides of the muzzle (visible at periphery!)
    this.whiskerGroup = new THREE.Group();
    this.whiskerGroup.position.set(0, -0.07, 0.28);
    this.headGroup.add(this.whiskerGroup);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const wGeo = new THREE.CylinderGeometry(0.0035, 0.0012, 0.36, 5);
        wGeo.rotateZ(Math.PI * 0.5);
        const whisker = new THREE.Mesh(wGeo, this.whiskerMat);
        whisker.position.set(side * 0.24, (i - 1) * 0.026, -0.02 + i * 0.012);
        whisker.rotation.y = side * (-0.22 - i * 0.08);
        whisker.rotation.z = side * (-0.08 + i * 0.09);
        this.whiskerGroup.add(whisker);
      }
    }

    // Little cozy collar with brass bell peeking below neck!
    const collarGeo = new THREE.TorusGeometry(0.275, 0.024, 10, 28);
    collarGeo.rotateX(Math.PI * 0.42);
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xb84635, roughness: 0.65 });
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.set(0, 0.07, 0.14);
    this.neckPivot.add(collar);

    const bellGeo = new THREE.SphereGeometry(0.045, 12, 10);
    const bellMat = new THREE.MeshStandardMaterial({
      color: 0xe6be5a,
      roughness: 0.25,
      metalness: 0.85,
    });
    this.bell = new THREE.Mesh(bellGeo, bellMat);
    this.bell.position.set(0, -0.14, 0.35);
    this.neckPivot.add(this.bell);
  }

  _makeEar(side) {
    const pivot = new THREE.Group();
    pivot.rotation.z = -side * 0.26;
    pivot.rotation.x = 0.08;

    // Outer furry ear cone (flattened slightly front-to-back)
    const outerGeo = new THREE.ConeGeometry(0.125, 0.27, 14);
    outerGeo.scale(1.0, 1.0, 0.58);
    outerGeo.translate(0, 0.12, 0);
    const outer = new THREE.Mesh(outerGeo, this.pointMat);
    outer.castShadow = true;
    pivot.add(outer);

    // Inner pink/warm ear triangle facing forward
    const innerGeo = new THREE.ConeGeometry(0.078, 0.19, 10);
    innerGeo.scale(1.0, 1.0, 0.35);
    innerGeo.translate(0, 0.1, 0.036);
    const inner = new THREE.Mesh(innerGeo, this.earInnerMat);
    pivot.add(inner);

    return pivot;
  }

  _buildLegs() {
    this.legs = [];
    const legSpecs = [
      { x: 0.24, z: 0.52, phase: 0 }, // front-left
      { x: -0.24, z: 0.52, phase: Math.PI }, // front-right
      { x: 0.25, z: -0.58, phase: Math.PI * 0.5 }, // back-left
      { x: -0.25, z: -0.58, phase: Math.PI * 1.5 }, // back-right
    ];

    const legGeo = new THREE.CylinderGeometry(0.11, 0.085, 0.56, 12);
    legGeo.translate(0, -0.26, 0);
    const pawGeo = new THREE.SphereGeometry(0.095, 12, 10);
    pawGeo.scale(1.0, 0.65, 1.35);

    for (const spec of legSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(spec.x, 0.52, spec.z);
      const legMesh = new THREE.Mesh(legGeo, this.furMat);
      legMesh.castShadow = true;
      pivot.add(legMesh);

      const pawMesh = new THREE.Mesh(pawGeo, this.bellyMat);
      pawMesh.position.set(0, -0.52, 0.04);
      pawMesh.castShadow = true;
      pivot.add(pawMesh);

      this.bodyGroup.add(pivot);
      this.legs.push({ pivot, phase: spec.phase, isFront: spec.z > 0 });
    }
  }

  _buildTail() {
    this.tailSegments = [];
    let parent = this.bodyGroup;
    const segCount = 7;

    for (let i = 0; i < segCount; i++) {
      const pivot = new THREE.Group();
      if (i === 0) {
        pivot.position.set(0, 0.72, -0.94);
      } else {
        pivot.position.set(0, 0.19, 0);
      }
      const radius = 0.072 * (1 - i * 0.065);
      const segGeo = new THREE.CapsuleGeometry(radius, 0.14, 6, 10);
      segGeo.translate(0, 0.095, 0);
      const segMat = i >= segCount - 2 ? this.pointMat : this.furMat;
      const mesh = new THREE.Mesh(segGeo, segMat);
      mesh.castShadow = true;
      pivot.add(mesh);

      parent.add(pivot);
      this.tailSegments.push(pivot);
      parent = pivot;
    }
  }

  _buildRiderAnchor() {
    // Camera seat sits snugly right behind the cat's shoulder blades
    this.cameraAnchor = new THREE.Group();
    this.cameraAnchor.position.set(0, 1.36, 0.02);
    this.bodyGroup.add(this.cameraAnchor);
  }

  setCoat(coatId) {
    const coat = CAT_COATS.find((c) => c.id === coatId) || CAT_COATS[0];
    this.coatId = coat.id;

    const furTex = getCatFurTexture(coat.id);
    this.furMat.map = furTex;
    this.furMat.color.setHex(0xffffff);
    this.furMat.needsUpdate = true;

    if (coat.pattern === 'siamese') {
      this.pointMat.map = null;
      this.pointMat.color.set(coat.point);
    } else {
      this.pointMat.map = furTex;
      this.pointMat.color.setHex(0xffffff);
    }
    this.pointMat.needsUpdate = true;

    this.bellyMat.color.set(coat.belly);
    this.earInnerMat.color.set(coat.earInner);
    this.noseMat.color.set(coat.nose);
  }

  setChonk(factor) {
    this.chonk = THREE.MathUtils.clamp(factor, 0.82, 1.32);
    this.torso.scale.set(this.chonk, 0.92 + (this.chonk - 1) * 0.45, 1.0);
    this.ruff.scale.set(this.chonk * 1.02, 0.95 + (this.chonk - 1) * 0.3, 1.0);
    this.rump.scale.set(this.chonk * 1.04, 0.95 + (this.chonk - 1) * 0.35, 1.0);
    this.blanket.scale.set(this.chonk * 1.04, 0.92 + (this.chonk - 1) * 0.35, 1.0);
  }

  triggerPet() {
    this.petTimer = 1.6;
  }

  /**
   * Animate breathing, ears, head look-ahead, legs, tail, and loaf posture.
   * Returns { stepTriggered, strideBob, strideRoll } for camera & audio sync.
   */
  update(dt, { gait, speed, turnRate, time }) {
    const targetLoaf = gait === 'loaf' ? 1.0 : 0.0;
    this.loafBlend = THREE.MathUtils.lerp(this.loafBlend, targetLoaf, Math.min(1, dt * 4.5));

    // Stride cadence depends on gait
    const cadenceMap = {
      loaf: 0,
      prowl: 4.8,
      trot: 8.6,
      zoomies: 15.2,
    };
    const cadence = cadenceMap[gait] || 0;
    const prevCycle = Math.floor((this.gaitTime / Math.PI) * 2);
    this.gaitTime += dt * cadence;
    const nextCycle = Math.floor((this.gaitTime / Math.PI) * 2);
    const stepTriggered = cadence > 0 && nextCycle !== prevCycle;

    // Breathing rhythm (slower & deeper while loafing)
    const breathFreq = gait === 'zoomies' ? 4.5 : gait === 'loaf' ? 1.65 : 2.6;
    const breathAmp = gait === 'loaf' ? 0.022 : 0.015;
    const breath = Math.sin(time * breathFreq) * breathAmp;

    // Body height & stride bounce
    const loafDrop = this.loafBlend * 0.27;
    const strideBob =
      gait === 'loaf'
        ? breath * 0.7
        : gait === 'prowl'
          ? Math.abs(Math.sin(this.gaitTime)) * 0.03
          : gait === 'trot'
            ? Math.abs(Math.sin(this.gaitTime)) * 0.068
            : Math.sin(this.gaitTime * 1.15) * 0.095;

    const strideRoll =
      gait === 'loaf'
        ? 0
        : gait === 'prowl'
          ? Math.sin(this.gaitTime) * 0.026
          : gait === 'trot'
            ? Math.sin(this.gaitTime) * 0.034
            : Math.sin(this.gaitTime * 0.85) * 0.05;

    const stridePitch =
      gait === 'zoomies'
        ? Math.cos(this.gaitTime * 1.15) * 0.055 - 0.03
        : gait === 'prowl'
          ? 0.05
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
    this.torso.scale.y = (0.92 + (this.chonk - 1) * 0.45) * breathScale;

    // Head look-ahead into turns + prowl crouch + happy pet duck
    if (this.petTimer > 0) this.petTimer = Math.max(0, this.petTimer - dt);
    const petFactor = this.petTimer > 0 ? Math.sin((this.petTimer / 1.6) * Math.PI) : 0;

    const targetHeadYaw = THREE.MathUtils.clamp(-turnRate * 0.42, -0.42, 0.42) + Math.sin(time * 0.7) * 0.04;
    const targetHeadPitch =
      (gait === 'prowl' ? 0.18 : gait === 'zoomies' ? -0.08 : gait === 'loaf' ? 0.06 : 0.02) +
      petFactor * 0.14 +
      Math.sin(this.gaitTime) * (gait === 'trot' ? 0.04 : 0.015);

    this.neckPivot.rotation.y = THREE.MathUtils.lerp(this.neckPivot.rotation.y, targetHeadYaw, Math.min(1, dt * 6));
    this.neckPivot.rotation.x = THREE.MathUtils.lerp(this.neckPivot.rotation.x, targetHeadPitch, Math.min(1, dt * 7));
    this.bell.rotation.z = Math.sin(this.gaitTime * 1.2) * (speed * 0.045);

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
    const airplane = (gait === 'zoomies' ? 0.46 : 0) + petFactor * 0.52;
    const earScan = Math.sin(time * 1.1) * 0.08;

    this.leftEar.rotation.z = -0.26 - airplane - Math.sin(this.earTwitchLeft * Math.PI) * 0.35;
    this.leftEar.rotation.x = 0.08 - airplane * 0.65;
    this.leftEar.rotation.y = earScan;

    this.rightEar.rotation.z = 0.26 + airplane + Math.sin(this.earTwitchRight * Math.PI) * 0.35;
    this.rightEar.rotation.x = 0.08 - airplane * 0.65;
    this.rightEar.rotation.y = -earScan * 0.7;

    // Legs tuck smoothly under body when loafing, stride otherwise
    for (const leg of this.legs) {
      if (gait === 'loaf') {
        leg.pivot.rotation.x = THREE.MathUtils.lerp(
          leg.pivot.rotation.x,
          leg.isFront ? 1.15 : -1.15,
          Math.min(1, dt * 5)
        );
      } else {
        const swingAmp = gait === 'prowl' ? 0.48 : gait === 'trot' ? 0.65 : 0.95;
        const phase = gait === 'zoomies' ? (leg.isFront ? 0 : Math.PI * 0.85) : leg.phase;
        leg.pivot.rotation.x = Math.sin(this.gaitTime + phase) * swingAmp;
      }
    }

    // Articulated tail personality!
    for (let i = 0; i < this.tailSegments.length; i++) {
      const seg = this.tailSegments[i];
      if (gait === 'loaf') {
        seg.rotation.x = i === 0 ? -1.25 : 0.14;
        seg.rotation.z = i === 0 ? 0.45 : Math.sin(time * 1.7 - i * 0.5) * (0.04 + i * 0.035);
      } else if (gait === 'prowl') {
        seg.rotation.x = i === 0 ? -1.35 : 0.06;
        seg.rotation.z = Math.sin(time * 2.8 - i * 0.55) * (0.07 + i * 0.025);
      } else if (gait === 'trot') {
        // Happy upright question-mark tail
        seg.rotation.x = i === 0 ? -0.32 : i > 4 ? 0.24 : 0.04;
        seg.rotation.z = Math.sin(this.gaitTime * 0.5 - i * 0.45) * 0.09;
      } else {
        // Zoomies: puffed horizontal banner streaming behind
        seg.rotation.x = i === 0 ? -1.05 : -0.05;
        seg.rotation.z = Math.sin(time * 11 - i * 0.6) * 0.11;
      }
    }

    return { stepTriggered, strideBob, strideRoll };
  }
}
