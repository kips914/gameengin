/**
 * AstraForge 3D Mobile Engine — 3D Game World & Location Map Manager (WebGL2)
 * Builds 5 selectable 3D game maps with batched VBOs, static building/ramp colliders & LiteRay proxies:
 *  0: Студия (Полигон)
 *  1: Дома (Деревня)
 *  2: Город (Мегаполис)
 *  3: Рампы (Паркур)
 *  4: Кибер-Город (Ночь)
 */
import { PATTERNS } from '../renderer/materials.js';
import { StaticBatchBuilder } from '../renderer/meshFactory.js';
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
  'Город (Мегаполис)',
  'Рампы (Паркур)',
  'Кибер-Город'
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

export class WorldMapManager {
  constructor() {
    this.currentMap = MAP_TYPES.STUDIO;
    this.mapBatches = [];   // [{ meshData, gpuMesh, material }]
    this.mapProxies = [];   // [[x, y, z, r, cr, cg, cb]]
  }

  buildMap(mapType, engine) {
    this.currentMap = Math.max(0, Math.min(4, mapType | 0));
    this.mapBatches = [];
    this.mapProxies = [];
    engine.physics.staticColliders = [];

    const isStudio = this.currentMap === MAP_TYPES.STUDIO;
    for (const s of engine.satellites) s.visible = isStudio;

    const fy = engine.physics.floorY;

    if (this.currentMap === MAP_TYPES.STUDIO) {
      engine.physics.arenaBounds = 4.2;
      engine.floor.material = makeMat([0.24, 0.26, 0.31], 0.15, 0.24, PATTERNS.CHECKER_FLOOR);
      engine.sunElevationDeg = 52;
      engine.updateSun();
    } else if (this.currentMap === MAP_TYPES.VILLAGE) {
      engine.physics.arenaBounds = 7.6;
      engine.floor.material = makeMat([0.22, 0.50, 0.20], 0.02, 0.65, PATTERNS.GRASS_PATH);
      engine.sunElevationDeg = 46;
      engine.updateSun();
      this._buildVillage(fy, engine.physics);
    } else if (this.currentMap === MAP_TYPES.CITY) {
      engine.physics.arenaBounds = 7.8;
      engine.floor.material = makeMat([0.16, 0.17, 0.21], 0.08, 0.42, PATTERNS.CITY_ROAD);
      engine.sunElevationDeg = 40;
      engine.updateSun();
      this._buildCity(fy, engine.physics);
    } else if (this.currentMap === MAP_TYPES.PARKOUR) {
      engine.physics.arenaBounds = 7.4;
      engine.floor.material = makeMat([0.24, 0.26, 0.31], 0.15, 0.24, PATTERNS.CHECKER_FLOOR);
      engine.sunElevationDeg = 55;
      engine.updateSun();
      this._buildParkour(fy, engine.physics);
    } else {
      engine.physics.arenaBounds = 7.8;
      engine.floor.material = makeMat([0.07, 0.08, 0.13], 0.55, 0.12, PATTERNS.CITY_ROAD, 0.9);
      engine.sunElevationDeg = 14;
      engine.updateSun();
      this._buildCyber(fy, engine.physics);
    }
  }

  _addBatch(builder, material) {
    if (builder.isEmpty()) return;
    this.mapBatches.push({ meshData: builder.toData(), gpuMesh: null, material });
  }

