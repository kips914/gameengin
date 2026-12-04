/**
 * AstraForge 3D Unified Engine — Custom Proprietary Technology Suite (v2.1.0 & v3.0.0)
 *  - LiteRay™ (Minimal CPU-Light Ray Tracing with 12-Proxy Importance Culling)
 *  - AstraSR™ (Spatial-Temporal Super Resolution — Custom DLSS Analogue: Quality/Balanced/Perf/UltraPerf)
 *  - ChronoFrame™ (experimental screen-space interpolation)
 *  - HyperOpt™ 3.0 (6-Plane Frustum Culling + Dynamic Scale + Auto-LOD + Phone/PC Platform Adaptation)
 *  - NanoGI™ & MicroShadow™
 */

export const ASTRASR_MODES_1_5 = [
  { id: 0, name: 'Выкл (Native 100%)', scale: 1.00, sharpness: 0.24, temporalBlend: 0.0 },
  { id: 1, name: 'UltraQ 1.5 (75% ⚡)', scale: 0.75, sharpness: 0.62, temporalBlend: 0.14 },
  { id: 2, name: 'Quality 1.5 (60% ⚡ Реком.)', scale: 0.60, sharpness: 0.72, temporalBlend: 0.17 },
  { id: 3, name: 'Balanced 1.5 (50% ⚡)', scale: 0.50, sharpness: 0.78, temporalBlend: 0.19 },
  { id: 4, name: 'Performance 1.5 (42% ⚡)', scale: 0.42, sharpness: 0.84, temporalBlend: 0.21 },
  { id: 5, name: 'Ultra Perf 1.5 (34% ⚡)', scale: 0.34, sharpness: 0.90, temporalBlend: 0.23 }
];

export const ASTRASR_MODES_2_0 = [
  { id: 0, name: 'Выкл (Native 100%)', scale: 1.00, sharpness: 0.20, temporalBlend: 0.0 },
  { id: 1, name: 'DLAA 2.0 (100% 💎)', scale: 1.00, sharpness: 0.48, temporalBlend: 0.15 },
  { id: 2, name: 'Quality 2.0 (75% 💎)', scale: 0.75, sharpness: 0.60, temporalBlend: 0.18 },
  { id: 3, name: 'Balanced 2.0 (64% 💎)', scale: 0.64, sharpness: 0.68, temporalBlend: 0.20 },
  { id: 4, name: 'Performance 2.0 (54% 💎)', scale: 0.54, sharpness: 0.74, temporalBlend: 0.22 },
  { id: 5, name: 'Ultra Perf 2.0 (44% 💎)', scale: 0.44, sharpness: 0.80, temporalBlend: 0.24 }
];

// Default mode list export (DLSS 1.5)
export const ASTRASR_MODES = ASTRASR_MODES_1_5;

export const CHRONOFRAME_MODES = [
  { id: 0, name: 'Выкл (1× Нативный)', multiplier: 1 },
  { id: 1, name: 'ChronoFrame™ 2× (эксперимент)', multiplier: 2 },
  { id: 2, name: 'ChronoFrame™ 3× (эксперимент)', multiplier: 3 }
];

function halton(index, base) {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result - 0.5;
}

export class CustomTechRegistry {
  constructor() {
    this.modules = new Map();
  }

  register(techModule) {
    this.modules.set(techModule.id, techModule);
  }

  get(id) {
    return this.modules.get(id);
  }

  updateAll(engine, dt) {
    for (const mod of this.modules.values()) {
      mod.onUpdate(engine, dt);
    }
  }

  applyUniformsAll(gl, shader, engine) {
    for (const mod of this.modules.values()) {
      mod.onApplyUniforms(gl, shader, engine);
    }
  }
}

export class LiteRayTech {
  constructor() {
    this.id = 'literay';
    this.name = 'LiteRay™ (Минимальная трассировка лучей)';
    this.enabled = true;
    this.maxProxies = 12;
    this.proxyCount = 0;
    this.proxyPosRad = new Float32Array(12 * 4);
    this.proxyColorMeta = new Float32Array(12 * 4);
    this.lastCpuMs = 0;
  }

