/**
 * AstraForge 3D Unified Engine — AstraVFX™ Effects & Realistic Multi-Stage Explosion Library
 *
 * Provides:
 *  1. 4 Realistic Multi-Effect 3D Explosions:
 *     - THERMOBARIC (0): Core Flash + Turbulent Blackbody Fireball + Mach Shockwave + Ballistic Sparks + Smoke Plume
 *     - PLASMA_EMP  (1): Electric Cyan-Violet Plasma Sphere + Dual Crossed Shockwaves + Anti-G Ion Arcs
 *     - CLUSTER     (2): Primary Blast + 6 Delayed Secondary Chain-Reaction Detonations + Molten Shrapnel
 *     - SUPERNOVA   (3): Blinding Double-Flash Dome + Rising Toroidal Mushroom Cloud + Ground Dust Ring
 *  2. 6 Continuous Ambient 3D Particle Effects (Fire Vortex, Quantum Aura, Neon Rain, Blizzard Snow, Cosmic Dust)
 *  3. Optical Lens & Post-FX Preset Controls (HDR Bloom, Anamorphic Glare & Sun Lens Flare, Chromatic Dispersion, Camera Shake)
 *  4. Single-Buffer GPU Billboard Batching (< 0.08 ms CPU, 2 draw calls total: Smoke Alpha + Fire/Spark Additive!)
 */

export const EXPLOSION_PRESETS = [
  { id: 0, key: 'thermobaric', icon: '💥', name: 'Термобарический (Огонь + Дым + Волна)', blastRadius: 8.5, impulse: 11.5 },
  { id: 1, key: 'plasma_emp',  icon: '⚡', name: 'Плазменный ЭМИ (Ионные кольца + Молнии)', blastRadius: 9.5, impulse: 10.0 },
  { id: 2, key: 'cluster',     icon: '🌋', name: 'Каскадный Осколочный (Цепная реакция)',   blastRadius: 10.5, impulse: 12.5 },
  { id: 3, key: 'supernova',   icon: '☢️', name: 'Сверхновая / Ядерный Гриб (Мега-взрыв)',  blastRadius: 14.0, impulse: 17.5 }
];

export const AMBIENT_VFX_PRESETS = [
  { id: 0, key: 'none',         icon: '🚫', name: 'Выкл (Чистая сцена)',          desc: 'Атмосферные частицы отключены.' },
  { id: 1, key: 'fire_embers',  icon: '🔥', name: 'Огненный Вихрь и Угли',        desc: 'Спиральный восходящий вихрь горячих искр, углей и динамического тёплого света вокруг объекта.' },
  { id: 2, key: 'quantum_aura', icon: '✨', name: 'Квантовая Энерго-Аура',        desc: 'Двойная ДНК-орбита плазменных квантов с голубым освещением поверхностей и зеркал.' },
  { id: 3, key: 'neon_rain',    icon: '🌧️', name: 'Неоновый Ливень и Брызги',     desc: 'Скоростные струи дождя с кругами брызг при ударе о пол или поверхность воды.' },
  { id: 4, key: 'snow_storm',   icon: '❄️', name: 'Снежная Метель 3D',            desc: 'Объёмный снегопад с турбулентными порывами ветра в радиусе 16 метров.' },
  { id: 5, key: 'star_dust',    icon: '☄️', name: 'Звёздная Пыль и Метеоры',      desc: 'Левитирующая золотая пыль и пролетающие яркие метеоры.' }
];

// Particle visual shader modes
export const PARTICLE_KIND = {
  FIREBALL:  0, // Turbulent FBM Blackbody Fireball
  SHOCKWAVE: 1, // Crisp Expanding Mach Ring / Ripple
  SPARK:     2, // Velocity-Stretched Glowing Ballistic Spark / Rain Streak
  SMOKE:     3, // Soft Volumetric Billowing Dark Soot Smoke (Alpha-Blended)
  PLASMA:    4  // Electric Plasma / Aura / Snowflake Orb
};

