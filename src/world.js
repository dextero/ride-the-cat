import * as THREE from 'three';
import {
  createWoodFloorTexture,
  createRugTexture,
  createLinenTexture,
  createTileTexture,
  createCardboardTexture,
  createSisalTexture,
} from './textures.js';

/**
 * Closed-loop apartment trail control points (tiny-rider scale).
 * Landmarks are carefully placed with generous clearance around this loop.
 */
export const TRAIL_WAYPOINTS = [
  new THREE.Vector3(0, 0.34, -18),     // 0.00 Sunny Window Cushion
  new THREE.Vector3(9, 0.0, -17),      // 0.08 Sunlit Hardwood
  new THREE.Vector3(18, 0.0, -12),     // 0.17 Sofa Canyon entrance
  new THREE.Vector3(21, 0.0, -2),      // 0.25 Woven Rug & Sofa Canyon
  new THREE.Vector3(18, 0.0, 7),       // 0.33 Under Coffee Table Arch
  new THREE.Vector3(11, 0.0, 17),      // 0.42 Bookshelf Alley
  new THREE.Vector3(0, 0.0, 19.5),     // 0.50 Monstera Plant Jungle
  new THREE.Vector3(-13, 0.0, 17),     // 0.58 Jungle Exit
  new THREE.Vector3(-21, 0.0, 8),      // 0.67 Kitchen Tile Sprint
  new THREE.Vector3(-22, 0.0, -4),     // 0.75 Dining Chair Forest
  new THREE.Vector3(-18, 0.0, -14),    // 0.83 Box Fort & Cat Tree
  new THREE.Vector3(-9, 0.0, -18.5),   // 0.92 Sunbeam Return
];

export const WARP_POINTS = [
  { id: 'cushion', label: 'Window Cushion', t: 0.0, mapX: 110, mapY: 32 },
  { id: 'table', label: 'Coffee Table', t: 0.33, mapX: 162, mapY: 112 },
  { id: 'jungle', label: 'Plant Jungle', t: 0.50, mapX: 110, mapY: 152 },
  { id: 'fort', label: 'Box Fort', t: 0.83, mapX: 55, mapY: 46 },
];

export const MOODS = {
  morning: {
    name: 'Morning Sun',
    sky: 0xcfe4f5,
    fogColor: 0xe9e1d4,
    fogDensity: 0.0095,
    ambientColor: 0xfff5e4,
    ambientIntensity: 0.85,
    hemiSky: 0xdceeff,
    hemiGround: 0xb68d62,
    hemiIntensity: 0.72,
    sunColor: 0xfff0cc,
    sunIntensity: 2.3,
    sunPos: [14, 24, -34],
    lampIntensity: 0.15,
    beamColor: 0xfff2c2,
    beamOpacity: 0.16,
    moteColor: 0xfff3c8,
    windowSky: 0x9fd0f5,
    exposure: 1.08,
  },
  golden: {
    name: 'Golden Hour',
    sky: 0xf4b678,
    fogColor: 0xdfb894,
    fogDensity: 0.011,
    ambientColor: 0xffd2a4,
    ambientIntensity: 0.68,
    hemiSky: 0xffc68f,
    hemiGround: 0x7c4e32,
    hemiIntensity: 0.65,
    sunColor: 0xff9f4e,
    sunIntensity: 2.6,
    sunPos: [26, 13, -34],
    lampIntensity: 1.4,
    beamColor: 0xffb96e,
    beamOpacity: 0.21,
    moteColor: 0xffcf87,
    windowSky: 0xf59d5e,
    exposure: 1.02,
  },
  moonlight: {
    name: '3 AM Moonlight',
    sky: 0x101c34,
    fogColor: 0x162238,
    fogDensity: 0.0145,
    ambientColor: 0x6f8ec2,
    ambientIntensity: 0.58,
    hemiSky: 0x5c7eb8,
    hemiGround: 0x24283a,
    hemiIntensity: 0.52,
    sunColor: 0xa8c8ff,
    sunIntensity: 1.35,
    sunPos: [-12, 22, -34],
    lampIntensity: 2.4,
    beamColor: 0x9ec0ff,
    beamOpacity: 0.14,
    moteColor: 0xcfe2ff,
    windowSky: 0x132345,
    exposure: 0.96,
  },
};

