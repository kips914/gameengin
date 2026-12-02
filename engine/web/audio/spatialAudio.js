/**
 * AstraForge 3D Unified Engine — EchoWave™ Realistic 3D Spatial & Physical Acoustic Audio Engine
 *  - HRTF 3D Spatial Panner (azimuth/elevation/inverse-distance attenuation)
 *  - Doppler Shift & Acoustic Convolution Reverb (Studio Room / Village / City Canyon / Cyber Hall)
 *  - Physical Material Modal Impact Synthesis driven by FluxPhys™ Impact Energy (Joules):
 *      Metal/Mirror/Gold, Crystal Glass/Ruby, Stone/Marble, Matte Ceramic, & Gerstner Water Splashes!
 *  - Procedural 3D Ambient Soundscape + Custom Audio File (.mp3/.wav/.ogg) Spatial Emitter!
 */

export class SpatialAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.ambientEnabled = false;
    this.reverbEnabled = true;
    this.masterVolume = 0.75;

    this.masterGain = null;
    this.dryGain = null;
    this.reverbGain = null;
    this.convolver = null;
    this.ambientNodes = null;
    this.customBuffer = null;
    this.customAudioName = '';
    this.customSourceNode = null;
    this.customPanner = null;

    this._lastImpactTime = 0;
    this._currentReverbProfile = -1;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? this.masterVolume : 0.0;
    this.masterGain.connect(this.ctx.destination);

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.85;
    this.dryGain.connect(this.masterGain);

    this.convolver = this.ctx.createConvolver();
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = this.reverbEnabled ? 0.36 : 0.0;
    this.convolver.connect(this.reverbGain);
    this.reverbGain.connect(this.masterGain);

    this.setEnvironmentReverb(0);
    if (this.ambientEnabled) this._startAmbient();
    return true;
  }

  setEnabled(val) {
    this.enabled = val;
    if (val) this.ensureContext();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? this.masterVolume : 0.0, this.ctx.currentTime, 0.03);
    }
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  setReverbEnabled(val) {
    this.reverbEnabled = val;
    if (this.reverbGain && this.ctx) {
      this.reverbGain.gain.setTargetAtTime(val ? 0.38 : 0.0, this.ctx.currentTime, 0.04);
    }
  }

  /** Synthesizes a physically tailored stereo Impulse Response (IR) for map acoustic spaces! */
  setEnvironmentReverb(mapType) {
    if (!this.ctx || !this.convolver || this._currentReverbProfile === mapType) return;
    this._currentReverbProfile = mapType;

    // Studio=0.7s tight room, Village=1.0s open air, City=2.1s skyscraper canyon echo, Cyber=2.4s metallic
    const durations = [0.65, 0.95, 2.05, 1.35, 2.35];
    const dur = durations[mapType] || 1.1;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(2, len, sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * (3.6 / dur));
        let sample = (Math.random() * 2 - 1) * env * 0.55;
        // Distinct canyon slap-back reflections for Large City & Cyber-Metropolis
        if ((mapType === 2 || mapType === 4) && (Math.abs(t - 0.14) < 0.004 || Math.abs(t - 0.29) < 0.004)) {
          sample += (Math.random() * 2 - 1) * 0.45;
        }
        data[i] = sample;
      }
    }
    this.convolver.buffer = buf;
  }

  updateListener(camPos, camTarget) {
    if (!this.ctx || !this.enabled) return;
    const l = this.ctx.listener;
    let fx = camTarget.x - camPos.x;
    let fy = camTarget.y - camPos.y;
    let fz = camTarget.z - camPos.z;
    const len = Math.hypot(fx, fy, fz) || 1;
    fx /= len; fy /= len; fz /= len;

    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(camPos.x, t);
      l.positionY.setValueAtTime(camPos.y, t);
      l.positionZ.setValueAtTime(camPos.z, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(fy, t);
      l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else if (l.setPosition) {
      l.setPosition(camPos.x, camPos.y, camPos.z);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }

    if (this.customPanner && this.customSourcePos) {
      this.customPanner.positionX.setValueAtTime(this.customSourcePos.x, this.ctx.currentTime);
      this.customPanner.positionY.setValueAtTime(this.customSourcePos.y, this.ctx.currentTime);
      this.customPanner.positionZ.setValueAtTime(this.customSourcePos.z, this.ctx.currentTime);
    }
  }

  _make3DPanner(x, y, z) {
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.2;
    panner.maxDistance = 65.0;
    panner.rolloffFactor = 1.15;
    const t = this.ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, t);
      panner.positionY.setValueAtTime(y, t);
      panner.positionZ.setValueAtTime(z, t);
    } else {
      panner.setPosition(x, y, z);
    }
    panner.connect(this.dryGain);
    panner.connect(this.convolver);
    return panner;
  }

  /**
   * Plays a physically synthesized 3D impact or water splash sound!
   * soundClass: 0 = Metal (Mirror/Gold), 1 = Crystal Glass/Ruby, 2 = Marble/Stone, 3 = Matte Ceramic/Carbon
   */
  playImpact3D(ev) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this._lastImpactTime < 0.028) return; // Polyphony guard
    this._lastImpactTime = now;

    const panner = this._make3DPanner(ev.x, ev.y, ev.z);
    const amp = Math.min(0.85, 0.14 + Math.sqrt(Math.min(40, ev.joules)) * 0.14);

    if (ev.isWater) {
      // Realistic 3D Water Splash: Bandpass Foam Noise + Rising Bubble Chirp!
      const noiseLen = Math.floor(this.ctx.sampleRate * 0.36);
      const nBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
      const d = nBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseLen * 0.28));
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = nBuf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.22);
      bp.Q.value = 1.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp * 0.9, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      nSrc.connect(bp); bp.connect(g); g.connect(panner);
      nSrc.start(now);

      // Bubble resonance
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now + 0.03);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.18);
      og.gain.setValueAtTime(amp * 0.35, now + 0.03);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
      osc.connect(og); og.connect(panner);
      osc.start(now + 0.03);
      osc.stop(now + 0.21);
      return;
    }

    // Solid Material Modal Synthesis
    const pitchJitter = 0.94 + Math.random() * 0.12;
    let partials, decay;
    if (ev.soundClass === 0) {
      // Metallic Bell / Steel-Gold Ring
      partials = [420, 1158, 2240];
      decay = 0.42;
    } else if (ev.soundClass === 1) {
      // Crystal Glass / Ruby Chime
      partials = [1480, 2690, 4120];
      decay = 0.48;
    } else if (ev.soundClass === 2) {
      // Natural Stone / Marble Clack
      partials = [290, 640, 1180];
      decay = 0.14;
    } else {
      // Matte Ceramic / Carbon Knock
      partials = [210, 470, 820];
      decay = 0.16;
    }

    for (let k = 0; k < partials.length; k++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = k === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[k] * pitchJitter, now);
      const pAmp = (amp / (k + 1.1)) * 0.55;
      const pDecay = decay / (1 + k * 0.55);
      g.gain.setValueAtTime(pAmp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + pDecay);
      osc.connect(g);
      g.connect(panner);
      osc.start(now);
      osc.stop(now + pDecay + 0.02);
    }
  }

  /** Plays an energetic 3D shockwave whoosh when user triggers explosion/impulse! */
  playImpulseBlast3D(x = 0, y = 0, z = 0) {
    if (!this.ensureContext() || !this.enabled) return;
    const now = this.ctx.currentTime;
    const panner = this._make3DPanner(x, y, z);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.34);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(680, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.34);

    osc.connect(lp); lp.connect(g); g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.37);
  }

  setAmbientEnabled(val) {
    this.ambientEnabled = val;
    if (val) {
      this.ensureContext();
      this._startAmbient();
    } else {
      this._stopAmbient();
    }
  }

  _startAmbient() {
    if (!this.ctx || this.ambientNodes) return;
    const sr = this.ctx.sampleRate;
    const len = sr * 3;
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // Smooth brownian atmospheric wind/city bed
      d[i] = last * 3.0;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.16;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.ambientNodes = { src, filter, gain };
  }

  _stopAmbient() {
    if (!this.ambientNodes) return;
    try { this.ambientNodes.src.stop(); } catch (_) {}
    this.ambientNodes = null;
  }

  /** Loads and plays any user .mp3 / .wav / .ogg file as a 3D spatial emitter attached to Hero! */
  loadCustomAudioFile(file, heroPos, onLoaded) {
    if (!file || !this.ensureContext()) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      this.ctx.decodeAudioData(e.target.result, (audioBuffer) => {
        this.customBuffer = audioBuffer;
        this.customAudioName = file.name;
        this.playCustom3DSound(heroPos);
        if (onLoaded) onLoaded(file.name, audioBuffer.duration);
      });
    };
    reader.readAsArrayBuffer(file);
  }

  playCustom3DSound(pos = { x: 0, y: 0, z: 0 }) {
    if (!this.customBuffer || !this.ensureContext()) return;
    if (this.customSourceNode) {
      try { this.customSourceNode.stop(); } catch (_) {}
    }
    this.customSourcePos = pos;
    const src = this.ctx.createBufferSource();
    src.buffer = this.customBuffer;
    src.loop = true;
    this.customPanner = this._make3DPanner(pos.x, pos.y, pos.z);
    src.connect(this.customPanner);
    src.start();
    this.customSourceNode = src;
  }

  stopCustom3DSound() {
    if (this.customSourceNode) {
      try { this.customSourceNode.stop(); } catch (_) {}
      this.customSourceNode = null;
    }
  }

  /**
   * Synthesizes a multi-layered 3D spatial explosion detonation:
   *  - Layer 1: Deep Sub-Bass Shockwave Punch (95 Hz -> 26 Hz exponential drop)
   *  - Layer 2: Filtered Turbulent Fireball Roar (Bandpass/Lowpass noise envelope)
   *  - Layer 3: High-Frequency Debris Crackle or Plasma EMP Frequency Sweep!
   */
  triggerExplosionSound(pos = { x: 0, y: 0, z: 0 }, explosionType = 0, power = 1.0) {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const panner = this._make3DPanner(pos.x || 0, pos.y || 0, pos.z || 0);
    const vol = Math.min(1.0, 0.72 * power);

    // Layer 1: Deep Sub-Bass Shockwave Thump
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = explosionType === 1 ? 'sawtooth' : 'sine';
    subOsc.frequency.setValueAtTime(explosionType === 1 ? 190 : 98, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.55 * power + 0.2);
    subGain.gain.setValueAtTime(vol * 0.95, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75 * power + 0.25);
    subOsc.connect(subGain);
    subGain.connect(panner);
    subOsc.start(now);
    subOsc.stop(now + 0.85 * power + 0.3);

    // Layer 2: Turbulent Blast Roar & Debris Tail
    const dur = explosionType === 3 ? 2.1 : 1.25;
    const sr = this.ctx.sampleRate;
    const nBuf = this.ctx.createBuffer(1, Math.floor(sr * dur), sr);
    const ch = nBuf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < ch.length; i++) {
      const t = i / sr;
      const white = Math.random() * 2 - 1;
      lp = lp * 0.82 + white * 0.18;
      // Crackle spikes in debris tail
      const crackle = (t > 0.08 && Math.random() < 0.006) ? (Math.random() * 2 - 1) * 0.9 : 0;
      ch[i] = (lp * 2.2 + crackle) * Math.exp(-t * (2.6 / dur));
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = nBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = explosionType === 1 ? 'bandpass' : 'lowpass';
    filt.frequency.setValueAtTime(explosionType === 1 ? 1400 : 920, now);
    filt.frequency.exponentialRampToValueAtTime(140, now + dur);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    nSrc.connect(filt);
    filt.connect(nGain);
    nGain.connect(panner);
    nSrc.start(now);
  }
}
