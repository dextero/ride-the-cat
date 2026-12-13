/**
 * Zero-dependency procedural Web Audio engine for Ride the Cat Simulator:
 * - Realistic two-phase feline purr motor (inhale/exhale breathing cycle, glottal-pulse
 *   harmonics, warm 48-110 Hz chest resonance, laryngeal-fluttered breath air, organic micro-jitter)
 * - Physically modeled 8 cm feline vocal-tract meows, trills & chirps (smooth C1 glottal flow
 *   source with organic pitch jitter/shimmer & onset/tail vocal-fold creak -> 4-stage cascaded
 *   feline formant resonators F1-F4 + closed-mouth nasal [m] path tracking 1.72x F0 + nasal
 *   antiresonance + formant-shaped aspiration breath + subtle living-room early reflections)
 * - Surface-aware padded paw footsteps (cushion, rug, hardwood, tile) with subtle brass jingle bell
 */

const EPS = 0.0001;

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

// Smooth cubic Hermite interpolation over [u, value] trajectory keyframes
function evalSmoothCurve(points, u) {
  if (u <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (u >= last[0]) return last[1];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (u >= p0[0] && u <= p1[0]) {
      const f = (u - p0[0]) / Math.max(1e-6, p1[0] - p0[0]);
      const s = f * f * (3 - 2 * f);
      return p0[1] + (p1[1] - p0[1]) * s;
    }
  }
  return last[1];
}

// Smooth C1 feline glottal flow derivative (warm fleshy vocal folds without synthetic sawtooth buzz)
function smoothFelineGlottal(phase, oq, softness) {
  const tp = oq * 0.6;
  const tc = Math.min(0.98, oq + softness * (1 - oq));
  if (phase < tp) {
    return 0.52 * Math.sin((Math.PI * phase) / tp);
  }
  if (phase < oq) {
    const x = (phase - tp) / Math.max(0.01, oq - tp);
    const s = Math.sin(Math.PI * 0.5 * x);
    return -1.02 * s * (0.38 + 0.62 * s);
  }
  if (phase < tc) {
    const x = (phase - oq) / Math.max(0.005, tc - oq);
    return -1.02 * 0.5 * (1 + Math.cos(Math.PI * x));
  }
  return 0;
}

function calcResonatorCoeffs(freq, bw, sr, out) {
  const f = Math.min(sr * 0.44, Math.max(70, freq));
  const b = Math.max(35, bw);
  const r = Math.exp((-Math.PI * b) / sr);
  const c = -(r * r);
  const b1 = 2 * r * Math.cos((2 * Math.PI * f) / sr);
  out[0] = 1 - b1 - c;
  out[1] = b1;
  out[2] = c;
}

function calcOnePoleAlpha(freq, sr) {
  const f = Math.min(sr * 0.45, Math.max(40, freq));
  return 1 - Math.exp((-2 * Math.PI * f) / sr);
}

/**
 * Domestic cat (~8 cm vocal tract) vocalization presets grounded in measured feline acoustics
 * (F1 ~1300->600 Hz jaw open-to-close sweep, F2 ~3900->2500 Hz, F3 ~6400->5000 Hz,
 * friendly adult F0 ~450-820 Hz, closed-mouth rising purr-trills ~285-575 Hz).
 */