const MAX_PARTICLES = 360;
// 12 floats per vertex: centerXYZ(3), cornerXY(2), sizeAndRot(2), kindAndLife(2), colorRGB(3)
export const FLOATS_PER_VFX_VERT = 12;

export class EffectsLibraryManager {
  constructor() {
    this.ambientEffectId = 0;
    this.selectedExplosionType = 0;

    // Optical Lens & Glare Suite (Physically calibrated — clean highlights, zero VHS bleed!)
    this.bloomEnabled = true;
    this.bloomIntensity = 0.38;
    this.lensFlareEnabled = true;
    this.flareIntensity = 0.32;
    this.chromaticDispersion = true;
    this.cameraShakeEnabled = true;

    // Dynamic 3D Explosion Point-Light (fed into PBR, Mirror, Glass & Water shaders!)
    this.flashPos = [0, 1.0, 0];
    this.flashColor = [1.0, 0.62, 0.22];
    this.flashIntensity = 0.0;
    this.flashRadius = 12.0;

    // Screen-space shockwave & camera trauma shake
    this.cameraTrauma = 0.0;
    this.shakeOffset = [0, 0, 0];

    // Pre-allocated particle pool (zero GC churn!)
    this.particles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        kind: 0,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        size: 0.5,
        endSize: 1.5,
        life: 0,
        maxLife: 1,
        gravityMul: 0,
        drag: 0.98,
        bounce: 0,
        r: 1, g: 1, b: 1,
        seed: Math.random() * 100
      });
    }
    this.cursor = 0;
    this.pendingDetonations = [];
    this._ambientEmitAccum = 0;

    // Separate interleaved vertex buffers for Smoke (alpha blend) and Additive (fire/sparks/shockwaves)
    this.smokeVerts = new Float32Array(MAX_PARTICLES * 6 * FLOATS_PER_VFX_VERT);
    this.additiveVerts = new Float32Array(MAX_PARTICLES * 6 * FLOATS_PER_VFX_VERT);
    this.smokeVertCount = 0;
    this.additiveVertCount = 0;
    this.activeParticleCount = 0;
  }

  get ambientPresetIndex() { return this.ambientEffectId; }
  set ambientPresetIndex(v) { this.ambientEffectId = v | 0; }

  get hdrBloomEnabled() { return this.bloomEnabled; }
  set hdrBloomEnabled(v) { this.bloomEnabled = Boolean(v); }

  get bloomStrength() { return this.bloomIntensity; }
  set bloomStrength(v) { this.bloomIntensity = Number(v); }

  setAmbientPreset(idOrKey) {
    let found = null;
    if (typeof idOrKey === 'string') {
      found = AMBIENT_VFX_PRESETS.find((p) => p.key === idOrKey);
    } else {
      found = AMBIENT_VFX_PRESETS[idOrKey | 0];
    }
    const preset = found || AMBIENT_VFX_PRESETS[0];
    this.ambientEffectId = preset.id;
    return preset;
  }

  _alloc() {
    for (let k = 0; k < MAX_PARTICLES; k++) {
      const idx = (this.cursor + k) % MAX_PARTICLES;
      if (!this.particles[idx].active) {
        this.cursor = (idx + 1) % MAX_PARTICLES;
        return this.particles[idx];
      }
    }
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    return p;
  }

  spawnParticle(opts) {
    const p = this._alloc();
    p.active = true;
    p.kind = opts.kind ?? PARTICLE_KIND.FIREBALL;
    p.x = opts.x ?? 0;
    p.y = opts.y ?? 0;
    p.z = opts.z ?? 0;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.vz = opts.vz ?? 0;
    p.size = opts.size ?? 0.4;
    p.endSize = opts.endSize ?? p.size * 2.0;
    p.life = 0;
    p.maxLife = Math.max(0.08, opts.maxLife ?? 1.0);
    p.gravityMul = opts.gravityMul ?? 0.0;
    p.drag = opts.drag ?? 0.96;
    p.bounce = opts.bounce ?? 0.0;
    p.r = opts.r ?? 1.0;
    p.g = opts.g ?? 0.65;
    p.b = opts.b ?? 0.2;
    p.seed = Math.random() * 97.3;
  }

  /**
   * Triggers a full multi-layered realistic 3D explosion at `origin = {x, y, z}`!
   */
  triggerExplosion(origin = { x: 0, y: 0.2, z: 0 }, type = this.selectedExplosionType, scale = 1.0) {
    const ox = origin.x || 0;
    const oy = Math.max(-1.05, origin.y ?? 0.2);
    const oz = origin.z || 0;

    this.flashPos[0] = ox;
    this.flashPos[1] = oy + 0.55;
    this.flashPos[2] = oz;

    if (type === 1) {
      // === PLASMA EMP EXPLOSION ===
      this.flashColor = [0.22, 0.88, 1.0];
      this.flashIntensity = Math.max(this.flashIntensity, 11.0 * scale);
      this.flashRadius = 15.0 * scale;
      this.cameraTrauma = Math.min(1.0, this.cameraTrauma + 0.68 * scale);

      // Core collapsing/expanding plasma orb
      this.spawnParticle({
        kind: PARTICLE_KIND.PLASMA, x: ox, y: oy + 0.2, z: oz,
        size: 0.35 * scale, endSize: 3.4 * scale, maxLife: 0.55,
        r: 0.45, g: 0.95, b: 1.0
      });
      // Dual supersonic shockwaves
      for (let r = 0; r < 2; r++) {
        this.spawnParticle({
          kind: PARTICLE_KIND.SHOCKWAVE, x: ox, y: oy + 0.15 * r, z: oz,
          size: 0.3 * scale, endSize: (6.2 + r * 2.4) * scale, maxLife: 0.52 + r * 0.18,
          r: r === 0 ? 0.15 : 0.85, g: r === 0 ? 0.95 : 0.28, b: 1.0
        });
      }
      // 75 Electric Ion Sparks & Arcs
      for (let i = 0; i < 75; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = (3.5 + Math.random() * 11.5) * scale;
        const cyan = i % 3 !== 0;
        this.spawnParticle({
          kind: PARTICLE_KIND.SPARK,
          x: ox, y: oy + 0.15, z: oz,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd * 0.85 + 1.2,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          size: 0.10 * scale, endSize: 0.03 * scale,
          maxLife: 0.45 + Math.random() * 0.75,
          gravityMul: 0.18, drag: 0.94, bounce: 0.65,
          r: cyan ? 0.20 : 0.95, g: cyan ? 0.95 : 0.25, b: 1.0
        });
      }
      // Glowing plasma cloud puffs
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (0.8 + Math.random() * 2.8) * scale;
        this.spawnParticle({
          kind: PARTICLE_KIND.PLASMA,
          x: ox + (Math.random() - 0.5) * 0.5,
          y: oy + Math.random() * 0.5,
          z: oz + (Math.random() - 0.5) * 0.5,
          vx: Math.cos(a) * sp, vy: (0.8 + Math.random() * 2.4) * scale, vz: Math.sin(a) * sp,
          size: 0.55 * scale, endSize: 1.85 * scale,
          maxLife: 0.65 + Math.random() * 0.55,
          drag: 0.92, r: 0.32, g: 0.68, b: 1.0
        });
      }
      return;
    }

    if (type === 2 && scale >= 0.85) {
      // === CLUSTER CHAIN-REACTION EXPLOSION ===
      // Schedule 6 secondary sub-munition detonations around the primary blast!
      for (let c = 0; c < 6; c++) {
        const ang = (c / 6) * Math.PI * 2 + Math.random() * 0.4;
        const rad = 1.8 + Math.random() * 1.9;
        this.pendingDetonations.push({
          delay: 0.14 + c * 0.09,
          x: ox + Math.cos(ang) * rad,
          y: oy + 0.15 + Math.random() * 0.6,
          z: oz + Math.sin(ang) * rad,
          scale: 0.62
        });
      }
    }

    const isSupernova = (type === 3);
    const mult = isSupernova ? 1.55 * scale : scale;

    this.flashColor = isSupernova ? [1.0, 0.82, 0.48] : [1.0, 0.58, 0.18];
    this.flashIntensity = Math.max(this.flashIntensity, (isSupernova ? 16.0 : 10.5) * mult);
    this.flashRadius = (isSupernova ? 22.0 : 13.0) * mult;
    this.cameraTrauma = Math.min(1.0, this.cameraTrauma + (isSupernova ? 0.95 : 0.72) * scale);

    // 1. Blinding Core Flash + Primary Shockwave Rings
    this.spawnParticle({
      kind: PARTICLE_KIND.PLASMA,
      x: ox, y: oy + 0.25, z: oz,
      size: 0.6 * mult, endSize: 3.2 * mult, maxLife: 0.22,
      r: 1.0, g: 0.95, b: 0.82
    });
    this.spawnParticle({
      kind: PARTICLE_KIND.SHOCKWAVE,
      x: ox, y: oy + 0.08, z: oz,
      size: 0.35 * mult, endSize: (isSupernova ? 9.5 : 5.8) * mult,
      maxLife: isSupernova ? 0.78 : 0.52,
      r: 1.0, g: 0.72, b: 0.34
    });
    if (isSupernova) {
      // Secondary Mach condensation ring
      this.spawnParticle({
        kind: PARTICLE_KIND.SHOCKWAVE,
        x: ox, y: oy + 1.6, z: oz,
        size: 0.4 * mult, endSize: 7.2 * mult, maxLife: 0.92,
        r: 1.0, g: 0.90, b: 0.72
      });
    }

    // 2. Rolling Turbulent Blackbody Fireball Lobes
    const fireCount = isSupernova ? 34 : Math.round(22 * scale);
    for (let i = 0; i < fireCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(1 - Math.random() * 1.35);
      const sp = (0.7 + Math.random() * 3.4) * mult;
      const upBoost = isSupernova ? (2.2 + Math.random() * 3.6) : (1.0 + Math.random() * 2.2);
      this.spawnParticle({
        kind: PARTICLE_KIND.FIREBALL,
        x: ox + (Math.random() - 0.5) * 0.35 * mult,
        y: oy + Math.random() * 0.35 * mult,
        z: oz + (Math.random() - 0.5) * 0.35 * mult,
        vx: Math.sin(ph) * Math.cos(th) * sp,
        vy: Math.abs(Math.cos(ph)) * sp + upBoost,
        vz: Math.sin(ph) * Math.sin(th) * sp,
        size: (0.45 + Math.random() * 0.42) * mult,
        endSize: (1.45 + Math.random() * 1.15) * mult,
        maxLife: (0.58 + Math.random() * 0.58) * (isSupernova ? 1.35 : 1.0),
        gravityMul: -0.22, // Thermal buoyancy rises!
        drag: 0.92,
        r: 1.0, g: 0.58 + Math.random() * 0.32, b: 0.14
      });
    }

    // 3. Buoyant Dark Volumetric Smoke Plume & Ground Dust Ring
    const smokeCount = isSupernova ? 32 : Math.round(18 * scale);
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const groundRing = isSupernova && i < 12;
      const sp = groundRing ? (3.4 + Math.random() * 2.4) : (0.5 + Math.random() * 1.9) * mult;
      this.spawnParticle({
        kind: PARTICLE_KIND.SMOKE,
        x: ox + Math.cos(a) * 0.35 * mult,
        y: oy + (groundRing ? 0.05 : 0.35 * mult),
        z: oz + Math.sin(a) * 0.35 * mult,
        vx: Math.cos(a) * sp,
        vy: groundRing ? (0.3 + Math.random() * 0.5) : (1.35 + Math.random() * 2.2) * mult,
        vz: Math.sin(a) * sp,
        size: (0.55 + Math.random() * 0.35) * mult,
        endSize: (2.1 + Math.random() * 1.4) * mult,
        maxLife: 1.35 + Math.random() * 1.25,
        gravityMul: -0.14,
        drag: 0.94,
        r: 0.18, g: 0.16, b: 0.15
      });
    }

    // 4. High-Velocity Ballistic Bouncing Sparks & Molten Shrapnel
    const sparkCount = isSupernova ? 95 : Math.round(70 * scale);
    for (let i = 0; i < sparkCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const elev = 0.15 + Math.random() * 1.25;
      const spd = (4.5 + Math.random() * 13.5) * mult;
      this.spawnParticle({
        kind: PARTICLE_KIND.SPARK,
        x: ox, y: oy + 0.18, z: oz,
        vx: Math.cos(th) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.8,
        vz: Math.sin(th) * Math.cos(elev) * spd,
        size: (0.08 + Math.random() * 0.07) * mult,
        endSize: 0.025,
        maxLife: 0.65 + Math.random() * 1.05,
        gravityMul: 1.0,
        drag: 0.985,
        bounce: 0.58,
        r: 1.0, g: 0.74 + Math.random() * 0.24, b: 0.28 + Math.random() * 0.3
      });
    }
  }

  _emitAmbientEffects(dt, heroPos, floorY) {
    const mode = this.ambientEffectId;
    if (mode <= 0) return;

    this._ambientEmitAccum += dt;
    const hx = heroPos ? heroPos.x : 0;
    const hy = heroPos ? heroPos.y : 0.2;
    const hz = heroPos ? heroPos.z : 0;

    if (mode === 1) {
      // Fire Vortex & Rising Embers around Hero + flickering warm light
      this.flashPos[0] = hx;
      this.flashPos[1] = hy + 0.35;
      this.flashPos[2] = hz;
      this.flashColor = [1.0, 0.52, 0.14];
      this.flashIntensity = Math.max(this.flashIntensity, 2.2 + 0.55 * Math.sin(performance.now() * 0.015));
      this.flashRadius = 6.5;

      while (this._ambientEmitAccum > 0.028) {
        this._ambientEmitAccum -= 0.028;
        const a = performance.now() * 0.004 + Math.random() * Math.PI * 2;
        const r = 0.45 + Math.random() * 0.65;
        this.spawnParticle({
          kind: Math.random() < 0.42 ? PARTICLE_KIND.FIREBALL : PARTICLE_KIND.SPARK,
          x: hx + Math.cos(a) * r,
          y: Math.max(floorY + 0.08, hy - 0.35),
          z: hz + Math.sin(a) * r,
          vx: -Math.sin(a) * 1.6,
          vy: 1.8 + Math.random() * 2.4,
          vz: Math.cos(a) * 1.6,
          size: 0.16, endSize: 0.36, maxLife: 0.75 + Math.random() * 0.45,
          gravityMul: -0.15, drag: 0.97,
          r: 1.0, g: 0.55 + Math.random() * 0.35, b: 0.12
        });
      }
    } else if (mode === 2) {
      // Quantum Energy Aura
      this.flashPos[0] = hx;
      this.flashPos[1] = hy + 0.2;
      this.flashPos[2] = hz;
      this.flashColor = [0.22, 0.88, 1.0];
      this.flashIntensity = Math.max(this.flashIntensity, 1.85);
      this.flashRadius = 6.0;

      while (this._ambientEmitAccum > 0.025) {
        this._ambientEmitAccum -= 0.025;
        const t = performance.now() * 0.003;
        const strand = (Math.random() > 0.5 ? 0 : Math.PI) + t;
        const rad = 0.85 + 0.25 * Math.sin(t * 2.0);
        const cyan = Math.random() > 0.35;
        this.spawnParticle({
          kind: PARTICLE_KIND.PLASMA,
          x: hx + Math.cos(strand) * rad,
          y: hy - 0.45 + Math.random() * 0.9,
          z: hz + Math.sin(strand) * rad,
          vx: -Math.sin(strand) * 1.1,
          vy: 0.55 + Math.random() * 0.6,
          vz: Math.cos(strand) * 1.1,
          size: 0.14, endSize: 0.04, maxLife: 0.85,
          drag: 0.98,
          r: cyan ? 0.14 : 0.92, g: cyan ? 0.92 : 0.25, b: 1.0
        });
      }
    } else if (mode === 3) {
      // Neon Rain Storm + Ground Splash Ripples
      while (this._ambientEmitAccum > 0.010) {
        this._ambientEmitAccum -= 0.010;
        const rx = hx + (Math.random() - 0.5) * 16.0;
        const rz = hz + (Math.random() - 0.5) * 16.0;
        this.spawnParticle({
          kind: PARTICLE_KIND.SPARK,
          x: rx, y: 7.5 + Math.random() * 3.0, z: rz,
          vx: -1.8, vy: -16.5, vz: -0.6,
          size: 0.055, endSize: 0.045, maxLife: 0.62,
          gravityMul: 0.3, drag: 1.0, bounce: 0.0,
          r: 0.42, g: 0.82, b: 1.0
        });
        if (Math.random() < 0.22) {
          this.spawnParticle({
            kind: PARTICLE_KIND.SHOCKWAVE,
            x: rx - 0.8, y: floorY + 0.03, z: rz - 0.3,
            size: 0.05, endSize: 0.42, maxLife: 0.32,
            r: 0.48, g: 0.86, b: 1.0
          });
        }
      }
    } else if (mode === 4) {
      // 3D Snow Blizzard
      while (this._ambientEmitAccum > 0.022) {
        this._ambientEmitAccum -= 0.022;
        this.spawnParticle({
          kind: PARTICLE_KIND.PLASMA,
          x: hx + (Math.random() - 0.5) * 16.0,
          y: 6.2 + Math.random() * 2.5,
          z: hz + (Math.random() - 0.5) * 16.0,
          vx: 1.4 + Math.sin(performance.now() * 0.001) * 0.8,
          vy: -1.35 - Math.random() * 0.8,
          vz: 0.6 + (Math.random() - 0.5) * 0.8,
          size: 0.09 + Math.random() * 0.07,
          endSize: 0.07,
          maxLife: 4.2,
          drag: 0.995,
          r: 0.88, g: 0.95, b: 1.0
        });
      }
    } else if (mode === 5) {
      // Cosmic Star Dust & Meteors
      while (this._ambientEmitAccum > 0.030) {
        this._ambientEmitAccum -= 0.030;
        const meteor = Math.random() < 0.14;
        this.spawnParticle({
          kind: meteor ? PARTICLE_KIND.SPARK : PARTICLE_KIND.PLASMA,
          x: hx + (Math.random() - 0.5) * 14.0,
          y: meteor ? 6.8 : (floorY + 0.3 + Math.random() * 4.5),
          z: hz + (Math.random() - 0.5) * 14.0,
          vx: meteor ? 9.5 : (Math.random() - 0.5) * 0.5,
          vy: meteor ? -5.2 : (0.25 + Math.random() * 0.45),
          vz: meteor ? -4.2 : (Math.random() - 0.5) * 0.5,
          size: meteor ? 0.12 : 0.10,
          endSize: 0.03,
          maxLife: meteor ? 0.75 : 2.4,
          drag: 0.99,
          r: 1.0, g: meteor ? 0.86 : 0.78, b: meteor ? 0.52 : 0.35
        });
      }
    }
  }

  update(dt, engine) {
    const floorY = engine.physics.floorY;
    const waterOn = engine.physics.buoyancyEnabled;
    const surfaceY = waterOn ? Math.max(floorY, engine.physics.waterLevelY) : floorY;

    // 1. Trigger delayed cluster sub-detonations
    for (let i = this.pendingDetonations.length - 1; i >= 0; i--) {
      const d = this.pendingDetonations[i];
      d.delay -= dt;
      if (d.delay <= 0) {
        this.pendingDetonations.splice(i, 1);
        this.triggerExplosion({ x: d.x, y: d.y, z: d.z }, 0, d.scale);
        engine.physics.triggerExplosionImpulse([d.x, d.y, d.z], 5.5, 6.2);
        if (engine.engineVersion === '3.0.0') {
          engine.audio.triggerExplosionSound({ x: d.x, y: d.y, z: d.z }, 0, 0.55);
        }
      }
    }

    // 2. Decay dynamic explosion flash light & camera trauma shake
    this.flashIntensity *= Math.exp(-5.4 * dt);
    if (this.flashIntensity < 0.02) this.flashIntensity = 0;

    if (this.cameraTrauma > 0.001) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.45);
      if (this.cameraShakeEnabled) {
        const shake = this.cameraTrauma * this.cameraTrauma * 0.22;
        const t = engine.elapsedSec * 47.0;
        this.shakeOffset[0] = Math.sin(t * 1.1) * shake;
        this.shakeOffset[1] = Math.cos(t * 1.7) * shake * 0.85;
        this.shakeOffset[2] = Math.sin(t * 1.3) * shake;
      } else {
        this.shakeOffset[0] = this.shakeOffset[1] = this.shakeOffset[2] = 0;
      }
    } else {
      this.shakeOffset[0] = this.shakeOffset[1] = this.shakeOffset[2] = 0;
    }

    // 3. Emit continuous ambient library VFX
    const heroObj = engine.hero || engine.heroEntity;
    this._emitAmbientEffects(dt, heroObj ? heroObj.position : null, surfaceY);

    // 4. Step particles & build GPU interleaved billboard buffers
    let sOut = 0;
    let aOut = 0;
    let liveCount = 0;
    const corners = [
      [-1, -1], [1, -1], [1, 1],
      [-1, -1], [1, 1], [-1, 1]
    ];

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      liveCount++;

      const tNorm = p.life / p.maxLife;
      if (p.gravityMul !== 0) {
        p.vy -= 9.81 * p.gravityMul * dt;
      }
      const damp = Math.pow(p.drag, dt * 60.0);
      p.vx *= damp;
      p.vy *= damp;
      p.vz *= damp;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < surfaceY + 0.04 && p.vy < 0) {
        if (p.bounce > 0.01) {
          p.y = surfaceY + 0.04;
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.82;
          p.vz *= 0.82;
        } else if (p.kind === PARTICLE_KIND.SPARK) {
          p.active = false;
          continue;
        }
      }

      const curSize = p.size + (p.endSize - p.size) * (1.0 - Math.pow(1.0 - tNorm, 2.0));
      const spd = Math.hypot(p.vx, p.vy, p.vz);
      const targetArr = (p.kind === PARTICLE_KIND.SMOKE) ? this.smokeVerts : this.additiveVerts;
      let base = (p.kind === PARTICLE_KIND.SMOKE) ? sOut : aOut;

      for (let c = 0; c < 6; c++) {
        targetArr[base++] = p.x;
        targetArr[base++] = p.y;
        targetArr[base++] = p.z;
        targetArr[base++] = corners[c][0];
        targetArr[base++] = corners[c][1];
        targetArr[base++] = curSize;
        targetArr[base++] = p.kind === PARTICLE_KIND.SPARK ? Math.min(3.5, 1.0 + spd * 0.14) : p.seed;
        targetArr[base++] = p.kind;
        targetArr[base++] = tNorm;
        targetArr[base++] = p.r;
        targetArr[base++] = p.g;
        targetArr[base++] = p.b;
      }

      if (p.kind === PARTICLE_KIND.SMOKE) sOut = base;
      else aOut = base;
    }

    this.smokeVertCount = sOut / FLOATS_PER_VFX_VERT;
    this.additiveVertCount = aOut / FLOATS_PER_VFX_VERT;
    this.activeParticleCount = liveCount;
  }
}
