/**
 * AstraForge 3D Unified Engine — Hardware WebGL2 Renderer (v2.1.0 & v3.0.0)
 *  - Ping-Pong Temporal FBO Pipeline for AstraSR™ (DLSS Analogue) & ChronoFrame™ (Frame Generation)
 *  - 1080p -> 8K High-Res PBR Texture Binding + Trilinear/Anisotropic Mipmaps
 *  - Custom 3D Model VAO Support (OBJ / FBX / JSON up to 32-bit indices) + GPU Skeletal Wave
 *  - 6-Plane Frustum Culling + Mesh-VAO Batched Multi-Body & Traffic Rendering
 *  - Dedicated 3D Gerstner Wave Water Shader Pass
 */
import { Mat4 } from '../core/math3d.js';
import {
  SKY_VERT, SKY_FRAG,
  PBR_LITERAY_VERT, PBR_LITERAY_FRAG,
  WATER_VERT, WATER_FRAG,
  POST_CAS_VERT, POST_CAS_FRAG,
  WIRE_VERT, WIRE_FRAG
} from '../shaders/glslShaders.js';
import {
  MESH_TYPES,
  createBeveledCubeData,
  createSphereData,
  createCylinderData,
  createTorusData,
  createCapsuleData,
  createConeData,
  createFloorDiscData,
  createWaterGridData
} from './meshFactory.js';

export const CUSTOM_MODEL_MESH_TYPE = 7;

class GLShader {
  constructor(gl, vsSrc, fsSrc) {
    this.program = this._link(gl, vsSrc, fsSrc);
    this.locs = new Map();
  }

  _compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('GLSL compile error: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  _link(gl, vsSrc, fsSrc) {
    const vs = this._compile(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this._compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('GLSL link error: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  use(gl) { gl.useProgram(this.program); }

  loc(gl, name) {
    if (this.locs.has(name)) return this.locs.get(name);
    const l = gl.getUniformLocation(this.program, name);
    this.locs.set(name, l);
    return l;
  }

  setInt(gl, n, v) { const l = this.loc(gl, n); if (l !== null) gl.uniform1i(l, v); }
  setFloat(gl, n, v) { const l = this.loc(gl, n); if (l !== null) gl.uniform1f(l, v); }
  setVec2(gl, n, x, y) { const l = this.loc(gl, n); if (l !== null) gl.uniform2f(l, x, y); }
  setVec3(gl, n, x, y, z) { const l = this.loc(gl, n); if (l !== null) gl.uniform3f(l, x, y, z); }
  setVec4Array(gl, n, arr, count) { const l = this.loc(gl, n); if (l !== null) gl.uniform4fv(l, arr, 0, count * 4); }
  setMat4(gl, n, mat) { const l = this.loc(gl, n); if (l !== null) gl.uniformMatrix4fv(l, false, mat.m); }
}

export class GLMesh {
  constructor(gl, data) {
    this.triangleCount = data.triangleCount;
    this.indexCount = data.indices.length;
    this.wireCount = data.wireIndices ? data.wireIndices.length : 0;
    this.indexGlType = data.use32Bit ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);

    const stride = 32;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);

    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

    if (this.wireCount > 0) {
      this.wireIbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.wireIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.wireIndices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    } else {
      this.wireIbo = null;
    }

    gl.bindVertexArray(null);
  }

  destroy(gl) {
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.ibo) gl.deleteBuffer(this.ibo);
    if (this.wireIbo) gl.deleteBuffer(this.wireIbo);
  }

  bindVAO(gl) {
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
  }

  drawBound(gl) {
    gl.drawElements(gl.TRIANGLES, this.indexCount, this.indexGlType, 0);
  }

  draw(gl) {
    this.bindVAO(gl);
    this.drawBound(gl);
  }

  drawWire(gl) {
    if (!this.wireIbo || this.wireCount === 0) return;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.wireIbo);
    gl.drawElements(gl.LINES, this.wireCount, this.indexGlType, 0);
  }
}

