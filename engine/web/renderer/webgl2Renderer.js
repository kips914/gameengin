import { ProjectTextureCache } from './projectTextureCache.js';
import { FrameInterpolation, FRAME_INTERPOLATION_VERT, FRAME_INTERPOLATION_FRAG } from './frameInterpolation.js';
import { ProjectMeshCache } from './projectMeshCache.js';
import { sortGlassBackToFront } from './renderQueue.js';
/**
 * AstraForge 3D Unified Engine — Next-Gen Hardware WebGL2 HDR Renderer (v2.1.0 & v3.0.0+)
 *  - RGBA16F Floating-Point HDR Ping-Pong Temporal FBO Pipeline (auto-fallback to RGBA8)
 *  - AstraSR™ 2.0 ("Astra DLSS 2.0": YCoCg Variance Clipping + Sobel RCAS 2.0) & ChronoFrame™ Frame Gen
 *  - True See-Through Optical Glass Pass via Hardware VRAM Backdrop Copy + RGB Cauchy Dispersion!
 *  - Upgraded LiteRay™ 3.1 Mirror Reflections (Floor/Roads/Water + Sunlit Clouds + Objects + Explosions)
 *  - AstraVFX™ 2-Pass GPU Billboard Renderer (Volumetric Fireballs, Mach Shockwaves, Sparks, Smoke, Weather)
 *  - HDR Specular Bloom + Anamorphic Cinema Glare Streaks + Multi-Ghost Camera Lens Flare!
 */
import { Mat4 } from '../core/math3d.js';
import {
  SKY_VERT, SKY_FRAG,
  PBR_LITERAY_VERT, PBR_LITERAY_FRAG,
  WATER_VERT, WATER_FRAG,
  VFX_VERT, VFX_FRAG,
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
import { FLOATS_PER_VFX_VERT } from '../library/effectsLibrary.js';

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
  setVec4(gl, n, x, y, z, w) { const l = this.loc(gl, n); if (l !== null) gl.uniform4f(l, x, y, z, w); }
  setVec4Array(gl, n, arr, count) { const l = this.loc(gl, n); if (l !== null) gl.uniform4fv(l, arr, 0, count * 4); }
  setMat4(gl, n, mat) { const l = this.loc(gl, n); if (l !== null) gl.uniformMatrix4fv(l, false, mat.m); }
}