  onUpdate(engine) {
    const t0 = performance.now();
    this.proxyCount = 0;
    if (this.enabled) {
      for (const e of engine.entities) {
        if (!e.visible || e.isFloor || this.proxyCount >= 8) continue;
        const b = this.proxyCount * 4;
        this.proxyPosRad[b] = e.position.x;
        this.proxyPosRad[b + 1] = e.position.y;
        this.proxyPosRad[b + 2] = e.position.z;
        this.proxyPosRad[b + 3] = e.getBoundingRadius();

        this.proxyColorMeta[b] = e.material.albedo[0];
        this.proxyColorMeta[b + 1] = e.material.albedo[1];
        this.proxyColorMeta[b + 2] = e.material.albedo[2];
        this.proxyColorMeta[b + 3] = e.id;
        this.proxyCount++;
      }

      const mapP = engine.worldMap ? engine.worldMap.mapProxies : [];
      for (let m = 0; m < mapP.length && this.proxyCount < this.maxProxies; m++) {
        const mp = mapP[m];
        const b = this.proxyCount * 4;
        this.proxyPosRad[b] = mp[0];
        this.proxyPosRad[b + 1] = mp[1];
        this.proxyPosRad[b + 2] = mp[2];
        this.proxyPosRad[b + 3] = mp[3];

        this.proxyColorMeta[b] = mp[4];
        this.proxyColorMeta[b + 1] = mp[5];
        this.proxyColorMeta[b + 2] = mp[6];
        this.proxyColorMeta[b + 3] = -200 - m;
        this.proxyCount++;
      }
    }
    this.lastCpuMs = performance.now() - t0;
  }

  onApplyUniforms(gl, shader) {
    shader.setInt(gl, 'u_LiteRayEnabled', this.enabled ? 1 : 0);
    shader.setInt(gl, 'u_ProxyCount', this.proxyCount);
    if (this.proxyCount > 0) {
      shader.setVec4Array(gl, 'u_ProxyPosRad[0]', this.proxyPosRad, this.proxyCount);
      shader.setVec4Array(gl, 'u_ProxyColorMeta[0]', this.proxyColorMeta, this.proxyCount);
    }
  }
}

/**
 * AstraSR™ — Spatial-Temporal Neural/Edge Super Resolution (Custom DLSS Analogue for v3.0)
 * Combines Halton(2,3) sub-pixel projection jitter, temporal anti-ghosting history accumulation,
 * edge-directed Sobel Lanczos reconstruction, and Contrast-Adaptive Sharpening.
 */
export class AstraSRTech {
  constructor() {
    this.id = 'astrasr';
    this.version = '1.5'; // Default: Astra DLSS 1.5 (Good Graphics + Strong Optimization!)
    this.generation = 15; // 15 = DLSS 1.5, 20 = DLSS 2.0
    this.name = 'Astra DLSS 1.5 ⚡ (Хорошая графика + Очень сильная оптимизация)';
    this.mode = 2; // Quality 1.5 (60% -> 100% = -64% GPU pixels!)
    this.frameIndex = 0;
    this.jitterX = 0;
    this.jitterY = 0;
    this.lastCpuMs = 0;
  }

  setGeneration(gen) {
    const is20 = (gen === 20 || gen === '2.0');
    this.generation = is20 ? 20 : 15;
    this.version = is20 ? '2.0' : '1.5';
    this.name = is20
      ? 'Astra DLSS 2.0 💎 (Ультра сглаживание YCoCg + RCAS 2.0)'
      : 'Astra DLSS 1.5 ⚡ (Хорошая графика + Очень сильная оптимизация)';
  }

  getActiveModesList() {
    return this.generation === 20 ? ASTRASR_MODES_2_0 : ASTRASR_MODES_1_5;
  }

  setMode(modeId) {
    this.mode = Math.max(0, Math.min(5, modeId | 0));
  }

  getActiveConfig(engineVersion = '3.0.0') {
    const table = this.getActiveModesList();
    if (engineVersion === '2.1.0') return table[0];
    return table[this.mode] || table[0];
  }

