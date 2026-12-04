package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.world.BackgroundTrafficManager;
import com.astraforge.engine.world.WorldMapManager;
import java.util.ArrayList;
import java.util.List;

/**
 * OpenGL ES 3.0 HDR Unified Renderer (v3.1):
 *  - RGBA16F Floating-Point HDR Ping-Pong Temporal FBOs for AstraSR™ 2.0 (Astra DLSS 2.0) & ChronoFrame™
 *  - Hardware VRAM Scene Backdrop Snapshot (glCopyTexSubImage2D) for True See-Through Optical Glass & Diamond
 *  - LiteRay™ 2.0 True Mirror World/Floor/Water/Cloud/Object/Explosion Reflections
 *  - AstraVFX™ 2-Pass GPU Billboards (Volumetric Smoke + Additive Fireballs, Mach Shockwaves, Sparks)
 *  - AstraTex™ 12-Surface 1080p–8K PBR Textures with Alpha-Height Relief Normal Mapping
 *  - HDR Bloom, Anamorphic Glare & Multi-Ghost Sun/Explosion Lens Flares
 */
public final class AstraRenderer {
    private final Mesh[][] meshBank = new Mesh[7][3];
    private Mesh customHeroMesh = null;
    private Mesh waterGridHigh;
    private Mesh waterGridEco;
    private int fullscreenVaoId = 0;

    private int vfxVaoId = 0;
    private int vfxVboId = 0;

    private int backdropTexId = 0;
    private int backdropW = 0;
    private int backdropH = 0;
    private int backdropFmt = 0;
    private Material lastBoundMaterial = null;

    private final List<Entity> glassQueue = new ArrayList<Entity>(32);

    private final ShaderProgram skyShader = new ShaderProgram(AstraShaders.SKY_VERT, AstraShaders.SKY_FRAG);
    private final ShaderProgram pbrShader = new ShaderProgram(AstraShaders.PBR_LITERAY_VERT, AstraShaders.PBR_LITERAY_FRAG);
    private final ShaderProgram waterShader = new ShaderProgram(AstraShaders.WATER_VERT, AstraShaders.WATER_FRAG);
    private final ShaderProgram vfxShader = new ShaderProgram(AstraShaders.VFX_VERT, AstraShaders.VFX_FRAG);
    private final ShaderProgram postCasShader = new ShaderProgram(AstraShaders.POST_CAS_VERT, AstraShaders.POST_CAS_FRAG);
    private final ShaderProgram wireShader = new ShaderProgram(AstraShaders.WIRE_VERT, AstraShaders.WIRE_FRAG);

    private final OffscreenFBO sceneFboA = new OffscreenFBO();
    private final OffscreenFBO sceneFboB = new OffscreenFBO();
    private boolean pingFlip = false;
    private boolean hasHistory = false;
    private float prevJitterUVX = 0f;
    private float prevJitterUVY = 0f;

    public int surfaceWidth = 1080;
    public int surfaceHeight = 1920;
    public boolean wireframeOverlay = false;
    public int forcedLodOffset = 0;

    public int lastDrawCalls = 0;
    public int lastTriangles = 0;
    // Actual quantized FBO size used by the most recent render.
    public int lastRenderWidth = 0, lastRenderHeight = 0;

    private final Mat4 mvpMatrix = new Mat4();
    private final Mat4 identityModel = new Mat4();
    private final float[] tmpScreenSun = new float[3];
    private final float[] tmpScreenFlash = new float[3];

    public AstraRenderer() {
        buildMeshBank();
    }

    public boolean isHdrActive() {
        return sceneFboA.isHdr;
    }

    public void setCustomHeroMesh(Mesh m) {
        this.customHeroMesh = m;
    }

    public void resetTemporalHistory() {
        this.hasHistory = false;
    }

