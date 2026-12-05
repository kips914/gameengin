/**
 * AstraForge 3D Mobile Engine — Large-Scale 72m World Map Manager & Moving Background Traffic System (v2.1)
 *  - 5 Large 3D Maps: Студия, Дома (Деревня), Большой Город (50+ небоскрёбов + эстакады), Рампы, Кибер-Мегаполис
 *  - BackgroundTrafficManager: Moving boulevard cars, buses, elevated monorail sky-trains & flying drones
 *    with 4 selectable GPU/CPU load levels (0 / 54 / 140 / 280 moving 3D objects!)
 */
import { Vec3, Quat, Mat4 } from '../core/math3d.js';
import { PATTERNS } from '../renderer/materials.js';
import { StaticBatchBuilder, MESH_TYPES } from '../renderer/meshFactory.js';
import { StaticBoxCollider } from '../physics/physicsWorld.js';

export const MAP_TYPES = {
  STUDIO: 0,
  VILLAGE: 1,
  CITY: 2,
  PARKOUR: 3,
  CYBER: 4
};

export const MAP_NAMES = [
  'Студия (Полигон)',
  'Дома (Деревня)',
  'Большой Город',
  'Рампы (Паркур)',
  'Кибер-Мегаполис'
];

export const TRAFFIC_LOAD_NAMES = [
  'Выкл (0)',
  'Обычный (54)',
  'Плотный (140)',
  'Экстрим (280)'
];

function makeMat(albedo, metallic, roughness, patternType = PATTERNS.SOLID, clearcoat = 0.0, emissive = [0, 0, 0]) {
  return {
    name: 'MapMat',
    albedo,
    metallic,
    roughness,
    transmission: 0.0,
    ior: 1.5,
    clearcoat,
    emissive,
    patternType
  };
}

export class BackgroundTrafficManager {
  constructor() {
    this.loadLevel = 1; // 0=Off, 1=54, 2=140, 3=280
    this.actors = [];
    this.lastCpuMs = 0;

    const carPalette = [
      [0.92, 0.18, 0.22],
      [0.98, 0.76, 0.12],
      [0.16, 0.56, 0.96],
      [0.92, 0.94, 0.97],
      [0.15, 0.86, 0.54],
      [0.88, 0.36, 0.12]
    ];
    this.carMats = carPalette.map((c) => makeMat(c, 0.45, 0.32, PATTERNS.SOLID, 0.55, [c[0] * 0.18, c[1] * 0.18, c[2] * 0.18]));

    const dronePalette = [
      [0.12, 0.88, 1.00],
      [1.00, 0.24, 0.72],
      [1.00, 0.68, 0.16],
      [0.35, 0.96, 0.48]
    ];
    this.droneMats = dronePalette.map((c) => makeMat([0.18, 0.22, 0.28], 0.65, 0.28, PATTERNS.SOLID, 0.0, [c[0] * 0.95, c[1] * 0.95, c[2] * 0.95]));
    this.trainMat = makeMat([0.84, 0.90, 0.98], 0.70, 0.22, PATTERNS.SOLID, 0.4, [0.18, 0.62, 0.95]);
  }