const VOCAL_PRESETS = {
  // Warm affectionate house-cat "me-ow" ([m] nasal onset -> crisp jaw open -> breathy close)
  soft: {
    durRange: [0.54, 0.66],
    gain: 0.27,
    pitchPoints: [
      [0.0, 505],
      [0.16, 575],
      [0.38, 695],
      [0.68, 605],
      [0.9, 480],
      [1.0, 445],
    ],
    f1Points: [
      [0.0, 560],
      [0.15, 680],
      [0.32, 1380],
      [0.56, 1260],
      [0.84, 620],
      [1.0, 540],
    ],
    f2Points: [
      [0.0, 2750],
      [0.22, 3920],
      [0.46, 3380],
      [0.8, 2450],
      [1.0, 2220],
    ],
    f3Points: [
      [0.0, 5300],
      [0.32, 6400],
      [0.8, 5050],
      [1.0, 4750],
    ],
    mouthPoints: [
      [0.0, 0.05],
      [0.15, 0.12],
      [0.3, 1.0],
      [0.68, 0.88],
      [0.9, 0.22],
      [1.0, 0.08],
    ],
    nasalPoints: [
      [0.0, 0.96],
      [0.16, 0.86],
      [0.3, 0.1],
      [0.84, 0.18],
      [1.0, 0.44],
    ],
    envPoints: [
      [0.0, 0.24],
      [0.15, 0.62],
      [0.38, 1.0],
      [0.72, 0.78],
      [0.92, 0.28],
      [1.0, 0.03],
    ],
    b1: 185,
    b2: 375,
    b3: 660,
    f4: 7300,
    oq: 0.64,
    softness: 0.21,
    bodySineMix: 0.13,
    lipDiff: 0.45,
    tiltHz: 3100,
    postLpHz: 6200,
    breathiness: 0.21,
    roughness: 0.13,
    jitter: 0.013,
    driftAmt: 0.018,
    openBurstU: 0.2,
    trillHz: 26.5,
    trillAmp: 0.0,
    trillPitchFrac: 0.0,
    trillEnd: 0.15,
  },

  // Classic cat activation trill "mrrrrp?" (velvety closed-mouth purr-roll rising like a question)
  trill: {
    durRange: [0.37, 0.46],
    gain: 0.28,
    pitchPoints: [
      [0.0, 285],
      [0.34, 335],
      [0.76, 520],
      [0.94, 575],
      [1.0, 550],
    ],
    f1Points: [
      [0.0, 480],
      [0.5, 600],
      [0.82, 850],
      [1.0, 660],
    ],
    f2Points: [
      [0.0, 2150],
      [0.55, 2850],
      [0.85, 3120],
      [1.0, 2650],
    ],
    f3Points: [
      [0.0, 4500],
      [0.65, 5200],
      [1.0, 4800],
    ],
    mouthPoints: [
      [0.0, 0.04],
      [0.58, 0.09],
      [0.84, 0.3],
      [1.0, 0.12],
    ],
    nasalPoints: [
      [0.0, 1.0],
      [0.62, 0.96],
      [0.85, 0.68],
      [1.0, 0.8],
    ],
    envPoints: [
      [0.0, 0.32],
      [0.22, 0.84],
      [0.74, 1.0],
      [0.93, 0.5],
      [1.0, 0.05],
    ],
    b1: 215,
    b2: 430,
    b3: 760,
    f4: 7200,
    oq: 0.68,
    softness: 0.28,
    bodySineMix: 0.16,
    lipDiff: 0.38,
    tiltHz: 2050,
    postLpHz: 4300,
    breathiness: 0.15,
    roughness: 0.16,
    jitter: 0.015,
    driftAmt: 0.02,
    openBurstU: -1,
    trillHz: 26.0,
    trillAmp: 0.72,
    trillPitchFrac: 0.036,
    trillEnd: 0.86,
  },

  // Sweet delicate "mew" (gentle high breathy house-cat mew)
  mew: {
    durRange: [0.35, 0.44],
    gain: 0.25,
    pitchPoints: [
      [0.0, 645],
      [0.32, 815],
      [0.7, 720],
      [1.0, 605],
    ],
    f1Points: [
      [0.0, 600],
      [0.25, 1300],
      [0.54, 1140],
      [0.86, 640],
      [1.0, 560],
    ],
    f2Points: [
      [0.0, 3150],
      [0.26, 4050],
      [0.66, 3050],
      [1.0, 2500],
    ],
    f3Points: [
      [0.0, 5600],
      [0.32, 6500],
      [1.0, 5150],
    ],
    mouthPoints: [
      [0.0, 0.08],
      [0.2, 0.86],
      [0.52, 0.96],
      [0.86, 0.24],
      [1.0, 0.1],
    ],
    nasalPoints: [
      [0.0, 0.86],
      [0.22, 0.15],
      [0.84, 0.24],
      [1.0, 0.44],
    ],
    envPoints: [
      [0.0, 0.22],
      [0.2, 0.82],
      [0.46, 1.0],
      [0.8, 0.62],
      [1.0, 0.04],
    ],
    b1: 195,
    b2: 395,
    b3: 700,
    f4: 7400,
    oq: 0.69,
    softness: 0.25,
    bodySineMix: 0.14,
    lipDiff: 0.44,
    tiltHz: 3000,
    postLpHz: 6200,
    breathiness: 0.24,
    roughness: 0.09,
    jitter: 0.012,
    driftAmt: 0.016,
    openBurstU: 0.16,
    trillHz: 26.0,
    trillAmp: 0.0,
    trillPitchFrac: 0.0,
    trillEnd: 0.1,
  },

  // Warm conversational greeting "mrr-ow?" (purr-roll blooming into a friendly open meow)
  greeting: {
    durRange: [0.5, 0.6],
    gain: 0.27,
    pitchPoints: [
      [0.0, 345],
      [0.28, 420],
      [0.56, 655],
      [0.82, 615],
      [1.0, 540],
    ],
    f1Points: [
      [0.0, 520],
      [0.3, 660],
      [0.52, 1340],
      [0.8, 780],
      [1.0, 580],
    ],
    f2Points: [
      [0.0, 2350],
      [0.34, 3600],
      [0.58, 3300],
      [0.88, 2480],
      [1.0, 2250],
    ],
    f3Points: [
      [0.0, 4900],
      [0.48, 6200],
      [1.0, 4950],
    ],
    mouthPoints: [
      [0.0, 0.05],
      [0.3, 0.12],
      [0.48, 0.98],
      [0.82, 0.54],
      [1.0, 0.14],
    ],
    nasalPoints: [
      [0.0, 0.98],
      [0.32, 0.88],
      [0.48, 0.12],
      [0.86, 0.26],
      [1.0, 0.46],
    ],
    envPoints: [
      [0.0, 0.28],
      [0.3, 0.74],
      [0.56, 1.0],
      [0.84, 0.72],
      [1.0, 0.04],
    ],
    b1: 190,
    b2: 385,
    b3: 680,
    f4: 7300,
    oq: 0.65,
    softness: 0.23,
    bodySineMix: 0.14,
    lipDiff: 0.44,
    tiltHz: 2800,
    postLpHz: 5900,
    breathiness: 0.19,
    roughness: 0.14,
    jitter: 0.013,
    driftAmt: 0.018,
    openBurstU: 0.38,
    trillHz: 26.5,
    trillAmp: 0.66,
    trillPitchFrac: 0.032,
    trillEnd: 0.46,
  },

  // Bright playful quick chirp ("prrt!")
  chirp: {
    durRange: [0.22, 0.28],
    gain: 0.26,
    pitchPoints: [
      [0.0, 355],
      [0.44, 520],
      [0.82, 745],
      [1.0, 725],
    ],
    f1Points: [
      [0.0, 520],
      [0.46, 760],
      [0.84, 980],
      [1.0, 720],
    ],
    f2Points: [
      [0.0, 2400],
      [0.52, 3450],
      [1.0, 2950],
    ],
    f3Points: [
      [0.0, 4900],
      [0.55, 5900],
      [1.0, 5300],
    ],
    mouthPoints: [
      [0.0, 0.05],
      [0.44, 0.16],
      [0.78, 0.56],
      [1.0, 0.2],
    ],
    nasalPoints: [
      [0.0, 0.96],
      [0.48, 0.78],
      [0.82, 0.4],
      [1.0, 0.56],
    ],
    envPoints: [
      [0.0, 0.36],
      [0.28, 0.9],
      [0.72, 1.0],
      [0.92, 0.52],
      [1.0, 0.04],
    ],
    b1: 195,
    b2: 390,
    b3: 690,
    f4: 7300,
    oq: 0.66,
    softness: 0.24,
    bodySineMix: 0.15,
    lipDiff: 0.42,
    tiltHz: 2650,
    postLpHz: 5600,
    breathiness: 0.18,
    roughness: 0.14,
    jitter: 0.014,
    driftAmt: 0.015,
    openBurstU: 0.54,
    trillHz: 29.0,
    trillAmp: 0.68,
    trillPitchFrac: 0.034,
    trillEnd: 0.72,
  },

  // Energetic playful 3 AM zoomies "mrrr-OW!" chirp-meow
  zoomies: {
    durRange: [0.43, 0.53],
    gain: 0.29,
    pitchPoints: [
      [0.0, 405],
      [0.26, 515],
      [0.52, 785],
      [0.78, 675],
      [1.0, 550],
    ],
    f1Points: [
      [0.0, 540],
      [0.26, 740],
      [0.48, 1420],
      [0.78, 820],
      [1.0, 590],
    ],
    f2Points: [
      [0.0, 2550],
      [0.32, 3950],
      [0.56, 3450],
      [0.86, 2550],
      [1.0, 2320],
    ],
    f3Points: [
      [0.0, 5200],
      [0.45, 6500],
      [1.0, 5150],
    ],
    mouthPoints: [
      [0.0, 0.06],
      [0.24, 0.16],
      [0.46, 1.0],
      [0.8, 0.6],
      [1.0, 0.16],
    ],
    nasalPoints: [
      [0.0, 0.94],
      [0.26, 0.8],
      [0.44, 0.08],
      [0.86, 0.2],
      [1.0, 0.4],
    ],
    envPoints: [
      [0.0, 0.34],
      [0.26, 0.82],
      [0.52, 1.0],
      [0.82, 0.76],
      [1.0, 0.04],
    ],
    b1: 180,
    b2: 370,
    b3: 650,
    f4: 7400,
    oq: 0.62,
    softness: 0.19,
    bodySineMix: 0.11,
    lipDiff: 0.46,
    tiltHz: 3250,
    postLpHz: 6500,
    breathiness: 0.21,
    roughness: 0.15,
    jitter: 0.014,
    driftAmt: 0.018,
    openBurstU: 0.3,
    trillHz: 29.0,
    trillAmp: 0.62,
    trillPitchFrac: 0.032,
    trillEnd: 0.44,
  },
};

const HAPPY_TRILL_POOL = ['soft', 'greeting', 'trill', 'mew', 'soft', 'trill', 'chirp'];

