/**
 * AstraForge 3D Mobile Engine — Custom Technology Pipeline & Built-in Proprietary Techs (v2.0)
 *  - LiteRay™ (Minimal CPU-Light Ray Tracing with 12-Proxy Importance Culling)
 *  - HyperOpt™ (Dynamic Resolution + CAS Sharpening + Auto-LOD + Shader Lobe Culling)
 *  - NanoGI™ (Analytical Hemisphere & Proximity Bounce GI)
 *  - MicroShadow™ (Zero-VRAM Soft Penumbra Contact Shadows)
 */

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
      // 1. Pack Hero + visible Satellites + nearest Dynamic Bodies (capped at 8 slots so 50+ bodies never lag GPU!)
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

      // 2. Pack Static Map Architectural Proxies (Houses, Skyscrapers, Neon Towers)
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

export class HyperOptTech {
  constructor() {
    this.id = 'hyperopt';
    this.name = 'HyperOpt™ (Повышенная оптимизация ресурсов)';
    this.enabled = true;
    this.manualMaxScale = 1.0;
    this.dynamicScale = 0.78;
    this.recommendedLod = 0;
    this.casSharpness = 0.82;
    this.savedPixelPct = 39.0;
    this.lastCpuMs = 0;
  }

  setEnabled(val) {
    this.enabled = val;
    this.dynamicScale = val ? Math.min(this.manualMaxScale, 0.78) : this.manualMaxScale;
    this.casSharpness = val ? 0.82 : 0.15;
    this._recalc();
  }

  setManualMaxScale(s) {
    this.manualMaxScale = Math.max(0.5, Math.min(1.0, s));
    this.dynamicScale = this.enabled ? Math.min(this.dynamicScale, this.manualMaxScale) : this.manualMaxScale;
    this._recalc();
  }

  getEffectiveScale() {
    return this.enabled ? this.dynamicScale : this.manualMaxScale;
  }

  _recalc() {
    const s = this.getEffectiveScale();
    this.savedPixelPct = Math.max(0, (1.0 - s * s) * 100.0);
  }

  onUpdate(engine, dt) {
    const t0 = performance.now();
    engine.physics.sleepOptimizationEnabled = this.enabled;
    if (this.enabled) {
      const fps = engine.profiler.fps;
      if (fps > 5 && fps < 52) {
        this.dynamicScale = Math.max(0.56, this.dynamicScale - 0.18 * dt);
        this.recommendedLod = this.dynamicScale < 0.66 ? 2 : 1;
      } else if (fps > 58) {
        const cap = Math.min(this.manualMaxScale, 0.82);
        this.dynamicScale = Math.min(cap, this.dynamicScale + 0.08 * dt);
        this.recommendedLod = engine.camera.distance > 6.5 ? 1 : 0;
      }
      this.casSharpness = 0.84;
    } else {
      this.dynamicScale = this.manualMaxScale;
      this.recommendedLod = 0;
      this.casSharpness = 0.15;
    }
    this._recalc();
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
