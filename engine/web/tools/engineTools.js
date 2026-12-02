/**
 * AstraForge 3D Mobile Engine — Developer Tools (Profiler, Scene Serializer, OBJ Importer)
 */

export class EngineProfiler {
  constructor() {
    this.fps = 60;
    this.frameMs = 16.6;
    this.physicsMs = 0.1;
    this.techMs = 0.02;
    this.drawCalls = 0;
    this.triangles = 0;
    this.renderW = 0;
    this.renderH = 0;
    this._frames = 0;
    this._accum = 0;
  }

  record(dt, physMs, techMs, draws, tris, rw, rh) {
    if (dt <= 0 || dt > 1) return;
    this._frames++;
    this._accum += dt;
    this.physicsMs = this.physicsMs * 0.85 + physMs * 0.15;
    this.techMs = this.techMs * 0.85 + techMs * 0.15;
    this.drawCalls = draws;
    this.triangles = tris;
    this.renderW = rw;
    this.renderH = rh;

    if (this._accum >= 0.25) {
      this.fps = this._frames / this._accum;
      this.frameMs = (this._accum * 1000) / this._frames;
      this._frames = 0;
      this._accum = 0;
    }
  }
}

export function serializeSceneToJson(engine) {
  return JSON.stringify({
    engine: 'AstraForge 3D Mobile Engine',
    version: '2.0.0',
    mapIndex: engine.worldMap ? engine.worldMap.currentMap : 0,
    heroWeightKg: engine.currentWeightKg,
    sunAzimuthDeg: engine.sunAzimuthDeg,
    sunElevationDeg: engine.sunElevationDeg,
    customTech: {
      liteRay: engine.liteRay.enabled,
      hyperOpt: engine.hyperOpt.enabled,
      nanoGI: engine.nanoGI.enabled,
      microShadow: engine.microShadow.enabled
    },
    entities: engine.entities.map((e) => ({
      id: e.id,
      name: e.name,
      meshType: e.meshType,
      material: e.material.name,
      metallic: e.material.metallic,
      roughness: e.material.roughness,
      weightKg: e.rigidBody ? Number(e.rigidBody.mass.toFixed(2)) : 0,
      position: [
        Number(e.position.x.toFixed(3)),
        Number(e.position.y.toFixed(3)),
        Number(e.position.z.toFixed(3))
      ]
    }))
  }, null, 2);
}