export class CatAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.masterGain = null;
    this.compressor = null;
    this._outputBus = null;

    // Purr node references (kept backward-compatible with original properties)
    this.purrGain = null;
    this.purrOsc = null;
    this.purrLfo = null;
    this.purrBreathGain = null;
    this.noiseBuffer = null;
    this.brownNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.whiteNoiseBuffer = null;
    this.targetPurr = 0.25;

    // Internal synthesis assets & state
    this._purrWave = null;
    this._vocalWave = null;
    this._softClipCurve = null;
    this._purrNodes = [];
    this._purrState = {
      phase: 0,
      cycleDur: 2.55,
      lastTime: null,
      lastUpdateTime: -1,
      lastGait: 'loaf',
      lastPetting: false,
      driftSeedA: Math.random() * Math.PI * 2,
      driftSeedB: Math.random() * Math.PI * 2,
      lastCueTime: -12,
    };
    this._lastHappyVariant = null;
    this._lastZoomiesVariant = null;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        Promise.resolve(this.ctx.resume()).catch(() => {});
      }
      return;
    }

    const host = typeof window !== 'undefined' ? window : globalThis;
    const AudioCtx = host && (host.AudioContext || host.webkitAudioContext);
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.started = true;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.78;
    this.masterGain.connect(this.ctx.destination);

    // Subtle transparent glue compressor so overlapping purr + footsteps + meows stay warm
    if (typeof this.ctx.createDynamicsCompressor === 'function') {
      const comp = this.ctx.createDynamicsCompressor();
      if (comp.threshold) comp.threshold.value = -14;
      if (comp.knee) comp.knee.value = 18;
      if (comp.ratio) comp.ratio.value = 3;
      if (comp.attack) comp.attack.value = 0.008;
      if (comp.release) comp.release.value = 0.12;
      comp.connect(this.masterGain);
      this.compressor = comp;
      this._outputBus = comp;
    } else {
      this._outputBus = this.masterGain;
    }

    this._createNoiseBuffers();
    this._createPeriodicWaves();
    this._softClipCurve = this._buildSoftClipCurve(512, 1.7);
    this._setupPurr();
  }

  _isAudioPlayable() {
    if (!this.started || this.muted || !this.ctx || !this._outputBus) return false;
    if (this.ctx.state === 'suspended' || this.ctx.state === 'closed') return false;
    return true;
  }

  _safeNow() {
    const t = this.ctx ? this.ctx.currentTime : 0;
    return Number.isFinite(t) && t >= 0 ? t : 0;
  }

  _safeSetValue(param, value, time) {
    if (!param || typeof param.setValueAtTime !== 'function') return;
    param.setValueAtTime(clamp(value, -1e6, 1e6), clamp(time, 0, 1e9));
  }

  _safeLinearRamp(param, value, endTime) {
    if (!param || typeof param.linearRampToValueAtTime !== 'function') return;
    param.linearRampToValueAtTime(clamp(value, -1e6, 1e6), clamp(endTime, 0, 1e9));
  }

  _safeExpRamp(param, value, endTime) {
    if (!param || typeof param.exponentialRampToValueAtTime !== 'function') return;
    param.exponentialRampToValueAtTime(clamp(value, EPS, 1e6), clamp(endTime, EPS, 1e9));
  }

  _safeSetTarget(param, value, startTime, timeConstant) {
    if (!param || typeof param.setTargetAtTime !== 'function') return;
    param.setTargetAtTime(
      clamp(value, -1e6, 1e6),
      clamp(startTime, 0, 1e9),
      clamp(timeConstant, 0.002, 10)
    );
  }

  _cleanupOnEnd(triggerNode, nodes) {
    if (!triggerNode) return;
    triggerNode.onended = () => {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n && typeof n.disconnect === 'function') {
          try {
            n.disconnect();
          } catch {
            // Ignore already-disconnected nodes
          }
        }
      }
    };
  }

  _makeSeamlessLoop(data) {
    const len = data.length;
    const fade = Math.min(Math.floor(len * 0.04), 2048);
    if (fade <= 1) return;
    for (let i = 0; i < fade; i++) {
      const a = i / fade;
      const tailIdx = len - fade + i;
      data[tailIdx] = data[tailIdx] * (1 - a) + data[i] * a;
    }
  }

  _createNoiseBuffers() {
    const sr = clamp(this.ctx.sampleRate || 44100, 8000, 192000);
    const loopLen = Math.floor(sr * 2.5);
    const shortLen = Math.floor(sr * 1.5);

    // 1. Warm brown noise (deep velvety purr rumble + soft cushion/rug thuds)
    this.brownNoiseBuffer = this.ctx.createBuffer(1, loopLen, sr);
    const brown = this.brownNoiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < loopLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.035 * white) / 1.035;
      brown[i] = clamp(last * 3.4, -1, 1);
    }
    this._makeSeamlessLoop(brown);
    this.noiseBuffer = this.brownNoiseBuffer;

    // 2. Silky pink noise (Paul Kellet filter: breath intake, meow aspiration, wood/rug texture)
    this.pinkNoiseBuffer = this.ctx.createBuffer(1, loopLen, sr);
    const pink = this.pinkNoiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < loopLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      pink[i] = clamp(sample, -1, 1);
    }
    this._makeSeamlessLoop(pink);

    // 3. Soft white noise (subtle crisp tile tap & claw micro-detail)
    this.whiteNoiseBuffer = this.ctx.createBuffer(1, shortLen, sr);
    const whiteArr = this.whiteNoiseBuffer.getChannelData(0);
    for (let i = 0; i < shortLen; i++) {
      whiteArr[i] = Math.random() * 2 - 1;
    }
  }

  _createPeriodicWaves() {
    if (typeof this.ctx.createPeriodicWave !== 'function') return;

    // Rounded laryngeal glottal pulse for purring (warm 25-180 Hz harmonics, no harsh buzz)
    const purrHarmonics = 9;
    const purrReal = new Float32Array(purrHarmonics);
    const purrImag = new Float32Array(purrHarmonics);
    for (let k = 1; k < purrHarmonics; k++) {
      purrImag[k] = 1.0 / Math.pow(k, 1.42);
      purrReal[k] = k > 1 ? 0.2 / Math.pow(k, 1.65) : 0;
    }
    this._purrWave = this.ctx.createPeriodicWave(purrReal, purrImag);

    // Rich feline glottal harmonic source for formant-filtered meows & trills
    const vocalHarmonics = 19;
    const vocalReal = new Float32Array(vocalHarmonics);
    const vocalImag = new Float32Array(vocalHarmonics);
    for (let k = 1; k < vocalHarmonics; k++) {
      vocalImag[k] = 1.0 / Math.pow(k, 1.16);
      vocalReal[k] = 0.24 / Math.pow(k, 1.32);
    }
    this._vocalWave = this.ctx.createPeriodicWave(vocalReal, vocalImag);
  }

  _buildSoftClipCurve(samples, drive) {
    const curve = new Float32Array(samples);
    const norm = Math.tanh(drive) || 1;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  _setupPurr() {
    const now = this._safeNow();

    // Master purr bus (volume controlled smoothly by gait + petting)
    const purrBus = this.ctx.createGain();
    purrBus.gain.value = 0.0;
    purrBus.connect(this._outputBus);
    this.purrGain = purrBus;

    // Dynamic two-phase inhale/exhale envelope gain (driven by updatePurr)
    const phaseGain = this.ctx.createGain();
    phaseGain.gain.value = 0.72;
    phaseGain.connect(purrBus);

    // Subtle autonomous slow breathing LFO so purr stays organic even between updates
    const baseModGain = this.ctx.createGain();
    baseModGain.gain.value = 0.86;
    baseModGain.connect(phaseGain);

    const breathLfo = this.ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.39;
    const breathDepth = this.ctx.createGain();
    breathDepth.gain.value = 0.14;
    breathLfo.connect(breathDepth);
    breathDepth.connect(baseModGain.gain);
    breathLfo.start(now);

    // Chest cavity resonance + warm lowpass tone filter
    const chestPeak = this.ctx.createBiquadFilter();
    chestPeak.type = 'peaking';
    chestPeak.frequency.value = 80;
    chestPeak.Q.value = 1.35;
    if (chestPeak.gain) chestPeak.gain.value = 3.8;

    const purrLowpass = this.ctx.createBiquadFilter();
    purrLowpass.type = 'lowpass';
    purrLowpass.frequency.value = 142;
    purrLowpass.Q.value = 1.15;

    chestPeak.connect(purrLowpass);
    purrLowpass.connect(baseModGain);

    // 1. Primary glottal-pulse laryngeal motor (~22-28 Hz)
    const motorOsc = this.ctx.createOscillator();
    if (this._purrWave && typeof motorOsc.setPeriodicWave === 'function') {
      motorOsc.setPeriodicWave(this._purrWave);
    } else {
      motorOsc.type = 'sawtooth';
    }
    motorOsc.frequency.value = 24.5;

    const motorGain = this.ctx.createGain();
    motorGain.gain.value = 0.25;

    let motorOut = motorOsc;
    let shaper = null;
    if (typeof this.ctx.createWaveShaper === 'function' && this._softClipCurve) {
      shaper = this.ctx.createWaveShaper();
      shaper.curve = this._softClipCurve;
      shaper.oversample = '2x';
      motorOsc.connect(shaper);
      motorOut = shaper;
    }
    motorOut.connect(motorGain);
    motorGain.connect(chestPeak);
    motorOsc.start(now);

    // 2. Warm 2nd harmonic chest body (~48-56 Hz)
    const chestOsc = this.ctx.createOscillator();
    chestOsc.type = 'triangle';
    chestOsc.frequency.value = 49.0;
    const chestGain = this.ctx.createGain();
    chestGain.gain.value = 0.13;
    chestOsc.connect(chestGain);
    chestGain.connect(chestPeak);
    chestOsc.start(now);

    // 3. Soft 3rd harmonic upper-chest buzz (~72-84 Hz, keeps purr audible on laptop speakers too)
    const upperChestOsc = this.ctx.createOscillator();
    upperChestOsc.type = 'sine';
    upperChestOsc.frequency.value = 73.5;
    const upperChestGain = this.ctx.createGain();
    upperChestGain.gain.value = 0.055;
    upperChestOsc.connect(upperChestGain);
    upperChestGain.connect(chestPeak);
    upperChestOsc.start(now);

    // 4. Laryngeal-fluttered breath noise bus (air chopped at the purr fundamental ~22-28 Hz!)
    const breathFlutterGain = this.ctx.createGain();
    breathFlutterGain.gain.value = 0.62;
    breathFlutterGain.connect(baseModGain);

    const flutterOsc = this.ctx.createOscillator();
    flutterOsc.type = 'sine';
    flutterOsc.frequency.value = 24.5;
    const flutterDepth = this.ctx.createGain();
    flutterDepth.gain.value = 0.36;
    flutterOsc.connect(flutterDepth);
    flutterDepth.connect(breathFlutterGain.gain);
    flutterOsc.start(now);

    // Exhale velvety chest rumble layer (brown noise @ ~120 Hz)
    const exhaleNoise = this.ctx.createBufferSource();
    exhaleNoise.buffer = this.brownNoiseBuffer;
    exhaleNoise.loop = true;
    const exhaleFilter = this.ctx.createBiquadFilter();
    exhaleFilter.type = 'bandpass';
    exhaleFilter.frequency.value = 122;
    exhaleFilter.Q.value = 0.95;
    const exhaleGain = this.ctx.createGain();
    exhaleGain.gain.value = 0.2;
    exhaleNoise.connect(exhaleFilter);
    exhaleFilter.connect(exhaleGain);
    exhaleGain.connect(breathFlutterGain);
    exhaleNoise.start(now);

    // Inhale soft airy nasal/throat intake layer (pink noise @ ~430 Hz)
    const inhaleNoise = this.ctx.createBufferSource();
    inhaleNoise.buffer = this.pinkNoiseBuffer;
    inhaleNoise.loop = true;
    const inhaleFilter = this.ctx.createBiquadFilter();
    inhaleFilter.type = 'bandpass';
    inhaleFilter.frequency.value = 430;
    inhaleFilter.Q.value = 1.3;
    const inhaleGain = this.ctx.createGain();
    inhaleGain.gain.value = 0.035;
    inhaleNoise.connect(inhaleFilter);
    inhaleFilter.connect(inhaleGain);
    inhaleGain.connect(breathFlutterGain);
    inhaleNoise.start(now);

    // Store refs
    this.purrOsc = motorOsc;
    this.purrLfo = breathLfo;
    this.purrBreathGain = breathFlutterGain;

    this._purrPhaseGain = phaseGain;
    this._purrChestPeak = chestPeak;
    this._purrLowpass = purrLowpass;
    this._purrMotorGain = motorGain;
    this._purrChestOsc = chestOsc;
    this._purrChestGain = chestGain;
    this._purrUpperChestOsc = upperChestOsc;
    this._purrUpperChestGain = upperChestGain;
    this._purrFlutterOsc = flutterOsc;
    this._purrExhaleGain = exhaleGain;
    this._purrInhaleGain = inhaleGain;
    this._purrExhaleFilter = exhaleFilter;
    this._purrInhaleFilter = inhaleFilter;

    this._purrNodes = [
      purrBus,
      phaseGain,
      baseModGain,
      breathLfo,
      breathDepth,
      chestPeak,
      purrLowpass,
      motorOsc,
      shaper,
      motorGain,
      chestOsc,
      chestGain,
      upperChestOsc,
      upperChestGain,
      breathFlutterGain,
      flutterOsc,
      flutterDepth,
      exhaleNoise,
      exhaleFilter,
      exhaleGain,
      inhaleNoise,
      inhaleFilter,
      inhaleGain,
    ].filter(Boolean);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this._safeSetTarget(this.masterGain.gain, this.muted ? 0 : 0.78, this._safeNow(), 0.05);
    }
  }

  updatePurr({ gait = 'loaf', petting = false } = {}) {
    if (!this.started || !this.purrGain || !this.ctx) return;
    if (this.ctx.state === 'suspended' || this.ctx.state === 'closed') return;

    const now = this._safeNow();
    const st = this._purrState;
    const isPetting = Boolean(petting);
    const gaitChanged = gait !== st.lastGait;
    const pettingChanged = isPetting !== st.lastPetting;

    // Throttle continuous per-frame automation to ~30 Hz unless gait/petting just changed
    if (!gaitChanged && !pettingChanged && st.lastUpdateTime >= 0 && now - st.lastUpdateTime < 0.032) {
      return;
    }

    const dt = st.lastTime === null ? 0.032 : clamp(now - st.lastTime, 0, 0.25);
    st.lastTime = now;
    st.lastUpdateTime = now;

    // Subtle organic settled cue when curling into loaf mode after moving
    if (
      gaitChanged &&
      gait === 'loaf' &&
      st.lastGait !== 'loaf' &&
      !this.muted &&
      now > 1.0 &&
      now - st.lastCueTime >= 10
    ) {
      st.lastCueTime = now;
      this.playMeow('mew', { volumeScale: 0.45, pitchScale: 0.92 });
    }

    st.lastGait = gait;
    st.lastPetting = isPetting;

    // Breathing tempo adapts organically to state (slower/deeper when loafing or being petted)
    let breathTempo = 1.0;
    if (isPetting) breathTempo = 0.88;
    else if (gait === 'loaf') breathTempo = 0.91;
    else if (gait === 'trot') breathTempo = 1.16;
    else if (gait === 'zoomies') breathTempo = 1.34;

    st.phase += (dt * breathTempo) / st.cycleDur;
    if (st.phase >= 1.0) {
      st.phase = st.phase % 1.0;
      // Natural breath-to-breath duration variation (2.35s - 2.92s)
      st.cycleDur = randRange(2.35, 2.92);
    }

    // Two-phase asymmetric feline breathing curve:
    // [0.00..0.43] Inhale (tighter/higher ~26-28 Hz + gentle airy intake)
    // [0.43..0.49] Brief soft turnaround dip
    // [0.49..1.00] Exhale (warmer/deeper ~22-25 Hz + rich low chest harmonics)
    let inhaleAmt = 0;
    let exhaleAmt = 0;
    if (st.phase < 0.43) {
      const u = st.phase / 0.43;
      inhaleAmt = Math.pow(Math.sin(u * Math.PI), 0.8);
    } else if (st.phase >= 0.49) {
      const u = (st.phase - 0.49) / 0.51;
      exhaleAmt = Math.pow(Math.sin(u * Math.PI), 0.72);
    }

    // Gentle organic micro-jitter so the purr never sounds like a sterile drone
    const jitter =
      Math.sin(now * 2.13 + st.driftSeedA) * 0.34 +
      Math.sin(now * 5.71 + st.driftSeedB) * 0.18 +
      (Math.random() - 0.5) * 0.22;

    const inhaleFreq = isPetting ? 26.2 : gait === 'loaf' ? 26.5 : 27.3;
    const exhaleFreq = isPetting ? 22.6 : gait === 'loaf' ? 23.2 : 24.1;
    const midFreq = (inhaleFreq + exhaleFreq) * 0.5;
    const phaseSum = inhaleAmt + exhaleAmt;
    const targetF0 =
      phaseSum > 0.01
        ? (inhaleFreq * inhaleAmt + exhaleFreq * exhaleAmt) / phaseSum
        : midFreq;
    const f0 = clamp(targetF0 + jitter, 20.5, 30.0);

    // Overall purr volume by gait + petting
    let level = 0.16;
    if (gait === 'loaf') level = 0.48;
    else if (gait === 'prowl') level = 0.18;
    else if (gait === 'trot') level = 0.22;
    else if (gait === 'zoomies') level = 0.09;
    if (isPetting) level = 0.8;

    this.targetPurr = level;
    const warmthBoost = isPetting ? 1.0 : gait === 'loaf' ? 0.6 : 0.0;

    // Smooth parameter scheduling
    this._safeSetTarget(this.purrGain.gain, level, now, 0.16);
    this._safeSetTarget(this._purrPhaseGain.gain, 0.3 + inhaleAmt * 0.52 + exhaleAmt * 0.7, now, 0.07);

    this._safeSetTarget(this.purrOsc.frequency, f0, now, 0.08);
    this._safeSetTarget(this._purrChestOsc.frequency, f0 * 2.0, now, 0.08);
    this._safeSetTarget(this._purrUpperChestOsc.frequency, f0 * 3.0, now, 0.08);
    this._safeSetTarget(this._purrFlutterOsc.frequency, f0, now, 0.08);

    // Richer low chest harmonics (48-110 Hz) on exhale, loafing, and petting
    this._safeSetTarget(
      this._purrMotorGain.gain,
      0.22 + exhaleAmt * 0.06 + inhaleAmt * 0.03 + warmthBoost * 0.04,
      now,
      0.09
    );
    this._safeSetTarget(
      this._purrChestGain.gain,
      0.1 + exhaleAmt * 0.11 + warmthBoost * 0.07,
      now,
      0.09
    );
    this._safeSetTarget(
      this._purrUpperChestGain.gain,
      0.042 + exhaleAmt * 0.055 + inhaleAmt * 0.028 + warmthBoost * 0.032,
      now,
      0.09
    );

    // Breath layers: soft airy intake on inhale, deep velvety chest rumble on exhale
    this._safeSetTarget(
      this._purrInhaleGain.gain,
      0.008 + inhaleAmt * (0.052 + warmthBoost * 0.025),
      now,
      0.06
    );
    this._safeSetTarget(
      this._purrExhaleGain.gain,
      0.05 + exhaleAmt * (0.21 + warmthBoost * 0.08) + inhaleAmt * 0.05,
      now,
      0.07
    );

    // Tone shaping: slightly tighter throat buzz on inhale, warmer/deeper chest on exhale
    this._safeSetTarget(
      this._purrLowpass.frequency,
      118 + inhaleAmt * 44 + exhaleAmt * 12 + warmthBoost * 16,
      now,
      0.09
    );
    if (this._purrChestPeak && this._purrChestPeak.gain) {
      this._safeSetTarget(
        this._purrChestPeak.gain,
        2.0 + exhaleAmt * 3.5 + warmthBoost * 1.8,
        now,
        0.1
      );
    }
  }

  playFootstep(surface, gait) {
    if (!this._isAudioPlayable() || !this.brownNoiseBuffer || !this.pinkNoiseBuffer) return;

    const now = this._safeNow();
    const intensity =
      gait === 'zoomies' ? 1.25 : gait === 'trot' ? 0.86 : gait === 'prowl' ? 0.48 : 0.35;
    const timbreVar = randRange(0.9, 1.12);

    const nodes = [];

    // 1. Primary surface contact noise burst
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    nodes.push(src, filter, gain);

    let dur = 0.085;
    let peak = 0.1 * intensity;

    if (surface === 'cushion') {
      // Plush muffled paw sink + subtle fabric rustle
      src.buffer = this.brownNoiseBuffer;
      filter.type = 'lowpass';
      filter.frequency.value = clamp(235 * timbreVar, 140, 380);
      filter.Q.value = 0.9;
      peak = 0.1 * intensity;
      dur = 0.092;

      this._safeSetValue(gain.gain, EPS, now);
      this._safeExpRamp(gain.gain, peak, now + 0.014);
      this._safeExpRamp(gain.gain, EPS, now + dur);

      // Faint soft fabric brush
      const brushSrc = this.ctx.createBufferSource();
      brushSrc.buffer = this.pinkNoiseBuffer;
      const brushFilter = this.ctx.createBiquadFilter();
      brushFilter.type = 'bandpass';
      brushFilter.frequency.value = randRange(580, 780);
      brushFilter.Q.value = 1.4;
      const brushGain = this.ctx.createGain();
      this._safeSetValue(brushGain.gain, EPS, now);
      this._safeExpRamp(brushGain.gain, 0.022 * intensity, now + 0.018);
      this._safeExpRamp(brushGain.gain, EPS, now + 0.078);
      brushSrc.connect(brushFilter);
      brushFilter.connect(brushGain);
      brushGain.connect(this._outputBus);
      brushSrc.start(now, randRange(0, 1.5), 0.09);
      nodes.push(brushSrc, brushFilter, brushGain);
    } else if (surface === 'rug') {
      // Soft woven rug pat + subtle fibrous scuff
      src.buffer = this.brownNoiseBuffer;
      filter.type = 'lowpass';
      filter.frequency.value = clamp(320 * timbreVar, 200, 480);
      filter.Q.value = 1.05;
      peak = 0.105 * intensity;
      dur = 0.084;

      this._safeSetValue(gain.gain, EPS, now);
      this._safeExpRamp(gain.gain, peak, now + 0.011);
      this._safeExpRamp(gain.gain, EPS, now + dur);

      const scuffSrc = this.ctx.createBufferSource();
      scuffSrc.buffer = this.pinkNoiseBuffer;
      const scuffFilter = this.ctx.createBiquadFilter();
      scuffFilter.type = 'bandpass';
      scuffFilter.frequency.value = randRange(920, 1300);
      scuffFilter.Q.value = 1.6;
      const scuffGain = this.ctx.createGain();
      this._safeSetValue(scuffGain.gain, EPS, now);
      this._safeExpRamp(scuffGain.gain, 0.024 * intensity, now + 0.01);
      this._safeExpRamp(scuffGain.gain, EPS, now + 0.062);
      scuffSrc.connect(scuffFilter);
      scuffFilter.connect(scuffGain);
      scuffGain.connect(this._outputBus);
      scuffSrc.start(now, randRange(0, 1.5), 0.075);
      nodes.push(scuffSrc, scuffFilter, scuffGain);
    } else if (surface === 'tile') {
      // Crisp tiny toe-pad tap + faint retracted-claw micro-tick
      src.buffer = this.pinkNoiseBuffer;
      filter.type = 'bandpass';
      filter.frequency.value = clamp(1180 * timbreVar, 800, 1750);
      filter.Q.value = 1.9;
      peak = 0.082 * intensity;
      dur = 0.052;

      this._safeSetValue(gain.gain, EPS, now);
      this._safeExpRamp(gain.gain, peak, now + 0.005);
      this._safeExpRamp(gain.gain, EPS, now + dur);

      // Subtle tiny claw tick on tile (more audible during brisk trot/zoomies)
      if (gait === 'zoomies' || gait === 'trot' || Math.random() < 0.45) {
        const tickSrc = this.ctx.createBufferSource();
        tickSrc.buffer = this.whiteNoiseBuffer || this.pinkNoiseBuffer;
        const tickFilter = this.ctx.createBiquadFilter();
        tickFilter.type = 'bandpass';
        tickFilter.frequency.value = randRange(2700, 3900);
        tickFilter.Q.value = 3.2;
        const tickGain = this.ctx.createGain();
        const tickPeak = (gait === 'zoomies' ? 0.036 : 0.018) * intensity;
        this._safeSetValue(tickGain.gain, EPS, now);
        this._safeExpRamp(tickGain.gain, tickPeak, now + 0.0025);
        this._safeExpRamp(tickGain.gain, EPS, now + 0.016);
        tickSrc.connect(tickFilter);
        tickFilter.connect(tickGain);
        tickGain.connect(this._outputBus);
        tickSrc.start(now, randRange(0, 0.8), 0.025);
        nodes.push(tickSrc, tickFilter, tickGain);
      }
    } else {
      // Warm hardwood floor pat + subtle wooden floorboard body resonance
      src.buffer = this.pinkNoiseBuffer;
      filter.type = 'bandpass';
      filter.frequency.value = clamp(500 * timbreVar, 340, 740);
      filter.Q.value = 1.35;
      peak = 0.1 * intensity;
      dur = 0.07;

      this._safeSetValue(gain.gain, EPS, now);
      this._safeExpRamp(gain.gain, peak, now + 0.008);
      this._safeExpRamp(gain.gain, EPS, now + dur);

      // Soft warm wood knock body (~185 Hz damped sine)
      const bodyOsc = this.ctx.createOscillator();
      bodyOsc.type = 'sine';
      const fStart = randRange(165, 225);
      this._safeSetValue(bodyOsc.frequency, fStart, now);
      this._safeExpRamp(bodyOsc.frequency, fStart * 0.56, now + 0.045);
      const bodyGain = this.ctx.createGain();
      this._safeSetValue(bodyGain.gain, EPS, now);
      this._safeExpRamp(bodyGain.gain, 0.032 * intensity, now + 0.006);
      this._safeExpRamp(bodyGain.gain, EPS, now + 0.052);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(this._outputBus);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.06);
      nodes.push(bodyOsc, bodyGain);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._outputBus);
    src.start(now, randRange(0, 1.5), dur + 0.02);
    this._cleanupOnEnd(src, nodes);

    // 2. Soft padded paw-weight thump on soft/warm surfaces
    if (surface === 'cushion' || surface === 'rug') {
      const thumpOsc = this.ctx.createOscillator();
      thumpOsc.type = 'sine';
      const thumpStart = surface === 'cushion' ? randRange(78, 96) : randRange(92, 114);
      this._safeSetValue(thumpOsc.frequency, thumpStart, now);
      this._safeExpRamp(thumpOsc.frequency, thumpStart * 0.55, now + 0.045);
      const thumpGain = this.ctx.createGain();
      this._safeSetValue(thumpGain.gain, EPS, now);
      this._safeExpRamp(thumpGain.gain, 0.03 * intensity, now + 0.009);
      this._safeExpRamp(thumpGain.gain, EPS, now + 0.055);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(this._outputBus);
      thumpOsc.start(now);
      thumpOsc.stop(now + 0.065);
      this._cleanupOnEnd(thumpOsc, [thumpOsc, thumpGain]);
    }

    // 3. Realistic soft brass collar bell tinkle during trot & zoomies
    if ((gait === 'trot' && Math.random() < 0.38) || (gait === 'zoomies' && Math.random() < 0.6)) {
      const bellVol = gait === 'zoomies' ? 0.028 : 0.016;
      this._playBellHint(now, bellVol);
      // Secondary tiny pea-bounce jingle during zoomies
      if (gait === 'zoomies' && Math.random() < 0.5) {
        this._playBellHint(now + randRange(0.024, 0.042), bellVol * 0.45);
      }
    }
  }

  _playBellHint(now, volume) {
    if (!this._isAudioPlayable()) return;

    const start = clamp(now, 0, 1e9);
    const vol = clamp(volume, 0.001, 0.08);
    const baseFreq = randRange(3150, 3680);

    // Small hollow brass jingle bell: inharmonic metallic partials with staggered decay
    const partials = [
      { ratio: 1.0, amp: 1.0, dur: 0.145 },
      { ratio: randRange(1.54, 1.63), amp: 0.58, dur: 0.105 },
      { ratio: randRange(2.26, 2.38), amp: 0.34, dur: 0.068 },
      { ratio: randRange(2.88, 3.04), amp: 0.18, dur: 0.042 },
    ];

    const bellBus = this.ctx.createGain();
    bellBus.gain.value = 1.0;
    const bellHp = this.ctx.createBiquadFilter();
    bellHp.type = 'highpass';
    bellHp.frequency.value = 1800;
    bellBus.connect(bellHp);
    bellHp.connect(this._outputBus);

    const nodes = [bellBus, bellHp];
    let longestOsc = null;
    let longestStop = start;

    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const freq = clamp(baseFreq * p.ratio, 800, 14000);
      const peak = clamp(vol * p.amp * 0.55, EPS, 0.08);
      const end = start + p.dur;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      this._safeSetValue(osc.frequency, freq, start);

      const g = this.ctx.createGain();
      this._safeSetValue(g.gain, EPS, start);
      this._safeExpRamp(g.gain, peak, start + 0.0028);
      this._safeExpRamp(g.gain, EPS, end);

      osc.connect(g);
      g.connect(bellBus);
      osc.start(start);
      const stopAt = end + 0.015;
      osc.stop(stopAt);
      nodes.push(osc, g);

      if (stopAt >= longestStop) {
        longestStop = stopAt;
        longestOsc = osc;
      }
    }

    this._cleanupOnEnd(longestOsc, nodes);
  }

  /**
   * Sample-accurate 8 cm domestic-cat vocal-tract synthesizer:
   * Smooth C1 feline glottal flow source (with organic multi-timescale jitter, shimmer,
   * onset/tail vocal-fold creak, and pulsatile purr-trill roll) -> 4-stage cascaded feline
   * formant resonators (F1..F4) + nasal antiresonance + F0-tracking closed-mouth [m] path +
   * formant-shaped breath aspiration + subtle cozy room early reflections.
   */
  _synthesizeVocalBuffer(preset, dur, pitchScale, formantScale, sr) {
    const tailDur = 0.085;
    const totalSamples = Math.max(64, Math.floor((dur + tailDur) * sr));
    const buffer = this.ctx.createBuffer(1, totalSamples, sr);
    const out = buffer.getChannelData(0);

    // Fast xorshift32 PRNG for organic sample-rate jitter, shimmer, and breath noise
    let rngState = (Math.floor(Math.random() * 0x7fffffff) | 1) >>> 0;
    const nextRand = () => {
      rngState ^= rngState << 13;
      rngState ^= rngState >>> 17;
      rngState ^= rngState << 5;
      return (rngState >>> 0) * 4.656612873077393e-10 - 1;
    };

    // 4-stage cascaded formant resonators + 2 breath-formant resonators
    const cF1 = [1, 0, 0];
    const cF2 = [1, 0, 0];
    const cF3 = [1, 0, 0];
    const cF4 = [1, 0, 0];
    const cBr1 = [1, 0, 0];
    const cBr2 = [1, 0, 0];
    let f1y1 = 0;
    let f1y2 = 0;
    let f2y1 = 0;
    let f2y2 = 0;
    let f3y1 = 0;
    let f3y2 = 0;
    let f4y1 = 0;
    let f4y2 = 0;
    let br1y1 = 0;
    let br1y2 = 0;
    let br2y1 = 0;
    let br2y2 = 0;

    // Nasal coupling anti-resonance (subtle notch during closed/semi-closed velum)
    const nzF = Math.min(sr * 0.44, 1950 * formantScale);
    const nzR = Math.exp((-Math.PI * 520) / sr);
    const nzC = -(nzR * nzR);
    const nzB1 = 2 * nzR * Math.cos((2 * Math.PI * nzF) / sr);
    const nzInvNorm = 1 / Math.max(0.08, 1 - nzB1 - nzC);
    let nzx1 = 0;
    let nzx2 = 0;

    calcResonatorCoeffs((preset.f4 || 7300) * formantScale, 1150, sr, cF4);
    calcResonatorCoeffs(2500 * formantScale, 1100, sr, cBr2);

    let nlp1 = 0;
    let nlp2 = 0;
    let clp = 0;
    let tlp = 0;
    let plp = 0;
    let aNlp1 = 0.2;
    let aNlp2 = 0.2;
    let aClp = 0.2;
    let aTlp = 0.2;
    const aPlp = calcOnePoleAlpha(preset.postLpHz || 6200, sr);

    let glottalPhase = (nextRand() + 1) * 0.5;
    let subPhase = (nextRand() + 1) * 0.5;
    let trillPhase = (nextRand() + 1) * Math.PI;

    let slowDrift = 0;
    let midJitter = 0;
    let fastJitter = 0;
    let shimmer = 0;
    let pink0 = 0;
    let pink1 = 0;
    let pink2 = 0;
    let prevOral = 0;
    let dcX = 0;
    let dcY = 0;

    const srRatio = 44100 / sr;
    const kSlow = Math.pow(0.9993, srRatio);
    const kMid = Math.pow(0.994, srRatio);
    const kFast = Math.pow(0.92, srRatio);
    const kShim = Math.pow(0.95, srRatio);

    const baseTiltCutoff = preset.tiltHz || 2900;
    const bodySineMix = preset.bodySineMix ?? 0.14;
    const lipDiff = preset.lipDiff ?? 0.44;
    const openU = preset.openBurstU ?? -1;
    const baseOq = preset.oq || 0.65;
    const baseSoft = preset.softness || 0.21;
    const baseBreath = preset.breathiness || 0.18;
    const baseRough = preset.roughness || 0.1;
    const baseJitter = preset.jitter || 0.013;
    const baseDrift = preset.driftAmt || 0.018;
    const trillAmp = preset.trillAmp || 0;
    const trillEnd = preset.trillEnd || 0.15;
    const trillHzBase = (preset.trillHz || 26.5) + randRange(-1.4, 1.4);
    const trillPitchFrac = preset.trillPitchFrac || 0.03;

    const fadeIn = Math.min(0.02, dur * 0.075);
    const fadeOut = Math.min(0.036, dur * 0.13);
    const invSr = 1 / sr;
    const twoPi = Math.PI * 2;

    let baseF0 = preset.pitchPoints[0][1] * pitchScale;
    let env = 0;
    let mouthOpen = 0.1;
    let nasalMix = 0.9;
    let trillEnv = 0;
    let edge = 1;

    // Temporary dry buffer before cozy early reflections
    const dry = new Float32Array(totalSamples);

    for (let n = 0; n < totalSamples; n++) {
      const t = n * invSr;
      const active = t < dur;
      const u = active ? t / dur : 1;

      // Update vocal-tract filter parameters at control rate (every 32 samples ~ 1 ms)
      if ((n & 31) === 0) {
        baseF0 = evalSmoothCurve(preset.pitchPoints, u) * pitchScale;
        mouthOpen = evalSmoothCurve(preset.mouthPoints, u);
        nasalMix = evalSmoothCurve(preset.nasalPoints, u);
        edge = (u < 0.15 ? 1 - u / 0.15 : 0) + (u > 0.68 ? (u - 0.68) / 0.32 : 0);

        if (active) {
          env = evalSmoothCurve(preset.envPoints, u);
          if (t < fadeIn) env *= 0.5 * (1 - Math.cos((Math.PI * t) / fadeIn));
          if (dur - t < fadeOut) env *= 0.5 * (1 - Math.cos((Math.PI * (dur - t)) / fadeOut));
        } else {
          env = 0;
        }

        if (trillAmp > 0.01 && u < trillEnd) {
          const tf = u / trillEnd;
          const rise = tf * 5.5 < 1 ? tf * 5.5 : 1;
          trillEnv = rise * (1 - tf * tf);
        } else {
          trillEnv = 0;
        }

        const f1 = evalSmoothCurve(preset.f1Points, u) * formantScale;
        const f2 = evalSmoothCurve(preset.f2Points, u) * formantScale;
        const f3 = evalSmoothCurve(preset.f3Points, u) * formantScale;
        calcResonatorCoeffs(f1, preset.b1 || 195, sr, cF1);
        calcResonatorCoeffs(f2, preset.b2 || 390, sr, cF2);
        calcResonatorCoeffs(f3, preset.b3 || 680, sr, cF3);
        calcResonatorCoeffs(Math.min(4700, f2 * 0.98), 880, sr, cBr1);

        const nasalCut = Math.max(460, Math.min(1950, baseF0 * 1.72));
        aNlp1 = calcOnePoleAlpha(nasalCut, sr);
        aNlp2 = calcOnePoleAlpha(nasalCut * 1.15, sr);
        aClp = calcOnePoleAlpha(Math.max(360, baseF0 * 1.25), sr);
        aTlp = calcOnePoleAlpha(
          baseTiltCutoff * (0.5 + 0.8 * env) * (0.72 + 0.35 * mouthOpen),
          sr
        );
      }

      slowDrift = kSlow * slowDrift + (1 - kSlow) * nextRand();
      midJitter = kMid * midJitter + (1 - kMid) * nextRand();
      fastJitter = kFast * fastJitter + (1 - kFast) * nextRand();
      shimmer = kShim * shimmer + (1 - kShim) * nextRand();

      const wn = nextRand();
      pink0 = 0.997 * pink0 + 0.029 * wn;
      pink1 = 0.985 * pink1 + 0.068 * wn;
      pink2 = 0.95 * pink2 + 0.145 * wn;
      const pink = (pink0 + pink1 + pink2 + 0.18 * wn) * 0.7;

      let trillAmpMod = 1;
      let trillPitchMod = 1;
      let trillClosed = 0;
      if (trillEnv > 0.002) {
        const trillHz = trillHzBase * (1 + 0.045 * midJitter * 12);
        trillPhase += twoPi * trillHz * invSr;
        const rawTrill = Math.sin(trillPhase) + 0.3 * Math.sin(2 * trillPhase - 0.55);
        trillClosed = rawTrill < 0 ? -rawTrill / 1.3 : 0;
        const beat = Math.pow(trillClosed, 0.85);
        trillAmpMod = 1 - trillEnv * trillAmp * beat;
        trillPitchMod = 1 - trillEnv * trillPitchFrac * beat;
      }

      const organicPitch =
        1 +
        slowDrift * 1.9 * baseDrift +
        midJitter * 0.85 * baseJitter +
        fastJitter * baseJitter * 0.7;
      const f0 = Math.max(120, baseF0 * trillPitchMod * organicPitch);

      glottalPhase += f0 * invSr;
      if (glottalPhase >= 1) glottalPhase -= 1;
      subPhase += f0 * 0.5 * invSr;
      if (subPhase >= 1) subPhase -= 1;

      let voiced = 0;
      let breathNoise = 0;
      if (active) {
        const oq = Math.min(0.84, Math.max(0.52, baseOq + 0.14 * (1 - env)));
        const softness = Math.min(
          0.52,
          baseSoft + 0.17 * (1 - env) + 0.18 * trillEnv * trillClosed
        );
        let g = smoothFelineGlottal(glottalPhase, oq, softness);
        g = (1 - bodySineMix) * g + bodySineMix * Math.sin(twoPi * glottalPhase);

        const rough = baseRough * (0.25 + 1.15 * edge);
        if (rough > 0.004) {
          g *= 1 - rough * (0.5 + 0.5 * Math.sin(twoPi * subPhase));
        }

        tlp += aTlp * (g - tlp);
        g = tlp;

        const amp = env * trillAmpMod * (1 + 0.05 * shimmer);
        voiced = g * amp;

        const aspGate = glottalPhase < oq ? 1.0 : 0.32;
        let lipPuff = 0;
        if (openU > 0) {
          const du = (u - openU) / 0.045;
          if (du > -2.5 && du < 2.5) lipPuff = Math.exp(-du * du) * 0.55;
        }
        const tailBreath = u > 0.64 ? ((u - 0.64) / 0.36) * (1 - u * 0.65) * 0.7 : 0;
        breathNoise = pink * baseBreath * (amp * aspGate + lipPuff * 0.35 + tailBreath * 0.3);
      }

      // Cascade F1 -> F2 -> F3 -> F4 (exact physical vocal-tract formant coupling)
      const xIn = voiced + breathNoise * 0.55;
      const y1 = cF1[0] * xIn + cF1[1] * f1y1 + cF1[2] * f1y2;
      f1y2 = f1y1;
      f1y1 = y1;
      const y2 = cF2[0] * y1 + cF2[1] * f2y1 + cF2[2] * f2y2;
      f2y2 = f2y1;
      f2y1 = y2;
      const y3 = cF3[0] * y2 + cF3[1] * f3y1 + cF3[2] * f3y2;
      f3y2 = f3y1;
      f3y1 = y3;
      let oral = cF4[0] * y3 + cF4[1] * f4y1 + cF4[2] * f4y2;
      f4y2 = f4y1;
      f4y1 = oral;

      if (nasalMix > 0.28) {
        let notched = (oral - nzB1 * nzx1 - nzC * nzx2) * nzInvNorm;
        nzx2 = nzx1;
        nzx1 = oral;
        if (notched > 4) notched = 4;
        else if (notched < -4) notched = -4;
        const blend = Math.min(0.42, (nasalMix - 0.28) * 0.55);
        oral = oral * (1 - blend) + notched * blend;
      } else {
        nzx2 = nzx1;
        nzx1 = oral;
      }

      const oralRad = (oral - lipDiff * prevOral) * mouthOpen;
      prevOral = oral;

      // Closed-mouth nasal [m] murmur tracking 1.72 * F0 + chest warmth
      nlp1 += aNlp1 * (voiced - nlp1);
      nlp2 += aNlp2 * (nlp1 - nlp2);
      clp += aClp * (voiced - clp);
      const nasalPath = (nlp2 * 1.9 + clp * 0.38) * nasalMix;

      // Formant-shaped feline breath air
      const a1 = cBr1[0] * breathNoise + cBr1[1] * br1y1 + cBr1[2] * br1y2;
      br1y2 = br1y1;
      br1y1 = a1;
      const a2 = cBr2[0] * breathNoise + cBr2[1] * br2y1 + cBr2[2] * br2y2;
      br2y2 = br2y1;
      br2y1 = a2;
      const breathPath = (a1 * 0.68 + a2 * 0.32) * (0.35 + 0.65 * mouthOpen);

      let y = oralRad * 1.18 + nasalPath + breathPath * 1.05;
      plp += aPlp * (y - plp);
      y = Math.tanh(plp * 1.15) / 1.15;

      const dc = y - dcX + 0.996 * dcY;
      dcX = y;
      dcY = dc;
      dry[n] = Number.isFinite(dc) ? dc : 0;
    }

    // Subtle cozy living-room early reflections + peak normalization
    const d0 = Math.floor(0.0052 * sr);
    const d1 = Math.floor(0.0114 * sr);
    const d2 = Math.floor(0.0193 * sr);
    const d3 = Math.floor(0.0308 * sr);
    let roomLp = 0;
    let peak = 0;
    for (let i = 0; i < totalSamples; i++) {
      let wet = 0;
      if (i >= d0) wet += dry[i - d0] * 0.095;
      if (i >= d1) wet += dry[i - d1] * 0.058;
      if (i >= d2) wet += dry[i - d2] * 0.032;
      if (i >= d3) wet += dry[i - d3] * 0.016;
      roomLp = 0.72 * roomLp + 0.28 * wet;
      const v = dry[i] + roomLp;
      out[i] = v;
      const av = v < 0 ? -v : v;
      if (av > peak) peak = av;
    }

    if (peak > 1e-4) {
      const norm = 0.86 / peak;
      for (let i = 0; i < totalSamples; i++) {
        out[i] *= norm;
      }
    }

    return buffer;
  }

  /**
   * Physically modeled feline vocalization ("me-ow", "mrrrrp?", "mew", "mrr-ow?", "mrrr-OW!").
   * Styles: 'soft' | 'mew' | 'trill' | 'greeting' | 'chirp' | 'zoomies'
   */
  playMeow(style = 'soft', options = {}) {
    if (!this._isAudioPlayable()) return;

    const preset = VOCAL_PRESETS[style] || VOCAL_PRESETS.soft;
    const delay = clamp(options.delay || 0, 0, 2);
    const now = this._safeNow() + delay;

    const pitchScale = clamp(options.pitchScale || randRange(0.93, 1.07), 0.72, 1.35);
    const formantScale = clamp(options.formantScale || randRange(0.95, 1.05), 0.8, 1.25);
    const durScale = clamp(options.durScale || randRange(0.92, 1.09), 0.65, 1.45);
    const volumeScale = clamp(options.volumeScale || 1.0, 0.1, 1.5);

    const dur = clamp(randRange(preset.durRange[0], preset.durRange[1]) * durScale, 0.14, 0.95);
    const peakGain = clamp(preset.gain * volumeScale, 0.01, 0.55);

    // 32 kHz synthesis gives full crispness up to 16 kHz Nyquist while rendering in ~3-7 ms
    const ctxSr = clamp(this.ctx.sampleRate || 44100, 16000, 96000);
    const synthSr = Math.min(ctxSr, 32000);
    const vocalBuffer = this._synthesizeVocalBuffer(preset, dur, pitchScale, formantScale, synthSr);

    const src = this.ctx.createBufferSource();
    src.buffer = vocalBuffer;

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.value = peakGain;

    src.connect(voiceGain);
    voiceGain.connect(this._outputBus);
    src.start(now);

    this._cleanupOnEnd(src, [src, voiceGain]);
  }

  /**
   * Expressive feline trill / meow / chirp when petted, turning around, or bursting into zoomies.
   * Alternates organically across styles so vocalizations never feel repetitive or robotic.
   */
  playTrill(kind = 'happy') {
    if (!this._isAudioPlayable()) return;

    if (kind === 'zoomies') {
      const options = ['zoomies', 'zoomies_chirp'];
      let chosen = Math.random() < 0.62 ? 'zoomies' : 'zoomies_chirp';
      if (chosen === this._lastZoomiesVariant && Math.random() < 0.75) {
        chosen = options.find((s) => s !== this._lastZoomiesVariant) || 'zoomies';
      }
      this._lastZoomiesVariant = chosen;

      if (chosen === 'zoomies_chirp') {
        // Playful two-syllable excited chirrup ("prrt-mrrr-OW!")
        this.playMeow('chirp', {
          durScale: 0.78,
          pitchScale: randRange(1.01, 1.08),
          volumeScale: 0.82,
        });
        this.playMeow('zoomies', {
          delay: 0.175,
          durScale: 0.86,
          pitchScale: randRange(0.99, 1.07),
          volumeScale: 0.98,
        });
      } else {
        this.playMeow('zoomies');
      }
      return;
    }

    // Affectionate variety for petting, start riding, and U-turns (never repeats same archetype twice)
    let candidates = HAPPY_TRILL_POOL.filter((s) => s !== this._lastHappyVariant);
    if (candidates.length === 0) candidates = HAPPY_TRILL_POOL;
    const style = candidates[Math.floor(Math.random() * candidates.length)];
    this._lastHappyVariant = style;

    this.playMeow(style);
  }
}