    private void buildMeshBank() {
        meshBank[MeshFactory.MESH_CUBE][0] = MeshFactory.createBeveledCube(0.62f, 3);
        meshBank[MeshFactory.MESH_CUBE][1] = MeshFactory.createBeveledCube(0.62f, 2);
        meshBank[MeshFactory.MESH_CUBE][2] = MeshFactory.createBeveledCube(0.62f, 1);

        meshBank[MeshFactory.MESH_SPHERE][0] = MeshFactory.createSphere(0.68f, 48, 32);
        meshBank[MeshFactory.MESH_SPHERE][1] = MeshFactory.createSphere(0.68f, 28, 18);
        meshBank[MeshFactory.MESH_SPHERE][2] = MeshFactory.createSphere(0.68f, 14, 10);

        meshBank[MeshFactory.MESH_CYLINDER][0] = MeshFactory.createCylinder(0.56f, 1.24f, 44);
        meshBank[MeshFactory.MESH_CYLINDER][1] = MeshFactory.createCylinder(0.56f, 1.24f, 26);
        meshBank[MeshFactory.MESH_CYLINDER][2] = MeshFactory.createCylinder(0.56f, 1.24f, 14);

        meshBank[MeshFactory.MESH_TORUS][0] = MeshFactory.createTorus(0.54f, 0.22f, 48, 26);
        meshBank[MeshFactory.MESH_TORUS][1] = MeshFactory.createTorus(0.54f, 0.22f, 28, 16);
        meshBank[MeshFactory.MESH_TORUS][2] = MeshFactory.createTorus(0.54f, 0.22f, 16, 10);

        meshBank[MeshFactory.MESH_CAPSULE][0] = MeshFactory.createCapsule(0.45f, 0.68f, 40, 12);
        meshBank[MeshFactory.MESH_CAPSULE][1] = MeshFactory.createCapsule(0.45f, 0.68f, 24, 8);
        meshBank[MeshFactory.MESH_CAPSULE][2] = MeshFactory.createCapsule(0.45f, 0.68f, 14, 4);

        meshBank[MeshFactory.MESH_CONE][0] = MeshFactory.createCone(0.64f, 1.30f, 44);
        meshBank[MeshFactory.MESH_CONE][1] = MeshFactory.createCone(0.64f, 1.30f, 26);
        meshBank[MeshFactory.MESH_CONE][2] = MeshFactory.createCone(0.64f, 1.30f, 14);

        Mesh floor = MeshFactory.createFloorDisc(36.0f, 64);
        meshBank[MeshFactory.MESH_FLOOR][0] = floor;
        meshBank[MeshFactory.MESH_FLOOR][1] = floor;
        meshBank[MeshFactory.MESH_FLOOR][2] = floor;

        waterGridHigh = MeshFactory.createWaterGrid(24.5f, 52);
        waterGridEco = MeshFactory.createWaterGrid(24.5f, 28);
    }