export class GLMesh {
  constructor(gl, data, {checkErrors=false} = {}) {
    this.triangleCount = data.triangleCount;
    this.indexCount = data.indices.length;
    this.wireCount = data.wireIndices ? data.wireIndices.length : 0;
    this.indexGlType = data.use32Bit ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    this.vao = this.vbo = this.ibo = this.wireIbo = null;

    // WebGL reports most failures through the context rather than exceptions.
    // Project uploads fail closed on an existing error rather than attributing
    // it to this mesh or silently consuming it and publishing a broken mesh.
    const check = stage => {
      if (!checkErrors) return;
      if (gl.isContextLost()) throw new Error(`WebGL context lost (${stage})`);
      const error=gl.getError();
      if (error!==gl.NO_ERROR) throw new Error(`WebGL error ${error} (${stage})`);
    };
    check('before mesh upload');
    const previousVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const previousArrayBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const restore=()=>{
      gl.bindVertexArray(previousVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER,previousArrayBuffer);
    };
    try {
      this.vao = gl.createVertexArray();
      if (!this.vao) throw new Error('WebGL vertex array allocation failed');
      gl.bindVertexArray(this.vao);

      this.vbo = gl.createBuffer();
      if (!this.vbo) throw new Error('WebGL vertex buffer allocation failed');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
      check('vertex buffer upload');

      const stride = 32;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);

      this.ibo = gl.createBuffer();
      if (!this.ibo) throw new Error('WebGL index buffer allocation failed');
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
      check('index buffer upload');

      if (this.wireCount > 0) {
        this.wireIbo = gl.createBuffer();
        if (!this.wireIbo) throw new Error('WebGL wire buffer allocation failed');
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.wireIbo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.wireIndices, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
        check('wire buffer upload');
      }
      restore();
      check('mesh upload completion');
    } catch (error) {
      // Preserve the original failure, even if a lost context prevents cleanup.
      try { restore(); } catch (_) {}
      for (const [handle,remove] of [[this.vao,'deleteVertexArray'],[this.vbo,'deleteBuffer'],[this.ibo,'deleteBuffer'],[this.wireIbo,'deleteBuffer']]) {
        if(handle) try {gl[remove](handle);} catch (_) {}
      }
      this.vao = this.vbo = this.ibo = this.wireIbo = null;
      throw error;
    }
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

function projectWorldToScreenUV(vpMat, wx, wy, wz) {
  const m = vpMat.m;
  const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
  const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
  const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
  if (cw <= 0.05) return [0.5, 0.5, 0.0];
  const u = (cx / cw) * 0.5 + 0.5;
  const v = (cy / cw) * 0.5 + 0.5;
  // Smooth fade near screen borders so lens flares never pop abruptly
  const edgeVis = Math.max(0, 1.0 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 1.45);
  return [u, v, edgeVis];
}

export class WebGL2Renderer {
  constructor(gl) {
    this.gl = gl;
    // Enable floating-point HDR render targets when supported by the GPU!
    this.hdrFloatExt = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');

    this.skyShader = new GLShader(gl, SKY_VERT, SKY_FRAG);
    this.pbrShader = new GLShader(gl, PBR_LITERAY_VERT, PBR_LITERAY_FRAG);
    this.waterShader = new GLShader(gl, WATER_VERT, WATER_FRAG);
    this.vfxShader = new GLShader(gl, VFX_VERT, VFX_FRAG);
    this.postShader = new GLShader(gl, POST_CAS_VERT, POST_CAS_FRAG);
    this.wireShader = new GLShader(gl, WIRE_VERT, WIRE_FRAG);

    this.emptyVao = gl.createVertexArray();
    this.frameInterpolation = new FrameInterpolation(gl, new GLShader(gl, FRAME_INTERPOLATION_VERT, FRAME_INTERPOLATION_FRAG), this.emptyVao);
    this.clothVao = gl.createVertexArray();
    this.clothVbo = gl.createBuffer();

    // AstraVFX™ GPU Billboard VAO & Dynamic Stream VBO
    this.vfxVao = gl.createVertexArray();
    this.vfxVbo = gl.createBuffer();
    this._setupVfxVao(gl);

    // Ping-pong HDR FBOs + Scene Backdrop Texture for Real Glass Refraction!
    this.fbos = [null, null];
    this.fboTexs = [null, null];
    this.backdropTex = null;
    this.fboDepth = null;
    this.fboW = 0;
    this.fboH = 0;
    this.pingIndex = 0;
    this.hasHistory = false;
    this.isHdrActive = false;

    this.dummyWhiteTex = this._createDummyWhiteTex(gl);
    this.customHeroMesh = null;
    this.projectMeshes = new ProjectMeshCache(data => new GLMesh(gl, data, {checkErrors:true}), mesh => mesh.destroy(gl));
    this.projectTextures = new ProjectTextureCache(gl,{onChange:()=>{this.hasHistory=false;},onError:id=>{if(this.onProjectTextureError)this.onProjectTextureError(id);}});
    this._glassQueue = [];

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

  get hdrSupported() {
    return this.isHdrActive;
  }

  _setupVfxVao(gl) {
    gl.bindVertexArray(this.vfxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vfxVbo);
    const stride = FLOATS_PER_VFX_VERT * 4; // 48 bytes
    gl.enableVertexAttribArray(0); // a_Center (vec3)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); // a_Corner (vec2)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); // a_SizeSeed (vec2)
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3); // a_KindLife (vec2)
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 28);
    gl.enableVertexAttribArray(4); // a_Color (vec3)
    gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 36);
    gl.bindVertexArray(null);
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

