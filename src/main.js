import * as THREE from 'three';
import { CAT_COATS } from './textures.js';
import { CatRig } from './cat.js';
import { ApartmentWorld, WARP_POINTS } from './world.js';
import { CatAudioEngine } from './audio.js';

const GAIT_CONFIG = {
  loaf: { speed: 0.0, label: 'Loafing', fov: 56 },
  prowl: { speed: 2.9, label: 'Prowling', fov: 58 },
  trot: { speed: 6.4, label: 'Trotting', fov: 62 },
  zoomies: { speed: 14.5, label: '3 AM Zoomies!', fov: 72 },
};

// Map world coordinates (x ∈ [-36, 36], z ∈ [-28, 28]) to SVG viewBox (220 × 180)
function worldToMap(x, z) {
  const mx = 110 + (x / 36) * 98;
  const my = 90 + (z / 28) * 76;
  return { x: mx, y: my };
}

class RideTheCatApp {
  constructor() {
    this.canvas = document.getElementById('view');
    this.started = false;
    this.gait = 'loaf';
    this.direction = 1; // 1 = clockwise, -1 = counter-clockwise
    this.u = 0.0; // normalized spline progress [0, 1)
    this.currentSpeed = 0;
    this.headingYaw = 0;
    this.prevHeadingYaw = 0;

    // 3 AM Zoomies stamina [0..1] & petting boost state
    this.stamina = 1.0;
    this.staminaExhausted = false;
    this.petBoostTimer = 0;
    this.petBoostLevel = 0;

    // Rider 360° look-around offsets
    this.lookYaw = 0;
    this.lookPitch = -0.08;
    this.targetLookYaw = 0;
    this.targetLookPitch = -0.08;
    this.isDragging = false;
    this.lastPointer = { x: 0, y: 0 };

    // Read optional ?coat= query param (mirrors ride-the-horse.pages.dev)
    const params = new URLSearchParams(window.location.search);
    const paramCoat = params.get('coat');
    const validCoat = CAT_COATS.some((c) => c.id === paramCoat) ? paramCoat : 'orange';

    this.audio = new CatAudioEngine();
    this._setupThree(validCoat);
    this._setupMap();
    this._setupUI(validCoat);
    this._bindInputs();

    // Place cat on Sunny Window Cushion initially
    this._syncCatTransform(0.016, true);

    // Render first frame then reveal smoothly
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(() => {
      document.getElementById('loader').classList.add('hidden');
    });

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    this._scheduleNextFrame();
  }

  _scheduleNextFrame() {
    if (this.isSoftwareGpu) {
      setTimeout(() => requestAnimationFrame(this._animate), 160);
    } else {
      requestAnimationFrame(this._animate);
    }
  }

  _setupThree(initialCoat) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareGpu = /swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(gpuStr);

    this.renderer.setPixelRatio(this.isSoftwareGpu ? 0.75 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGpu;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      56,
      window.innerWidth / window.innerHeight,
      0.08,
      140
    );

    this.world = new ApartmentWorld(this.scene);
    this.cat = new CatRig(initialCoat, { quality: this.isSoftwareGpu ? 'software' : 'high' });
    this.cat.syncLighting(this.world, 0.85);
    this.scene.add(this.cat.root);

    // Mount camera inside cat's rider anchor with Yaw -> Pitch rig
    this.camYawRig = new THREE.Group();
    this.camPitchRig = new THREE.Group();
    this.camYawRig.add(this.camPitchRig);
    this.camPitchRig.add(this.camera);
    this.cat.cameraAnchor.add(this.camYawRig);