  rebuildActors(mapType, floorY) {
    this.actors = [];
    if (this.loadLevel === 0) return;

    const targetCount = this.loadLevel === 1 ? 54 : this.loadLevel === 2 ? 140 : 280;
    const boulevards = [-19.5, -10.5, 10.5, 19.5];

    for (let i = 0; i < targetCount; i++) {
      const a = {
        meshType: MESH_TYPES.CUBE,
        material: this.carMats[0],
        motionKind: 0,
        laneCoord: 0,
        travelPos: 0,
        speed: 0,
        baseHeight: 0,
        orbitRadius: 8,
        orbitPhase: 0,
        position: new Vec3(),
        rotation: new Quat(),
        scale: new Vec3(1, 1, 1),
        modelMatrix: new Mat4()
      };

      if (mapType === MAP_TYPES.CITY || mapType === MAP_TYPES.CYBER) {
        const bucket = i % 10;
        if (bucket < 5) {
          const alongX = (i % 2 === 0);
          a.motionKind = alongX ? 0 : 1;
          const roadCenter = boulevards[((i / 2) | 0) % boulevards.length];
          const dirSign = (((i / 4) | 0) % 2 === 0) ? 1 : -1;
          a.laneCoord = roadCenter + dirSign * 0.68;
          a.travelPos = -28 + ((i * 7.3) % 56);
          a.speed = dirSign * (4.2 + (i % 5) * 1.15);
          const isBus = (i % 7 === 0);
          a.meshType = isBus ? MESH_TYPES.CAPSULE : MESH_TYPES.CUBE;
          a.material = this.carMats[i % this.carMats.length];
          a.baseHeight = floorY + (isBus ? 0.30 : 0.19);
          if (alongX) a.scale.set(isBus ? 0.85 : 0.52, isBus ? 0.28 : 0.19, 0.26);
          else a.scale.set(0.26, isBus ? 0.28 : 0.19, isBus ? 0.85 : 0.52);
        } else if (bucket === 5) {
          a.motionKind = 3;
          const dirSign = (i % 2 === 0) ? 1 : -1;
          a.laneCoord = (i % 2 === 0) ? -10.5 : 10.5;
          a.travelPos = -30 + ((i * 9.5) % 60);
          a.speed = dirSign * 8.5;
          a.baseHeight = floorY + 3.72;
          a.meshType = MESH_TYPES.CAPSULE;
          a.material = this.trainMat;
          a.scale.set(1.35, 0.26, 0.28);
        } else {
          a.motionKind = 2;
          const sp = i % 3;
          a.meshType = sp === 0 ? MESH_TYPES.TORUS : sp === 1 ? MESH_TYPES.CONE : MESH_TYPES.SPHERE;
          a.material = this.droneMats[i % this.droneMats.length];
          a.orbitRadius = 5.2 + (i % 9) * 2.35;
          a.orbitPhase = i * 0.85;
          a.speed = (i % 2 === 0 ? 1 : -1) * (0.32 + (i % 5) * 0.09);
          a.baseHeight = floorY + 2.6 + (i % 7) * 1.10;
          const sc = (i % 11 === 0) ? 0.65 : 0.34;
          a.scale.set(sc, sc * 0.55, sc);
        }
      } else {
        if (i % 3 === 0 && mapType === MAP_TYPES.VILLAGE) {
          a.motionKind = 2;
          a.meshType = MESH_TYPES.CUBE;
          a.material = this.carMats[i % this.carMats.length];
          a.orbitRadius = 11.5;
          a.orbitPhase = i * 0.62;
          a.speed = (i % 2 === 0 ? 1 : -1) * 0.36;
          a.baseHeight = floorY + 0.20;
          a.scale.set(0.32, 0.20, 0.52);
        } else {
          a.motionKind = 4;
          a.meshType = i % 6;
          a.material = (i % 2 === 0) ? this.droneMats[i % this.droneMats.length] : this.carMats[i % this.carMats.length];
          a.orbitRadius = 5.4 + (i % 10) * 2.15;
          a.orbitPhase = i * 0.77;
          a.speed = (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 6) * 0.08);
          a.baseHeight = floorY + 1.4 + (i % 7) * 0.95;
          const sc = 0.34 + (i % 3) * 0.10;
          a.scale.set(sc, sc, sc);
        }
      }
      this.actors.push(a);
    }
    this.update(0.016, 0);
  }

  update(dt, elapsedSec) {
    const t0 = performance.now();
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.motionKind === 0 || a.motionKind === 3) {
        a.travelPos += a.speed * dt;
        if (a.travelPos > 30) a.travelPos -= 60;
        if (a.travelPos < -30) a.travelPos += 60;
        a.position.set(a.travelPos, a.baseHeight, a.laneCoord);
        if (a.motionKind === 3) a.rotation.setAxisAngle(0, 0, 1, Math.PI * 0.5);
        else a.rotation.identity();
      } else if (a.motionKind === 1) {
        a.travelPos += a.speed * dt;
        if (a.travelPos > 30) a.travelPos -= 60;
        if (a.travelPos < -30) a.travelPos += 60;
        a.position.set(a.laneCoord, a.baseHeight, a.travelPos);
        a.rotation.identity();
      } else if (a.motionKind === 2) {
        a.orbitPhase += a.speed * dt;
        const x = Math.cos(a.orbitPhase) * a.orbitRadius;
        const z = Math.sin(a.orbitPhase) * a.orbitRadius;
        const bob = a.baseHeight > 0 ? Math.sin(elapsedSec * 2.4 + i) * 0.22 : 0;
        a.position.set(x, a.baseHeight + bob, z);
        const yaw = -a.orbitPhase + (a.speed > 0 ? 0 : Math.PI);
        a.rotation.setAxisAngle(0, 1, 0, yaw);
      } else {
        a.orbitPhase += a.speed * dt;
        const x = Math.cos(a.orbitPhase) * a.orbitRadius;
        const z = Math.sin(a.orbitPhase) * a.orbitRadius;
        const y = a.baseHeight + Math.sin(elapsedSec * 1.9 + i * 0.7) * 0.38;
        a.position.set(x, y, z);
        a.rotation.setAxisAngle(0.577, 0.577, 0.577, elapsedSec * 1.8 + i);
      }
      a.modelMatrix.setTRS(a.position, a.rotation, a.scale);
    }
    this.lastCpuMs = performance.now() - t0;
  }
}