    private void setupVfxVao() {
        int[] ids = new int[2];
        GLES30.glGenVertexArrays(1, ids, 0);
        vfxVaoId = ids[0];
        GLES30.glGenBuffers(1, ids, 1);
        vfxVboId = ids[1];

        GLES30.glBindVertexArray(vfxVaoId);
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vfxVboId);
        int stride = EffectsLibrary.FLOATS_PER_VERT * 4; // 48 bytes
        GLES30.glEnableVertexAttribArray(0);
        GLES30.glVertexAttribPointer(0, 3, GLES30.GL_FLOAT, false, stride, 0);
        GLES30.glEnableVertexAttribArray(1);
        GLES30.glVertexAttribPointer(1, 2, GLES30.GL_FLOAT, false, stride, 12);
        GLES30.glEnableVertexAttribArray(2);
        GLES30.glVertexAttribPointer(2, 2, GLES30.GL_FLOAT, false, stride, 20);
        GLES30.glEnableVertexAttribArray(3);
        GLES30.glVertexAttribPointer(3, 2, GLES30.GL_FLOAT, false, stride, 28);
        GLES30.glEnableVertexAttribArray(4);
        GLES30.glVertexAttribPointer(4, 3, GLES30.GL_FLOAT, false, stride, 36);
        GLES30.glBindVertexArray(0);
    }

    private void ensureBackdropTex(int w, int h, int internalFmt) {
        if (backdropTexId != 0 && backdropW == w && backdropH == h && backdropFmt == internalFmt) {
            return;
        }
        if (backdropTexId != 0) {
            GLES30.glDeleteTextures(1, new int[] { backdropTexId }, 0);
            backdropTexId = 0;
        }
        int[] ids = new int[1];
        GLES30.glGenTextures(1, ids, 0);
        backdropTexId = ids[0];
        backdropW = w;
        backdropH = h;
        backdropFmt = internalFmt;

        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, backdropTexId);
        if (internalFmt == GLES30.GL_R11F_G11F_B10F) {
            GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_R11F_G11F_B10F, w, h, 0,
                GLES30.GL_RGB, GLES30.GL_UNSIGNED_INT_10F_11F_11F_REV, null);
        } else if (internalFmt == GLES30.GL_RGBA16F) {
            GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA16F, w, h, 0,
                GLES30.GL_RGBA, GLES30.GL_HALF_FLOAT, null);
        } else {
            GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA8, w, h, 0,
                GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, null);
        }
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE);
    }

    private static void projectWorldToScreenUV(Mat4 vp, float wx, float wy, float wz, float[] out3) {
        float[] m = vp.m;
        float cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
        float cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
        float cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
        if (cw <= 0.05f) {
            out3[0] = 0.5f; out3[1] = 0.5f; out3[2] = 0f;
            return;
        }
        float u = (cx / cw) * 0.5f + 0.5f;
        float v = (cy / cw) * 0.5f + 0.5f;
        float edge = Math.max(0f, 1.0f - Math.max(Math.abs(u - 0.5f), Math.abs(v - 0.5f)) * 1.55f);
        out3[0] = u;
        out3[1] = v;
        out3[2] = edge;
    }

    public void onSurfaceCreated(AstraEngine engine) {
        skyShader.markContextLost();
        pbrShader.markContextLost();
        waterShader.markContextLost();
        vfxShader.markContextLost();
        postCasShader.markContextLost();
        wireShader.markContextLost();
        sceneFboA.markContextLost();
        sceneFboB.markContextLost();
        backdropTexId = 0;
        backdropW = 0;
        backdropH = 0;
        hasHistory = false;

        for (int t = 0; t < meshBank.length; t++) {
            for (int l = 0; l < 3; l++) {
                if (meshBank[t][l] != null) meshBank[t][l].markContextLost();
            }
        }
        if (customHeroMesh != null) customHeroMesh.markContextLost();
        for (Entity e : engine.scene.entities) {
            if (e.projectMesh != null) e.projectMesh.markContextLost();
            if (e.projectTexture != null) e.projectTexture.markContextLost();
        }
        if (waterGridHigh != null) waterGridHigh.markContextLost();
        if (waterGridEco != null) waterGridEco.markContextLost();

        List<WorldMapManager.StaticBatchDraw> mapBatches = engine.worldMap.mapBatches;
        for (int i = 0; i < mapBatches.size(); i++) {
            mapBatches.get(i).mesh.markContextLost();
        }

        int[] vaos = new int[1];
        GLES30.glGenVertexArrays(1, vaos, 0);
        fullscreenVaoId = vaos[0];

        setupVfxVao();
        engine.textureManager.onSurfaceCreated();

        GLES30.glEnable(GLES30.GL_DEPTH_TEST);
        GLES30.glEnable(GLES30.GL_CULL_FACE);
        GLES30.glCullFace(GLES30.GL_BACK);
    }

    public void onSurfaceChanged(int width, int height) {
        this.surfaceWidth = Math.max(1, width);
        this.surfaceHeight = Math.max(1, height);
        this.hasHistory = false;
    }

    private Mesh resolveEntityMesh(Entity e, int lod) {
        if (e.projectMesh != null) return e.projectMesh;
        if (e.meshType == MeshFactory.MESH_CUSTOM_MODEL && customHeroMesh != null) {
            return customHeroMesh;
        }
        return meshBank[Math.max(0, Math.min(6, e.meshType))][lod];
    }

    public void render(AstraEngine engine) {
        lastDrawCalls = 0;
        lastTriangles = 0;
        int culled = 0;
        glassQueue.clear();

        boolean isV3 = engine.isVersion3();
        float scale = engine.hyperOptTech.getEffectiveRenderScale(engine);
        int reqW = Math.max(64, Math.round(surfaceWidth * scale));
        int reqH = Math.max(64, Math.round(surfaceHeight * scale));

        engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);

        int prevFboW = sceneFboA.width;
        int prevFboH = sceneFboA.height;
        sceneFboA.ensureSize(reqW, reqH);
        sceneFboB.ensureSize(reqW, reqH);
        int fboW = sceneFboA.width;
        int fboH = sceneFboA.height;
        lastRenderWidth=fboW;lastRenderHeight=fboH;
        if (prevFboW != fboW || prevFboH != fboH) {
            hasHistory = false;
        }

        OffscreenFBO currFbo = pingFlip ? sceneFboB : sceneFboA;
        OffscreenFBO prevFbo = pingFlip ? sceneFboA : sceneFboB;

        EffectsLibrary vfx = engine.effectsLibrary;
        float flashInt = (vfx != null && vfx.flashIntensity > 0.01f) ? vfx.flashIntensity : 0f;

        currFbo.bind();
        GLES30.glDepthMask(true);
        GLES30.glEnable(GLES30.GL_DEPTH_TEST);
        GLES30.glDepthFunc(GLES30.GL_LESS);
        GLES30.glEnable(GLES30.GL_CULL_FACE);
        GLES30.glClearColor(0.05f, 0.08f, 0.15f, 1.0f);
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT | GLES30.GL_DEPTH_BUFFER_BIT);
        lastBoundMaterial = null;

        // 1. Opaque PBR + LiteRay™ Scene FIRST (Front-to-Back for Maximum Hardware Early-Z!)
        pbrShader.use();
        pbrShader.setMat4("u_VP", engine.camera.viewProjMatrix);
        pbrShader.setVec3("u_CamPos", engine.camera.position);
        pbrShader.setVec3("u_SunDir", engine.scene.sunDirection);
        pbrShader.setFloat("u_FloorY", engine.physics.floorY);
        pbrShader.setInt("u_FloorPatternType", engine.floorEntity != null ? engine.floorEntity.material.patternType : 1);
        pbrShader.setFloat("u_Time", engine.elapsedTimeSec);
        pbrShader.setInt("u_BuoyancyWaterEnabled", engine.physics.buoyancyEnabled ? 1 : 0);
        pbrShader.setFloat("u_WaterLevelY", engine.physics.waterLevelY);
        pbrShader.setVec4("u_FlashPosRad", vfx.flashPos.x, vfx.flashPos.y, vfx.flashPos.z, vfx.flashRadius);
        pbrShader.setVec4("u_FlashColorInt", vfx.flashColor.x, vfx.flashColor.y, vfx.flashColor.z, flashInt);

        float jx = (isV3 && engine.astraSRTech.getMode() > 0) ? (engine.astraSRTech.jitterX * 1.65f) / fboW : 0f;
        float jy = (isV3 && engine.astraSRTech.getMode() > 0) ? (engine.astraSRTech.jitterY * 1.65f) / fboH : 0f;
        float currJitterUVX = jx * 0.5f;
        float currJitterUVY = jy * 0.5f;
        pbrShader.setVec2("u_JitterOffset", jx, jy);
        pbrShader.setFloat("u_AnimWaveAmp", 0f);
        pbrShader.setFloat("u_AnimWavePhase", 0f);

        boolean texActive = isV3 && engine.textureManager.currentStyle > 0;
        engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);
        pbrShader.setInt("u_AlbedoMap", 1);
        pbrShader.setInt("u_UseAlbedoMap", 0);
        pbrShader.setInt("u_ProjectGltfMaterial", 0);
        pbrShader.setFloat("u_TexDetailScale", engine.textureManager.getDetailScale());
        pbrShader.setFloat("u_TexEmissiveBoost", texActive ? engine.textureManager.getActiveEmissiveBoost() : 0f);

        GLES30.glActiveTexture(GLES30.GL_TEXTURE2);
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, backdropTexId);
        pbrShader.setInt("u_BackdropTex", 2);
        pbrShader.setInt("u_UseBackdropRefraction", 0);
        pbrShader.setFloat("u_DispersionStrength", vfx.chromaticDispersion ? 1.0f : 0.0f);

        engine.techRegistry.applyUniformsAll(pbrShader, engine);

        List<Entity> entities = engine.scene.entities;
        int entityCount = entities.size();
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (e.visible) e.updateModelMatrix();
        }

        int baseLod = Math.min(2, Math.max(0, engine.hyperOptTech.getRecommendedLod() + forcedLodOffset));
        Entity floorEnt = null;

        // 1A. Near Hero + Satellites FIRST (populates near Z-buffer immediately!)
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (!e.visible || e.isDynamicSpawn) continue;
            if (e.isFloor) {
                floorEnt = e;
                continue;
            }
            if (!engine.hyperOptTech.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getApproxWorldRadius() * 1.4f)) {
                culled++;
                continue;
            }
            if (e.material.transmission > 0.05f) {
                glassQueue.add(e);
                continue;
            }

            boolean isHero = (e == engine.heroEntity);
            if (isHero && isV3) {
                pbrShader.setFloat("u_AnimWaveAmp", engine.animController.gpuWaveAmp);
                pbrShader.setFloat("u_AnimWavePhase", engine.animController.gpuWavePhase);
            } else {
                pbrShader.setFloat("u_AnimWaveAmp", 0f);
            }
            if (e.projectTexture != null) e.projectTexture.bind(GLES30.GL_TEXTURE1);
            else if (isHero && texActive) engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);
            pbrShader.setInt("u_UseAlbedoMap", e.projectTexture != null ? 2 : ((isHero && texActive) ? 1 : 0));
            pbrShader.setInt("u_ProjectGltfMaterial", e.projectGltfMaterial ? 1 : 0);
            boolean twoSided=((e.projectMesh != null && !e.projectPrimitive) || e.meshType == MeshFactory.MESH_CUSTOM_MODEL) && (!e.projectGltfMaterial || e.projectDoubleSided);
            if (twoSided) GLES30.glDisable(GLES30.GL_CULL_FACE);

            int lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
            Mesh mesh = resolveEntityMesh(e, lod);
            if (mesh != null) {
                Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                pbrShader.setMat4("u_MVP", mvpMatrix);
                pbrShader.setMat4("u_Model", e.modelMatrix);
                bindMaterialUniforms(e.material);
                pbrShader.setInt("u_CurrentEntityId", e.id);
                mesh.drawTriangles();
                lastDrawCalls++;
                lastTriangles += mesh.triangleCount;
            }
            if (twoSided) GLES30.glEnable(GLES30.GL_CULL_FACE);
        }

        pbrShader.setInt("u_ProjectGltfMaterial", 0);
        pbrShader.setFloat("u_AnimWaveAmp", 0f);
        pbrShader.setInt("u_UseAlbedoMap", 0);

        // 1B. Static Architectural Map Batches SECOND (occludes floor & sky behind buildings!)
        List<WorldMapManager.StaticBatchDraw> mapBatches = engine.worldMap.mapBatches;
        if (!mapBatches.isEmpty()) {
            identityModel.identity();
            pbrShader.setMat4("u_MVP", engine.camera.viewProjMatrix);
            pbrShader.setMat4("u_Model", identityModel);
            pbrShader.setInt("u_CurrentEntityId", -150);
            for (int i = 0; i < mapBatches.size(); i++) {
                WorldMapManager.StaticBatchDraw batch = mapBatches.get(i);
                bindMaterialUniforms(batch.material);
                batch.mesh.drawTriangles();
                lastDrawCalls++;
                lastTriangles += batch.mesh.triangleCount;
            }
        }

        // VAO-Batched Opaque Spawned Dynamic Physics Bodies
        int spawnLod = (entityCount > 18 || engine.hyperOptTech.isEnabled()) ? 2 : Math.min(2, baseLod + 1);
        for (int shape = 0; shape <= 5; shape++) {
            Mesh batchMesh = null;
            for (int i = 0; i < entityCount; i++) {
                Entity e = entities.get(i);
                if (!e.visible || !e.isDynamicSpawn || e.meshType != shape) continue;
                if (!engine.hyperOptTech.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getApproxWorldRadius() * 1.25f)) {
                    culled++;
                    continue;
                }
                if (e.material.transmission > 0.05f) {
                    glassQueue.add(e);
                    continue;
                }
                if (batchMesh == null) {
                    batchMesh = meshBank[shape][spawnLod];
                    batchMesh.bindTrianglesVAO();
                }
                Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                pbrShader.setMat4("u_MVP", mvpMatrix);
                pbrShader.setMat4("u_Model", e.modelMatrix);
                bindMaterialUniforms(e.material);
                pbrShader.setInt("u_CurrentEntityId", e.id);
                batchMesh.drawBoundTriangles();
                lastDrawCalls++;
                lastTriangles += batchMesh.triangleCount;
            }
        }

        // Moving Background Traffic, Sky-Trains & Flying Drones Pass
        List<BackgroundTrafficManager.MovingActor> bgActors = engine.trafficManager.actors;
        int bgCount = bgActors.size();
        if (bgCount > 0) {
            int bgLod = engine.hyperOptTech.isEnabled() ? 2 : Math.min(2, baseLod + 1);
            for (int shape = 0; shape <= 5; shape++) {
                Mesh bgMesh = null;
                for (int i = 0; i < bgCount; i++) {
                    BackgroundTrafficManager.MovingActor a = bgActors.get(i);
                    if (a.meshType != shape) continue;
                    if (!engine.hyperOptTech.isSphereInFrustum(a.position.x, a.position.y, a.position.z, 1.35f)) {
                        culled++;
                        continue;
                    }
                    if (bgMesh == null) {
                        bgMesh = meshBank[shape][bgLod];
                        bgMesh.bindTrianglesVAO();
                    }
                    Mat4.multiply(engine.camera.viewProjMatrix, a.modelMatrix, mvpMatrix);
                    pbrShader.setMat4("u_MVP", mvpMatrix);
                    pbrShader.setMat4("u_Model", a.modelMatrix);
                    bindMaterialUniforms(a.material);
                    pbrShader.setInt("u_CurrentEntityId", -300 - i);
                    bgMesh.drawBoundTriangles();
                    lastDrawCalls++;
                    lastTriangles += bgMesh.triangleCount;
                }
            }
        }
        // 1E. Large 72x72m Floor LAST among opaques (Early-Z skips pixels behind buildings & hero!)
        if (floorEnt != null) {
            Mesh fMesh = resolveEntityMesh(floorEnt, baseLod);
            if (fMesh != null) {
                Mat4.multiply(engine.camera.viewProjMatrix, floorEnt.modelMatrix, mvpMatrix);
                pbrShader.setMat4("u_MVP", mvpMatrix);
                pbrShader.setMat4("u_Model", floorEnt.modelMatrix);
                bindMaterialUniforms(floorEnt.material);
                pbrShader.setInt("u_CurrentEntityId", -100);
                fMesh.drawTriangles();
                lastDrawCalls++;
                lastTriangles += fMesh.triangleCount;
            }
        }

        engine.hyperOptTech.culledObjects = culled;
        GLES30.glBindVertexArray(0);

        // 2. Volumetric Cloud Sky Dome AFTER Opaque Geometry (Hardware Early-Z LEQUAL skips 80%+ hidden pixels!)
        GLES30.glDepthMask(false);
        GLES30.glDepthFunc(GLES30.GL_LEQUAL);
        skyShader.use();
        skyShader.setMat4("u_InvVP", engine.camera.invViewProjMatrix);
        skyShader.setVec3("u_CamPos", engine.camera.position);
        skyShader.setVec3("u_SunDir", engine.scene.sunDirection);
        skyShader.setFloat("u_Time", engine.elapsedTimeSec);
        skyShader.setVec2("u_JitterOffset", jx, jy);
        skyShader.setVec4("u_FlashColorInt", vfx.flashColor.x, vfx.flashColor.y, vfx.flashColor.z, flashInt);
        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        GLES30.glDepthFunc(GLES30.GL_LESS);
        GLES30.glDepthMask(true);
        lastDrawCalls++;

        // 3. Realistic 3D Gerstner Wave Water Surface Pass
        if (engine.physics.buoyancyEnabled) {
            GLES30.glEnable(GLES30.GL_BLEND);
            GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
            GLES30.glDisable(GLES30.GL_CULL_FACE);

            waterShader.use();
            waterShader.setMat4("u_VP", engine.camera.viewProjMatrix);
            waterShader.setFloat("u_WaterLevelY", engine.physics.waterLevelY);
            waterShader.setFloat("u_FloorY", engine.physics.floorY);
            waterShader.setFloat("u_Time", engine.elapsedTimeSec);
            waterShader.setVec3("u_CamPos", engine.camera.position);
            waterShader.setVec3("u_SunDir", engine.scene.sunDirection);
            waterShader.setVec4("u_FlashPosRad", vfx.flashPos.x, vfx.flashPos.y, vfx.flashPos.z, vfx.flashRadius);
            waterShader.setVec4("u_FlashColorInt", vfx.flashColor.x, vfx.flashColor.y, vfx.flashColor.z, flashInt);

            int pCount = engine.liteRayTech.getActiveProxyCount();
            waterShader.setInt("u_ProxyCount", pCount);
            if (pCount > 0) {
                waterShader.setVec4Array("u_ProxyPosRad", pCount, engine.liteRayTech.getProxyPosRadBuffer());
                waterShader.setVec4Array("u_ProxyColorMeta", pCount, engine.liteRayTech.getProxyColorMetaBuffer());
            }

            Mesh wMesh = (baseLod >= 1 || engine.hyperOptTech.isEnabled()) ? waterGridEco : waterGridHigh;
            wMesh.drawTriangles();
            lastDrawCalls++;
            lastTriangles += wMesh.triangleCount;

            GLES30.glDisable(GLES30.GL_BLEND);
            GLES30.glEnable(GLES30.GL_CULL_FACE);
        }

        // 4. AstraVFX™ Realistic 3D Explosions, Volumetric Fireball, Mach Shockwaves & Ambient Particles!
        if (vfx.smokeVertCount > 0 || vfx.additiveVertCount > 0) {
            float[] vm = engine.camera.viewMatrix.m;
            GLES30.glEnable(GLES30.GL_BLEND);
            GLES30.glDepthMask(false);
            GLES30.glDisable(GLES30.GL_CULL_FACE);

            vfxShader.use();
            vfxShader.setMat4("u_VP", engine.camera.viewProjMatrix);
            vfxShader.setVec3("u_CamRight", vm[0], vm[4], vm[8]);
            vfxShader.setVec3("u_CamUp", vm[1], vm[5], vm[9]);
            vfxShader.setFloat("u_Time", engine.elapsedTimeSec);

            GLES30.glBindVertexArray(vfxVaoId);
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vfxVboId);

            if (vfx.smokeVertCount > 0) {
                GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
                GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER,
                    vfx.smokeVertCount * EffectsLibrary.FLOATS_PER_VERT * 4,
                    vfx.smokeBuffer, GLES30.GL_STREAM_DRAW);
                GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, vfx.smokeVertCount);
                lastDrawCalls++;
                lastTriangles += vfx.smokeVertCount / 3;
            }
            if (vfx.additiveVertCount > 0) {
                GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE);
                GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER,
                    vfx.additiveVertCount * EffectsLibrary.FLOATS_PER_VERT * 4,
                    vfx.additiveBuffer, GLES30.GL_STREAM_DRAW);
                GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, vfx.additiveVertCount);
                lastDrawCalls++;
                lastTriangles += vfx.additiveVertCount / 3;
            }

            GLES30.glBindVertexArray(0);
            GLES30.glDepthMask(true);
            GLES30.glDisable(GLES30.GL_BLEND);
            GLES30.glEnable(GLES30.GL_CULL_FACE);
        }

        // 5. TRUE SEE-THROUGH OPTICAL GLASS PASS (Lazy VRAM Backdrop Snapshot + Lens Dispersion!)
        if (!glassQueue.isEmpty()) {
            GlassRenderQueue.sort(glassQueue,engine.camera.position);
            ensureBackdropTex(fboW, fboH, currFbo.internalFormat);
            GLES30.glActiveTexture(GLES30.GL_TEXTURE2);
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, backdropTexId);
            GLES30.glCopyTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, 0, 0, fboW, fboH);

            pbrShader.use();
            lastBoundMaterial = null;
            pbrShader.setInt("u_BackdropTex", 2);
            pbrShader.setInt("u_UseBackdropRefraction", 1);

            for (int i = 0; i < glassQueue.size(); i++) {
                // Match Web: at most four snapshots, so nearer glass can refract
                // already drawn farther layers without unbounded copy overhead.
                if (i > 0 && i < 4) {
                    GLES30.glActiveTexture(GLES30.GL_TEXTURE2);
                    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, backdropTexId);
                    GLES30.glCopyTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, 0, 0, fboW, fboH);
                }
                Entity e = glassQueue.get(i);
                boolean isHero = (e == engine.heroEntity);
                if (isHero && isV3) {
                    pbrShader.setFloat("u_AnimWaveAmp", engine.animController.gpuWaveAmp);
                    pbrShader.setFloat("u_AnimWavePhase", engine.animController.gpuWavePhase);
                } else {
                    pbrShader.setFloat("u_AnimWaveAmp", 0f);
                }
                if (isHero && texActive) engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);
                pbrShader.setInt("u_UseAlbedoMap", (isHero && texActive) ? 1 : 0);

                if ((e.projectMesh != null && !e.projectPrimitive) || e.meshType == MeshFactory.MESH_CUSTOM_MODEL) GLES30.glDisable(GLES30.GL_CULL_FACE);

                int lod = e.isDynamicSpawn ? spawnLod : baseLod;
                Mesh mesh = resolveEntityMesh(e, lod);
                if (mesh != null) {
                    Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                    pbrShader.setMat4("u_MVP", mvpMatrix);
                    pbrShader.setMat4("u_Model", e.modelMatrix);
                    bindMaterialUniforms(e.material);
                    pbrShader.setInt("u_CurrentEntityId", e.id);
                    mesh.drawTriangles();
                    lastDrawCalls++;
                    lastTriangles += mesh.triangleCount;
                }
                if ((e.projectMesh != null && !e.projectPrimitive) || e.meshType == MeshFactory.MESH_CUSTOM_MODEL) GLES30.glEnable(GLES30.GL_CULL_FACE);
            }
            pbrShader.setInt("u_UseBackdropRefraction", 0);
            GLES30.glBindVertexArray(0);
        }

        // 6. Optional Wireframe Mesh Inspector Overlay
        if (wireframeOverlay) {
            GLES30.glEnable(GLES30.GL_BLEND);
            GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
            wireShader.use();
            wireShader.setVec3("u_WireColor", 0.22f, 0.92f, 1.0f);
            for (int i = 0; i < entityCount; i++) {
                Entity e = entities.get(i);
                if (!e.visible || e.isFloor) continue;
                Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                wireShader.setMat4("u_MVP", mvpMatrix);
                int lod = e.isDynamicSpawn ? 2 : baseLod;
                Mesh mesh = resolveEntityMesh(e, lod);
                if (mesh != null) {
                    mesh.drawWireframe();
                    lastDrawCalls++;
                }
            }
            GLES30.glDisable(GLES30.GL_BLEND);
        }

        // Discard tile-local 24-bit Depth Buffer before leaving FBO -> saves 30%-45% mobile GPU bandwidth!
        currFbo.discardDepthAttachment();

        // 7. Fullscreen Astra DLSS 1.5 ⚡ / DLSS 2.0 💎 + ChronoFrame™ + HDR Bloom + Lens Flare Pass
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0);
        GLES30.glViewport(0, 0, surfaceWidth, surfaceHeight);
        GLES30.glDisable(GLES30.GL_DEPTH_TEST);

        postCasShader.use();
        currFbo.bindColorTexture(0);
        postCasShader.setInt("u_SceneTex", 0);
        if (hasHistory) prevFbo.bindColorTexture(1);
        else currFbo.bindColorTexture(1);
        postCasShader.setInt("u_HistoryTex", 1);

        int chronoMult = engine.chronoFrameTech.getMultiplier(isV3);
        float srSharp = (isV3 && engine.astraSRTech.getMode() > 0)
            ? engine.astraSRTech.getSharpnessForEngine(true)
            : engine.hyperOptTech.getCasSharpness();

        postCasShader.setVec2("u_TexelSize", 1.0f / fboW, 1.0f / fboH);
        postCasShader.setVec2("u_RenderRes", (float) fboW, (float) fboH);
        postCasShader.setVec4("u_JitterUV",
            currJitterUVX, currJitterUVY,
            hasHistory ? prevJitterUVX : currJitterUVX,
            hasHistory ? prevJitterUVY : currJitterUVY
        );
        postCasShader.setFloat("u_Sharpness", srSharp);
        postCasShader.setFloat("u_TemporalBlend", hasHistory ? engine.astraSRTech.getTemporalBlend(isV3) : 0f);
        postCasShader.setInt("u_DlssGen", engine.astraSRTech.getGeneration());
        postCasShader.setInt("u_ChronoEnabled", (hasHistory && chronoMult > 1) ? 1 : 0);
        postCasShader.setVec2("u_MotionVec", engine.chronoFrameTech.motionVecX, engine.chronoFrameTech.motionVecY);
        postCasShader.setFloat("u_SubFrameAlpha", chronoMult > 1 ? 0.5f : 0f);

        postCasShader.setFloat("u_BloomStrength", vfx.bloomEnabled ? vfx.bloomIntensity : 0f);
        postCasShader.setFloat("u_FlareStrength", vfx.lensFlareEnabled ? vfx.flareIntensity : 0f);
        postCasShader.setFloat("u_Aspect", (float) surfaceWidth / Math.max(1f, (float) surfaceHeight));

        projectWorldToScreenUV(
            engine.camera.viewProjMatrix,
            engine.camera.position.x + engine.scene.sunDirection.x * 90f,
            engine.camera.position.y + engine.scene.sunDirection.y * 90f,
            engine.camera.position.z + engine.scene.sunDirection.z * 90f,
            tmpScreenSun
        );
        postCasShader.setVec3("u_SunScreenPos", tmpScreenSun[0], tmpScreenSun[1], tmpScreenSun[2]);

        if (flashInt > 0.05f) {
            projectWorldToScreenUV(engine.camera.viewProjMatrix, vfx.flashPos.x, vfx.flashPos.y, vfx.flashPos.z, tmpScreenFlash);
            postCasShader.setVec3("u_FlashScreenPos", tmpScreenFlash[0], tmpScreenFlash[1], tmpScreenFlash[2] * flashInt);
        } else {
            postCasShader.setVec3("u_FlashScreenPos", 0.5f, 0.5f, 0f);
        }

        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        lastDrawCalls++;

        pingFlip = !pingFlip;
        hasHistory = true;
        prevJitterUVX = currJitterUVX;
        prevJitterUVY = currJitterUVY;
    }

    private void bindMaterialUniforms(Material mat) {
        if (mat == lastBoundMaterial) return;
        lastBoundMaterial = mat;
        pbrShader.setVec3("u_Albedo", mat.albedo);
        pbrShader.setFloat("u_Metallic", mat.metallic);
        pbrShader.setFloat("u_Roughness", mat.roughness);
        pbrShader.setFloat("u_Transmission", mat.transmission);
        pbrShader.setFloat("u_IOR", mat.ior);
        pbrShader.setFloat("u_Clearcoat", mat.clearcoat);
        pbrShader.setVec3("u_Emissive", mat.emissive);
        pbrShader.setInt("u_PatternType", mat.patternType);
    }
}
