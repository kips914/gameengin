export { parseGltf } from './models/gltfLoader.js';
/**
 * AstraForge 3D Unified Engine — Dual-Core Main Engine Entry Point (v2.1.0 ⇄ v3.0.0)
 *  - Switchable Engine Version: v2.1.0 (Classic Core) and v3.0.0 (Next-Gen Unified Core)
 *  - FluxPhys™ Multi-Parameter Lightweight Realism Physics (Aero Drag, Wind, Magnus, Gyro, Stiction)
 *  - AstraSR™ (Spatial-Temporal Super Resolution — DLSS Analogue) & ChronoFrame™ (Frame Generation)
 *  - 1080p -> 8K PBR Texture Manager + EchoWave™ Realistic 3D Spatial Audio
 *  - Universal OBJ / FBX / JSON 3D Model Importer + AnimGraph™ Skeletal/Keyframe Animations
 *  - Adaptive Phone (Touch) & PC (WASD + Mouse Orbit + Hotkeys) Platform Optimization
 */
import { Vec3, Quat, Mat4, Ray } from './core/math3d.js';
import { updateProjectCamera } from './core/projectCameraPose.js';
import { RigidBody, SpringJoint, PhysicsWorld, NEUTRAL_WATER_MASS_KG } from './physics/physicsWorld.js';
import {
  CustomTechRegistry,
  LiteRayTech,
  AstraSRTech,
  ChronoFrameTech,
  HyperOptTech,
  SimpleFlagTech,
  ASTRASR_MODES,
  CHRONOFRAME_MODES
} from './tech/customTech.js';
import { WebGL2Renderer, CUSTOM_MODEL_MESH_TYPE } from './renderer/webgl2Renderer.js';
import { MESH_TYPES } from './renderer/meshFactory.js';
import { MATERIAL_PRESETS, PATTERNS, cloneMaterial } from './renderer/materials.js';
import { EngineProfiler, readJsHeapBytes, serializeSceneToJson } from './tools/engineTools.js';
import { GpuTimer } from './tools/gpuTimer.js';
import { WorldMapManager, BackgroundTrafficManager, MAP_TYPES, MAP_NAMES, TRAFFIC_LOAD_NAMES } from './world/worldMapManager.js';
import { HighResTextureManager, TEXTURE_RES_TIERS, TEXTURE_PRESETS, TEXTURE_LIBRARY } from './assets/textureManager.js';
import { EffectsLibraryManager, EXPLOSION_PRESETS, AMBIENT_VFX_PRESETS } from './library/effectsLibrary.js';
import { SpatialAudioEngine } from './audio/spatialAudio.js';
import { mountAstraSandbox } from './sandbox/builtInSandbox.js';
import {
  ANIM_MODES,
  AnimationController,
  loadModelFromFile,
  getBuiltInSampleModel,
  parseObjModel,
  parseFbxModel,
  parseJsonModel
} from './models/modelLoader.js';

export {
  MESH_TYPES,
  CUSTOM_MODEL_MESH_TYPE,
  MATERIAL_PRESETS,
  MAP_TYPES,
  MAP_NAMES,
  TRAFFIC_LOAD_NAMES,
  ASTRASR_MODES,
  CHRONOFRAME_MODES,
  TEXTURE_RES_TIERS,
  TEXTURE_PRESETS,
  TEXTURE_LIBRARY,
  EXPLOSION_PRESETS,
  AMBIENT_VFX_PRESETS,
  ANIM_MODES,
  NEUTRAL_WATER_MASS_KG,
  cloneMaterial,
  serializeSceneToJson,
  parseObjModel,
  parseFbxModel,
  parseJsonModel,
  mountAstraSandbox
};

function materialSoundClassForPreset(presetIndex) {
  const mat = MATERIAL_PRESETS[presetIndex];
  if (!mat) return 0;
  if (mat.metallic > 0.7 && mat.roughness < 0.4) return 0; // Mirror / Gold -> Metal Bell
  if (mat.transmission > 0.4 || mat.key === 'ruby' || mat.key === 'hologram') return 1; // Glass / Diamond / Ruby -> Crystal
  if (mat.key === 'marble') return 2; // Marble -> Stone
  return 3; // Ceramic / Carbon -> Matte Knock
}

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
    return (this.meshType === MESH_TYPES.CUBE ? 0.68 : 0.68) * s;
  }
}