export class WorldMapManager {
  constructor() {
    this.currentMap = MAP_TYPES.STUDIO;
    this.mapBatches = [];
    this.mapProxies = [];
  }

  /** Prepare CPU geometry and colliders without touching the current map. */
  prepareMap(mapType, floorY) {
    // The staging object inherits the same builders, including any overrides,
    // but owns its arrays so a failed build cannot clear the visible map.
    const staged=Object.create(this);
    staged.currentMap=Math.max(0, Math.min(4, mapType | 0));
    staged.mapBatches=[];
    staged.mapProxies=[];
    const physics={floorY,staticColliders:[],arenaBounds:0};
    let floorMaterial, sunElevationDeg;
    if (staged.currentMap === MAP_TYPES.STUDIO) {
      physics.arenaBounds = 5.5;
      floorMaterial = makeMat([0.24, 0.26, 0.31], 0.06, 0.48, PATTERNS.CHECKER_FLOOR);
      sunElevationDeg = 52;
      staged._buildStudioRing(floorY);
    } else if (staged.currentMap === MAP_TYPES.VILLAGE) {
      physics.arenaBounds = 18.0;
      floorMaterial = makeMat([0.22, 0.50, 0.20], 0.0, 0.78, PATTERNS.GRASS_PATH);
      sunElevationDeg = 46;
      staged._buildVillage(floorY, physics);
    } else if (staged.currentMap === MAP_TYPES.CITY) {
      physics.arenaBounds = 22.0;
      floorMaterial = makeMat([0.16, 0.17, 0.21], 0.04, 0.52, PATTERNS.CITY_ROAD);
      sunElevationDeg = 40;
      staged._buildLargeCity(floorY, physics);
    } else if (staged.currentMap === MAP_TYPES.PARKOUR) {
      physics.arenaBounds = 16.0;
      floorMaterial = makeMat([0.24, 0.26, 0.31], 0.06, 0.48, PATTERNS.CHECKER_FLOOR);
      sunElevationDeg = 55;
      staged._buildParkour(floorY, physics);
    } else {
      physics.arenaBounds = 22.0;
      floorMaterial = makeMat([0.07, 0.08, 0.13], 0.35, 0.22, PATTERNS.CITY_ROAD, 0.4);
      sunElevationDeg = 14;
      staged._buildLargeCyber(floorY, physics);
    }
    return {currentMap:staged.currentMap,mapBatches:staged.mapBatches,mapProxies:staged.mapProxies,
      staticColliders:physics.staticColliders,arenaBounds:physics.arenaBounds,floorMaterial,sunElevationDeg};
  }

