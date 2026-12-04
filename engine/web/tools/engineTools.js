/**
 * AstraForge 3D Mobile Engine — Developer Tools (Profiler, Scene Serializer, OBJ Importer)
 */

/** Optional non-standard browser heap metric. Never let an unavailable or
 * throwing implementation take down the render loop. */
export function readJsHeapBytes(performanceObject) {
  try {
    const value=performanceObject?.memory?.usedJSHeapSize;
    return Number.isSafeInteger(value) && value>=0 ? value : null;
  } catch { return null; }
}

export class EngineProfiler {
  constructor() {
    this.fps = 60;
    this.frameMs = 16.6;
    this.physicsMs = 0;
    this.techMs = 0;
    this._physicsSampled = false;
    this._techSampled = false;
    this.drawCalls = 0;
    this.triangles = 0;
    this.renderW = 0;
    this.renderH = 0;
    // Null means unavailable or no completed GPU query yet. CPU field is wall
    // time spent in engine.step, including waits; it is not OS CPU time.
    this.mainThreadWallMs = null;
    this.gpuMs = null;
    this.jsHeapBytes = null;
    this.hasFrameSamples = false;
    this.hasRenderSamples = false;
    this._frames = 0;
    this._accum = 0;
  }

  // Legacy getter refers to physics, which is independent of tech availability.
  get hasTimingSamples() { return this._physicsSampled; }
  get hasTechSamples() { return this._techSampled; }

  recordWork(mainThreadWallMs, gpuMs, heapBytes) {
    this.mainThreadWallMs = Number.isFinite(mainThreadWallMs) && mainThreadWallMs >= 0 ? mainThreadWallMs : null;
    this.gpuMs = Number.isFinite(gpuMs) && gpuMs >= 0 ? gpuMs : null;
    this.jsHeapBytes = Number.isFinite(heapBytes) && heapBytes >= 0 ? heapBytes : null;
  }

  /** Portable profiler report v1. null denotes unavailable, not zero. */
  snapshot() {
    const value = n => Number.isFinite(n) && n >= 0 ? n : null;
    const counter = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
    return {format:'AstraForgeProfiler',version:1,platform:'web',metrics:{
      fps:this.hasFrameSamples ? value(this.fps) : null,
      frameMs:this.hasFrameSamples ? value(this.frameMs) : null,
      renderThreadCpuMs:null,frameWorkWallMs:value(this.mainThreadWallMs),gpuRenderMs:value(this.gpuMs),
      physicsWallMs:this.hasTimingSamples ? value(this.physicsMs) : null,projectPhysicsWallMs:null,
      jsHeapBytes:counter(this.jsHeapBytes),javaHeapBytes:null,nativeHeapBytes:null,processPssBytes:null,processWorkingSetBytes:null,
      drawCalls:this.hasRenderSamples ? counter(this.drawCalls) : null,
      triangles:this.hasRenderSamples ? counter(this.triangles) : null,
      renderWidth:this.hasRenderSamples ? counter(this.renderW) : null,
      renderHeight:this.hasRenderSamples ? counter(this.renderH) : null
    }};
  }

  record(dt, physMs, techMs, draws, tris, rw, rh) {
    if (Number.isFinite(physMs) && physMs >= 0) {
      this.physicsMs = this._physicsSampled ? this.physicsMs * 0.85 + physMs * 0.15 : physMs;
      this._physicsSampled = true;
    } else this._physicsSampled = false;
    if (Number.isFinite(techMs) && techMs >= 0) {
      this.techMs = this._techSampled ? this.techMs * 0.85 + techMs * 0.15 : techMs;
      this._techSampled = true;
    } else this._techSampled = false;
    this.hasRenderSamples = true;
    this.drawCalls = draws;
    this.triangles = tris;
    this.renderW = rw;
    this.renderH = rh;

    if (!Number.isFinite(dt) || dt <= 0 || dt > 1) {
      this.hasFrameSamples = false;
      this._frames = 0; this._accum = 0;
      return;
    }
    this._frames++;
    this._accum += dt;
    if (this._accum >= 0.25) {
      this.hasFrameSamples = true;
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