  onUpdate(engine) {
    const t0 = performance.now();
    this.frameIndex = (this.frameIndex + 1) & 4095;
    const cfg = this.getActiveConfig(engine.engineVersion);
    if (cfg.id > 0) {
      const phases = this.generation === 15 ? 8 : 16;
      const spread = this.generation === 15 ? 0.78 : 0.85;
      const seq = (this.frameIndex % phases) + 1;
      this.jitterX = halton(seq, 2) * spread;
      this.jitterY = halton(seq, 3) * spread;
    } else {
      this.jitterX = 0;
      this.jitterY = 0;
    }
    this.lastCpuMs = performance.now() - t0;
  }

  onApplyUniforms() {}
}

/**
 * ChronoFrame™ estimates global camera movement. The Web Studio scheduler can
 * present experimental interpolated frames; this is not per-object optical flow.
 */
export class ChronoFrameTech {
  constructor() {
    this.id = 'chronoframe';
    this.name = 'ChronoFrame™ (экспериментальная интерполяция)';
    this.mode = 0; // Interpolation is opt-in; it introduces latency.
    this.prevYaw = 0.48;
    this.prevPitch = 0.34;
    this.prevDist = 4.15;
    this.motionVecX = 0;
    this.motionVecY = 0;
    this.subFramePhase = 0;
    this.generatedFramesPerSec = 0;
    this.lastCpuMs = 0;
  }

  setMode(modeId) {
    this.mode = Math.max(0, Math.min(CHRONOFRAME_MODES.length - 1, modeId | 0));
  }

  getMultiplier(engineVersion = '3.0.0') {
    if (engineVersion === '2.1.0') return 1;
    return (CHRONOFRAME_MODES[this.mode] || CHRONOFRAME_MODES[0]).multiplier;
  }

  onUpdate(engine) {
    const t0 = performance.now();
    const mult = this.getMultiplier(engine.engineVersion);
    const dyaw = engine.camera.yaw - this.prevYaw;
    const dpitch = engine.camera.pitch - this.prevPitch;
    this.prevYaw = engine.camera.yaw;
    this.prevPitch = engine.camera.pitch;
    this.prevDist = engine.camera.distance;

    this.motionVecX = Math.max(-0.08, Math.min(0.08, dyaw * 0.45));
    this.motionVecY = Math.max(-0.08, Math.min(0.08, -dpitch * 0.45));
    this.subFramePhase = mult > 1 ? ((this.subFramePhase + 1) % mult) : 0;
    // Presentation FPS is measured by FrameScheduler, never inferred from this multiplier.
    this.lastCpuMs = performance.now() - t0;
  }

  onApplyUniforms() {}
}

/**
 * HyperOpt™ 3.0 — Multi-Platform Resource Optimizer + 6-Plane Frustum Culling
 */
export class HyperOptTech {
  constructor() {
    this.id = 'hyperopt';
    this.name = 'HyperOpt™ 3.0 (Фрустум-отсечение + Авто-LOD + Адаптация)';
    this.enabled = true;
    this.frustumCullingEnabled = true;
    this.forceCulling = false;
    this.forceSleep = false;
    this.manualMaxScale = 1.0;
    this.dynamicScale = 0.78;
    this.recommendedLod = 0;
    this.casSharpness = 0.82;
    this.savedPixelPct = 39.0;
    this.culledObjects = 0;
    this.lastCpuMs = 0;
    this._planes = new Float32Array(24); // 6 planes * (nx, ny, nz, d)
  }

  setEnabled(val) {
    this.enabled = val;
    this.dynamicScale = val ? Math.min(this.manualMaxScale, 0.78) : this.manualMaxScale;
    this.casSharpness = val ? 0.82 : 0.15;
    this._recalc(1.0);
  }

  setManualMaxScale(s) {
    this.manualMaxScale = Math.max(0.38, Math.min(1.0, s));
    this.dynamicScale = this.enabled ? Math.min(this.dynamicScale, this.manualMaxScale) : this.manualMaxScale;
    this._recalc(1.0);
  }

  getEffectiveScale(engine) {
    if (engine && engine.engineVersion === '3.0.0' && engine.astraSR) {
      const srCfg = engine.astraSR.getActiveConfig('3.0.0');
      if (srCfg.id > 0) {
        return Math.max(0.34, Math.min(srCfg.scale, this.manualMaxScale));
      }
    }
    return this.enabled ? this.dynamicScale : this.manualMaxScale;
  }