    // Cat faces +Z, Three.js camera looks down -Z -> base Y rotation is Math.PI
    this.camYawRig.rotation.y = Math.PI;
    this.camPitchRig.rotation.x = this.lookPitch;

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _setupMap() {
    // Trace smooth closed SVG trail path directly from the 3D Catmull-Rom spline
    const samples = 90;
    let d = '';
    for (let i = 0; i <= samples; i++) {
      const pt = this.world.trailCurve.getPointAt(i / samples);
      const m = worldToMap(pt.x, pt.z);
      d += `${i === 0 ? 'M' : 'L'}${m.x.toFixed(1)},${m.y.toFixed(1)} `;
    }
    d += 'Z';
    document.getElementById('map-trail').setAttribute('d', d);

    // Interactive quick-warp pins on the SVG floor plan
    const warpsGroup = document.getElementById('map-warps');
    for (const wp of WARP_POINTS) {
      const pt = this.world.trailCurve.getPointAt(wp.t);
      const m = worldToMap(pt.x, pt.z);
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', m.x.toFixed(1));
      circle.setAttribute('cy', m.y.toFixed(1));
      circle.setAttribute('r', '4.2');
      circle.setAttribute('class', 'map-warp-dot');
      circle.setAttribute('role', 'button');
      circle.setAttribute('tabindex', '0');
      circle.setAttribute('aria-label', `Warp to ${wp.label}`);

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `Jump to ${wp.label}`;
      circle.appendChild(title);

      const warpAction = (e) => {
        e.stopPropagation();
        this.audio.init();
        this.u = wp.t;
        this._syncCatTransform(0.016, true);
        this.showToast(`Warped to ${wp.label}`);
      };
      circle.addEventListener('click', warpAction);
      circle.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') warpAction(e);
      });
      warpsGroup.appendChild(circle);
    }

    this.mapCatEl = document.getElementById('map-cat');
    this.zoneLabelEl = document.getElementById('zone-label');
    this.speedPillEl = document.getElementById('speed-pill');
    this.cushionLinkEl = document.getElementById('cushion-link');
  }

  _setupUI(initialCoat) {
    // Start Riding button
    const startBtn = document.getElementById('start-btn');
    startBtn.addEventListener('click', () => this.startRiding());

    // Gait buttons
    this.gaitButtons = Array.from(document.querySelectorAll('[data-gait]'));
    for (const btn of this.gaitButtons) {
      btn.addEventListener('click', () => {
        this.audio.init();
        this.setGait(btn.dataset.gait);
      });
    }

    // Turn around button
    document.getElementById('btn-turn').addEventListener('click', () => {
      this.audio.init();
      this.turnAround();
    });

    // Atmosphere buttons (Morning Sun / Golden Hour / 3 AM Moonlight)
    this.moodButtons = Array.from(document.querySelectorAll('[data-mood-btn]'));
    for (const btn of this.moodButtons) {
      btn.addEventListener('click', () => {
        this.setMood(btn.dataset.moodBtn);
      });
    }

    // Pet head button
    document.getElementById('pet-btn').addEventListener('click', () => {
      this.audio.init();
      this.petCat();
    });

    // Sound toggle
    const soundBtn = document.getElementById('sound-btn');
    soundBtn.addEventListener('click', () => {
      this.audio.init();
      const nextMuted = !this.audio.muted;
      this.audio.setMuted(nextMuted);
      soundBtn.setAttribute('aria-pressed', String(!nextMuted));
      this.showToast(nextMuted ? 'Sound muted' : 'Purr & paw audio on');
    });

    // Fullscreen toggle
    document.getElementById('fullscreen-btn').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // Coat picker popover
    const coatToggle = document.getElementById('coat-toggle');
    const coatDrawer = document.getElementById('coat-drawer');
    const coatGrid = document.getElementById('coat-grid');
    this.activeSwatchEl = document.getElementById('active-swatch');
    this.activeCoatNameEl = document.getElementById('active-coat-name');

    coatToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = coatToggle.getAttribute('aria-expanded') === 'true';
      coatToggle.setAttribute('aria-expanded', String(!open));
      coatDrawer.hidden = open;
    });

    document.addEventListener('click', (e) => {
      if (!document.getElementById('coat-picker').contains(e.target)) {
        coatToggle.setAttribute('aria-expanded', 'false');
        coatDrawer.hidden = true;
      }
    });

    this.coatButtons = [];
    for (const coat of CAT_COATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'coat-swatch-btn';
      btn.dataset.coat = coat.id;
      btn.setAttribute('aria-pressed', String(coat.id === initialCoat));
      btn.innerHTML = `
        <span class="coat-swatch-circle" style="background:${coat.swatch}"></span>
        <span>${coat.name.split(' ')[0]}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectCoat(coat.id);
      });
      coatGrid.appendChild(btn);
      this.coatButtons.push(btn);
    }

    this._updateCoatBadge(initialCoat);

    // Chonkiness slider
    const chonkSlider = document.getElementById('chonk-slider');
    chonkSlider.addEventListener('input', () => {
      this.cat.setChonk(parseFloat(chonkSlider.value));
    });

    this.staminaRingEl = document.getElementById('stamina-progress');
    this.toastEl = document.getElementById('toast');
    this.toastTimeout = null;
  }

  _bindInputs() {
    // Pointer drag-to-look-around on 3D canvas
    this.canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;

      this.targetLookYaw -= dx * 0.0055;
      this.targetLookPitch = THREE.MathUtils.clamp(
        this.targetLookPitch - dy * 0.0045,
        -0.78,
        0.92
      );
    });

    const stopDrag = () => {
      this.isDragging = false;
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);

    // Double-click canvas to smoothly recenter forward over ears
    this.canvas.addEventListener('dblclick', () => {
      this.targetLookYaw = 0;
      this.targetLookPitch = -0.08;
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (!this.started) {
          e.preventDefault();
          this.startRiding();
        }
      } else if (e.key === '1') {
        this.startIfNeeded();
        this.setGait('loaf');
      } else if (e.key === '2') {
        this.startIfNeeded();
        this.setGait('prowl');
      } else if (e.key === '3') {
        this.startIfNeeded();
        this.setGait('trot');
      } else if (e.key === '4') {
        this.startIfNeeded();
        this.setGait('zoomies');
      } else if (e.key.toLowerCase() === 'r') {
        this.startIfNeeded();
        this.turnAround();
      } else if (e.key.toLowerCase() === 'p') {
        this.audio.init();
        this.petCat();
      } else if (e.key.toLowerCase() === 'c') {
        this.targetLookYaw = 0;
        this.targetLookPitch = -0.08;
      } else if (e.key === 'ArrowLeft') {
        this.targetLookYaw += 0.28;
      } else if (e.key === 'ArrowRight') {
        this.targetLookYaw -= 0.28;
      } else if (e.key === 'ArrowUp') {
        this.targetLookPitch = THREE.MathUtils.clamp(this.targetLookPitch + 0.18, -0.78, 0.92);
      } else if (e.key === 'ArrowDown') {
        this.targetLookPitch = THREE.MathUtils.clamp(this.targetLookPitch - 0.18, -0.78, 0.92);
      }
    });
  }

  startIfNeeded() {
    this.audio.init();
    if (!this.started) {
      this.started = true;
      document.body.dataset.state = 'riding';
    }
  }

  startRiding() {
    this.startIfNeeded();
    this.setGait('prowl');
    this.audio.playTrill('happy');
    this.showToast('Prowling the apartment…');
  }

  setGait(nextGait) {
    if (!GAIT_CONFIG[nextGait]) return;
    if (nextGait === 'zoomies' && this.staminaExhausted) {
      this.showToast('Catching breath before next zoomies…');
      return;
    }

    const prev = this.gait;
    this.gait = nextGait;
    document.body.dataset.gait = nextGait;
    if (nextGait === 'loaf') {
      this.petBoostTimer = 0;
      this.petBoostLevel = 0;
    }
    this._refreshSpeedPill();

    for (const btn of this.gaitButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.gait === nextGait));
    }

    if (nextGait === 'zoomies' && prev !== 'zoomies') {
      this.audio.playTrill('zoomies');
      this.showToast('3 AM Zoomies activated!');
    } else if (nextGait === 'loaf' && prev !== 'loaf') {
      this.showToast('Cat has entered loaf mode');
    }
  }

  _refreshSpeedPill() {
    const baseLabel = GAIT_CONFIG[this.gait].label;
    const boosted = this.petBoostTimer > 0 && this.gait !== 'loaf';
    this.speedPillEl.textContent = boosted ? `${baseLabel} ↑` : baseLabel;
  }

  turnAround() {
    this.direction *= -1;
    this.audio.playTrill('happy');
    this.showToast('Turning around…');
  }

  petCat() {
    this.cat.triggerPet();
    this.audio.playTrill('happy');

    // Refresh stamina completely & clear zoomies exhaustion
    this.stamina = 1.0;
    this.staminaExhausted = false;
    this.staminaRingEl.style.strokeDashoffset = '0.00';

    // Wake from loaf so petting always gets the cat moving faster
    if (this.gait === 'loaf') {
      this.startIfNeeded();
      this.setGait('prowl');
    }

    // Trigger/refresh speed boost (up to 2 stacks on rapid pets!)
    this.petBoostLevel = this.petBoostTimer > 0 ? Math.min(2, this.petBoostLevel + 1) : 1;
    this.petBoostTimer = 3.2;
    this._refreshSpeedPill();

    this.showToast(
      this.petBoostLevel > 1
        ? 'Mrrp!! Extra zoom boost & full stamina!'
        : 'Mrrp! Speed boost & stamina refreshed!'
    );
  }

  selectCoat(coatId) {
    this.cat.setCoat(coatId);
    this._updateCoatBadge(coatId);
    for (const btn of this.coatButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.coat === coatId));
    }
    const url = new URL(window.location.href);
    url.searchParams.set('coat', coatId);
    window.history.replaceState({}, '', url);
  }

  _updateCoatBadge(coatId) {
    const coat = CAT_COATS.find((c) => c.id === coatId) || CAT_COATS[0];
    this.activeSwatchEl.style.background = coat.swatch;
    this.activeCoatNameEl.textContent = coat.name;
  }

  setMood(moodId) {
    const mood = this.world.setMood(moodId);
    document.body.dataset.mood = moodId;
    this.renderer.toneMappingExposure = mood.exposure;
    this.cat.syncLighting(this.world, this.cat.furUniforms.uSunbeamBoost.value);

    for (const btn of this.moodButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.moodBtn === moodId));
    }
    this.showToast(mood.name);
  }

  showToast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 1850);
  }

  _syncCatTransform(dt, immediate = false) {
    const pos = this.world.trailCurve.getPointAt(((this.u % 1) + 1) % 1);
    const tangent = this.world.trailCurve.getTangentAt(((this.u % 1) + 1) % 1);
    if (this.direction < 0) tangent.negate();

    // Prevent Catmull-Rom overshoot below the hardwood floor or woven rug
    const surface = this.world.getSurfaceAt(pos);
    const floorLift = surface === 'rug' ? 0.095 : surface === 'tile' ? 0.03 : 0.0;
    pos.y = Math.max(floorLift, pos.y);

    const targetYaw = Math.atan2(tangent.x, tangent.z);

    if (immediate) {
      this.headingYaw = targetYaw;
      this.prevHeadingYaw = targetYaw;
    } else {
      // Smooth shortest-arc angular interpolation (makes 180° turns look super graceful!)
      let diff = targetYaw - this.headingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.prevHeadingYaw = this.headingYaw;
      this.headingYaw += diff * Math.min(1, dt * 6.5);
    }

    this.cat.root.position.copy(pos);
    this.cat.root.rotation.y = this.headingYaw;

    // Gentle pitch along cushion ramp (rotation.order === 'YXZ' so pitch is strictly local!)
    const horizLen = Math.hypot(tangent.x, tangent.z) || 1;
    const slopePitch = -Math.atan2(tangent.y, horizLen);
    this.cat.root.rotation.x = THREE.MathUtils.lerp(
      this.cat.root.rotation.x,
      slopePitch,
      immediate ? 1 : Math.min(1, dt * 6)
    );

    // Subtle sunlit fur boost when passing through the north-window sunbeams
    const sunProx = THREE.MathUtils.clamp((-pos.z - 8) / 14, 0, 1);
    this.cat.furUniforms.uSunbeamBoost.value = sunProx;

    // Sync SVG mini-map marker
    const m = worldToMap(pos.x, pos.z);
    // In SVG (+X right, +Y down), heading (sin(yaw), cos(yaw)) maps to angle atan2(x, -y)
    const svgDeg = (Math.atan2(Math.sin(this.headingYaw), -Math.cos(this.headingYaw)) * 180) / Math.PI;
    this.mapCatEl.setAttribute(
      'transform',
      `translate(${m.x.toFixed(1)} ${m.y.toFixed(1)}) rotate(${svgDeg.toFixed(1)})`
    );

    // Update current zone label & context-aware cushion link
    this.zoneLabelEl.textContent = this.world.getZoneName(this.u);
    const uNorm = ((this.u % 1) + 1) % 1;
    const nearCushion = uNorm < 0.08 || uNorm > 0.92;
    this.cushionLinkEl.classList.toggle('visible', nearCushion);
  }

  _animate() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // Update 3 AM Zoomies stamina
    if (this.gait === 'zoomies') {
      this.stamina = Math.max(0, this.stamina - dt * 0.145);
      if (this.stamina <= 0) {
        this.staminaExhausted = true;
        this.setGait('trot');
        this.showToast('Zoomies complete — catching breath!');
      }
    } else {
      const regenRate = this.gait === 'loaf' ? 0.24 : 0.12;
      this.stamina = Math.min(1, this.stamina + dt * regenRate);
      if (this.staminaExhausted && this.stamina >= 0.38) {
        this.staminaExhausted = false;
      }
    }

    // Update circular stamina SVG ring (circumference = 2π * 15.5 ≈ 97.39)
    const circ = 97.39;
    this.staminaRingEl.style.strokeDashoffset = (circ * (1 - this.stamina)).toFixed(2);

    // Decay petting speed boost smoothly
    if (this.petBoostTimer > 0) {
      this.petBoostTimer = Math.max(0, this.petBoostTimer - dt);
      if (this.petBoostTimer === 0) {
        this.petBoostLevel = 0;
        this._refreshSpeedPill();
      }
    }
    const boostCurve = this.petBoostTimer > 0 ? Math.min(1, this.petBoostTimer / 0.85) : 0;
    const boostStrength = this.petBoostLevel > 1 ? 0.65 : 0.42;
    const boostMultiplier = 1 + boostStrength * boostCurve;

    // Smooth acceleration along closed trail
    const targetSpeed = GAIT_CONFIG[this.gait].speed * boostMultiplier;
    this.currentSpeed = THREE.MathUtils.lerp(this.currentSpeed, targetSpeed, Math.min(1, dt * 4.8));
    if (this.currentSpeed > 0.01) {
      const du = (this.currentSpeed * dt) / this.world.trailLength;
      this.u = (this.u + du * this.direction + 1) % 1;
    }

    this._syncCatTransform(dt);

    // Compute signed turn rate for banking & head look-ahead
    let yawDelta = this.headingYaw - this.prevHeadingYaw;
    while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
    while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const turnRate = dt > 0.0001 ? yawDelta / dt : 0;

    // Animate cat body, ears, paws, tail
    const { stepTriggered } = this.cat.update(dt, {
      gait: this.gait,
      speed: this.currentSpeed,
      speedScale: boostMultiplier,
      turnRate,
      time: elapsed,
    });

    if (stepTriggered) {
      const surface = this.world.getSurfaceAt(this.cat.root.position);
      this.audio.playFootstep(surface, this.gait);
    }
    this.audio.updatePurr({ gait: this.gait, petting: this.cat.petTimer > 0 });

    // Smooth look-around camera & dynamic FOV kick during Zoomies / pet boost
    this.lookYaw = THREE.MathUtils.lerp(this.lookYaw, this.targetLookYaw, Math.min(1, dt * 11));
    this.lookPitch = THREE.MathUtils.lerp(this.lookPitch, this.targetLookPitch, Math.min(1, dt * 11));
    this.camYawRig.rotation.y = Math.PI + this.lookYaw;
    this.camPitchRig.rotation.x = this.lookPitch;

    const targetFov = GAIT_CONFIG[this.gait].fov + boostCurve * 4.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4.5));
      this.camera.updateProjectionMatrix();
    }

    // Animate curtains, plant leaves, cat-tree toy, sunbeam dust motes
    this.world.update(elapsed);

    const t0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    this._scheduleNextFrame(performance.now() - t0);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new RideTheCatApp();
});
