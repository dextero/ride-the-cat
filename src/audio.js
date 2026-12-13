/**
 * Zero-dependency procedural Web Audio engine for Ride the Cat Simulator:
 * - Warm feline purr motor (AM-modulated low harmonics + soft breath noise)
 * - Surface-aware paw footsteps (cushion, rug, hardwood, kitchen tile)
 * - Cheerful cat trill / chirp ("mrrp!") on petting, zoomies, or U-turn
 * - Subtle room ambience (warm daytime air / quiet 3 AM night hum)
 */
export class CatAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.masterGain = null;
    this.purrGain = null;
    this.purrOsc = null;
    this.purrLfo = null;
    this.purrBreathGain = null;
    this.noiseBuffer = null;
    this.targetPurr = 0.25;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.started = true;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.75;
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second filtered noise buffer
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }

    this._setupPurr();
  }

  _setupPurr() {
    // Low warm resonant rumble (~26 Hz fundamental + soft 52 Hz harmonic)
    const purrBus = this.ctx.createGain();
    purrBus.gain.value = 0.0;
    purrBus.connect(this.masterGain);
    this.purrGain = purrBus;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    filter.Q.value = 1.6;
    filter.connect(purrBus);

    // Amplitude modulation for breathing inhale/exhale purr cycle (~0.45 Hz)
    const amGain = this.ctx.createGain();
    amGain.gain.value = 0.65;
    amGain.connect(filter);

    const breathLfo = this.ctx.createOscillator();
    breathLfo.frequency.value = 0.42;
    const breathDepth = this.ctx.createGain();
    breathDepth.gain.value = 0.35;
    breathLfo.connect(breathDepth);
    breathDepth.connect(amGain.gain);
    breathLfo.start();

    // Primary feline purr flutter (~25 Hz sawtooth softened by lowpass)
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 25.5;
    const osc1Gain = this.ctx.createGain();
    osc1Gain.gain.value = 0.24;
    osc1.connect(osc1Gain);
    osc1Gain.connect(amGain);
    osc1.start();

    // Soft sub-harmonic body warmth
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 51.0;
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.09;
    osc2.connect(osc2Gain);
    osc2Gain.connect(amGain);
    osc2.start();

    // Soft velvety breath rumble
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 95;
    noiseFilter.Q.value = 1.1;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.16;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(amGain);
    noise.start();

    this.purrOsc = osc1;
    this.purrLfo = breathLfo;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.06);
    }
  }

  updatePurr({ gait, petting }) {
    if (!this.started || !this.purrGain || !this.ctx) return;
    let level = 0.14;
    if (gait === 'loaf') level = 0.42;
    else if (gait === 'prowl') level = 0.18;
    else if (gait === 'trot') level = 0.22;
    else if (gait === 'zoomies') level = 0.08;

    if (petting) level = 0.72;

    this.purrGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.18);
  }

  playFootstep(surface, gait) {
    if (!this.started || this.muted || !this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * 1.4;

    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const intensity = gait === 'zoomies' ? 1.35 : gait === 'trot' ? 0.9 : 0.55;

    if (surface === 'cushion' || surface === 'rug') {
      // Soft muffled paw thud
      filter.type = 'lowpass';
      filter.frequency.value = 260 + Math.random() * 70;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11 * intensity, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else if (surface === 'tile') {
      // Crisp tiny paw tap + faint claw click
      filter.type = 'bandpass';
      filter.frequency.value = 1100 + Math.random() * 350;
      filter.Q.value = 1.8;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.095 * intensity, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    } else {
      // Warm wooden floor pat
      filter.type = 'bandpass';
      filter.frequency.value = 460 + Math.random() * 140;
      filter.Q.value = 1.2;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.115 * intensity, now + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, offset, 0.11);

    // Faint collar bell tinkle during trot & zoomies!
    if ((gait === 'trot' && Math.random() < 0.35) || (gait === 'zoomies' && Math.random() < 0.55)) {
      this._playBellHint(now, gait === 'zoomies' ? 0.032 : 0.018);
    }
  }

  _playBellHint(now, volume) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3400 + Math.random() * 450, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Cute rising feline trill ("mrrp!") when petted or bursting into zoomies.
   */
  playTrill(kind = 'happy') {
    if (!this.started || this.muted || !this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    const startFreq = kind === 'zoomies' ? 390 : 320;
    const endFreq = kind === 'zoomies' ? 760 : 580;
    const dur = kind === 'zoomies' ? 0.24 : 0.32;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur * 0.72);
    osc.frequency.exponentialRampToValueAtTime(endFreq * 0.92, now + dur);

    // Rolled "r" trill flutter (~28 Hz pitch vibrato)
    lfo.frequency.value = 28;
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }
}