  _buildVillage(fy, physics) {
    const walls = new StaticBatchBuilder();
    const roofs = new StaticBatchBuilder();
    const wood = new StaticBatchBuilder();
    const foliage = new StaticBatchBuilder();
    const glass = new StaticBatchBuilder();

    const houses = [
      [-3.5, -3.3, 0.95, 0.78, 0.85],
      [ 3.5, -3.3, 1.05, 0.86, 0.82],
      [-3.7,  3.2, 0.88, 0.74, 0.92],
      [ 3.6,  3.3, 0.98, 0.82, 0.88],
      [ 0.0, -4.6, 1.32, 0.96, 0.86],
      [-5.3,  0.0, 0.86, 0.75, 1.02]
    ];

    for (const [hx, hz, wx, wy, wz] of houses) {
      const cy = fy + wy;
      walls.addBox(hx, cy, hz, wx, wy, wz, 0);
      physics.staticColliders.push(new StaticBoxCollider(hx, cy, hz, wx, wy, wz, 0, 0.42, 0.52));

      const roofBaseY = fy + wy * 2.0;
      const roofH = 0.72;
      roofs.addPitchedRoof(hx, roofBaseY, hz, wx + 0.14, roofH, wz + 0.14);
      physics.staticColliders.push(new StaticBoxCollider(hx, roofBaseY + roofH * 0.36, hz, wx * 0.75, roofH * 0.36, wz, 0, 0.38, 0.55));

      wood.addBox(hx + wx * 0.48, roofBaseY + roofH * 0.68, hz - wz * 0.3, 0.13, 0.30, 0.13, 0);
      const faceSign = hz < 0 ? 1 : -1;
      const fz = hz + faceSign * (wz + 0.02);
      wood.addBox(hx, fy + 0.38, fz, 0.22, 0.38, 0.04, 0);
      glass.addBox(hx - wx * 0.52, fy + wy * 1.12, fz, 0.19, 0.20, 0.04, 0);
      glass.addBox(hx + wx * 0.52, fy + wy * 1.12, fz, 0.19, 0.20, 0.04, 0);

      this.mapProxies.push([hx, cy + 0.2, hz, Math.max(wx, wy) * 1.05, 0.92, 0.76, 0.58]);
    }

    const trees = [
      [-1.95, -2.05], [2.05, -1.95], [-2.05, 2.05], [2.05, 2.05],
      [5.1, -0.4], [-5.2, -2.5], [5.2, 2.2], [0.0, 4.9]
    ];
    for (let i = 0; i < trees.length; i++) {
      const [tx, tz] = trees[i];
      wood.addBox(tx, fy + 0.42, tz, 0.13, 0.42, 0.13, 0);
      foliage.addCone(tx, fy + 0.72, tz, 0.62, 1.05, 10);
      foliage.addCone(tx, fy + 1.32, tz, 0.46, 0.85, 10);
      physics.staticColliders.push(new StaticBoxCollider(tx, fy + 0.85, tz, 0.32, 0.85, 0.32, 0, 0.45, 0.5));
    }

    this._addBatch(walls, makeMat([0.94, 0.89, 0.78], 0.02, 0.62));
    this._addBatch(roofs, makeMat([0.78, 0.26, 0.18], 0.06, 0.48));
    this._addBatch(wood, makeMat([0.42, 0.25, 0.14], 0.02, 0.72));
    this._addBatch(foliage, makeMat([0.16, 0.56, 0.24], 0.02, 0.58));
    this._addBatch(glass, makeMat([0.98, 0.86, 0.48], 0.5, 0.12, PATTERNS.SOLID, 0.8, [0.85, 0.65, 0.25]));
  }

  _buildCity(fy, physics) {
    const towersA = new StaticBatchBuilder();
    const towersB = new StaticBatchBuilder();
    const sidewalks = new StaticBatchBuilder();

    const blocks = [[-4.2, -4.2], [4.2, -4.2], [-4.2, 4.2], [4.2, 4.2]];
    for (const [bx, bz] of blocks) {
      sidewalks.addBox(bx, fy + 0.07, bz, 2.45, 0.07, 2.45, 0);
    }

    const towers = [
      [-3.4, -3.4, 0.88, 2.05, 0.88, 0],
      [-5.2, -3.3, 0.76, 1.42, 0.82, 1],
      [-3.3, -5.2, 0.82, 2.55, 0.76, 0],
      [ 3.4, -3.4, 0.92, 2.35, 0.92, 1],
      [ 5.2, -3.5, 0.78, 1.65, 0.84, 0],
      [-3.4,  3.4, 0.86, 1.85, 0.86, 1],
      [-5.1,  3.6, 0.75, 2.65, 0.75, 0],
      [ 3.4,  3.4, 0.90, 2.15, 0.90, 0],
      [ 5.2,  3.4, 0.76, 1.50, 0.80, 1],
      [ 3.5,  5.2, 0.84, 2.85, 0.78, 1]
    ];

    for (let i = 0; i < towers.length; i++) {
      const [tx, tz, hx, hy, hz, group] = towers[i];
      const cy = fy + hy;
      const bld = group === 0 ? towersA : towersB;
      bld.addBox(tx, cy, tz, hx, hy, hz, 0);
      bld.addBox(tx, fy + hy * 2 + 0.14, tz, hx * 0.55, 0.14, hz * 0.55, 0);
      physics.staticColliders.push(new StaticBoxCollider(tx, cy, tz, hx, hy, hz, 0, 0.52, 0.42));

      if (i < 6) {
        this.mapProxies.push([tx, fy + Math.min(hy, 1.5), tz, Math.max(hx, hz) * 1.25, 0.42, 0.62, 0.88]);
      }
    }

    this._addBatch(sidewalks, makeMat([0.46, 0.48, 0.53], 0.05, 0.58));
    this._addBatch(towersA, makeMat([0.32, 0.42, 0.56], 0.65, 0.18, PATTERNS.BUILDING_WINDOWS, 0.7));
    this._addBatch(towersB, makeMat([0.52, 0.50, 0.48], 0.45, 0.24, PATTERNS.BUILDING_WINDOWS, 0.5));
  }

