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

function _matSnapshot(m) {
  return {
    name: m.name,
    albedo: [...m.albedo],
    metallic: m.metallic,
    roughness: m.roughness,
    transmission: m.transmission,
    ior: m.ior,
    clearcoat: m.clearcoat,
    emissive: [...m.emissive],
    patternType: m.patternType
  };
}

function _objSnapshot(e) {
  return {
    id: e.id,
    name: e.name,
    meshType: e.meshType,
    material: _matSnapshot(e.material),
    position: [Number(e.position.x.toFixed(4)), Number(e.position.y.toFixed(4)), Number(e.position.z.toFixed(4))],
    quaternion: [Number(e.rotation.x.toFixed(5)), Number(e.rotation.y.toFixed(5)), Number(e.rotation.z.toFixed(5)), Number(e.rotation.w.toFixed(5))],
    scale: [Number(e.scale.x.toFixed(4)), Number(e.scale.y.toFixed(4)), Number(e.scale.z.toFixed(4))],
    weightKg: e.rigidBody ? Number(e.rigidBody.mass.toFixed(3)) : 0,
    dynamic: e.rigidBody ? !e.rigidBody.isKinematic : false,
    scripts: (e.behaviors || []).map((b) => b.name).filter(Boolean)
  };
}

export function serializeSceneToJson(engine) {
  // "objects" holds only user-placed, editable entities; the hero, floor,
  // satellites and map are restored from the engine defaults + heroTransform.
  const objects = engine.entities
    .filter((e) => e.editable && e.role !== 'hero')
    .map(_objSnapshot);
  const hero = engine.hero;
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
    heroTransform: _objSnapshot(hero),
    selectedId: engine.selected ? engine.selected.id : null,
    objects
  }, null, 2);
}
