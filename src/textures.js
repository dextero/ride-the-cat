import * as THREE from 'three';

/**
 * Deterministic seeded PRNG so textures look organic yet reproducible.
 */
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm honey-oak hardwood planks with grain, knots, and subtle color variation.
 */
export function createWoodFloorTexture(repeatX = 10, repeatY = 10) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = createRng(4201);

  ctx.fillStyle = '#c49461';
  ctx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const plankH = 512 / plankRows;

  for (let row = 0; row < plankRows; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 180 + Math.floor(rng() * 70);
    const segments = [
      { x: -offset, w: 256 },
      { x: 256 - offset, w: 256 },
      { x: 512 - offset, w: 256 },
    ];

    for (const seg of segments) {
      const hue = 30 + (rng() - 0.5) * 6;
      const sat = 42 + (rng() - 0.5) * 10;
      const light = 54 + (rng() - 0.5) * 9;
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
      ctx.fillRect(seg.x, y, seg.w, plankH);

      // Fine wood grain lines
      for (let g = 0; g < 18; g++) {
        const gy = y + rng() * plankH;
        ctx.strokeStyle = `hsla(${hue - 3}, ${sat + 5}%, ${light - 14}%, ${0.09 + rng() * 0.14})`;
        ctx.lineWidth = 0.8 + rng() * 1.4;
        ctx.beginPath();
        ctx.moveTo(seg.x, gy);
        ctx.bezierCurveTo(
          seg.x + seg.w * 0.33,
          gy + (rng() - 0.5) * 5,
          seg.x + seg.w * 0.66,
          gy + (rng() - 0.5) * 5,
          seg.x + seg.w,
          gy + (rng() - 0.5) * 3
        );
        ctx.stroke();
      }

      // Plank vertical butt seam
      ctx.strokeStyle = 'rgba(72, 46, 24, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(seg.x, y);
      ctx.lineTo(seg.x, y + plankH);
      ctx.stroke();
    }

    // Horizontal plank bevel seam
    ctx.strokeStyle = 'rgba(66, 40, 18, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  return toTexture(c, { repeatX, repeatY });
}

/**
 * Cozy cream & terracotta woven wool rug with geometric stripes.
 */
export function createRugTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = createRng(8802);

  ctx.fillStyle = '#efe5d4';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven fiber texture
  for (let y = 0; y < 512; y += 3) {
    for (let x = 0; x < 512; x += 6) {
      const shade = 228 + Math.floor((rng() - 0.5) * 20);
      ctx.fillStyle = `rgb(${shade}, ${shade - 9}, ${shade - 22})`;
      ctx.fillRect(x + (y % 6 === 0 ? 0 : 3), y, 4, 2);
    }
  }

  // Terracotta & sage border frame
  ctx.strokeStyle = '#c26d4b';
  ctx.lineWidth = 18;
  ctx.strokeRect(24, 24, 464, 464);

  ctx.strokeStyle = '#6f8769';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, 416, 416);

  // Warm geometric diamond motifs inside
  ctx.strokeStyle = 'rgba(181, 98, 66, 0.45)';
  ctx.lineWidth = 4;
  for (let gx = 96; gx <= 416; gx += 64) {
    for (let gy = 96; gy <= 416; gy += 64) {
      ctx.beginPath();
      ctx.moveTo(gx, gy - 20);
      ctx.lineTo(gx + 20, gy);
      ctx.lineTo(gx, gy + 20);
      ctx.lineTo(gx - 20, gy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  return toTexture(c, { repeatX: 1, repeatY: 1 });
}

/**
 * Soft beige linen texture for the sunny window cushion (homage to pet-the-cat).
 */
export function createLinenTexture(baseHex = '#e7dcc8', repeat = 4) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const rng = createRng(3311);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 256; i += 2) {
    ctx.fillStyle = `rgba(92, 74, 52, ${0.03 + rng() * 0.05})`;
    ctx.fillRect(0, i, 256, 1);
    ctx.fillStyle = `rgba(255, 250, 240, ${0.04 + rng() * 0.06})`;
    ctx.fillRect(i, 0, 1, 256);
  }

  return toTexture(c, { repeatX: repeat, repeatY: repeat });
}