export class WebGL2Renderer {
  constructor(gl) {
    this.gl = gl;
    this.skyShader = new GLShader(gl, SKY_VERT, SKY_FRAG);
    this.pbrShader = new GLShader(gl, PBR_LITERAY_VERT, PBR_LITERAY_FRAG);
    this.waterShader = new GLShader(gl, WATER_VERT, WATER_FRAG);
    this.postShader = new GLShader(gl, POST_CAS_VERT, POST_CAS_FRAG);
    this.wireShader = new GLShader(gl, WIRE_VERT, WIRE_FRAG);

    this.emptyVao = gl.createVertexArray();
    this.clothVao = gl.createVertexArray();
    this.clothVbo = gl.createBuffer();

    // Ping-pong pair of Offscreen FBOs for AstraSR™ Temporal History & ChronoFrame™ Optical Flow
    this.fbos = [null, null];
    this.fboTexs = [null, null];
    this.fboDepth = null;
    this.fboW = 0;
    this.fboH = 0;
    this.pingIndex = 0;
    this.hasHistory = false;

    this.dummyWhiteTex = this._createDummyWhiteTex(gl);
    this.customHeroMesh = null;

    this.wireframeOverlay = false;
    this.forcedLodOffset = 0;
    this.lastDrawCalls = 0;
    this.lastTriangles = 0;

    this.mvp = new Mat4();
    this.identityMat = new Mat4();
    this.meshBank = this._buildMeshBank(gl);
    this.waterMeshHigh = new GLMesh(gl, createWaterGridData(24.5, 52));
    this.waterMeshEco = new GLMesh(gl, createWaterGridData(24.5, 28));
  }

  _createDummyWhiteTex(gl) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  setCustomHeroMesh(meshData) {
    if (this.customHeroMesh) {
      this.customHeroMesh.destroy(this.gl);
      this.customHeroMesh = null;
    }
    if (meshData) {
      this.customHeroMesh = new GLMesh(this.gl, meshData);
    }
  }

  _buildMeshBank(gl) {
    const bank = {};
    bank[MESH_TYPES.CUBE] = [
      new GLMesh(gl, createBeveledCubeData(0.62, 3)),
      new GLMesh(gl, createBeveledCubeData(0.62, 2)),
      new GLMesh(gl, createBeveledCubeData(0.62, 1))
    ];
    bank[MESH_TYPES.SPHERE] = [
      new GLMesh(gl, createSphereData(0.68, 48, 32)),
      new GLMesh(gl, createSphereData(0.68, 28, 18)),
      new GLMesh(gl, createSphereData(0.68, 14, 10))
    ];
    bank[MESH_TYPES.CYLINDER] = [
      new GLMesh(gl, createCylinderData(0.56, 1.24, 44)),
      new GLMesh(gl, createCylinderData(0.56, 1.24, 26)),
      new GLMesh(gl, createCylinderData(0.56, 1.24, 14))
    ];
    bank[MESH_TYPES.TORUS] = [
      new GLMesh(gl, createTorusData(0.54, 0.22, 48, 26)),
      new GLMesh(gl, createTorusData(0.54, 0.22, 28, 16)),
      new GLMesh(gl, createTorusData(0.54, 0.22, 16, 10))
    ];
    bank[MESH_TYPES.CAPSULE] = [
      new GLMesh(gl, createCapsuleData(0.45, 0.68, 40, 12)),
      new GLMesh(gl, createCapsuleData(0.45, 0.68, 24, 8)),
      new GLMesh(gl, createCapsuleData(0.45, 0.68, 14, 4))
    ];
    bank[MESH_TYPES.CONE] = [
      new GLMesh(gl, createConeData(0.64, 1.30, 44)),
      new GLMesh(gl, createConeData(0.64, 1.30, 26)),
      new GLMesh(gl, createConeData(0.64, 1.30, 14))
    ];
    const floor = new GLMesh(gl, createFloorDiscData(36.0, 64));
    bank[MESH_TYPES.FLOOR] = [floor, floor, floor];
    return bank;
  }

