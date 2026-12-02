/**
 * AstraForge 3D Mobile Engine — Main Cross-Platform WebGL2 Engine Entry Point (v2.0)
 *  - 5 Selectable 3D Game Maps (Studio, Village Houses, City Downtown, Parkour Ramps, Cyber-City)
 *  - Shape-Accurate 6-Primitive Physics + O(N) Spatial Hash Grid (up to 56 dynamic bodies smoothly)
 *  - Physical Weight (kg) & Realistic Sinking/Floating in 3D Gerstner Wave Water
 *  - Instant "В центр" Hero Return API
 */
import { Vec3, Quat, Mat4, Ray } from './core/math3d.js';
import { RigidBody, SpringJoint, PhysicsWorld, NEUTRAL_WATER_MASS_KG } from './physics/physicsWorld.js';
import { CustomTechRegistry, LiteRayTech, HyperOptTech, SimpleFlagTech } from './tech/customTech.js';
import { WebGL2Renderer } from './renderer/webgl2Renderer.js';
import { MESH_TYPES } from './renderer/meshFactory.js';
import { MATERIAL_PRESETS, PATTERNS, cloneMaterial } from './renderer/materials.js';
import { EngineProfiler, serializeSceneToJson } from './tools/engineTools.js';
import { WorldMapManager, MAP_TYPES, MAP_NAMES } from './world/worldMapManager.js';

export { MESH_TYPES, MATERIAL_PRESETS, MAP_TYPES, MAP_NAMES, NEUTRAL_WATER_MASS_KG, cloneMaterial, serializeSceneToJson };

export class Entity3D {
  constructor(id, name, meshType, material) {
    this.id = id;
    this.name = name;
    this.meshType = meshType;
    this.material = material;
    this.position = new Vec3();
    this.rotation = new Quat();
    this.scale = new Vec3(1, 1, 1);
    this.modelMatrix = new Mat4();
    this.rigidBody = null;
    this.visible = true;
    this.isFloor = false;
    this.isSatellite = false;
    this.isDynamicSpawn = false;
  }

  updateMatrix() {
    this.modelMatrix.setTRS(this.position, this.rotation, this.scale);
  }

  getBoundingRadius() {
    if (this.rigidBody) return this.rigidBody.boundingRadius;
    const s = Math.max(this.scale.x, this.scale.y, this.scale.z);
    return (this.meshType === MESH_TYPES.CUBE ? 0.68 : 0.62) * s;
  }
}