/**
 * Kitchen sunlit warm cream checkerboard tile texture.
 */
export function createTileTexture(repeatX = 5, repeatY = 5) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');

  const size = 128;
  for (let r = 0; r < 2; r++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#ede6d8' : '#dcd2bf';
      ctx.fillRect(col * size, r * size, size, size);
      ctx.strokeStyle = 'rgba(130, 118, 98, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(col * size + 1.5, r * size + 1.5, size - 3, size - 3);
    }
  }

  return toTexture(c, { repeatX, repeatY });
}

/**
 * Corrugated shipping cardboard texture for the Box Fort.
 */
export function createCardboardTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const rng = createRng(7741);

  ctx.fillStyle = '#c59c6c';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(92, 62, 32, 0.08)' : 'rgba(255, 232, 196, 0.07)';
    ctx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(85, 58, 30, ${rng() * 0.14})`;
    ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 1);
  }
  // Packing tape strip & whimsical "FRAGILE / CATS" stencil
  ctx.fillStyle = 'rgba(176, 134, 82, 0.55)';
  ctx.fillRect(0, 112, 256, 26);

  return toTexture(c, { repeatX: 1, repeatY: 1 });
}

/**
 * Sisal scratching-post rope wrap texture.
 */
export function createSisalTexture() {
  const c = makeCanvas(128, 256);
  const ctx = c.getContext('2d');
  const rng = createRng(5590);

  ctx.fillStyle = '#d4bc90';
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = 'rgba(110, 84, 46, 0.28)';
    ctx.fillRect(0, y, 128, 2);
    ctx.fillStyle = 'rgba(255, 244, 218, 0.25)';
    ctx.fillRect(0, y + 2, 128, 1.5);
    for (let x = 0; x < 128; x += 8) {
      ctx.strokeStyle = `rgba(120, 92, 52, ${0.15 + rng() * 0.2})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 6);
      ctx.stroke();
    }
  }

  return toTexture(c, { repeatX: 1, repeatY: 4 });
}

/**
 * Procedural cat coat definitions matching pet-the-cat's beloved palette.
 */
export const CAT_COATS = [
  {
    id: 'orange',
    name: 'Orange Tabby',
    jp: '茶トラ',
    swatch: 'linear-gradient(135deg, #e7903f 0%, #c6671f 55%, #f3c183 100%)',
    base: '#e18b3c',
    stripe: '#b35518',
    belly: '#f5dec0',
    earInner: '#e8a29e',
    nose: '#d97c7e',
    pattern: 'tabby',
  },
  {
    id: 'black',
    name: 'Black Cat',
    jp: '黒猫',
    swatch: 'linear-gradient(135deg, #33353c 0%, #191a1f 70%, #2b2626 100%)',
    base: '#202127',
    stripe: '#14151a',
    belly: '#2b2c34',
    earInner: '#4e4246',
    nose: '#2c272a',
    pattern: 'solid',
  },
  {
    id: 'calico',
    name: 'Calico',
    jp: '三毛猫',
    swatch: 'linear-gradient(135deg, #f6f1e8 0%, #e08338 50%, #2a2829 100%)',
    base: '#f4efe6',
    patchA: '#d97b32',
    patchB: '#2b292c',
    belly: '#f7f3ec',
    earInner: '#e9aba7',
    nose: '#e08e92',
    pattern: 'calico',
  },
  {
    id: 'tuxedo',
    name: 'Tuxedo',
    jp: 'ハチワレ',
    swatch: 'linear-gradient(135deg, #24262d 0%, #24262d 55%, #f5f3ef 56%, #f5f3ef 100%)',
    base: '#24262c',
    belly: '#f3f1ec',
    earInner: '#d89a9c',
    nose: '#3a3438',
    pattern: 'tuxedo',
  },
  {
    id: 'white',
    name: 'White Cat',
    jp: '白猫',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #f1ede6 70%, #e6ddd2 100%)',
    base: '#f4f0e8',
    stripe: '#e8e1d5',
    belly: '#fbf8f3',
    earInner: '#efb7b4',
    nose: '#eba3a8',
    pattern: 'solid',
  },
  {
    id: 'silver',
    name: 'Silver Tabby',
    jp: 'サバトラ',
    swatch: 'linear-gradient(135deg, #b8bec7 0%, #68707d 55%, #d6dbe2 100%)',
    base: '#adb4bd',
    stripe: '#535a66',
    belly: '#dfe3e8',
    earInner: '#d7a1a3',
    nose: '#9d686d',
    pattern: 'tabby',
  },
  {
    id: 'siamese',
    name: 'Siamese',
    jp: 'シャム猫',
    swatch: 'linear-gradient(135deg, #ede3d1 0%, #c9b59a 58%, #47362b 100%)',
    base: '#ece2cf',
    point: '#4a382c',
    belly: '#f4ecde',
    earInner: '#6e584b',
    nose: '#3d2d23',
    pattern: 'siamese',
  },
  {
    id: 'tortie',
    name: 'Tortoiseshell',
    jp: 'サビ猫',
    swatch: 'linear-gradient(135deg, #2c2420 0%, #b56527 48%, #402e23 100%)',
    base: '#2e2521',
    patchA: '#c67028',
    patchB: '#e3a65b',
    belly: '#4b382c',
    earInner: '#7e6058',
    nose: '#3b2b26',
    pattern: 'tortie',
  },
];