  _ensurePingPongFbos(w, h) {
    const gl = this.gl;
    w = Math.max(64, w | 0);
    h = Math.max(64, h | 0);
    if (this.fbos[0] && this.fboW === w && this.fboH === h) return;

    for (let i = 0; i < 2; i++) {
      if (this.fbos[i]) gl.deleteFramebuffer(this.fbos[i]);
      if (this.fboTexs[i]) gl.deleteTexture(this.fboTexs[i]);
    }
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);

    this.fboW = w;
    this.fboH = h;
    this.hasHistory = false;

    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    for (let i = 0; i < 2; i++) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);

      this.fboTexs[i] = tex;
      this.fbos[i] = fb;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _bindMatUniforms(gl, mat) {
    this.pbrShader.setVec3(gl, 'u_Albedo', mat.albedo[0], mat.albedo[1], mat.albedo[2]);
    this.pbrShader.setFloat(gl, 'u_Metallic', mat.metallic);
    this.pbrShader.setFloat(gl, 'u_Roughness', mat.roughness);
    this.pbrShader.setFloat(gl, 'u_Transmission', mat.transmission);
    this.pbrShader.setFloat(gl, 'u_IOR', mat.ior);
    this.pbrShader.setFloat(gl, 'u_Clearcoat', mat.clearcoat);
    this.pbrShader.setVec3(gl, 'u_Emissive', mat.emissive[0], mat.emissive[1], mat.emissive[2]);
    this.pbrShader.setInt(gl, 'u_PatternType', mat.patternType);
  }

  _resolveEntityMesh(e, lod) {
    if (e.meshType === CUSTOM_MODEL_MESH_TYPE && this.customHeroMesh) {
      return this.customHeroMesh;
    }
    const bucket = this.meshBank[e.meshType] || this.meshBank[MESH_TYPES.CUBE];
    return bucket[lod];
  }

  render(engine, screenW, screenH) {
    const gl = this.gl;
    this.lastDrawCalls = 0;
    this.lastTriangles = 0;
    let culled = 0;

    const isV3 = engine.engineVersion === '3.0.0';
    const scale = engine.hyperOpt.getEffectiveScale(engine);
    const rw = Math.max(64, Math.round(screenW * scale));
    const rh = Math.max(64, Math.round(screenH * scale));
    this._ensurePingPongFbos(rw, rh);

    const currIdx = this.pingIndex;
    const prevIdx = 1 - currIdx;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[currIdx]);
    gl.viewport(0, 0, rw, rh);
    gl.clearColor(0.06, 0.09, 0.16, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky Dome
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    this.skyShader.use(gl);
    this.skyShader.setMat4(gl, 'u_InvVP', engine.camera.invVP);
    this.skyShader.setVec3(gl, 'u_CamPos', engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
    this.skyShader.setVec3(gl, 'u_SunDir', engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.lastDrawCalls++;

    // 2. Opaque PBR + LiteRay™ Scene & Static Map Batches
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    this.pbrShader.use(gl);
    this.pbrShader.setVec3(gl, 'u_CamPos', engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
    this.pbrShader.setVec3(gl, 'u_SunDir', engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
    this.pbrShader.setFloat(gl, 'u_FloorY', engine.physics.floorY);
    this.pbrShader.setFloat(gl, 'u_Time', engine.elapsedSec);
    this.pbrShader.setInt(gl, 'u_BuoyancyWaterEnabled', engine.physics.buoyancyEnabled ? 1 : 0);
    this.pbrShader.setFloat(gl, 'u_WaterLevelY', engine.physics.waterLevelY);

    // AstraSR™ Sub-Pixel Jitter (in NDC units)
    const jx = (isV3 && engine.astraSR) ? (engine.astraSR.jitterX * 1.35) / rw : 0;
    const jy = (isV3 && engine.astraSR) ? (engine.astraSR.jitterY * 1.35) / rh : 0;
    this.pbrShader.setVec2(gl, 'u_JitterOffset', jx, jy);
    this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
    this.pbrShader.setFloat(gl, 'u_AnimWavePhase', 0.0);

    // High-Resolution 1080p-8K Albedo Map binding
    const texActive = engine.textureManager && engine.textureManager.isActive(engine.engineVersion);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texActive ? engine.textureManager.activeTexture : this.dummyWhiteTex);
    this.pbrShader.setInt(gl, 'u_AlbedoMap', 1);
    this.pbrShader.setInt(gl, 'u_UseAlbedoMap', 0);
    this.pbrShader.setFloat(gl, 'u_TexDetailScale', texActive ? engine.textureManager.detailScale : 1.0);

    engine.techRegistry.applyUniformsAll(gl, this.pbrShader, engine);

    // 2A. Static Architectural Map Batches
    if (engine.worldMap && engine.worldMap.mapBatches.length > 0) {
      this.pbrShader.setMat4(gl, 'u_MVP', engine.camera.vp);
      this.pbrShader.setMat4(gl, 'u_Model', this.identityMat);
      this.pbrShader.setInt(gl, 'u_CurrentEntityId', -150);
      for (const batch of engine.worldMap.mapBatches) {
        if (!batch.gpuMesh) batch.gpuMesh = new GLMesh(gl, batch.meshData);
        this._bindMatUniforms(gl, batch.material);
        batch.gpuMesh.draw(gl);
        this.lastDrawCalls++;
        this.lastTriangles += batch.gpuMesh.triangleCount;
      }
    }

    for (const e of engine.entities) {
      if (e.visible) e.updateMatrix();
    }

    const baseLod = Math.min(2, Math.max(0, engine.hyperOpt.recommendedLod + this.forcedLodOffset));

    // 2B. Floor + Hero + Satellites
    for (const e of engine.entities) {
      if (!e.visible || e.isDynamicSpawn) continue;
      if (!e.isFloor && !engine.hyperOpt.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getBoundingRadius() * 1.4)) {
        culled++;
        continue;
      }

      const isHero = (e === engine.hero);
      if (isHero && isV3 && engine.animController) {
        this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', engine.animController.gpuWaveAmp);
        this.pbrShader.setFloat(gl, 'u_AnimWavePhase', engine.animController.gpuWavePhase);
      } else {
        this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
      }
      this.pbrShader.setInt(gl, 'u_UseAlbedoMap', (isHero && texActive) ? 1 : 0);

      // Disable back-face culling on arbitrary imported OBJ/FBX/JSON meshes in case they have open surfaces
      if (e.meshType === CUSTOM_MODEL_MESH_TYPE) gl.disable(gl.CULL_FACE);

      Mat4.multiply(engine.camera.vp, e.modelMatrix, this.mvp);
      const lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
      const mesh = this._resolveEntityMesh(e, lod);

      this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
      this.pbrShader.setMat4(gl, 'u_Model', e.modelMatrix);
      this._bindMatUniforms(gl, e.material);
      this.pbrShader.setInt(gl, 'u_CurrentEntityId', e.isFloor ? -100 : e.id);

      mesh.draw(gl);
      this.lastDrawCalls++;
      this.lastTriangles += mesh.triangleCount;

      if (e.meshType === CUSTOM_MODEL_MESH_TYPE) gl.enable(gl.CULL_FACE);
    }

    this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
    this.pbrShader.setInt(gl, 'u_UseAlbedoMap', 0);

    // 2C. VAO-Batched Dynamic Physics Bodies + 6-Plane Frustum Culling
    const spawnLod = (engine.entities.length > 18 || engine.hyperOpt.enabled) ? 2 : Math.min(2, baseLod + 1);
    for (let shape = 0; shape <= 5; shape++) {
      let boundMesh = null;
      for (const e of engine.entities) {
        if (!e.visible || !e.isDynamicSpawn || e.meshType !== shape) continue;
        if (!engine.hyperOpt.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getBoundingRadius() * 1.25)) {
          culled++;
          continue;
        }
        if (!boundMesh) {
          boundMesh = this.meshBank[shape][spawnLod];
          boundMesh.bindVAO(gl);
        }
        Mat4.multiply(engine.camera.vp, e.modelMatrix, this.mvp);
        this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
        this.pbrShader.setMat4(gl, 'u_Model', e.modelMatrix);
        this._bindMatUniforms(gl, e.material);
        this.pbrShader.setInt(gl, 'u_CurrentEntityId', e.id);
        boundMesh.drawBound(gl);
        this.lastDrawCalls++;
        this.lastTriangles += boundMesh.triangleCount;
      }
    }

    // 2D. Moving Background Traffic, Sky-Trains & Flying Drones Pass + Frustum Culling
    const bgActors = engine.trafficManager ? engine.trafficManager.actors : [];
    if (bgActors.length > 0) {
      const bgLod = engine.hyperOpt.enabled ? 2 : Math.min(2, baseLod + 1);
      for (let shape = 0; shape <= 5; shape++) {
        let bgMesh = null;
        for (let i = 0; i < bgActors.length; i++) {
          const a = bgActors[i];
          if (a.meshType !== shape) continue;
          if (!engine.hyperOpt.isSphereInFrustum(a.position.x, a.position.y, a.position.z, 1.35)) {
            culled++;
            continue;
          }
          if (!bgMesh) {
            bgMesh = this.meshBank[shape][bgLod];
            bgMesh.bindVAO(gl);
          }
          Mat4.multiply(engine.camera.vp, a.modelMatrix, this.mvp);
          this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
          this.pbrShader.setMat4(gl, 'u_Model', a.modelMatrix);
          this._bindMatUniforms(gl, a.material);
          this.pbrShader.setInt(gl, 'u_CurrentEntityId', -300 - i);
          bgMesh.drawBound(gl);
          this.lastDrawCalls++;
          this.lastTriangles += bgMesh.triangleCount;
        }
      }
    }
    engine.hyperOpt.culledObjects = culled;
    gl.bindVertexArray(null);

    // 3. Realistic 3D Gerstner Wave Water Surface Pass
    if (engine.physics.buoyancyEnabled) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);

      this.waterShader.use(gl);
      this.waterShader.setMat4(gl, 'u_VP', engine.camera.vp);
      this.waterShader.setFloat(gl, 'u_WaterLevelY', engine.physics.waterLevelY);
      this.waterShader.setFloat(gl, 'u_FloorY', engine.physics.floorY);
      this.waterShader.setFloat(gl, 'u_Time', engine.elapsedSec);
      this.waterShader.setVec3(gl, 'u_CamPos', engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
      this.waterShader.setVec3(gl, 'u_SunDir', engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);

      const pCount = engine.liteRay.proxyCount;
      this.waterShader.setInt(gl, 'u_ProxyCount', pCount);
      if (pCount > 0) {
        this.waterShader.setVec4Array(gl, 'u_ProxyPosRad[0]', engine.liteRay.proxyPosRad, pCount);
        this.waterShader.setVec4Array(gl, 'u_ProxyColorMeta[0]', engine.liteRay.proxyColorMeta, pCount);
      }

      const wMesh = (baseLod >= 1 || engine.hyperOpt.enabled) ? this.waterMeshEco : this.waterMeshHigh;
      wMesh.draw(gl);
      this.lastDrawCalls++;
      this.lastTriangles += wMesh.triangleCount;

      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }

    // 4. Optional Soft-Body Cloth & Wireframe Overlay
    if (engine.physics.cloth.enabled || engine.heroSpring.enabled || this.wireframeOverlay) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.wireShader.use(gl);

      if (this.wireframeOverlay) {
        this.wireShader.setVec3(gl, 'u_WireColor', 0.22, 0.92, 1.0);
        for (const e of engine.entities) {
          if (!e.visible || e.isFloor) continue;
          Mat4.multiply(engine.camera.vp, e.modelMatrix, this.mvp);
          this.wireShader.setMat4(gl, 'u_MVP', this.mvp);
          const lod = e.isDynamicSpawn ? 2 : baseLod;
          this._resolveEntityMesh(e, lod).drawWire(gl);
          this.lastDrawCalls++;
        }
      }

      if (engine.physics.cloth.enabled || engine.heroSpring.enabled) {
        const lines = [];
        if (engine.heroSpring.enabled && engine.hero) {
          const a = engine.heroSpring.anchorPos, b = engine.hero.position;
          lines.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
        if (engine.physics.cloth.enabled) {
          const cl = engine.physics.cloth;
          for (let r = 0; r < cl.rows; r++) {
            for (let c = 0; c < cl.cols; c++) {
              const i = (r * cl.cols + c) * 3;
              if (c + 1 < cl.cols) {
                const j = i + 3;
                lines.push(cl.pos[i], cl.pos[i + 1], cl.pos[i + 2], cl.pos[j], cl.pos[j + 1], cl.pos[j + 2]);
              }
              if (r + 1 < cl.rows) {
                const j = i + cl.cols * 3;
                lines.push(cl.pos[i], cl.pos[i + 1], cl.pos[i + 2], cl.pos[j], cl.pos[j + 1], cl.pos[j + 2]);
              }
            }
          }
        }
        if (lines.length > 0) {
          this.wireShader.setMat4(gl, 'u_MVP', engine.camera.vp);
          this.wireShader.setVec3(gl, 'u_WireColor', 0.98, 0.72, 0.22);
          gl.bindVertexArray(this.clothVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.clothVbo);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
          gl.drawArrays(gl.LINES, 0, lines.length / 3);
          this.lastDrawCalls++;
        }
      }
      gl.disable(gl.BLEND);
    }

    // 5. Fullscreen AstraSR™ (DLSS Analogue) + ChronoFrame™ (Frame Generation) + ACES Filmic Upscale
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, screenW, screenH);
    gl.disable(gl.DEPTH_TEST);

    const srCfg = (isV3 && engine.astraSR) ? engine.astraSR.getActiveConfig('3.0.0') : { temporalBlend: 0, sharpness: engine.hyperOpt.casSharpness };
    const chronoMult = (isV3 && engine.chronoFrame) ? engine.chronoFrame.getMultiplier('3.0.0') : 1;

    this.postShader.use(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTexs[currIdx]);
    this.postShader.setInt(gl, 'u_SceneTex', 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.hasHistory ? this.fboTexs[prevIdx] : this.fboTexs[currIdx]);
    this.postShader.setInt(gl, 'u_HistoryTex', 1);

    this.postShader.setVec2(gl, 'u_TexelSize', 1.0 / rw, 1.0 / rh);
    this.postShader.setFloat(gl, 'u_Sharpness', engine.hyperOpt.casSharpness);
    this.postShader.setFloat(gl, 'u_TemporalBlend', this.hasHistory ? srCfg.temporalBlend : 0.0);
    this.postShader.setInt(gl, 'u_ChronoEnabled', (this.hasHistory && chronoMult > 1) ? 1 : 0);
    this.postShader.setVec2(
      gl,
      'u_MotionVec',
      engine.chronoFrame ? engine.chronoFrame.motionVecX : 0,
      engine.chronoFrame ? engine.chronoFrame.motionVecY : 0
    );
    this.postShader.setFloat(gl, 'u_SubFrameAlpha', chronoMult > 1 ? 0.5 : 0.0);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.lastDrawCalls++;

    this.pingIndex = prevIdx;
    this.hasHistory = true;
  }
}