export class AstraForgeEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is required for AstraForge 3D Engine.');
    this.gl = gl;

    // Dual-Version Core State ('3.0.0' or '2.1.0')
    this.engineVersion = '3.0.0';
    // Adaptive Platform ('mobile' or 'pc')
    const isLikelyMobile = (window.innerWidth < 860) || ('ontouchstart' in window && window.innerWidth < 1024);
    this.platformMode = isLikelyMobile ? 'mobile' : 'pc';

    this.entities = [];
    this.nextId = 1;
    this.projectCamera = null;
    this.physics = new PhysicsWorld();
    this.worldMap = new WorldMapManager();
    this.trafficManager = new BackgroundTrafficManager();
    this.renderer = new WebGL2Renderer(gl);
    this.textureManager = new HighResTextureManager(gl);
    this.effectsLibrary = new EffectsLibraryManager();
    this.audio = new SpatialAudioEngine();
    this.animController = new AnimationController();
    this.profiler = new EngineProfiler();
    this.gpuTimer = new GpuTimer(gl);
    this._lastProfilerFrameStart = null;
    this.techRegistry = new CustomTechRegistry();

    this.liteRay = new LiteRayTech();
    this.astraSR = new AstraSRTech();
    this.chronoFrame = new ChronoFrameTech();
    this.hyperOpt = new HyperOptTech();
    this.nanoGI = new SimpleFlagTech('nanogi', 'NanoGI™', 'u_NanoGIEnabled', true);
    this.microShadow = new SimpleFlagTech('microshadow', 'MicroShadow™', 'u_MicroShadowEnabled', true);

    this.techRegistry.register(this.liteRay);
    this.techRegistry.register(this.astraSR);
    this.techRegistry.register(this.chronoFrame);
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

    // Desktop PC WASD / QE keyboard state
    this.keysDown = new Set();

    this.currentWeightKg = 2.5;
    this.currentMaterialIndex = 0;
    this.loadedModelInfo = null;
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

  /**
   * Switches live between Engine v2.1.0 (Classic Core) and Engine v3.0.0 (Unified Next-Gen Core)!
   */
  setEngineVersion(versionStr) {
    this.engineVersion = versionStr === '2.1.0' ? '2.1.0' : '3.0.0';
    const isV3 = this.engineVersion === '3.0.0';
    this.physics.fluxPhysEnabled = isV3;
    if (!isV3) {
      this.physics.windEnabled = false;
      if (this.hero && this.hero.meshType === CUSTOM_MODEL_MESH_TYPE) {
        this.setHeroShape(MESH_TYPES.CUBE);
      }
      this.animController.playing = false;
    } else {
      this.animController.playing = true;
    }
    this.renderer.hasHistory = false;
    this.physics.wakeAll();
  }

  setPlatformMode(mode) {
    this.platformMode = mode === 'mobile' ? 'mobile' : 'pc';
    if (this.platformMode === 'mobile') {
      this.hyperOpt.setEnabled(true);
      this.camera.fov = 50;
    } else {
      this.camera.fov = 46;
    }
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
    this.trafficManager.rebuildActors(this.worldMap.currentMap, this.physics.floorY);
    this.audio.setEnvironmentReverb(this.worldMap.currentMap);
    if (mapType !== MAP_TYPES.STUDIO) {
      if (this.camera.distance < 6.4) this.camera.distance = 6.8;
      if (this.camera.pitch < 0.36) this.camera.pitch = 0.38;
    }
    this.physics.wakeAll();
  }

  setTrafficLoadLevel(level) {
    this.trafficManager.loadLevel = Math.max(0, Math.min(3, level | 0));
    this.trafficManager.rebuildActors(this.worldMap.currentMap, this.physics.floorY);
  }

  setTrafficLevel(level) {
    this.setTrafficLoadLevel(level);
  }

  get heroMatIndex() {
    return this.currentMaterialIndex;
  }

  get touchDragsObject() {
    return this.touchMode === 'object';
  }

  set touchDragsObject(v) {
    this.touchMode = v ? 'object' : 'camera';
  }

  resetViewAndObject() {
    this.camera.yaw = 0.48;
    this.camera.pitch = 0.34;
    this.camera.distance = this.worldMap.currentMap === MAP_TYPES.STUDIO ? 4.15 : 6.8;
    this.setHeroScale(1.0);
    this.resetHeroToCenter();
  }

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
    if (meshType !== CUSTOM_MODEL_MESH_TYPE) {
      this.loadedModelInfo = null;
    }
    const physShape = meshType === CUSTOM_MODEL_MESH_TYPE ? MESH_TYPES.CONE : meshType;
    const wasKin = this.hero.rigidBody.isKinematic;
    this.hero.rigidBody.configureShapeAndMass(physShape, this.currentWeightKg, this.hero.scale.x);
    this.hero.rigidBody.setKinematic(wasKin);
    this.hero.rigidBody.wakeUp();
  }

  async loadCustomModelFile(file) {
    const meshData = await loadModelFromFile(file);
    this._applyLoadedModelData(meshData, file.name);
    return this.loadedModelInfo;
  }

  async loadSampleModel(kind, displayName) {
    const meshData = await getBuiltInSampleModel(kind);
    this._applyLoadedModelData(meshData, displayName || kind);
    return this.loadedModelInfo;
  }

  _applyLoadedModelData(meshData, label) {
    this.renderer.setCustomHeroMesh(meshData);
    this.hero.meshType = CUSTOM_MODEL_MESH_TYPE;
    const wasKin = this.hero.rigidBody.isKinematic;
    this.hero.rigidBody.configureShapeAndMass(MESH_TYPES.CONE, this.currentWeightKg, this.hero.scale.x);
    this.hero.rigidBody.setKinematic(wasKin);
    this.animController.setClips(meshData.animations || []);
    this.loadedModelInfo = {
      name: label,
      format: meshData.format,
      vertices: meshData.vertexCount,
      triangles: meshData.triangleCount,
      animClips: (meshData.animations || []).length
    };
  }

  setHeroMaterial(presetIndex) {
    this.currentMaterialIndex = presetIndex;
    this.hero.material = cloneMaterial(MATERIAL_PRESETS[presetIndex]);
    if (this.hero.rigidBody) {
      this.hero.rigidBody.materialSoundClass = materialSoundClassForPreset(presetIndex);
      // Adjust physical surface hardness & static friction per material for FluxPhys™!
      if (presetIndex === 0 || presetIndex === 1) {
        this.hero.rigidBody.surfaceHardness = 0.96;
        this.hero.rigidBody.staticFriction = 0.42;
      } else if (presetIndex === 2 || presetIndex === 3) {
        this.hero.rigidBody.surfaceHardness = 0.98;
        this.hero.rigidBody.staticFriction = 0.38;
      } else if (presetIndex === 4) {
        this.hero.rigidBody.surfaceHardness = 0.88;
        this.hero.rigidBody.staticFriction = 0.68;
      } else {
        this.hero.rigidBody.surfaceHardness = 0.65;
        this.hero.rigidBody.staticFriction = 0.78;
      }
    }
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
    this.animController.baseScale = sc;
    const wasKin = this.hero.rigidBody.isKinematic;
    const physShape = this.hero.meshType === CUSTOM_MODEL_MESH_TYPE ? MESH_TYPES.CONE : this.hero.meshType;
    this.hero.rigidBody.configureShapeAndMass(physShape, this.currentWeightKg, sc);
    this.hero.rigidBody.setKinematic(wasKin);
  }

  setGravity(enabled) {
    this.physics.gravityEnabled = enabled;
    this.hero.rigidBody.setKinematic(!enabled);
    if (!enabled) {
      this.hero.position.set(0, 0.15, 0);
      this.hero.rigidBody.position.copyFrom(this.hero.position);
    } else {
      const physShape = this.hero.meshType === CUSTOM_MODEL_MESH_TYPE ? MESH_TYPES.CONE : this.hero.meshType;
      this.hero.rigidBody.configureShapeAndMass(physShape, this.currentWeightKg, this.hero.scale.x);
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
      const shape = this._spawnIdx % 6;
      const matIdx = this._spawnIdx % MATERIAL_PRESETS.length;
      const mat = cloneMaterial(MATERIAL_PRESETS[matIdx]);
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
      rb.materialSoundClass = materialSoundClassForPreset(matIdx);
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

  /**
   * Triggers a full realistic multi-effect 3D explosion (Fireball + Shockwave + Sparks + Smoke +
   * Dynamic Point-Light + Physics Blast Wave + Camera Shake + 3D Detonation Audio)!
   */
  triggerRealisticExplosion(type = this.effectsLibrary.selectedExplosionType, customOrigin = null) {
    let preset = null;
    if (typeof type === 'string') {
      preset = EXPLOSION_PRESETS.find((p) => p.key === type);
    } else {
      preset = EXPLOSION_PRESETS[type | 0];
    }
    if (!preset) preset = EXPLOSION_PRESETS[0];

    if (!this.physics.gravityEnabled) {
      this.setGravity(true);
    }
    const origin = customOrigin || {
      x: this.hero ? this.hero.position.x * 0.35 : 0,
      y: Math.max(this.physics.floorY + 0.18, (this.hero ? this.hero.position.y : 0) - 0.35),
      z: this.hero ? this.hero.position.z * 0.35 : 0
    };
    this.effectsLibrary.triggerExplosion(origin, preset.id, 1.0);
    this.physics.triggerExplosionImpulse([origin.x, origin.y - 0.35, origin.z], preset.blastRadius, preset.impulse);
    if (this.engineVersion === '3.0.0') {
      this.audio.triggerExplosionSound(origin, preset.id, preset.id === 3 ? 1.35 : 1.0);
    }
    return preset;
  }

  applyGraphicsPreset(preset) {
    if (preset === 'low') {
      this.liteRay.enabled = false;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.62);
      this.astraSR.setMode(4); // Performance 50%
      this.nanoGI.enabled = false;
      this.microShadow.enabled = false;
      this.renderer.forcedLodOffset = 2;
    } else if (preset === 'medium') {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.76);
      this.astraSR.setMode(3); // Balanced 58%
      this.nanoGI.enabled = true;
      this.microShadow.enabled = false;
      this.renderer.forcedLodOffset = 1;
    } else if (preset === 'high') {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(true);
      this.hyperOpt.setManualMaxScale(0.88);
      this.astraSR.setMode(2); // Quality 67%
      this.nanoGI.enabled = true;
      this.microShadow.enabled = true;
      this.renderer.forcedLodOffset = 0;
    } else {
      this.liteRay.enabled = true;
      this.hyperOpt.setEnabled(false);
      this.hyperOpt.setManualMaxScale(1.0);
      this.astraSR.setMode(0); // Native 100%
      this.nanoGI.enabled = true;
      this.microShadow.enabled = true;
      this.renderer.forcedLodOffset = 0;
    }
  }

  onPointerDrag(dx, dy, forceCamera = false) {
    if (!forceCamera && this.touchMode === 'object') {
      this.spinVelY = dx * 0.34;
      this.spinVelX = dy * 0.34;
    } else {
      this.camera.yaw -= dx * 0.0065;
      this.camera.pitch = Math.max(-0.18, Math.min(1.42, this.camera.pitch + dy * 0.0065));
    }
  }

  onZoom(deltaFactor) {
    this.camera.distance = Math.max(1.50, Math.min(28.0, this.camera.distance * deltaFactor));
  }

  _updateDesktopWasdCamera(dt) {
    if (this.keysDown.size === 0) return;
    const speed = (this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 11.5 : 5.5) * dt;
    const fwdX = -Math.sin(this.camera.yaw);
    const fwdZ = -Math.cos(this.camera.yaw);
    const rightX = Math.cos(this.camera.yaw);
    const rightZ = -Math.sin(this.camera.yaw);

    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) {
      this.camera.target.x += fwdX * speed;
      this.camera.target.z += fwdZ * speed;
    }
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) {
      this.camera.target.x -= fwdX * speed;
      this.camera.target.z -= fwdZ * speed;
    }
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) {
      this.camera.target.x += rightX * speed;
      this.camera.target.z += rightZ * speed;
    }
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) {
      this.camera.target.x -= rightX * speed;
      this.camera.target.z -= rightZ * speed;
    }
    if (this.keysDown.has('KeyE')) this.camera.target.y += speed * 0.75;
    if (this.keysDown.has('KeyQ')) this.camera.target.y = Math.max(-1.0, this.camera.target.y - speed * 0.75);
  }

  get heroEntity() {
    return this.hero;
  }

  step(dt, presentAlpha=1) {
    const frameStart=performance.now();
    const frameInterval=this._lastProfilerFrameStart === null ? 0 : (frameStart-this._lastProfilerFrameStart)/1000;
    this._lastProfilerFrameStart=frameStart;
    this.elapsedSec += dt;
    this._updateDesktopWasdCamera(dt);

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

    // AnimGraph™ Keyframe & Skeletal Wave Animation (active in v3.0.0)
    if (this.engineVersion === '3.0.0') {
      this.animController.update(this.hero, dt, this.physics.floorY, this.physics.gravityEnabled);
    } else {
      this.animController.gpuWaveAmp = 0;
    }

    if (this.hero.rigidBody.isKinematic) {
      const animDrivingTransform = this.engineVersion === '3.0.0' &&
        this.animController.playing &&
        this.animController.mode > 0 &&
        this.animController.mode !== 4;

      if (!animDrivingTransform) {
        let wy = this.spinVelY;
        const wx = this.spinVelX;
        if (this.autoRotate && Math.abs(wy) < 0.85 && Math.abs(wx) < 0.35) wy += 0.72;
        if (Math.abs(wy) > 1e-4 || Math.abs(wx) > 1e-4) {
          this._qYaw.setAxisAngle(0, 1, 0, wy * dt);
          this._qPitch.setAxisAngle(1, 0, 0, wx * dt);
          this.hero.rotation.mulLeft(this._qYaw);
          this.hero.rotation.mulLeft(this._qPitch);
        }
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

    if (this.physics.fixedStepEnabled) this.physics.advance(dt, this.elapsedSec);
    else this.physics.step(dt, this.elapsedSec);
    for (const e of this.entities) {
      if (e.rigidBody && !e.rigidBody.isKinematic) {
        e.position.copyFrom(e.rigidBody.position);
        e.rotation.copyFrom(e.rigidBody.rotation);
      }
    }
    if (this.projectAnimation) this.projectAnimation.update(dt);
    // Evaluate after simulation, before computing the view and rendering this frame.
    if (this.projectCamera) updateProjectCamera(this.camera, this.projectCamera);
    this.trafficManager.update(dt, this.elapsedSec);
    this.effectsLibrary.update(dt, this);

    const dpr = Math.min(window.devicePixelRatio || 1, this.platformMode === 'mobile' ? 1.75 : 2.0);
    const sw = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const sh = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== sw || this.canvas.height !== sh) {
      this.canvas.width = sw;
      this.canvas.height = sh;
    }

    const cp = Math.cos(this.camera.pitch), sp = Math.sin(this.camera.pitch);
    const cy = Math.cos(this.camera.yaw), sy = Math.sin(this.camera.yaw);
    const shk = this.effectsLibrary.shakeOffset;
    this.camera.position.set(
      this.camera.target.x + this.camera.distance * cp * sy + shk[0],
      this.camera.target.y + this.camera.distance * sp + shk[1],
      this.camera.target.z + this.camera.distance * cp * cy + shk[2]
    );
    this.camera.view.lookAt(this.camera.position, this.camera.target, new Vec3(0, 1, 0));
    this.camera.proj.perspective(this.camera.fov, sw / Math.max(1, sh), 0.12, 160.0);
    Mat4.multiply(this.camera.proj, this.camera.view, this.camera.vp);
    this.camera.vp.invert(this.camera.invVP);

    // Update EchoWave™ 3D Spatial Audio Listener & Drain Physical Collision Acoustics
    if (this.engineVersion === '3.0.0' && this.audio.enabled) {
      this.audio.updateListener(this.camera.position, this.camera.target);
      for (let i = 0; i < this.physics.impactEvents.length; i++) {
        this.audio.playImpact3D(this.physics.impactEvents[i]);
      }
    }

    this.techRegistry.updateAll(this, dt);
    const techMs =
      this.liteRay.lastCpuMs +
      this.hyperOpt.lastCpuMs +
      this.astraSR.lastCpuMs +
      this.chronoFrame.lastCpuMs +
      this.trafficManager.lastCpuMs;

    const gpuMs=this.gpuTimer.poll();
    this.gpuTimer.begin();
    let generated;
    try { generated=this.renderer.render(this, sw, sh, presentAlpha); }
    finally { this.gpuTimer.end(); }
    const mainThreadWallMs=performance.now()-frameStart;
    this.profiler.recordWork(mainThreadWallMs,gpuMs,readJsHeapBytes(performance));
    this.profiler.record(
      frameInterval,
      this.physics.lastStepMs,
      techMs,
      this.renderer.lastDrawCalls,
      this.renderer.lastTriangles,
      this.renderer.fboW,
      this.renderer.fboH
    );
    return generated;
  }
}