const furTextureCache = new Map();

/**
 * Generates a plush, directional fur-strand CanvasTexture for a given cat coat.
 */
export function getCatFurTexture(coatId) {
  if (furTextureCache.has(coatId)) return furTextureCache.get(coatId);

  const coat = CAT_COATS.find((c) => c.id === coatId) || CAT_COATS[0];
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = createRng(coatId.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17));

  ctx.fillStyle = coat.base;
  ctx.fillRect(0, 0, 512, 512);

  if (coat.pattern === 'tabby') {
    // Organic mackerel tabby stripes running across back
    ctx.strokeStyle = coat.stripe;
    for (let y = 20; y < 512; y += 34) {
      ctx.lineWidth = 10 + rng() * 9;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 64) {
        const wave = Math.sin((x / 512) * Math.PI * 2 + y * 0.04) * 14;
        ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    // Darker dorsal spine stripe
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = coat.stripe;
    ctx.fillRect(228, 0, 56, 512);
    ctx.globalAlpha = 1;
  } else if (coat.pattern === 'calico') {
    const patches = [
      { x: 95, y: 110, rx: 115, ry: 85, col: coat.patchA },
      { x: 380, y: 145, rx: 105, ry: 95, col: coat.patchB },
      { x: 245, y: 310, rx: 130, ry: 90, col: coat.patchA },
      { x: 110, y: 415, rx: 95, ry: 75, col: coat.patchB },
      { x: 420, y: 390, rx: 95, ry: 80, col: coat.patchA },
    ];
    for (const p of patches) {
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (coat.pattern === 'tuxedo') {
    // Crisp white chest/bib band along lower UV edge
    ctx.fillStyle = coat.belly;
    ctx.beginPath();
    ctx.ellipse(256, 480, 190, 95, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (coat.pattern === 'siamese') {
    const grad = ctx.createRadialGradient(256, 256, 60, 256, 256, 290);
    grad.addColorStop(0, '#f3ebd8');
    grad.addColorStop(0.65, '#dfd0b8');
    grad.addColorStop(1, '#7c624f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  } else if (coat.pattern === 'tortie') {
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 3 === 0 ? coat.patchB : coat.patchA;
      ctx.globalAlpha = 0.25 + rng() * 0.45;
      ctx.beginPath();
      ctx.ellipse(
        rng() * 512,
        rng() * 512,
        12 + rng() * 34,
        6 + rng() * 18,
        rng() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Fine directional fur brush strokes so the coat feels plush and soft up close
  for (let i = 0; i < 5500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = 7 + rng() * 14;
    const isLight = rng() > 0.48;
    ctx.strokeStyle = isLight
      ? `rgba(255, 250, 242, ${0.04 + rng() * 0.08})`
      : `rgba(20, 14, 10, ${0.05 + rng() * 0.1})`;
    ctx.lineWidth = 1 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y + len);
    ctx.stroke();
  }

  const tex = toTexture(c, { repeatX: 1, repeatY: 1 });
  furTextureCache.set(coatId, tex);
  return tex;
}