export class ApartmentWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.trailCurve = new THREE.CatmullRomCurve3(TRAIL_WAYPOINTS, true, 'catmullrom', 0.45);
    this.trailLength = this.trailCurve.getLength();

    this.curtains = [];
    this.sunbeams = [];
    this.leaves = [];
    this.danglingToy = null;
    this.windowPanes = [];
    this.lampLights = [];
    this.lampShadeMats = [];

    this._setupLighting();
    this._buildRoomShell();
    this._buildWindowWall();
    this._buildWindowCushion();
    this._buildLivingRoom();
    this._buildBookshelfAndJungle();
    this._buildKitchenZone();
    this._buildBoxFortAndCatTree();
    this._buildDustMotes();

    this.setMood('morning');
  }

  /**
   * Returns surface type ('cushion' | 'rug' | 'tile' | 'wood') for audio footsteps.
   */
  getSurfaceAt(pos) {
    // Window cushion oval
    const dx = pos.x / 4.4;
    const dz = (pos.z + 18) / 3.4;
    if (dx * dx + dz * dz < 1.0) return 'cushion';

    // Woven living room rug
    if (pos.x >= 4 && pos.x <= 25 && pos.z >= -11 && pos.z <= 11) return 'rug';

    // Kitchen checkerboard tile
    if (pos.x <= -13 && pos.z >= -12 && pos.z <= 12) return 'tile';

    return 'wood';
  }

  /**
   * Returns current zone label for subtle HUD context.
   */
  getZoneName(t) {
    const u = ((t % 1) + 1) % 1;
    if (u < 0.08 || u > 0.92) return 'Window Cushion';
    if (u < 0.27) return 'Sofa Canyon';
    if (u < 0.39) return 'Coffee Table';
    if (u < 0.60) return 'Plant Jungle';
    if (u < 0.78) return 'Kitchen Forest';
    return 'Box Fort';
  }

  _setupLighting() {
    this.ambientLight = new THREE.AmbientLight(0xfff5e4, 0.85);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xdceeff, 0xb68d62, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0cc, 2.3);
    this.sunLight.position.set(14, 24, -34);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 95;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  _buildRoomShell() {
    // Hardwood apartment floor
    const woodTex = createWoodFloorTexture(11, 9);
    const floorMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.74,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(74, 58), floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle ceiling high above (y = 22)
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.95,
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(74, 58), ceilingMat);
    ceiling.rotation.x = Math.PI * 0.5;
    ceiling.position.y = 22;
    this.group.add(ceiling);

    // Warm plaster walls (East, South, West) + crisp oak baseboards
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf1e8da,
      roughness: 0.92,
    });
    const baseboardMat = new THREE.MeshStandardMaterial({
      color: 0xdccbb4,
      roughness: 0.75,
    });

    const addWall = (w, h, x, z, rotY) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), wallMat);
      wall.position.set(x, h * 0.5, z);
      wall.rotation.y = rotY;
      wall.receiveShadow = true;
      this.group.add(wall);

      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 1.35, 1.25), baseboardMat);
      base.position.set(x, 0.675, z);
      base.rotation.y = rotY;
      this.group.add(base);
    };

    addWall(76, 22.8, 0, 27.5, 0);          // South wall (overlaps corners cleanly)
    addWall(60, 22.8, 35.5, 0, Math.PI / 2); // East wall
    addWall(60, 22.8, -35.5, 0, Math.PI / 2); // West wall

    // Framed botanical & cat wall art on East & South walls
    this._addWallFrame(34.8, 10.5, -5, -Math.PI / 2, 0x6f8c69, 0xeadbc5);
    this._addWallFrame(34.8, 10.5, 3, -Math.PI / 2, 0xc77550, 0xf2e4cf);
    this._addWallFrame(-16, 11, 26.8, Math.PI, 0x4c6878, 0xe8dfd0);
  }

  _addWallFrame(x, y, z, rotY, artHex, matHex) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 7.0, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x8a613c, roughness: 0.65 })
    );
    g.add(frame);

    const matte = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 6.2),
      new THREE.MeshStandardMaterial({ color: matHex, roughness: 0.9 })
    );
    matte.position.z = 0.16;
    g.add(matte);

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 4.6),
      new THREE.MeshStandardMaterial({ color: artHex, roughness: 0.85 })
    );
    art.position.z = 0.18;
    g.add(art);

    this.group.add(g);
  }

  _createFeatheredBeamTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      const ny = y / 255;
      // Softly fade top and bottom so beam never ends in a hard polygon edge
      const vFade = Math.sin(ny * Math.PI) * Math.pow(1.0 - ny * 0.65, 1.3);
      for (let x = 0; x < 256; x++) {
        const nx = x / 255;
        const hFade = Math.pow(Math.sin(nx * Math.PI), 1.7);
        // Subtle window-pane light streaks
        const streak = 0.72 + 0.28 * Math.pow(Math.sin(nx * Math.PI * 2.0), 2.0);
        const a = Math.max(0, Math.min(255, Math.round(vFade * hFade * streak * 255)));
        const idx = (y * 256 + x) * 4;
        img.data[idx] = 255;
        img.data[idx + 1] = 255;
        img.data[idx + 2] = 255;
        img.data[idx + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  _createSoftOvalGlowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  _buildWindowWall() {
    // North wall (z = -26.5) with 3 wide sunlit windows & zero seam gaps
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1e8da, roughness: 0.92 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x9b6e44, roughness: 0.68 });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xdccbb4, roughness: 0.75 });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xfdfaf4,
      roughness: 0.92,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });

    // Exact non-gapped wall pillars framing openings at [-25.5,-16.5], [-9,9], [16.5,25.5]
    const pillars = [
      { x: -31.0, w: 11.2 },
      { x: -12.75, w: 7.7 },
      { x: 12.75, w: 7.7 },
      { x: 31.0, w: 11.2 },
    ];
    for (const p of pillars) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, 22.8, 1.3), wallMat);
      mesh.position.set(p.x, 11.2, -26.5);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Header above windows & continuous wall below sills (overlapping edges cleanly)
    const header = new THREE.Mesh(new THREE.BoxGeometry(76, 5.2, 1.3), wallMat);
    header.position.set(0, 19.9, -26.5);
    this.group.add(header);

    const sillWall = new THREE.Mesh(new THREE.BoxGeometry(76, 2.5, 1.3), wallMat);
    sillWall.position.set(0, 1.15, -26.5);
    sillWall.receiveShadow = true;
    this.group.add(sillWall);

    const northBaseboard = new THREE.Mesh(new THREE.BoxGeometry(76, 1.35, 1.45), baseboardMat);
    northBaseboard.position.set(0, 0.675, -26.4);
    this.group.add(northBaseboard);

    // Three sunlit windows (x = -21, 0, 21) with fitted sills & 4-sided trim frames
    const winCenters = [-21, 0, 21];
    const winWidths = [9, 18, 9];
    const beamTex = this._createFeatheredBeamTexture();
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c2,
      map: beamTex,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    winCenters.forEach((wx, idx) => {
      const ww = winWidths[idx];
      const wh = 15.0;
      const wy = 9.9;

      // Sky backdrop neatly tucked behind window opening
      const skyPaneMat = new THREE.MeshBasicMaterial({ color: 0x9fd0f5 });
      const skyPane = new THREE.Mesh(new THREE.PlaneGeometry(ww + 0.6, wh + 0.6), skyPaneMat);
      skyPane.position.set(wx, wy, -27.25);
      this.group.add(skyPane);
      this.windowPanes.push(skyPaneMat);

      // Fitted wooden window sill & 4-sided perimeter casing (never extends across bare walls!)
      const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 1.1, 0.42, 1.9), frameMat);
      sill.position.set(wx, 2.35, -26.05);
      sill.receiveShadow = true;
      this.group.add(sill);

      const topCasing = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.9, 0.42, 1.55), frameMat);
      topCasing.position.set(wx, 17.45, -26.35);
      this.group.add(topCasing);

      for (const side of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, wh + 0.4, 1.55), frameMat);
        jamb.position.set(wx + side * (ww * 0.5 + 0.15), wy, -26.35);
        this.group.add(jamb);
      }

      // Wooden cross mullions
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, wh, 0.42), frameMat);
      vBar.position.set(wx, wy, -26.4);
      this.group.add(vBar);

      const hBar = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.32, 0.42), frameMat);
      hBar.position.set(wx, 10.6, -26.4);
      this.group.add(hBar);

      // Curtain rod & softly swaying sheer linen curtains on the central window (clear of sill!)
      if (idx === 1) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, ww + 3.4, 10), frameMat);
        rod.rotation.z = Math.PI * 0.5;
        rod.position.set(wx, 18.0, -24.55);
        this.group.add(rod);

        for (const side of [-1, 1]) {
          const curtGeo = new THREE.PlaneGeometry(3.8, 14.8, 6, 12);
          const curtain = new THREE.Mesh(curtGeo, curtainMat);
          curtain.position.set(wx + side * (ww * 0.5 - 0.6), 10.55, -24.5);
          curtain.rotation.y = side * 0.12;
          this.group.add(curtain);
          this.curtains.push({ mesh: curtain, basePos: curtain.position.clone(), side });
        }
      }

      // Soft feathered volumetric sunbeam shaft (confined cleanly inside the sunlit room zone!)
      const beamW = ww * 0.88;
      const beamLen = idx === 1 ? 18.5 : 14.5;
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(beamW, beamLen), beamMat.clone());
      beam.position.set(wx + (idx === 2 ? -1.4 : 0.8), 6.4, -18.8);
      beam.rotation.x = -Math.PI * 0.28;
      beam.rotation.y = idx === 2 ? -0.05 : 0.05;
      this.group.add(beam);
      this.sunbeams.push(beam);
    });
  }

  _buildWindowCushion() {
    // Giant plush linen cat bed in the sunbeam — direct homage to pet-the-cat.pages.dev!
    const linenTex = createLinenTexture('#e7dcc8', 4);
    const cushionMat = new THREE.MeshStandardMaterial({
      map: linenTex,
      roughness: 0.94,
    });
    const cushionGeo = new THREE.CylinderGeometry(3.8, 4.2, 0.42, 36);
    cushionGeo.scale(1.18, 1.0, 0.86);
    const cushion = new THREE.Mesh(cushionGeo, cushionMat);
    cushion.position.set(0, 0.18, -18);
    cushion.receiveShadow = true;
    cushion.castShadow = true;
    this.group.add(cushion);

    // Soft bolster rim around back edge of the cushion
    const bolsterGeo = new THREE.TorusGeometry(3.5, 0.36, 14, 36, Math.PI * 1.15);
    bolsterGeo.rotateX(Math.PI * 0.5);
    bolsterGeo.rotateZ(Math.PI * 0.92);
    bolsterGeo.scale(1.15, 0.9, 0.82);
    const bolster = new THREE.Mesh(
      bolsterGeo,
      new THREE.MeshStandardMaterial({ map: linenTex, color: 0xded0ba, roughness: 0.95 })
    );
    bolster.position.set(0, 0.35, -18.2);
    bolster.receiveShadow = true;
    this.group.add(bolster);

    // Soft feathered sunlit glow pool right on the linen cushion
    const sunPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 5.8),
      new THREE.MeshBasicMaterial({
        color: 0xfff5d4,
        map: this._createSoftOvalGlowTexture(),
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    sunPatch.rotation.x = -Math.PI * 0.5;
    sunPatch.position.set(0.2, 0.405, -17.9);
    this.group.add(sunPatch);
    this.sunbeams.push(sunPatch);
  }

  _buildLivingRoom() {
    // Giant woven wool rug
    const rugTex = createRugTexture();
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.09, 21),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.96 })
    );
    rug.position.set(14.5, 0.045, 0);
    rug.receiveShadow = true;
    this.group.add(rug);

    // Towering plush corduroy Sofa along East wall (x = 29, z = -3)
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(29.5, 0, -3);
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x5c7468, roughness: 0.92 });
    const woodLegMat = new THREE.MeshStandardMaterial({ color: 0x6f4a2b, roughness: 0.65 });

    // Sofa base & seat cushions
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.4, 2.2, 18.5), sofaMat);
    base.position.set(0, 1.8, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    sofaGroup.add(base);

    // Backrest
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.6, 18.5), sofaMat);
    back.position.set(2.7, 4.6, 0);
    back.castShadow = true;
    sofaGroup.add(back);

    // Armrests
    for (const sz of [-8.6, 8.6]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.3, 1.5), sofaMat);
      arm.position.set(0, 3.2, sz);
      arm.castShadow = true;
      sofaGroup.add(arm);
    }

    // Wooden sofa legs
    for (const sx of [-3.0, 3.0]) {
      for (const sz of [-8.4, 8.4]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.85, 10), woodLegMat);
        leg.position.set(sx, 0.425, sz);
        sofaGroup.add(leg);
      }
    }

    // Colorful throw pillows on sofa
    const pillowColors = [0xd48358, 0xe8cfa0, 0x9b5643];
    pillowColors.forEach((hex, idx) => {
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 16, 12),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92 })
      );
      p.scale.set(0.55, 0.95, 1.05);
      p.position.set(1.1, 3.9, -5.2 + idx * 5.1);
      p.rotation.z = 0.22;
      p.castShadow = true;
      sofaGroup.add(p);
    });
    this.group.add(sofaGroup);

    // Monumental Oak Coffee Table Arch centered at (18, 0, 7) — the cat rides RIGHT UNDER IT!
    const tableGroup = new THREE.Group();
    tableGroup.position.set(18, 0, 7);
    const oakMat = new THREE.MeshStandardMaterial({ color: 0xa47144, roughness: 0.62 });

    const top = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.48, 7.6), oakMat);
    top.position.set(0, 4.0, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    tableGroup.add(top);

    // 4 table legs placed wide at corners (±4.7, ±3.2) leaving a huge cozy tunnel!
    for (const lx of [-4.7, 4.7]) {
      for (const lz of [-3.2, 3.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 3.9, 12), oakMat);
        leg.position.set(lx, 1.95, lz);
        leg.castShadow = true;
        tableGroup.add(leg);
      }
    }

    // Giant Ceramic Mug + Stack of Art Books on top of Coffee Table (visible before ducking under!)
    const book1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.42, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xb85240, roughness: 0.8 })
    );
    book1.position.set(-2.0, 4.45, -0.6);
    book1.rotation.y = 0.2;
    tableGroup.add(book1);

    const book2 = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.36, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x3b6374, roughness: 0.8 })
    );
    book2.position.set(-1.9, 4.84, -0.5);
    book2.rotation.y = -0.15;
    tableGroup.add(book2);

    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.58, 1.35, 18),
      new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.35 })
    );
    mug.position.set(1.8, 4.9, 0.6);
    tableGroup.add(mug);

    this.group.add(tableGroup);

    // Cozy Yarn Ball sitting off to the side of the rug!
    const yarn = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xd96b52, roughness: 0.95 })
    );
    yarn.position.set(10.5, 0.78, -5.5);
    yarn.castShadow = true;
    this.group.add(yarn);
  }

  _buildBookshelfAndJungle() {
    // Towering Bookshelf along South wall (x = 4, z = 25.4)
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(3, 0, 25.4);
    const shelfWood = new THREE.MeshStandardMaterial({ color: 0x8d5e37, roughness: 0.68 });

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(16.5, 14, 0.4), shelfWood);
    backBoard.position.set(0, 7, 1.1);
    shelfGroup.add(backBoard);

    for (const sx of [-8.1, -2.7, 2.7, 8.1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.42, 14, 2.4), shelfWood);
      side.position.set(sx, 7, 0);
      side.castShadow = true;
      shelfGroup.add(side);
    }

    const bookPalette = [0xc95f49, 0x4b7485, 0x738e68, 0xdba557, 0xe8decb, 0x7b586d, 0x3f5948];
    for (let level = 0; level < 5; level++) {
      const y = 1.2 + level * 2.85;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.32, 2.4), shelfWood);
      plank.position.set(0, y, 0);
      shelfGroup.add(plank);

      // Populate clothbound books across each shelf bay
      if (level < 4) {
        let bx = -7.5;
        let idx = level * 11;
        while (bx < 7.4) {
          if (Math.abs(bx + 2.7) < 0.55 || Math.abs(bx - 2.7) < 0.55) {
            bx += 0.7;
            continue;
          }
          const bw = 0.45 + ((idx * 17) % 5) * 0.1;
          const bh = 1.7 + ((idx * 13) % 7) * 0.11;
          const bMat = new THREE.MeshStandardMaterial({
            color: bookPalette[idx % bookPalette.length],
            roughness: 0.85,
          });
          const book = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 1.65), bMat);
          book.position.set(bx + bw * 0.5, y + 0.16 + bh * 0.5, -0.1);
          shelfGroup.add(book);
          bx += bw + 0.08;
          idx++;
        }
      }
    }
    this.group.add(shelfGroup);

    // Warm Glowing Mid-Century Floor Lamp near the Bookshelf corner
    this._addFloorLamp(18.5, 22.0);
    this._addFloorLamp(-28.5, -21.5);

    // Lush Terracotta-Potted Monstera & Ficus Plant Jungle flanking the south loop!
    const plants = [
      { x: -6.5, z: 12.2, scale: 1.15 },
      { x: 5.8, z: 12.6, scale: 1.0 },
      { x: -12.5, z: 23.0, scale: 1.35 },
      { x: 16.5, z: 21.8, scale: 1.25 },
      { x: -20.5, z: 15.8, scale: 1.1 },
      { x: -3.0, z: 23.8, scale: 0.95 },
    ];
    for (const p of plants) {
      this._addPottedPlant(p.x, p.z, p.scale);
    }
  }

  _addFloorLamp(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcba155,
      roughness: 0.32,
      metalness: 0.75,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.35, 20), brassMat);
    base.position.y = 0.175;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 11.2, 12), brassMat);
    pole.position.y = 5.6;
    pole.castShadow = true;
    g.add(pole);

    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xf7ecd6,
      emissive: 0xffc878,
      emissiveIntensity: 0.35,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.95, 2.3, 24, 1, true), shadeMat);
    shade.position.y = 11.0;
    g.add(shade);
    this.lampShadeMats.push(shadeMat);

    const light = new THREE.PointLight(0xffcb80, 0.5, 32, 1.6);
    light.position.set(0, 10.2, 0);
    g.add(light);
    this.lampLights.push(light);

    this.group.add(g);
  }

  _addPottedPlant(x, z, scale = 1.0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);

    // Terracotta pot + soil
    const potMat = new THREE.MeshStandardMaterial({ color: 0xc26e4b, roughness: 0.82 });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.25, 2.6, 18), potMat);
    pot.position.y = 1.3;
    pot.castShadow = true;
    pot.receiveShadow = true;
    g.add(pot);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.18, 10, 22), potMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 2.55;
    g.add(rim);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.62, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0x4a3829, roughness: 0.98 })
    );
    soil.position.y = 2.42;
    g.add(soil);

    // Broad arching Monstera / Ficus leaves creating an overhead jungle canopy!
    const leafColors = [0x3d6e47, 0x4b8053, 0x2f5b3a];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f6942, roughness: 0.8 });

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + (x * 0.3);
      const height = 2.8 + (i % 3) * 1.45;
      const reach = 1.9 + (i % 2) * 1.15;

      const frondPivot = new THREE.Group();
      frondPivot.position.set(0, 2.35, 0);
      frondPivot.rotation.y = angle;

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, height, 7), stemMat);
      stem.position.set(0, height * 0.48, reach * 0.25);
      stem.rotation.x = 0.28;
      frondPivot.add(stem);

      const leafGeo = new THREE.SphereGeometry(1.35, 12, 8);
      leafGeo.scale(0.85, 0.08, 1.25);
      const leaf = new THREE.Mesh(
        leafGeo,
        new THREE.MeshStandardMaterial({
          color: leafColors[i % leafColors.length],
          roughness: 0.62,
        })
      );
      leaf.position.set(0, height * 0.92, reach * 0.72);
      leaf.rotation.x = 0.38;
      leaf.castShadow = true;
      frondPivot.add(leaf);

      g.add(frondPivot);
      this.leaves.push({ pivot: frondPivot, phase: angle + i, baseRotX: 0 });
    }

    this.group.add(g);
  }

  _buildKitchenZone() {
    // Sunlit checkerboard tile mat along west side (x ∈ [-32, -13], z ∈ [-12, 12])
    const tileTex = createTileTexture(5, 6);
    const tileFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(19, 24),
      new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.45, metalness: 0.06 })
    );
    tileFloor.rotation.x = -Math.PI * 0.5;
    tileFloor.position.set(-22.5, 0.025, 0);
    tileFloor.receiveShadow = true;
    this.group.add(tileFloor);

    // Towering Kitchen Dining Table & Chair Leg Forest on far west side (x = -30, z = 1)
    const tableWood = new THREE.MeshStandardMaterial({ color: 0xb98553, roughness: 0.6 });
    const diningTop = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.55, 15.5), tableWood);
    diningTop.position.set(-30, 7.6, 1);
    diningTop.castShadow = true;
    this.group.add(diningTop);

    for (const lx of [-33.5, -26.5]) {
      for (const lz of [-5.8, 7.8]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 7.6, 12), tableWood);
        leg.position.set(lx, 3.8, lz);
        leg.castShadow = true;
        this.group.add(leg);
      }
    }

    // Two dining chairs slightly pulled out (giving vertical forest silhouettes beside the path!)
    for (const cz of [-2.4, 4.4]) {
      const chair = new THREE.Group();
      chair.position.set(-25.4, 0, cz);
      chair.rotation.y = cz < 0 ? 0.18 : -0.14;

      const seat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 3.2), tableWood);
      seat.position.y = 4.5;
      seat.castShadow = true;
      chair.add(seat);

      for (const cx of [-1.3, 1.3]) {
        for (const cz2 of [-1.3, 1.3]) {
          const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 4.5, 8), tableWood);
          cLeg.position.set(cx, 2.25, cz2);
          cLeg.castShadow = true;
          chair.add(cLeg);
        }
      }
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.8, 3.2), tableWood);
      cBack.position.set(1.42, 6.4, 0);
      chair.add(cBack);
      this.group.add(chair);
    }

    // Giant Ceramic Cat Food & Water Bowl Station at (-15.5, 0, 2.5)
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.08, 6.4),
      new THREE.MeshStandardMaterial({ color: 0x7e9489, roughness: 0.85 })
    );
    mat.position.set(-15.5, 0.06, 2.5);
    this.group.add(mat);

    const bowlMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.32 });
    const kibbleMat = new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.92 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x7ec2df,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.85,
    });

    // Food bowl
    const foodBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.72, 22), bowlMat);
    foodBowl.position.set(-15.5, 0.42, 0.9);
    foodBowl.castShadow = true;
    this.group.add(foodBowl);

    const kibble = new THREE.Mesh(new THREE.SphereGeometry(1.02, 14, 10), kibbleMat);
    kibble.scale.set(1, 0.32, 1);
    kibble.position.set(-15.5, 0.64, 0.9);
    this.group.add(kibble);

    // Water bowl
    const waterBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.72, 22), bowlMat);
    waterBowl.position.set(-15.5, 0.42, 4.1);
    waterBowl.castShadow = true;
    this.group.add(waterBowl);

    const water = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.12, 20), waterMat);
    water.position.set(-15.5, 0.64, 4.1);
    this.group.add(water);
  }

  _buildBoxFortAndCatTree() {
    // Giant Corrugated Cardboard Box Fort at (-25, 0, -16) & smaller box at (-13, 0, -9.5)
    const boxTex = createCardboardTexture();
    const boxMat = new THREE.MeshStandardMaterial({
      map: boxTex,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });

    const makeOpenBox = (x, z, w, h, d, rotY) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;

      const wallThick = 0.18;
      // Four sides
      const sides = [
        { gw: w, gh: h, gd: wallThick, px: 0, pz: -d / 2 },
        { gw: w, gh: h, gd: wallThick, px: 0, pz: d / 2 },
        { gw: wallThick, gh: h, gd: d, px: -w / 2, pz: 0 },
        { gw: wallThick, gh: h, gd: d, px: w / 2, pz: 0 },
      ];
      for (const s of sides) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(s.gw, s.gh, s.gd), boxMat);
        m.position.set(s.px, h / 2, s.pz);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }

      // Open angled cardboard flaps on top!
      const flap1 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d * 0.45), boxMat);
      flap1.position.set(0, h + 0.6, -d / 2 - 0.55);
      flap1.rotation.x = -0.65;
      g.add(flap1);

      const flap2 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d * 0.45), boxMat);
      flap2.position.set(0, h + 0.75, d / 2 + 0.45);
      flap2.rotation.x = 0.78;
      g.add(flap2);

      this.group.add(g);
    };

    makeOpenBox(-25.5, -16.5, 6.2, 4.4, 5.2, 0.28);
    makeOpenBox(-13.2, -9.8, 3.8, 2.6, 3.4, -0.45);

    // Towering Sisal-Rope Cat Tree at (-12, 0, -23)
    const tree = new THREE.Group();
    tree.position.set(-11.5, 0, -22.5);
    const sisalTex = createSisalTexture();
    const sisalMat = new THREE.MeshStandardMaterial({ map: sisalTex, roughness: 0.96 });
    const plushMat = new THREE.MeshStandardMaterial({ color: 0xe6d7c1, roughness: 0.95 });

    const treeBase = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.5, 5.4), plushMat);
    treeBase.position.y = 0.25;
    treeBase.receiveShadow = true;
    tree.add(treeBase);

    const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 5.6, 16), sisalMat);
    post1.position.set(-1.3, 3.0, 0);
    post1.castShadow = true;
    tree.add(post1);

    const post2 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 10.2, 16), sisalMat);
    post2.position.set(1.3, 5.3, -0.4);
    post2.castShadow = true;
    tree.add(post2);

    const midPerch = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.45, 22), plushMat);
    midPerch.position.set(-1.3, 5.8, 0);
    midPerch.castShadow = true;
    tree.add(midPerch);

    const topPerch = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.55, 24), plushMat);
    topPerch.position.set(1.3, 10.4, -0.4);
    topPerch.castShadow = true;
    tree.add(topPerch);

    // Dangling plush pom-pom swinging gently from the middle perch!
    this.danglingToy = new THREE.Group();
    this.danglingToy.position.set(-0.2, 5.6, 1.3);
    const string = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6),
      new THREE.MeshBasicMaterial({ color: 0xcabaa2 })
    );
    string.position.y = -1.1;
    this.danglingToy.add(string);
    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xd9875b, roughness: 0.95 })
    );
    pom.position.y = -2.2;
    this.danglingToy.add(pom);
    tree.add(this.danglingToy);

    this.group.add(tree);
  }

  _buildDustMotes() {
    // Drifting golden sunlit dust motes (turning silvery in 3 AM Moonlight mode!)
    const count = 260;
    const positions = new Float32Array(count * 3);
    this.moteSeeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 62;
      positions[i * 3 + 1] = 0.8 + Math.random() * 11;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 48;
      this.moteSeeds[i] = Math.random() * Math.PI * 2;
    }

    const moteCanvas = document.createElement('canvas');
    moteCanvas.width = 64;
    moteCanvas.height = 64;
    const mctx = moteCanvas.getContext('2d');
    const grad = mctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    mctx.fillStyle = grad;
    mctx.fillRect(0, 0, 64, 64);
    const moteTex = new THREE.CanvasTexture(moteCanvas);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.moteMat = new THREE.PointsMaterial({
      color: 0xfff3c8,
      map: moteTex,
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustMotes = new THREE.Points(geo, this.moteMat);
    this.group.add(this.dustMotes);
  }

  setMood(moodId) {
    const mood = MOODS[moodId] || MOODS.morning;
    this.currentMood = moodId;

    this.scene.background = new THREE.Color(mood.sky);
    this.scene.fog = new THREE.FogExp2(mood.fogColor, mood.fogDensity);

    this.ambientLight.color.setHex(mood.ambientColor);
    this.ambientLight.intensity = mood.ambientIntensity;

    this.hemiLight.color.setHex(mood.hemiSky);
    this.hemiLight.groundColor.setHex(mood.hemiGround);
    this.hemiLight.intensity = mood.hemiIntensity;

    this.sunLight.color.setHex(mood.sunColor);
    this.sunLight.intensity = mood.sunIntensity;
    this.sunLight.position.set(...mood.sunPos);

    for (const light of this.lampLights) {
      light.intensity = mood.lampIntensity;
    }
    for (const mat of this.lampShadeMats) {
      mat.emissiveIntensity = moodId === 'morning' ? 0.15 : moodId === 'golden' ? 0.65 : 1.15;
    }
    for (const beam of this.sunbeams) {
      beam.material.color.setHex(mood.beamColor);
      beam.material.opacity = mood.beamOpacity;
    }
    for (const paneMat of this.windowPanes) {
      paneMat.color.setHex(mood.windowSky);
    }
    this.moteMat.color.setHex(mood.moteColor);
    this.moteMat.opacity = moodId === 'moonlight' ? 0.5 : 0.65;

    return mood;
  }

  update(time) {
    // Gentle breeze swaying the sheer curtains
    for (const c of this.curtains) {
      c.mesh.rotation.y = c.side * 0.14 + Math.sin(time * 0.8 + c.side) * 0.05;
      c.mesh.position.z = c.basePos.z + Math.sin(time * 0.65) * 0.18;
    }

    // Gentle sway on house plant leaves
    for (const l of this.leaves) {
      l.pivot.rotation.x = Math.sin(time * 0.9 + l.phase) * 0.025;
    }

    // Swinging cat tree pom-pom
    if (this.danglingToy) {
      this.danglingToy.rotation.z = Math.sin(time * 1.4) * 0.14;
      this.danglingToy.rotation.x = Math.cos(time * 1.1) * 0.08;
    }

    // Slowly drifting dust motes in the sunbeams
    const posAttr = this.dustMotes.geometry.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const seed = this.moteSeeds[i];
      let y = posAttr.getY(i) + Math.sin(time * 0.4 + seed) * 0.003;
      if (y > 12) y = 0.8;
      if (y < 0.8) y = 12;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;
  }
}