  _allocSceneColorTex(gl, w, h, mode) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (mode === 2) {
      // Packed 32-bit Hardware HDR (R11F_G11F_B10F): 50% less VRAM bandwidth than RGBA16F with full HDR!
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R11F_G11F_B10F, w, h, 0, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV, null);
    } else if (mode === 1) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  _ensureBackdropTex(w, h) {
    if (this.backdropTex && this.backdropW === w && this.backdropH === h && this.backdropMode === this._fboColorMode) {
      return;
    }
    const gl = this.gl;
    if (this.backdropTex) gl.deleteTexture(this.backdropTex);
    this.backdropTex = this._allocSceneColorTex(gl, w, h, this._fboColorMode || 0);
    this.backdropW = w;
    this.backdropH = h;
    this.backdropMode = this._fboColorMode || 0;
  }

  _ensurePingPongFbos(w, h) {
    const gl = this.gl;
    // Quantize to 16-pixel alignment to prevent FBO thrashing & align mobile tile GPUs
    w = Math.max(64, (w + 15) & ~15);
    h = Math.max(64, (h + 15) & ~15);
    if (this.fbos[0] && this.fboW === w && this.fboH === h) return;

    for (let i = 0; i < 2; i++) {
      if (this.fbos[i]) gl.deleteFramebuffer(this.fbos[i]);
      if (this.fboTexs[i]) gl.deleteTexture(this.fboTexs[i]);
    }
    if (this.backdropTex) {
      gl.deleteTexture(this.backdropTex);
      this.backdropTex = null;
    }
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);

    this.fboW = w;
    this.fboH = h;
    this.hasHistory = false;

    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    const modes = this.hdrFloatExt ? [2, 1, 0] : [0];
    for (let mIdx = 0; mIdx < modes.length; mIdx++) {
      const colorMode = modes[mIdx];
      let ok = true;
      for (let i = 0; i < 2; i++) {
        const tex = this._allocSceneColorTex(gl, w, h, colorMode);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          ok = false;
        }
        this.fboTexs[i] = tex;
        this.fbos[i] = fb;
      }
      if (ok) {
        this._fboColorMode = colorMode;
        this.isHdrActive = colorMode > 0;
        break;
      }
      for (let i = 0; i < 2; i++) {
        gl.deleteFramebuffer(this.fbos[i]);
        gl.deleteTexture(this.fboTexs[i]);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _bindMatUniforms(gl, mat) {
    if (mat === this._lastBoundMat) return;
    this._lastBoundMat = mat;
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
    if (e.projectAssetId) {
      const mesh = this.projectMeshes.get(e.projectAssetId);
      if (!mesh) throw new Error('Отсутствует GPU-модель проекта: ' + e.projectAssetId);
      return mesh;
    }
    if (e.meshType === CUSTOM_MODEL_MESH_TYPE && this.customHeroMesh) {
      return this.customHeroMesh;
    }
    const bucket = this.meshBank[e.meshType] || this.meshBank[MESH_TYPES.CUBE];
    return bucket[lod];
  }

  canPresentInterpolated() { return this.hasHistory && this.frameInterpolation.ready; }
  presentInterpolated(alpha) { return this.canPresentInterpolated() && this.frameInterpolation.present(alpha); }

  render(engine, screenW, screenH, presentAlpha=1) {
    const gl = this.gl;
    this.lastDrawCalls = 0;
    this.lastTriangles = 0;
    let culled = 0;

    const isV3 = engine.engineVersion === '3.0.0';
    const scale = engine.hyperOpt.getEffectiveScale(engine);
    const reqW = Math.max(64, Math.round(screenW * scale));
    const reqH = Math.max(64, Math.round(screenH * scale));
    this._ensurePingPongFbos(reqW, reqH);
    const rw = this.fboW;
    const rh = this.fboH;

    const currIdx = this.pingIndex;
    const prevIdx = 1 - currIdx;
    const vfx = engine.effectsLibrary;
    const flashInt = (vfx && vfx.flashIntensity > 0.01) ? vfx.flashIntensity : 0.0;
    const fp = vfx ? vfx.flashPos : [0, 1, 0];
    const fc = vfx ? vfx.flashColor : [1, 0.6, 0.2];
    const fr = vfx ? vfx.flashRadius : 12.0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[currIdx]);
    gl.viewport(0, 0, rw, rh);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.05, 0.08, 0.15, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._lastBoundMat = null;

    // 1. Opaque PBR + LiteRay™ Scene FIRST (Front-to-Back for Maximum Hardware Early-Z!)
    this.pbrShader.use(gl);
    this.pbrShader.setMat4(gl, 'u_VP', engine.camera.vp);
    this.pbrShader.setVec3(gl, 'u_CamPos', engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
    this.pbrShader.setVec3(gl, 'u_SunDir', engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
    this.pbrShader.setFloat(gl, 'u_FloorY', engine.physics.floorY);
    this.pbrShader.setInt(gl, 'u_FloorPatternType', engine.floor ? engine.floor.material.patternType : 1);
    this.pbrShader.setFloat(gl, 'u_Time', engine.elapsedSec);
    this.pbrShader.setInt(gl, 'u_BuoyancyWaterEnabled', engine.physics.buoyancyEnabled ? 1 : 0);
    this.pbrShader.setFloat(gl, 'u_WaterLevelY', engine.physics.waterLevelY);
    this.pbrShader.setVec4(gl, 'u_FlashPosRad', fp[0], fp[1], fp[2], fr);
    this.pbrShader.setVec4(gl, 'u_FlashColorInt', fc[0], fc[1], fc[2], flashInt);

    // AstraSR™ 1.5 / 2.0 Sub-Pixel Jitter (paired with exact un-jittering in POST_CAS_FRAG!)
    const srActive = isV3 && engine.astraSR && engine.astraSR.mode > 0;
    const jx = srActive ? (engine.astraSR.jitterX * 1.65) / rw : 0;
    const jy = srActive ? (engine.astraSR.jitterY * 1.65) / rh : 0;
    const currJitterUVX = jx * 0.5;
    const currJitterUVY = jy * 0.5;
    if (this._prevJitterUVX === undefined) {
      this._prevJitterUVX = 0;
      this._prevJitterUVY = 0;
    }
    this.pbrShader.setVec2(gl, 'u_JitterOffset', jx, jy);
    this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
    this.pbrShader.setFloat(gl, 'u_AnimWavePhase', 0.0);

    // High-Resolution 1080p-8K AstraTex™ Library Texture Binding
    const texActive = engine.textureManager && engine.textureManager.isActive(engine.engineVersion);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texActive ? engine.textureManager.activeTexture : this.dummyWhiteTex);
    this.pbrShader.setInt(gl, 'u_AlbedoMap', 1);
    this.pbrShader.setInt(gl, 'u_UseAlbedoMap', 0);
    this.pbrShader.setInt(gl, 'u_ProjectGltfMaterial', 0);
    this.pbrShader.setFloat(gl, 'u_TexDetailScale', texActive ? engine.textureManager.detailScale : 1.0);
    this.pbrShader.setFloat(gl, 'u_TexEmissiveBoost', texActive ? engine.textureManager.getActiveEmissiveBoost() : 0.0);

    // Backdrop refraction disabled during Opaque pass
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.dummyWhiteTex);
    this.pbrShader.setInt(gl, 'u_BackdropTex', 2);
    this.pbrShader.setInt(gl, 'u_UseBackdropRefraction', 0);
    this.pbrShader.setFloat(gl, 'u_DispersionStrength', (!vfx || vfx.chromaticDispersion) ? 1.0 : 0.0);

    engine.techRegistry.applyUniformsAll(gl, this.pbrShader, engine);

    for (const e of engine.entities) {
      if (e.visible) e.updateMatrix();
    }

    const baseLod = Math.min(2, Math.max(0, engine.hyperOpt.recommendedLod + this.forcedLodOffset));
    this._glassQueue.length = 0;
    let floorEnt = null;

    // 1A. Near Hero & Opaque Satellites FIRST (writes near Z-buffer immediately!)
    for (const e of engine.entities) {
      if (!e.visible || e.isDynamicSpawn) continue;
      if (e.isFloor) {
        floorEnt = e;
        continue;
      }
      if (!engine.hyperOpt.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getBoundingRadius() * 1.4)) {
        culled++;
        continue;
      }
      if (e.material.transmission > 0.05) {
        this._glassQueue.push(e);
        continue;
      }

      const isHero = (e === engine.hero);
      if (isHero && isV3 && engine.animController) {
        this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', engine.animController.gpuWaveAmp);
        this.pbrShader.setFloat(gl, 'u_AnimWavePhase', engine.animController.gpuWavePhase);
      } else {
        this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
      }
      const projectTexture=e.projectGltfMaterial ? this.projectTextures.get(e.projectAssetId) : null;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,projectTexture || ((isHero && texActive) ? engine.textureManager.activeTexture : this.dummyWhiteTex));
      this.pbrShader.setInt(gl, 'u_UseAlbedoMap', projectTexture ? 2 : ((isHero && texActive) ? 1 : 0));
      this.pbrShader.setInt(gl, 'u_ProjectGltfMaterial', e.projectGltfMaterial ? 1 : 0);
      const doubleSided=e.meshType===CUSTOM_MODEL_MESH_TYPE && (!e.projectGltfMaterial || e.projectDoubleSided);
      if (doubleSided) gl.disable(gl.CULL_FACE);

      Mat4.multiply(engine.camera.vp, e.modelMatrix, this.mvp);
      const lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
      const mesh = this._resolveEntityMesh(e, lod);

      this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
      this.pbrShader.setMat4(gl, 'u_Model', e.modelMatrix);
      this._bindMatUniforms(gl, e.material);
      this.pbrShader.setInt(gl, 'u_CurrentEntityId', e.id);

      mesh.draw(gl);
      this.lastDrawCalls++;
      this.lastTriangles += mesh.triangleCount;

      if (doubleSided) gl.enable(gl.CULL_FACE);
    }

    this.pbrShader.setInt(gl, 'u_ProjectGltfMaterial', 0);
    this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
    this.pbrShader.setInt(gl, 'u_UseAlbedoMap', 0);

    // 1B. Static Architectural Map Batches SECOND (occludes floor & sky behind skyscrapers!)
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

    // 2C. VAO-Batched Opaque Dynamic Physics Bodies
    const spawnLod = (engine.entities.length > 18 || engine.hyperOpt.enabled) ? 2 : Math.min(2, baseLod + 1);
    for (let shape = 0; shape <= 5; shape++) {
      let boundMesh = null;
      for (const e of engine.entities) {
        if (!e.visible || !e.isDynamicSpawn || e.meshType !== shape) continue;
        if (!engine.hyperOpt.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getBoundingRadius() * 1.25)) {
          culled++;
          continue;
        }
        if (e.material.transmission > 0.05) {
          this._glassQueue.push(e);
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
    // 1E. Large 72x72m Floor LAST among opaques (Early-Z skips pixels behind buildings & hero!)
    if (floorEnt) {
      Mat4.multiply(engine.camera.vp, floorEnt.modelMatrix, this.mvp);
      const fMesh = this._resolveEntityMesh(floorEnt, baseLod);
      this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
      this.pbrShader.setMat4(gl, 'u_Model', floorEnt.modelMatrix);
      this._bindMatUniforms(gl, floorEnt.material);
      this.pbrShader.setInt(gl, 'u_CurrentEntityId', -100);
      fMesh.draw(gl);
      this.lastDrawCalls++;
      this.lastTriangles += fMesh.triangleCount;
    }

    engine.hyperOpt.culledObjects = culled;
    gl.bindVertexArray(null);

    // 2. Volumetric Cloud Sky Dome AFTER Opaque Geometry (Early-Z LEQUAL skips 80%+ hidden pixels!)
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    this.skyShader.use(gl);
    this.skyShader.setMat4(gl, 'u_InvVP', engine.camera.invVP);
    this.skyShader.setVec3(gl, 'u_CamPos', engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
    this.skyShader.setVec3(gl, 'u_SunDir', engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
    this.skyShader.setFloat(gl, 'u_Time', engine.elapsedSec);
    this.skyShader.setVec2(gl, 'u_JitterOffset', jx, jy);
    this.skyShader.setVec4(gl, 'u_FlashColorInt', fc[0], fc[1], fc[2], flashInt);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    this.lastDrawCalls++;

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
      this.waterShader.setVec4(gl, 'u_FlashPosRad', fp[0], fp[1], fp[2], fr);
      this.waterShader.setVec4(gl, 'u_FlashColorInt', fc[0], fc[1], fc[2], flashInt);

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

    // 4. AstraVFX™ Realistic 3D Explosions, Volumetric Fireballs, Shockwaves, Sparks & Weather!
    if (vfx && (vfx.smokeVertCount > 0 || vfx.additiveVertCount > 0)) {
      const vm = engine.camera.view.m;
      const camRightX = vm[0], camRightY = vm[4], camRightZ = vm[8];
      const camUpX = vm[1], camUpY = vm[5], camUpZ = vm[9];

      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      this.vfxShader.use(gl);
      this.vfxShader.setMat4(gl, 'u_VP', engine.camera.vp);
      this.vfxShader.setVec3(gl, 'u_CamRight', camRightX, camRightY, camRightZ);
      this.vfxShader.setVec3(gl, 'u_CamUp', camUpX, camUpY, camUpZ);
      this.vfxShader.setFloat(gl, 'u_Time', engine.elapsedSec);
      gl.bindVertexArray(this.vfxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vfxVbo);

      // 4A. Volumetric Billowing Smoke Pass (Alpha-Blended)
      if (vfx.smokeVertCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const sub = vfx.smokeVerts.subarray(0, vfx.smokeVertCount * FLOATS_PER_VFX_VERT);
        gl.bufferData(gl.ARRAY_BUFFER, sub, gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, vfx.smokeVertCount);
        this.lastDrawCalls++;
        this.lastTriangles += vfx.smokeVertCount / 3;
      }

      // 4B. HDR Fireball, Mach Shockwave, Ballistic Sparks & Plasma Pass (Additive)
      if (vfx.additiveVertCount > 0) {
        gl.blendFunc(gl.ONE, gl.ONE);
        const sub = vfx.additiveVerts.subarray(0, vfx.additiveVertCount * FLOATS_PER_VFX_VERT);
        gl.bufferData(gl.ARRAY_BUFFER, sub, gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, vfx.additiveVertCount);
        this.lastDrawCalls++;
        this.lastTriangles += vfx.additiveVertCount / 3;
      }

      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }

    // 5. TRUE SEE-THROUGH OPTICAL GLASS PASS (Lazy VRAM Backdrop Snapshot + Lens Dispersion!)
    if (this._glassQueue.length > 0) {
      sortGlassBackToFront(this._glassQueue, engine.camera.position);
      this._ensureBackdropTex(rw, rh);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, rw, rh);

      this.pbrShader.use(gl);
      this._lastBoundMat = null;
      this.pbrShader.setInt(gl, 'u_BackdropTex', 2);
      this.pbrShader.setInt(gl, 'u_UseBackdropRefraction', 1);

      for (let i = 0; i < this._glassQueue.length; i++) {
        // Bounded copies allow near glass to refract the previously rendered far glass.
        // Beyond four layers we reuse the latest snapshot to cap bandwidth on mobile.
        if (i > 0 && i < 4) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
          gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, rw, rh);
        }
        const e = this._glassQueue[i];
        const isHero = (e === engine.hero);
        if (isHero && isV3 && engine.animController) {
          this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', engine.animController.gpuWaveAmp);
          this.pbrShader.setFloat(gl, 'u_AnimWavePhase', engine.animController.gpuWavePhase);
        } else {
          this.pbrShader.setFloat(gl, 'u_AnimWaveAmp', 0.0);
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,(isHero && texActive) ? engine.textureManager.activeTexture : this.dummyWhiteTex);
        this.pbrShader.setInt(gl, 'u_UseAlbedoMap', (isHero && texActive) ? 1 : 0);

        if (e.meshType === CUSTOM_MODEL_MESH_TYPE) gl.disable(gl.CULL_FACE);

        Mat4.multiply(engine.camera.vp, e.modelMatrix, this.mvp);
        const lod = e.isDynamicSpawn ? spawnLod : baseLod;
        const mesh = this._resolveEntityMesh(e, lod);

        this.pbrShader.setMat4(gl, 'u_MVP', this.mvp);
        this.pbrShader.setMat4(gl, 'u_Model', e.modelMatrix);
        this._bindMatUniforms(gl, e.material);
        this.pbrShader.setInt(gl, 'u_CurrentEntityId', e.id);

        mesh.draw(gl);
        this.lastDrawCalls++;
        this.lastTriangles += mesh.triangleCount;

        if (e.meshType === CUSTOM_MODEL_MESH_TYPE) gl.enable(gl.CULL_FACE);
      }
      this.pbrShader.setInt(gl, 'u_UseBackdropRefraction', 0);
      gl.bindVertexArray(null);
    }

    // 6. Optional Soft-Body Cloth & Wireframe Overlay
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

    // Discard tile-local 24-bit Depth Buffer before leaving FBO -> saves 30%-45% mobile GPU bandwidth!
    if (typeof gl.invalidateFramebuffer === 'function') {
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    }

    // 7. Fullscreen Astra DLSS 1.5 ⚡ / DLSS 2.0 💎 + ChronoFrame™ + HDR Bloom + Lens Flare Pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, screenW, screenH);
    gl.disable(gl.DEPTH_TEST);

    const srCfg = (isV3 && engine.astraSR)
      ? engine.astraSR.getActiveConfig('3.0.0')
      : { id: 0, temporalBlend: 0, sharpness: engine.hyperOpt.casSharpness };
    const chronoMult = (isV3 && engine.chronoFrame) ? engine.chronoFrame.getMultiplier('3.0.0') : 1;

    this.postShader.use(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTexs[currIdx]);
    this.postShader.setInt(gl, 'u_SceneTex', 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.hasHistory ? this.fboTexs[prevIdx] : this.fboTexs[currIdx]);
    this.postShader.setInt(gl, 'u_HistoryTex', 1);

    this.postShader.setVec2(gl, 'u_TexelSize', 1.0 / rw, 1.0 / rh);
    this.postShader.setVec2(gl, 'u_RenderRes', rw, rh);
    this.postShader.setVec4(
      gl,
      'u_JitterUV',
      currJitterUVX,
      currJitterUVY,
      this.hasHistory ? this._prevJitterUVX : currJitterUVX,
      this.hasHistory ? this._prevJitterUVY : currJitterUVY
    );
    this.postShader.setFloat(gl, 'u_Sharpness', (isV3 && srCfg.id > 0) ? srCfg.sharpness : engine.hyperOpt.casSharpness);
    this.postShader.setFloat(gl, 'u_TemporalBlend', this.hasHistory ? srCfg.temporalBlend : 0.0);
    this.postShader.setInt(gl, 'u_DlssGen', (engine.astraSR && engine.astraSR.generation) ? engine.astraSR.generation : 15);
    this.postShader.setInt(gl, 'u_ChronoEnabled', 0);
    this.postShader.setVec2(
      gl,
      'u_MotionVec',
      engine.chronoFrame ? engine.chronoFrame.motionVecX : 0,
      engine.chronoFrame ? engine.chronoFrame.motionVecY : 0
    );
    this.postShader.setFloat(gl, 'u_SubFrameAlpha', chronoMult > 1 ? 0.5 : 0.0);

    // HDR Bloom + Optical Lens Flare uniforms
    const bloomAmt = (vfx && vfx.bloomEnabled) ? vfx.bloomIntensity : 0.0;
    const flareAmt = (vfx && vfx.lensFlareEnabled) ? vfx.flareIntensity : 0.0;
    this.postShader.setFloat(gl, 'u_BloomStrength', bloomAmt);
    this.postShader.setFloat(gl, 'u_FlareStrength', flareAmt);
    this.postShader.setFloat(gl, 'u_Aspect', screenW / Math.max(1, screenH));

    const sunScreen = projectWorldToScreenUV(
      engine.camera.vp,
      engine.camera.position.x + engine.sunDir.x * 90.0,
      engine.camera.position.y + engine.sunDir.y * 90.0,
      engine.camera.position.z + engine.sunDir.z * 90.0
    );
    this.postShader.setVec3(gl, 'u_SunScreenPos', sunScreen[0], sunScreen[1], sunScreen[2]);

    const flashScreen = flashInt > 0.05
      ? projectWorldToScreenUV(engine.camera.vp, fp[0], fp[1], fp[2])
      : [0.5, 0.5, 0.0];
    this.postShader.setVec3(gl, 'u_FlashScreenPos', flashScreen[0], flashScreen[1], flashScreen[2] * flashInt);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.lastDrawCalls++;

    let generated=false;
    if (chronoMult > 1) {
      this.frameInterpolation.capture(screenW,screenH,this.hasHistory,engine.chronoFrame.motionVecX,engine.chronoFrame.motionVecY);
      if (presentAlpha < 1 && this.frameInterpolation.ready) generated=this.frameInterpolation.present(presentAlpha);
    } else if (this.frameInterpolation.textures.length) this.frameInterpolation.destroy();
    this.pingIndex = prevIdx;
    this.hasHistory = true;
    this._prevJitterUVX = currJitterUVX;
    this._prevJitterUVY = currJitterUVY;
    return generated;
  }
}