  buildMap(mapType, engine) {
    const prepared=this.prepareMap(mapType,engine.physics.floorY);
    // All CPU-side work succeeded: publish the new arrays before freeing old GPU
    // batches. GPU map meshes are still uploaded lazily by the renderer.
    const previous={currentMap:this.currentMap,mapBatches:this.mapBatches,mapProxies:this.mapProxies,
      staticColliders:engine.physics.staticColliders,arenaBounds:engine.physics.arenaBounds,
      floorMaterial:engine.floor.material,sunElevationDeg:engine.sunElevationDeg,
      sunDir:engine.sunDir ? [engine.sunDir.x,engine.sunDir.y,engine.sunDir.z] : null,
      satelliteVisibility:engine.satellites.map(s=>s.visible)};
    try {
      this.currentMap=prepared.currentMap;
      this.mapBatches=prepared.mapBatches;
      this.mapProxies=prepared.mapProxies;
      engine.physics.staticColliders=prepared.staticColliders;
      engine.physics.arenaBounds=prepared.arenaBounds;
      engine.floor.material=prepared.floorMaterial;
      engine.sunElevationDeg=prepared.sunElevationDeg;
      for (const satellite of engine.satellites) satellite.visible=prepared.currentMap===MAP_TYPES.STUDIO;
      engine.updateSun();
    } catch(error) {
      this.currentMap=previous.currentMap;
      this.mapBatches=previous.mapBatches;
      this.mapProxies=previous.mapProxies;
      engine.physics.staticColliders=previous.staticColliders;
      engine.physics.arenaBounds=previous.arenaBounds;
      engine.floor.material=previous.floorMaterial;
      engine.sunElevationDeg=previous.sunElevationDeg;
      if(previous.sunDir && engine.sunDir) {
        [engine.sunDir.x,engine.sunDir.y,engine.sunDir.z]=previous.sunDir;
      }
      engine.satellites.forEach((satellite,index)=>{satellite.visible=previous.satelliteVisibility[index];});
      throw error;
    }
    for (const batch of previous.mapBatches) if (batch.gpuMesh) batch.gpuMesh.destroy(engine.gl);
  }

  _addBatch(builder, material) {
    if (builder.isEmpty()) return;
    this.mapBatches.push({ meshData: builder.toData(), gpuMesh: null, material });
  }