export class AstraForgeEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is required for AstraForge 3D Engine.');
    this.gl = gl;

    this.entities = [];
    this.nextId = 1;
    this.physics = new PhysicsWorld();
    this.worldMap = new WorldMapManager();
    this.renderer = new WebGL2Renderer(gl);
    this.profiler = new EngineProfiler();
    this.techRegistry = new CustomTechRegistry();

    this.liteRay = new LiteRayTech();
    this.hyperOpt = new HyperOptTech();
    this.nanoGI = new SimpleFlagTech('nanogi', 'NanoGI™', 'u_NanoGIEnabled', true);
    this.microShadow = new SimpleFlagTech('microshadow', 'MicroShadow™', 'u_MicroShadowEnabled', true);

    this.techRegistry.register(this.liteRay);
    this.techRegistry.register(this.hyperOpt);
    this.techRegistry.register(this.nanoGI);
    this.techRegistry.register(this.microShadow);

    this.camera = {
      fov: 48,
      yaw: 0.48,
      pitch: 0.34,
      distance: 4.15,
      target: new Vec3(0, -0.05, 0),
      position: new Vec3(0, 1.2, 4.15),
      view: new Mat4(),
      proj: new Mat4(),
      vp: new Mat4(),
      invVP: new Mat4()
    };

    this.currentWeightKg = 2.5;
    this.maxDynamicBodies = 56;

    this.sunAzimuthDeg = 42;
    this.sunElevationDeg = 52;
    this.sunDir = new Vec3();
    this.updateSun();

    this.touchMode = 'object';
    this.autoRotate = false;
    this.spinVelX = 0;
    this.spinVelY = 0.55;
    this.elapsedSec = 0;
    this._spawnIdx = 0;
    this._ray = new Ray();
    this._qYaw = new Quat();
    this._qPitch = new Quat();

    this._initShowcaseScene();
  }

  registerCustomTech(plugin) {
    this.techRegistry.register(plugin);
  }

  updateSun() {
    const az = (this.sunAzimuthDeg * Math.PI) / 180;
    const el = (Math.max(8, Math.min(85, this.sunElevationDeg)) * Math.PI) / 180;
    this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
  }

  _initShowcaseScene() {
    const floorMat = {
      name: 'Floor', albedo: [0.24, 0.26, 0.31], metallic: 0.15, roughness: 0.24,
      transmission: 0, ior: 1.5, clearcoat: 0, emissive: [0, 0, 0], patternType: PATTERNS.CHECKER_FLOOR
    };
    this.floor = new Entity3D(this.nextId++, 'WorldFloor', MESH_TYPES.FLOOR, floorMat);
    this.floor.isFloor = true;
    this.floor.position.set(0, this.physics.floorY, 0);
    this.entities.push(this.floor);

    this.hero = new Entity3D(this.nextId++, 'HeroObject', MESH_TYPES.CUBE, cloneMaterial(MATERIAL_PRESETS[0]));
    this.hero.position.set(0, 0.15, 0);
    const hb = new RigidBody(this.hero.id, MESH_TYPES.CUBE, this.currentWeightKg, 1.0);
    hb.position.copyFrom(this.hero.position);
    hb.setKinematic(true);
    this.hero.rigidBody = hb;
    this.physics.bodies.push(hb);
    this.entities.push(this.hero);

    this.heroSpring = new SpringJoint(hb, new Vec3(0, 1.75, 0), 1.35, 44.0, 4.8);
    this.physics.joints.push(this.heroSpring);

    const satColors = [
      [0.96, 0.22, 0.34],
      [0.16, 0.78, 0.98],
      [1.00, 0.76, 0.18]
    ];
    this.satellites = [];
    for (let i = 0; i < 3; i++) {
      const sm = {
        name: 'Ref' + i, albedo: satColors[i], metallic: i === 2 ? 0.92 : 0.25, roughness: 0.14,
        transmission: 0, ior: 1.5, clearcoat: 0.5, emissive: [0, 0, 0], patternType: PATTERNS.SOLID
      };
      const sat = new Entity3D(this.nextId++, 'RefSphere' + i, MESH_TYPES.SPHERE, sm);
      sat.isSatellite = true;
      sat.scale.set(0.30, 0.30, 0.30);
      sat.orbitAngle = (i * Math.PI * 2) / 3;
      sat.orbitRadius = 1.95;
      sat.orbitHeight = -0.10 + i * 0.24;
      sat.orbitSpeed = 0.68 + i * 0.12;
      const sb = new RigidBody(sat.id, MESH_TYPES.SPHERE, 1.2, 0.30);
      sb.setKinematic(true);
      sat.rigidBody = sb;
      this.physics.bodies.push(sb);
      this.satellites.push(sat);
      this.entities.push(sat);
    }

    this.loadMap(MAP_TYPES.STUDIO);
  }

  loadMap(mapType) {
    this.worldMap.buildMap(mapType, this);
    if (mapType !== MAP_TYPES.STUDIO && this.camera.distance < 4.9) {
      this.camera.distance = 5.5;
    }
    this.physics.wakeAll();
  }

  /**
   * Returns the main Hero Object back to the exact center of the scene (0, y, 0).
   */
  resetHeroToCenter() {
    const spawnY = this.physics.gravityEnabled ? 0.85 : 0.15;
    this.hero.position.set(0, spawnY, 0);
    this.hero.rotation.identity();
    this.spinVelX = 0;
    this.spinVelY = 0;
    if (this.hero.rigidBody) {
      this.hero.rigidBody.resetMotionAt(0, spawnY, 0);
    }
    this.camera.target.set(0, -0.05, 0);
  }

  setHeroShape(meshType) {
    this.hero.meshType = meshType;
    const wasKin = this.hero.rigidBody.isKinematic;
    this.hero.rigidBody.configureShapeAndMass(meshType, this.currentWeightKg, this.hero.scale.x);
    this.hero.rigidBody.setKinematic(wasKin);
    this.hero.rigidBody.wakeUp();
  }

  setHeroMaterial(presetIndex) {
    this.hero.material = cloneMaterial(MATERIAL_PRESETS[presetIndex]);
  }

  setHeroWeightKg(weightKg) {
    this.currentWeightKg = Math.max(0.2, Math.min(35.0, weightKg));
    const wasKin = this.hero.rigidBody.isKinematic;
    this.hero.rigidBody.setWeightKg(this.currentWeightKg);
    if (wasKin) this.hero.rigidBody.setKinematic(true);
  }

  setHeroScale(s) {
    const sc = Math.max(0.45, Math.min(1.75, s));
    this.hero.scale.set(sc, sc, sc);
    const wasKin = this.hero.rigidBody.isKinematic;
    this.hero.rigidBody.configureShapeAndMass(this.hero.meshType, this.currentWeightKg, sc);
    this.hero.rigidBody.setKinematic(wasKin);
  }

  setGravity(enabled) {
    this.physics.gravityEnabled = enabled;
    this.hero.rigidBody.setKinematic(!enabled);
    if (!enabled) {
      this.hero.position.set(0, 0.15, 0);
      this.hero.rigidBody.position.copyFrom(this.hero.position);
    } else {
      this.hero.rigidBody.configureShapeAndMass(this.hero.meshType, this.currentWeightKg, this.hero.scale.x);
      this.hero.rigidBody.position.copyFrom(this.hero.position);
      this.hero.rigidBody.rotation.copyFrom(this.hero.rotation);
      this.hero.rigidBody.wakeUp();
    }
    this.physics.wakeAll();
  }

  getDynamicSpawnCount() {
    let c = 0;
    for (const e of this.entities) if (e.isDynamicSpawn) c++;
    return c;
  }

  spawnDynamicBodies(count = 5) {
    if (!this.physics.gravityEnabled) this.setGravity(true);
    let dynCount = this.getDynamicSpawnCount();
    for (let k = 0; k < count && dynCount < this.maxDynamicBodies; k++) {
      this._spawnIdx++;
      dynCount++;
      const shape = this._spawnIdx % 6; // All 6 shapes with exact shape colliders!
      const mat = cloneMaterial(MATERIAL_PRESETS[(this._spawnIdx * 2) % MATERIAL_PRESETS.length]);
      const e = new Entity3D(this.nextId++, 'DynBody' + this._spawnIdx, shape, mat);
      e.isDynamicSpawn = true;
      const sc = 0.42;
      e.scale.set(sc, sc, sc);

      const ang = this._spawnIdx * 1.618;
      const ringR = 0.65 + (this._spawnIdx % 4) * 0.48;
      e.position.set(Math.cos(ang) * ringR, 1.85 + (k % 5) * 0.48, Math.sin(ang) * ringR);

      const scaledMass = Math.max(0.15, this.currentWeightKg * sc * sc * sc);
      const rb = new RigidBody(e.id, shape, scaledMass, sc);
      rb.position.copyFrom(e.position);
      rb.restitution = 0.56;
      rb.linearVelocity.set(-Math.cos(ang) * 0.65, 0, -Math.sin(ang) * 0.65);
      rb.angularVelocity.set(1.8, -2.4, 1.3);
      e.rigidBody = rb;
      this.physics.bodies.push(rb);
      this.entities.push(e);
    }
  }

  clearDynamicBodies() {
    this.entities = this.entities.filter((e) => {
      if (!e.isDynamicSpawn) return true;
      const idx = this.physics.bodies.indexOf(e.rigidBody);
      if (idx >= 0) this.physics.bodies.splice(idx, 1);
      return false;
    });
  }

  applyGraphicsPreset(preset) {
    if (preset === 'low') {
      this.liteRay.enabled = false;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.62);
      this.nanoGI.enabled = false;
      this.microShadow.enabled = false;
      this.renderer.forcedLodOffset = 2;
    } else if (preset === 'medium') {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.76);
      this.nanoGI.enabled = true;
      this.microShadow.enabled = false;
      this.renderer.forcedLodOffset = 1;
    } else if (preset === 'high') {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.86);
      this.nanoGI.enabled = true;
      this.microShadow.enabled = true;
      this.renderer.forcedLodOffset = 0;
    } else {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(false);
      this.hyperOpt.setManualMaxScale(1.0);
      this.nanoGI.enabled = true;
      this.microShadow.enabled = true;
      this.renderer.forcedLodOffset = 0;
    }
  }

  onPointerDrag(dx, dy) {
    if (this.touchMode === 'object') {
      this.spinVelY = dx * 0.34;
      this.spinVelX = dy * 0.34;
    } else {
      this.camera.yaw -= dx * 0.0065;
      this.camera.pitch = Math.max(-0.18, Math.min(1.42, this.camera.pitch + dy * 0.0065));
    }
  }

  onZoom(deltaFactor) {
    this.camera.distance = Math.max(1.80, Math.min(13.5, this.camera.distance * deltaFactor));
  }

  step(dt) {
    this.elapsedSec += dt;

    if (this.worldMap.currentMap === MAP_TYPES.STUDIO) {
      for (let i = 0; i < this.satellites.length; i++) {
        const s = this.satellites[i];
        s.orbitAngle += s.orbitSpeed * dt;
        s.position.set(
          Math.cos(s.orbitAngle) * s.orbitRadius,
          s.orbitHeight + Math.sin(this.elapsedSec * 1.8 + i) * 0.16,
          Math.sin(s.orbitAngle) * s.orbitRadius
        );
        if (s.rigidBody) s.rigidBody.position.copyFrom(s.position);
      }
    }

    if (this.hero.rigidBody.isKinematic) {
      let wy = this.spinVelY;
      const wx = this.spinVelX;
      if (this.autoRotate && Math.abs(wy) < 0.85 && Math.abs(wx) < 0.35) wy += 0.72;
      if (Math.abs(wy) > 1e-4 || Math.abs(wx) > 1e-4) {
        this._qYaw.setAxisAngle(0, 1, 0, wy * dt);
        this._qPitch.setAxisAngle(1, 0, 0, wx * dt);
        this.hero.rotation.mulLeft(this._qYaw);
        this.hero.rotation.mulLeft(this._qPitch);
      }
      this.hero.rigidBody.position.copyFrom(this.hero.position);
      this.hero.rigidBody.rotation.copyFrom(this.hero.rotation);
    } else if (Math.abs(this.spinVelX) > 0.05 || Math.abs(this.spinVelY) > 0.05) {
      this.hero.rigidBody.wakeUp();
      this.hero.rigidBody.angularVelocity.y = this.spinVelY * 0.65;
      this.hero.rigidBody.angularVelocity.x = this.spinVelX * 0.65;
    }
    const decay = Math.max(0, 1.0 - 4.2 * dt);
    this.spinVelX *= decay;
    this.spinVelY *= decay;

    this.physics.step(dt, this.elapsedSec);
    for (const e of this.entities) {
      if (e.rigidBody && !e.rigidBody.isKinematic) {
        e.position.copyFrom(e.rigidBody.position);
        e.rotation.copyFrom(e.rigidBody.rotation);
      }
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sw = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const sh = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== sw || this.canvas.height !== sh) {
      this.canvas.width = sw;
      this.canvas.height = sh;
    }

    const cp = Math.cos(this.camera.pitch), sp = Math.sin(this.camera.pitch);
    const cy = Math.cos(this.camera.yaw), sy = Math.sin(this.camera.yaw);
    this.camera.position.set(
      this.camera.target.x + this.camera.distance * cp * sy,
      this.camera.target.y + this.camera.distance * sp,
      this.camera.target.z + this.camera.distance * cp * cy
    );
    this.camera.view.lookAt(this.camera.position, this.camera.target, new Vec3(0, 1, 0));
    this.camera.proj.perspective((this.camera.fov * Math.PI) / 180, sw / Math.max(1, sh), 0.12, 65.0);
    Mat4.multiply(this.camera.proj, this.camera.view, this.camera.vp);
    Mat4.invert(this.camera.vp, this.camera.invVP);

    this.techRegistry.updateAll(this, dt);
    const techMs = this.liteRay.lastCpuMs + this.hyperOpt.lastCpuMs;

    this.renderer.render(this, sw, sh);
    this.profiler.record(
      dt,
      this.physics.lastStepMs,
      techMs,
      this.renderer.lastDrawCalls,
      this.renderer.lastTriangles,
      this.renderer.fboW,
      this.renderer.fboH
    );
  }
}