  _recalc(activeScale) {
    const s = activeScale;
    this.savedPixelPct = Math.max(0, (1.0 - s * s) * 100.0);
  }

  /** Extracts 6 normalized Gribb-Hartmann frustum planes from column-major VP matrix. */
  extractFrustumPlanes(vpMat) {
    const m = vpMat.m;
    const p = this._planes;
    // Left: row3 + row0
    p[0] = m[3] + m[0]; p[1] = m[7] + m[4]; p[2] = m[11] + m[8]; p[3] = m[15] + m[12];
    // Right: row3 - row0
    p[4] = m[3] - m[0]; p[5] = m[7] - m[4]; p[6] = m[11] - m[8]; p[7] = m[15] - m[12];
    // Bottom: row3 + row1
    p[8] = m[3] + m[1]; p[9] = m[7] + m[5]; p[10] = m[11] + m[9]; p[11] = m[15] + m[13];
    // Top: row3 - row1
    p[12] = m[3] - m[1]; p[13] = m[7] - m[5]; p[14] = m[11] - m[9]; p[15] = m[15] - m[13];
    // Near: row3 + row2
    p[16] = m[3] + m[2]; p[17] = m[7] + m[6]; p[18] = m[11] + m[10]; p[19] = m[15] + m[14];
    // Far: row3 - row2
    p[20] = m[3] - m[2]; p[21] = m[7] - m[6]; p[22] = m[11] - m[10]; p[23] = m[15] - m[14];

    for (let i = 0; i < 24; i += 4) {
      const invLen = 1.0 / Math.max(1e-6, Math.hypot(p[i], p[i + 1], p[i + 2]));
      p[i] *= invLen; p[i + 1] *= invLen; p[i + 2] *= invLen; p[i + 3] *= invLen;
    }
  }

  isSphereInFrustum(x, y, z, radius) {
    if ((!this.enabled && !this.forceCulling) || !this.frustumCullingEnabled) return true;
    const p = this._planes;
    for (let i = 0; i < 24; i += 4) {
      if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -radius) {
        return false;
      }
    }
    return true;
  }

  onUpdate(engine, dt) {
    const t0 = performance.now();
    engine.physics.sleepOptimizationEnabled = this.enabled || this.forceSleep;
    this.extractFrustumPlanes(engine.camera.vp);

    const srCfg = (engine.engineVersion === '3.0.0' && engine.astraSR)
      ? engine.astraSR.getActiveConfig('3.0.0')
      : ASTRASR_MODES[0];

    if (this.enabled) {
      const fps = engine.profiler.fps;
      const isMobile = engine.platformMode === 'mobile';
      const targetLow = isMobile ? 48 : 54;
      if (fps > 5 && fps < targetLow) {
        this.dynamicScale = Math.max(0.50, this.dynamicScale - 0.18 * dt);
        this.recommendedLod = this.dynamicScale < 0.64 ? 2 : 1;
      } else if (fps > 58) {
        const cap = Math.min(this.manualMaxScale, isMobile ? 0.80 : 0.90);
        this.dynamicScale = Math.min(cap, this.dynamicScale + 0.08 * dt);
        this.recommendedLod = engine.camera.distance > 7.5 ? 1 : 0;
      }
      this.casSharpness = srCfg.id > 0 ? srCfg.sharpness : 0.84;
    } else {
      this.dynamicScale = this.manualMaxScale;
      this.recommendedLod = 0;
      this.casSharpness = srCfg.id > 0 ? srCfg.sharpness : 0.15;
    }
    this._recalc(this.getEffectiveScale(engine));
    this.lastCpuMs = performance.now() - t0;
  }

  onApplyUniforms(gl, shader) {
    shader.setInt(gl, 'u_HyperOptEnabled', this.enabled ? 1 : 0);
  }
}

export class SimpleFlagTech {
  constructor(id, name, uniformName, initial = true) {
    this.id = id;
    this.name = name;
    this.uniformName = uniformName;
    this.enabled = initial;
    this.lastCpuMs = 0;
  }
  onUpdate() {}
  onApplyUniforms(gl, shader) {
    shader.setInt(gl, this.uniformName, this.enabled ? 1 : 0);
  }
}