  _buildStudioRing(fy) {
    const pylons = new StaticBatchBuilder();
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI * 2) / 12;
      const px = Math.cos(ang) * 18.0;
      const pz = Math.sin(ang) * 18.0;
      const h = 2.2 + (i % 3) * 1.1;
      pylons.addBox(px, fy + h, pz, 0.55, h, 0.55, 0);
    }
    this._addBatch(pylons, makeMat([0.22, 0.28, 0.38], 0.05, 0.55));
  }

  _buildVillage(fy, physics) {
    const walls = new StaticBatchBuilder();
    const roofs = new StaticBatchBuilder();
    const wood = new StaticBatchBuilder();
    const foliage = new StaticBatchBuilder();
    const glass = new StaticBatchBuilder();

    const houses = [
      [-3.8, -3.6, 0.95, 0.80, 0.86],
      [ 3.8, -3.6, 1.05, 0.86, 0.84],
      [-3.9,  3.6, 0.90, 0.76, 0.92],
      [ 3.9,  3.6, 1.00, 0.84, 0.88],
      [ 0.0, -5.2, 1.35, 0.98, 0.88],
      [-5.6,  0.0, 0.88, 0.78, 1.05],
      [ 5.6,  0.0, 0.92, 0.82, 1.02],
      [-14.5, -7.5, 1.45, 1.15, 1.25],
      [ 14.5, -7.5, 1.40, 1.10, 1.20],
      [-14.5,  7.5, 1.35, 1.05, 1.30],
      [ 14.5,  7.5, 1.50, 1.20, 1.25],
      [ -7.5, -15.0, 1.55, 1.25, 1.15],
      [  7.5, -15.0, 1.35, 1.08, 1.20],
      [ -7.5,  15.0, 1.40, 1.12, 1.22],
      [  7.5,  15.0, 1.45, 1.18, 1.18],
      [  0.0, -17.5, 1.10, 2.45, 1.10]
    ];

    for (let i = 0; i < houses.length; i++) {
      const [hx, hz, wx, wy, wz] = houses[i];
      const cy = fy + wy;
      walls.addBox(hx, cy, hz, wx, wy, wz, 0);
      physics.staticColliders.push(new StaticBoxCollider(hx, cy, hz, wx, wy, wz, 0, 0.42, 0.52));

      const roofBaseY = fy + wy * 2.0;
      const roofH = i === 15 ? 1.35 : 0.78;
      roofs.addPitchedRoof(hx, roofBaseY, hz, wx + 0.16, roofH, wz + 0.16);
      wood.addBox(hx + wx * 0.48, roofBaseY + roofH * 0.68, hz - wz * 0.3, 0.14, 0.32, 0.14, 0);

      const faceSign = hz < 0 ? 1 : -1;
      const fz = hz + faceSign * (wz + 0.02);
      wood.addBox(hx, fy + 0.40, fz, 0.24, 0.40, 0.04, 0);
      glass.addBox(hx - wx * 0.50, fy + wy * 1.10, fz, 0.21, 0.22, 0.04, 0);
      glass.addBox(hx + wx * 0.50, fy + wy * 1.10, fz, 0.21, 0.22, 0.04, 0);

      if (i < 6) this.mapProxies.push([hx, cy + 0.2, hz, Math.max(wx, wy) * 1.05, 0.92, 0.76, 0.58]);
    }

    for (let t = 0; t < 36; t++) {
      let tx, tz;
      if (t < 8) {
        const ang = t * Math.PI * 0.25 + 0.35;
        tx = Math.cos(ang) * 7.8; tz = Math.sin(ang) * 7.8;
      } else {
        const ang = ((t - 8) * Math.PI * 2) / 28;
        const rad = 21.5 + (t % 3) * 2.4;
        tx = Math.cos(ang) * rad; tz = Math.sin(ang) * rad;
      }
      const sc = t < 8 ? 1.0 : 1.45;
      wood.addBox(tx, fy + 0.45 * sc, tz, 0.14 * sc, 0.45 * sc, 0.14 * sc, 0);
      foliage.addCone(tx, fy + 0.75 * sc, tz, 0.68 * sc, 1.25 * sc, 8);
      foliage.addCone(tx, fy + 1.45 * sc, tz, 0.50 * sc, 1.05 * sc, 8);
    }

    this._addBatch(walls, makeMat([0.94, 0.89, 0.78], 0.0, 0.72));
    this._addBatch(roofs, makeMat([0.78, 0.26, 0.18], 0.0, 0.62));
    this._addBatch(wood, makeMat([0.42, 0.25, 0.14], 0.0, 0.80));
    this._addBatch(foliage, makeMat([0.16, 0.54, 0.22], 0.0, 0.74));
    this._addBatch(glass, makeMat([0.98, 0.86, 0.48], 0.2, 0.2, PATTERNS.SOLID, 0.0, [0.90, 0.68, 0.26]));
  }

  _buildLargeCity(fy, physics) {
    const glassTowers = new StaticBatchBuilder();
    const stoneTowers = new StaticBatchBuilder();
    const bridgesAndCurbs = new StaticBatchBuilder();

    const blockCenters = [-24.8, -15.0, -5.2, 5.2, 15.0, 24.8];
    let bIdx = 0;

    for (const bx of blockCenters) {
      for (const bz of blockCenters) {
        const dist = Math.hypot(bx, bz);
        bridgesAndCurbs.addBox(bx, fy + 0.07, bz, 3.35, 0.07, 3.35, 0);

        const subCount = dist < 18.0 ? 2 : 1;
        for (let s = 0; s < subCount; s++) {
          bIdx++;
          const ox = subCount === 2 ? (s === 0 ? -1.15 : 1.15) : 0;
          const oz = subCount === 2 ? (bIdx % 2 === 0 ? -0.95 : 0.95) : 0;
          const tx = bx + ox, tz = bz + oz;
          const hx = subCount === 2 ? 0.95 + (bIdx % 3) * 0.18 : 1.85;
          const hz = subCount === 2 ? 0.95 + ((bIdx + 1) % 3) * 0.18 : 1.85;
          const hy = 1.65 + (bIdx % 5) * 0.72 + (dist > 12 ? 1.35 : 0);
          const cy = fy + hy;

          const target = bIdx % 2 === 0 ? glassTowers : stoneTowers;
          target.addBox(tx, cy, tz, hx, hy, hz, 0);
          target.addBox(tx, fy + hy * 2 + 0.22, tz, hx * 0.60, 0.22, hz * 0.60, 0);
          if (hy > 3.4) {
            bridgesAndCurbs.addBox(tx, fy + hy * 2 + 0.85, tz, 0.08, 0.65, 0.08, 0);
          }
          if (dist < 23.0) {
            physics.staticColliders.push(new StaticBoxCollider(tx, cy, tz, hx, hy, hz, 0, 0.52, 0.42));
          }
          if (this.mapProxies.length < 4 && dist < 9.0) {
            this.mapProxies.push([tx, fy + 1.6, tz, 1.25, 0.38, 0.58, 0.84]);
          }
        }
      }
    }

    for (const bz of [-10.5, 10.5]) {
      bridgesAndCurbs.addBox(0, fy + 3.35, bz, 30.0, 0.14, 0.55, 0);
      for (let p = -24; p <= 24; p += 12) {
        bridgesAndCurbs.addBox(p, fy + 1.68, bz, 0.22, 1.68, 0.22, 0);
      }
    }

    this._addBatch(bridgesAndCurbs, makeMat([0.46, 0.48, 0.53], 0.0, 0.72));
    this._addBatch(glassTowers, makeMat([0.30, 0.42, 0.58], 0.45, 0.30, PATTERNS.BUILDING_WINDOWS));
    this._addBatch(stoneTowers, makeMat([0.56, 0.53, 0.48], 0.20, 0.48, PATTERNS.BUILDING_WINDOWS));
  }

  _buildParkour(fy, physics) {
    const ramps = new StaticBatchBuilder();
    const platforms = new StaticBatchBuilder();
    const bumpers = new StaticBatchBuilder();

    ramps.addBox(0, fy + 0.42, -2.85, 1.45, 0.16, 1.55, 0.28);
    physics.staticColliders.push(new StaticBoxCollider(0, fy + 0.42, -2.85, 1.45, 0.16, 1.55, 0.28, 0.62, 0.24));
    ramps.addBox(0, fy + 0.42, 2.85, 1.45, 0.16, 1.55, -0.28);
    physics.staticColliders.push(new StaticBoxCollider(0, fy + 0.42, 2.85, 1.45, 0.16, 1.55, -0.28, 0.62, 0.24));

    ramps.addBox(0, fy + 1.05, -9.5, 2.4, 0.22, 2.8, 0.34);
    physics.staticColliders.push(new StaticBoxCollider(0, fy + 1.05, -9.5, 2.4, 0.22, 2.8, 0.34, 0.65, 0.24));
    ramps.addBox(0, fy + 1.05, 9.5, 2.4, 0.22, 2.8, -0.34);
    physics.staticColliders.push(new StaticBoxCollider(0, fy + 1.05, 9.5, 2.4, 0.22, 2.8, -0.34, 0.65, 0.24));

    const steps = [
      [-3.2, 0.0, 1.05, 0.40, 1.25],
      [ 3.2, 0.0, 1.05, 0.65, 1.25],
      [-7.2, 0.0, 1.45, 1.10, 1.85],
      [ 7.2, 0.0, 1.45, 1.10, 1.85]
    ];
    for (const [px, pz, hx, hy, hz] of steps) {
      platforms.addBox(px, fy + hy, pz, hx, hy, hz, 0);
      physics.staticColliders.push(new StaticBoxCollider(px, fy + hy, pz, hx, hy, hz, 0, 0.68, 0.35));
    }

    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI * 2) / 12;
      bumpers.addBox(Math.cos(ang) * 16.5, fy + 2.4, Math.sin(ang) * 16.5, 0.75, 2.4, 0.75, 0);
    }

    const pillars = [[-1.85, -1.35], [1.85, -1.35], [-1.85, 1.35], [1.85, 1.35]];
    for (const [bx, bz] of pillars) {
      bumpers.addBox(bx, fy + 0.55, bz, 0.28, 0.55, 0.28, 0);
      physics.staticColliders.push(new StaticBoxCollider(bx, fy + 0.55, bz, 0.28, 0.55, 0.28, 0, 0.88, 0.22));
    }

    this._addBatch(ramps, makeMat([0.96, 0.58, 0.14], 0.25, 0.38));
    this._addBatch(platforms, makeMat([0.16, 0.58, 0.88], 0.20, 0.45));
    this._addBatch(bumpers, makeMat([0.90, 0.18, 0.32], 0.40, 0.32));
  }

  _buildLargeCyber(fy, physics) {
    const cyberTowers = new StaticBatchBuilder();
    const neonArches = new StaticBatchBuilder();

    const blockCenters = [-24.8, -15.0, -5.2, 5.2, 15.0, 24.8];
    let idx = 0;
    for (const tx of blockCenters) {
      for (const tz of blockCenters) {
        idx++;
        const dist = Math.hypot(tx, tz);
        const hx = 1.55 + (idx % 3) * 0.32;
        const hz = 1.55 + ((idx + 1) % 3) * 0.32;
        const hy = 2.4 + (idx % 5) * 0.92 + (dist > 14 ? 1.6 : 0);
        cyberTowers.addBox(tx, fy + hy, tz, hx, hy, hz, 0);
        if (dist < 22.0) {
          physics.staticColliders.push(new StaticBoxCollider(tx, fy + hy, tz, hx, hy, hz, 0, 0.58, 0.35));
        }
        if (this.mapProxies.length < 4 && dist < 9.0) {
          this.mapProxies.push([tx, fy + 1.5, tz, 1.25, idx % 2 === 0 ? 0.10 : 0.96, idx % 2 === 0 ? 0.92 : 0.18, idx % 2 === 0 ? 1.00 : 0.78]);
        }
      }
    }

    for (const gz of [-5.2, 5.2]) {
      neonArches.addBox(-2.1, fy + 1.55, gz, 0.18, 1.55, 0.18, 0);
      neonArches.addBox( 2.1, fy + 1.55, gz, 0.18, 1.55, 0.18, 0);
      neonArches.addBox( 0.0, fy + 3.05, gz, 2.28, 0.16, 0.22, 0);
    }
    neonArches.addBox(0, fy + 3.40, -10.5, 30.0, 0.12, 0.48, 0);
    neonArches.addBox(0, fy + 3.40,  10.5, 30.0, 0.12, 0.48, 0);

    this._addBatch(cyberTowers, makeMat([0.07, 0.09, 0.16], 0.55, 0.26, PATTERNS.CYBER_WINDOWS));
    this._addBatch(neonArches, makeMat([0.10, 0.95, 0.90], 0.2, 0.25, PATTERNS.SOLID, 0.0, [0.18, 1.35, 1.25]));
  }
}
