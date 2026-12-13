/**
 * Zero-dependency procedural Web Audio engine for Ride the Cat Simulator:
 * - Realistic two-phase feline purr motor (inhale/exhale breathing cycle, glottal-pulse
 *   harmonics, warm 48-110 Hz chest resonance, laryngeal-fluttered breath air, organic micro-jitter)
 * - Formant-synthesized feline meows, trills & chirps (glottal harmonic source -> parallel F1/F2/F3
 *   vocal-tract formants with vowel sweeps, soft nasal "m" onset, breathy air, enveloped rolled-R)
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

const VOCAL_PRESETS = {
  // Affectionate rising "mrrp?" trill (closed-mouth roll opening into soft questioning vowel)
  trill: {
    durRange: [0.27, 0.35],
    gain: 0.21,
    pitchPoints: [
      [0.0, 325],
      [0.34, 365],
      [0.78, 605],
      [1.0, 560],
    ],
    f1Points: [
      [0.0, 420],
      [0.42, 540],
      [0.78, 700],
      [1.0, 580],
    ],
    f2Points: [
      [0.0, 1180],
      [0.42, 1520],
      [0.78, 1860],
      [1.0, 1520],
    ],
    f3Points: [
      [0.0, 2450],
      [0.5, 2850],
      [1.0, 2680],
    ],
    f1Q: 4.8,
    f2Q: 6.4,
    f3Q: 7.5,
    f1Gain: 1.0,
    f2Gain: 0.6,
    f3Gain: 0.24,
    nasalGain: 0.62,
    nasalFreq: 490,
    mouthOpenNorm: 0.24,
    trillHz: 28.5,
    trillPitchDepth: 23,
    trillAmpDepth: 0.34,
    trillEndNorm: 0.72,
    vibratoHz: 6.1,
    vibratoDepth: 6,
    breathGain: 0.09,
  },

  // Sweet, tender "mew" vocalization
  mew: {
    durRange: [0.28, 0.38],
    gain: 0.19,
    pitchPoints: [
      [0.0, 470],
      [0.38, 645],
      [0.75, 580],
      [1.0, 495],
    ],
    f1Points: [
      [0.0, 430],
      [0.32, 590],
      [0.65, 680],
      [1.0, 500],
    ],
    f2Points: [
      [0.0, 1320],
      [0.32, 2240],
      [0.68, 1580],
      [1.0, 1120],
    ],
    f3Points: [
      [0.0, 2650],
      [0.35, 3320],
      [1.0, 2620],
    ],
    f1Q: 5.0,
    f2Q: 6.8,
    f3Q: 8.2,
    f1Gain: 0.95,
    f2Gain: 0.68,
    f3Gain: 0.28,
    nasalGain: 0.36,
    nasalFreq: 520,
    mouthOpenNorm: 0.16,
    trillHz: 26.0,
    trillPitchDepth: 5,
    trillAmpDepth: 0.08,
    trillEndNorm: 0.26,
    vibratoHz: 6.4,
    vibratoDepth: 8.5,
    breathGain: 0.11,
  },

  // Warm affectionate "m-ee-aa-ow" meow
  soft: {
    durRange: [0.42, 0.56],
    gain: 0.2,
    pitchPoints: [
      [0.0, 355],
      [0.24, 475],
      [0.44, 545],
      [0.78, 435],
      [1.0, 365],
    ],
    f1Points: [
      [0.0, 400],
      [0.22, 560],
      [0.54, 1020],
      [0.82, 740],
      [1.0, 540],
    ],
    f2Points: [
      [0.0, 1200],
      [0.22, 2180],
      [0.54, 1720],
      [0.82, 1240],
      [1.0, 1000],
    ],
    f3Points: [
      [0.0, 2500],
      [0.24, 3250],
      [0.56, 2980],
      [1.0, 2520],
    ],
    f1Q: 4.6,
    f2Q: 6.2,
    f3Q: 7.8,
    f1Gain: 1.0,
    f2Gain: 0.64,
    f3Gain: 0.26,
    nasalGain: 0.44,
    nasalFreq: 470,
    mouthOpenNorm: 0.18,
    trillHz: 26.5,
    trillPitchDepth: 8,
    trillAmpDepth: 0.12,
    trillEndNorm: 0.24,
    vibratoHz: 5.8,
    vibratoDepth: 9,
    breathGain: 0.1,
  },

  // Warm conversational greeting "mrr-ow?" (trill seamlessly opening into a soft meow)
  greeting: {
    durRange: [0.36, 0.46],
    gain: 0.2,
    pitchPoints: [
      [0.0, 315],
      [0.36, 370],
      [0.68, 565],
      [0.9, 540],
      [1.0, 505],
    ],
    f1Points: [
      [0.0, 410],
      [0.38, 560],
      [0.66, 920],
      [1.0, 580],
    ],
    f2Points: [
      [0.0, 1160],
      [0.38, 1780],
      [0.66, 1620],
      [1.0, 1140],
    ],
    f3Points: [
      [0.0, 2480],
      [0.45, 2980],
      [1.0, 2600],
    ],
    f1Q: 4.7,
    f2Q: 6.3,
    f3Q: 7.6,
    f1Gain: 1.0,
    f2Gain: 0.62,
    f3Gain: 0.25,
    nasalGain: 0.56,
    nasalFreq: 480,
    mouthOpenNorm: 0.3,
    trillHz: 28.0,
    trillPitchDepth: 21,
    trillAmpDepth: 0.3,
    trillEndNorm: 0.46,
    vibratoHz: 6.0,
    vibratoDepth: 7.5,
    breathGain: 0.095,
  },

  // Bright playful quick chirp ("prrt!")
  chirp: {
    durRange: [0.18, 0.24],
    gain: 0.19,
    pitchPoints: [
      [0.0, 385],
      [0.45, 560],
      [0.84, 740],
      [1.0, 675],
    ],
    f1Points: [
      [0.0, 460],
      [0.5, 680],
      [1.0, 600],
    ],
    f2Points: [
      [0.0, 1420],
      [0.55, 2120],
      [1.0, 1840],
    ],
    f3Points: [
      [0.0, 2700],
      [0.55, 3250],
      [1.0, 2950],
    ],
    f1Q: 5.2,
    f2Q: 6.6,
    f3Q: 8.0,
    f1Gain: 0.92,
    f2Gain: 0.68,
    f3Gain: 0.28,
    nasalGain: 0.45,
    nasalFreq: 540,
    mouthOpenNorm: 0.22,
    trillHz: 31.0,
    trillPitchDepth: 26,
    trillAmpDepth: 0.32,
    trillEndNorm: 0.62,
    vibratoHz: 6.8,
    vibratoDepth: 6,
    breathGain: 0.09,
  },

  // Energetic playful 3 AM zoomies "mrrrrow!" chirp-meow
  zoomies: {
    durRange: [0.34, 0.44],
    gain: 0.23,
    pitchPoints: [
      [0.0, 395],
      [0.3, 470],
      [0.58, 770],
      [0.84, 635],
      [1.0, 520],
    ],
    f1Points: [
      [0.0, 440],
      [0.32, 640],
      [0.58, 1140],
      [0.85, 760],
      [1.0, 580],
    ],
    f2Points: [
      [0.0, 1280],
      [0.32, 2320],
      [0.58, 1840],
      [0.85, 1340],
      [1.0, 1100],
    ],
    f3Points: [
      [0.0, 2600],
      [0.35, 3400],
      [0.6, 3050],
      [1.0, 2620],
    ],
    f1Q: 4.5,
    f2Q: 6.0,
    f3Q: 7.4,
    f1Gain: 1.0,
    f2Gain: 0.72,
    f3Gain: 0.3,
    nasalGain: 0.5,
    nasalFreq: 520,
    mouthOpenNorm: 0.26,
    trillHz: 31.5,
    trillPitchDepth: 28,
    trillAmpDepth: 0.34,
    trillEndNorm: 0.44,
    vibratoHz: 6.9,
    vibratoDepth: 11,
    breathGain: 0.12,
  },
};

const HAPPY_TRILL_POOL = ['trill', 'trill', 'mew', 'greeting', 'soft', 'chirp'];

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

  _scheduleCurve(param, points, now, dur, scale = 1, minVal = EPS) {
    if (!param || !Array.isArray(points) || points.length === 0) return;

    const firstVal = clamp(points[0][1] * scale, minVal, 18000);
    this._safeSetValue(param, firstVal, now);

    let prevTime = now;
    for (let i = 1; i < points.length; i++) {
      const targetTime = Math.max(prevTime + 0.005, now + points[i][0] * dur);
      const val = clamp(points[i][1] * scale, minVal, 18000);
      this._safeExpRamp(param, val, targetTime);
      prevTime = targetTime;
    }
  }

  /**
   * Formant-synthesized feline vocalization ("m-ee-aa-ow", "mrrp?", "mew", "mrrrrow!").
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

    const dur = clamp(randRange(preset.durRange[0], preset.durRange[1]) * durScale, 0.12, 0.9);
    const peakGain = clamp(preset.gain * volumeScale, 0.01, 0.45);
    const stopAt = now + dur + 0.04;

    const nodes = [];

    // Voice output envelope + gentle warmth rolloff
    const postLowpass = this.ctx.createBiquadFilter();
    postLowpass.type = 'lowpass';
    postLowpass.frequency.value = 3900;
    postLowpass.Q.value = 0.7;
    postLowpass.connect(this._outputBus);

    const voiceGain = this.ctx.createGain();
    const attackTime = Math.min(dur * 0.18, 0.042);
    const sustainTime = Math.max(attackTime + 0.02, dur * 0.72);
    this._safeSetValue(voiceGain.gain, EPS, now);
    this._safeExpRamp(voiceGain.gain, peakGain, now + attackTime);
    this._safeExpRamp(voiceGain.gain, Math.max(EPS, peakGain * 0.82), now + sustainTime);
    this._safeExpRamp(voiceGain.gain, EPS, now + dur);
    voiceGain.connect(postLowpass);
    nodes.push(postLowpass, voiceGain);

    // Source sum -> rolled-R amplitude modulation node
    const sourceBus = this.ctx.createGain();
    sourceBus.gain.value = 1.0;

    const trillModNode = this.ctx.createGain();
    const hasTrill = preset.trillAmpDepth > 0.01 || preset.trillPitchDepth > 0.5;
    const baseTrillGain = hasTrill ? clamp(1.0 - preset.trillAmpDepth * 0.45, 0.5, 1.0) : 1.0;
    this._safeSetValue(trillModNode.gain, baseTrillGain, now);
    if (hasTrill) {
      const trillEnd = now + Math.max(0.03, dur * preset.trillEndNorm);
      this._safeLinearRamp(trillModNode.gain, 1.0, trillEnd);
    }
    sourceBus.connect(trillModNode);
    nodes.push(sourceBus, trillModNode);

    // 1. Glottal harmonic oscillator (rich feline vocal folds)
    const glottalOsc = this.ctx.createOscillator();
    if (this._vocalWave && typeof glottalOsc.setPeriodicWave === 'function') {
      glottalOsc.setPeriodicWave(this._vocalWave);
    } else {
      glottalOsc.type = 'sawtooth';
    }
    this._scheduleCurve(glottalOsc.frequency, preset.pitchPoints, now, dur, pitchScale, 120);

    const glottalGain = this.ctx.createGain();
    glottalGain.gain.value = 0.72;
    glottalOsc.connect(glottalGain);
    glottalGain.connect(sourceBus);
    nodes.push(glottalOsc, glottalGain);

    // 2. Warm fundamental body oscillator
    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = 'sine';
    this._scheduleCurve(bodyOsc.frequency, preset.pitchPoints, now, dur, pitchScale, 120);
    const bodyGain = this.ctx.createGain();
    bodyGain.gain.value = 0.22;
    bodyOsc.connect(bodyGain);
    bodyGain.connect(sourceBus);
    nodes.push(bodyOsc, bodyGain);

    // 3. Organic micro-vibrato LFO (natural feline pitch liveliness)
    const vibOsc = this.ctx.createOscillator();
    vibOsc.type = 'sine';
    vibOsc.frequency.value = clamp(preset.vibratoHz + randRange(-0.7, 0.7), 3.5, 10);
    const vibGain = this.ctx.createGain();
    vibGain.gain.value = clamp(preset.vibratoDepth * pitchScale, 0, 24);
    vibOsc.connect(vibGain);
    vibGain.connect(glottalOsc.frequency);
    vibGain.connect(bodyOsc.frequency);
    nodes.push(vibOsc, vibGain);

    // 4. Enveloped rolled-"rrr" laryngeal trill LFO (fades smoothly as mouth opens)
    let trillOsc = null;
    if (hasTrill) {
      const trillEnd = now + Math.max(0.03, dur * preset.trillEndNorm);
      trillOsc = this.ctx.createOscillator();
      trillOsc.type = 'sine';
      trillOsc.frequency.value = clamp(preset.trillHz + randRange(-2.0, 2.0), 22, 36);

      if (preset.trillPitchDepth > 0.5) {
        const trillPitchGain = this.ctx.createGain();
        this._safeSetValue(trillPitchGain.gain, preset.trillPitchDepth * pitchScale, now);
        this._safeExpRamp(trillPitchGain.gain, EPS, trillEnd);
        trillOsc.connect(trillPitchGain);
        trillPitchGain.connect(glottalOsc.frequency);
        trillPitchGain.connect(bodyOsc.frequency);
        nodes.push(trillPitchGain);
      }

      if (preset.trillAmpDepth > 0.01) {
        const trillAmpGain = this.ctx.createGain();
        this._safeSetValue(trillAmpGain.gain, preset.trillAmpDepth, now);
        this._safeExpRamp(trillAmpGain.gain, EPS, trillEnd);
        trillOsc.connect(trillAmpGain);
        trillAmpGain.connect(trillModNode.gain);
        nodes.push(trillAmpGain);
      }

      nodes.push(trillOsc);
    }

    // 5. Breathy aspiration air layer routed through the vocal tract formants
    let airSrc = null;
    if (this.pinkNoiseBuffer && preset.breathGain > 0.005) {
      airSrc = this.ctx.createBufferSource();
      airSrc.buffer = this.pinkNoiseBuffer;
      airSrc.loop = true;

      const airHp = this.ctx.createBiquadFilter();
      airHp.type = 'highpass';
      airHp.frequency.value = 680;

      const airGain = this.ctx.createGain();
      const breathPeak = clamp(preset.breathGain, EPS, 0.25);
      this._safeSetValue(airGain.gain, EPS, now);
      this._safeExpRamp(airGain.gain, breathPeak, now + Math.min(dur * 0.25, 0.06));
      this._safeExpRamp(airGain.gain, EPS, now + dur);

      airSrc.connect(airHp);
      airHp.connect(airGain);
      airGain.connect(sourceBus);
      nodes.push(airSrc, airHp, airGain);
    }

    // 6. Soft closed-mouth nasal "m" onset murmur path
    const nasalFilter = this.ctx.createBiquadFilter();
    nasalFilter.type = 'lowpass';
    nasalFilter.frequency.value = clamp(preset.nasalFreq * formantScale, 250, 900);
    nasalFilter.Q.value = 1.4;

    const nasalGain = this.ctx.createGain();
    const mouthOpenTime = now + Math.max(0.025, dur * preset.mouthOpenNorm);
    const nasalPeak = clamp(preset.nasalGain, EPS, 1.0);
    this._safeSetValue(nasalGain.gain, nasalPeak, now);
    this._safeExpRamp(nasalGain.gain, Math.max(EPS, nasalPeak * 0.24), Math.min(now + dur * 0.9, mouthOpenTime + dur * 0.28));

    trillModNode.connect(nasalFilter);
    nasalFilter.connect(nasalGain);
    nasalGain.connect(voiceGain);
    nodes.push(nasalFilter, nasalGain);

    // 7. Parallel vocal-tract formant filter bank (F1, F2, F3) with mouth-opening contour
    const mouthGain = this.ctx.createGain();
    this._safeSetValue(mouthGain.gain, 0.28, now);
    this._safeLinearRamp(mouthGain.gain, 1.05, mouthOpenTime);
    this._safeLinearRamp(mouthGain.gain, 0.62, now + dur);
    mouthGain.connect(voiceGain);
    nodes.push(mouthGain);

    const formantSpecs = [
      { points: preset.f1Points, q: preset.f1Q, gain: preset.f1Gain },
      { points: preset.f2Points, q: preset.f2Q, gain: preset.f2Gain },
      { points: preset.f3Points, q: preset.f3Q, gain: preset.f3Gain },
    ];

    for (let i = 0; i < formantSpecs.length; i++) {
      const spec = formantSpecs[i];
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = clamp(spec.q, 1.0, 14.0);
      this._scheduleCurve(bp.frequency, spec.points, now, dur, formantScale, 180);

      const fg = this.ctx.createGain();
      fg.gain.value = clamp(spec.gain, 0.05, 1.5);

      trillModNode.connect(bp);
      bp.connect(fg);
      fg.connect(mouthGain);
      nodes.push(bp, fg);
    }

    // Start & schedule clean stop for all sound sources
    glottalOsc.start(now);
    bodyOsc.start(now);
    vibOsc.start(now);
    if (trillOsc) trillOsc.start(now);
    if (airSrc) airSrc.start(now, randRange(0, 1.5));

    glottalOsc.stop(stopAt);
    bodyOsc.stop(stopAt);
    vibOsc.stop(stopAt);
    if (trillOsc) trillOsc.stop(stopAt);
    if (airSrc) airSrc.stop(stopAt);

    this._cleanupOnEnd(glottalOsc, nodes);
  }

  /**
   * Expressive feline trill / meow / chirp when petted, turning around, or bursting into zoomies.
   * Alternates organically across styles so vocalizations never feel repetitive or robotic.
   */
  playTrill(kind = 'happy') {
    if (!this._isAudioPlayable()) return;

    if (kind === 'zoomies') {
      const options = ['zoomies', 'zoomies_chirp'];
      let chosen =
        Math.random() < 0.65 ? 'zoomies' : 'zoomies_chirp';
      if (chosen === this._lastZoomiesVariant && Math.random() < 0.75) {
        chosen = options.find((s) => s !== this._lastZoomiesVariant) || 'zoomies';
      }
      this._lastZoomiesVariant = chosen;

      if (chosen === 'zoomies_chirp') {
        // Playful two-syllable excited chirrup ("prrt-mrow!")
        this.playMeow('chirp', {
          durScale: 0.78,
          pitchScale: randRange(1.02, 1.1),
          volumeScale: 0.82,
        });
        this.playMeow('zoomies', {
          delay: 0.115,
          durScale: 0.85,
          pitchScale: randRange(1.0, 1.08),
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