  _buildParkour(fy, physics) {
    const ramps = new StaticBatchBuilder();
    const platforms = new StaticBatchBuilder();
    const bumpers = new StaticBatchBuilder();

    const r1y = fy + 0.42;
    ramps.addBox(0, r1y, -2.75, 1.35, 0.16, 1.45, 0.28);
    physics.staticColliders.push(new StaticBoxCollider(0, r1y, -2.75, 1.35, 0.16, 1.45, 0.28, 0.62, 0.24));

    ramps.addBox(0, r1y, 2.75, 1.35, 0.16, 1.45, -0.28);
    physics.staticColliders.push(new StaticBoxCollider(0, r1y, 2.75, 1.35, 0.16, 1.45, -0.28, 0.62, 0.24));

    const steps = [[-3.1, 0.0, 0.95, 0.38, 1.15], [3.1, 0.0, 0.95, 0.62, 1.15]];
    for (const [px, pz, hx, hy, hz] of steps) {
      platforms.addBox(px, fy + hy, pz, hx, hy, hz, 0);
      physics.staticColliders.push(new StaticBoxCollider(px, fy + hy, pz, hx, hy, hz, 0, 0.68, 0.35));
      this.mapProxies.push([px, fy + hy, pz, hx * 1.1, 0.18, 0.72, 0.96]);
    }

    const pillars = [[-1.85, -1.35], [1.85, -1.35], [-1.85, 1.35], [1.85, 1.35]];
    for (const [bx, bz] of pillars) {
      bumpers.addBox(bx, fy + 0.55, bz, 0.28, 0.55, 0.28, 0);
      physics.staticColliders.push(new StaticBoxCollider(bx, fy + 0.55, bz, 0.28, 0.55, 0.28, 0, 0.88, 0.22));
      this.mapProxies.push([bx, fy + 0.55, bz, 0.42, 0.98, 0.35, 0.22]);
    }

    this._addBatch(ramps, makeMat([0.96, 0.58, 0.14], 0.35, 0.20, PATTERNS.BRUSHED_METAL, 0.7));
    this._addBatch(platforms, makeMat([0.16, 0.68, 0.94], 0.45, 0.18, PATTERNS.CARBON_GRID, 0.7));
    this._addBatch(bumpers, makeMat([0.96, 0.20, 0.36], 0.82, 0.10, PATTERNS.SOLID, 0.9));
  }

  _buildCyber(fy, physics) {
    const cyberTowers = new StaticBatchBuilder();
    const neonArches = new StaticBatchBuilder();

    const towers = [
      [-3.4, -3.4, 0.92, 2.45, 0.92],
      [ 3.4, -3.4, 0.92, 2.75, 0.92],
      [-3.4,  3.4, 0.92, 2.35, 0.92],
      [ 3.4,  3.4, 0.92, 2.60, 0.92],
      [-5.1,  0.0, 0.78, 1.95, 1.25],
      [ 5.1,  0.0, 0.78, 1.95, 1.25]
    ];

    for (let i = 0; i < towers.length; i++) {
      const [tx, tz, hx, hy, hz] = towers[i];
      cyberTowers.addBox(tx, fy + hy, tz, hx, hy, hz, 0);
      physics.staticColliders.push(new StaticBoxCollider(tx, fy + hy, tz, hx, hy, hz, 0, 0.58, 0.35));
      this.mapProxies.push([
        tx, fy + 1.35, tz, 1.15,
        i % 2 === 0 ? 0.10 : 0.96,
        i % 2 === 0 ? 0.92 : 0.18,
        i % 2 === 0 ? 1.00 : 0.78
      ]);
    }

    neonArches.addBox(-1.95, fy + 1.35, -4.6, 0.18, 1.35, 0.18, 0);
    neonArches.addBox( 1.95, fy + 1.35, -4.6, 0.18, 1.35, 0.18, 0);
    neonArches.addBox( 0.00, fy + 2.65, -4.6, 2.13, 0.16, 0.20, 0);
    physics.staticColliders.push(new StaticBoxCollider(-1.95, fy + 1.35, -4.6, 0.18, 1.35, 0.18, 0, 0.65, 0.3));
    physics.staticColliders.push(new StaticBoxCollider( 1.95, fy + 1.35, -4.6, 0.18, 1.35, 0.18, 0, 0.65, 0.3));

    this._addBatch(cyberTowers, makeMat([0.08, 0.10, 0.18], 0.82, 0.12, PATTERNS.CYBER_WINDOWS, 0.9));
    this._addBatch(neonArches, makeMat([0.10, 0.95, 0.90], 0.4, 0.15, PATTERNS.SOLID, 0.8, [0.18, 1.45, 1.35]));
  }
}
