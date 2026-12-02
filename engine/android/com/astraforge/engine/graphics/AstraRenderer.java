package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.world.BackgroundTrafficManager;
import com.astraforge.engine.world.WorldMapManager;
import java.util.List;

/**
 * OpenGL ES 3.0 Unified Mobile & Tablet/PC Renderer (v2.1.0 ⇄ v3.0.0):
 *  - Ping-Pong Temporal FBO Pipeline for AstraSR™ (DLSS Analogue) & ChronoFrame™ (Frame Generation)
 *  - 1080p -> 8K High-Res PBR Texture Binding
 *  - Custom 3D Model Rendering (.OBJ / .FBX / .JSON) + GPU Skeletal Wave Deformation
 *  - 6-Plane Frustum Culling + Mesh-VAO Batched Multi-Body & Traffic Rendering
 *  - Dedicated 3D Gerstner Wave Water Shader Pass
 */
public final class AstraRenderer {
    private final Mesh[][] meshBank = new Mesh[7][3];
    private Mesh customHeroMesh = null;
    private Mesh waterGridHigh;
    private Mesh waterGridEco;
    private int fullscreenVaoId = 0;

    private final ShaderProgram skyShader = new ShaderProgram(AstraShaders.SKY_VERT, AstraShaders.SKY_FRAG);
    private final ShaderProgram pbrShader = new ShaderProgram(AstraShaders.PBR_LITERAY_VERT, AstraShaders.PBR_LITERAY_FRAG);
    private final ShaderProgram waterShader = new ShaderProgram(AstraShaders.WATER_VERT, AstraShaders.WATER_FRAG);
    private final ShaderProgram postCasShader = new ShaderProgram(AstraShaders.POST_CAS_VERT, AstraShaders.POST_CAS_FRAG);
    private final ShaderProgram wireShader = new ShaderProgram(AstraShaders.WIRE_VERT, AstraShaders.WIRE_FRAG);

    private final OffscreenFBO sceneFboA = new OffscreenFBO();
    private final OffscreenFBO sceneFboB = new OffscreenFBO();
    private boolean pingFlip = false;
    private boolean hasHistory = false;

    public int surfaceWidth = 1080;
    public int surfaceHeight = 1920;
    public boolean wireframeOverlay = false;
    public int forcedLodOffset = 0;

    public int lastDrawCalls = 0;
    public int lastTriangles = 0;

    private final Mat4 mvpMatrix = new Mat4();
    private final Mat4 identityModel = new Mat4();

    public AstraRenderer() {
        buildMeshBank();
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
        meshBank[MeshFactory.MESH_CONE][1] = MeshFactory.createCone(0.64f, 26, 26);
        meshBank[MeshFactory.MESH_CONE][1] = MeshFactory.createCone(0.64f, 1.30f, 26);
        meshBank[MeshFactory.MESH_CONE][2] = MeshFactory.createCone(0.64f, 1.30f, 14);

        Mesh floor = MeshFactory.createFloorDisc(36.0f, 64);
        meshBank[MeshFactory.MESH_FLOOR][0] = floor;
        meshBank[MeshFactory.MESH_FLOOR][1] = floor;
        meshBank[MeshFactory.MESH_FLOOR][2] = floor;

        waterGridHigh = MeshFactory.createWaterGrid(24.5f, 52);
        waterGridEco = MeshFactory.createWaterGrid(24.5f, 28);
    }

    public void onSurfaceCreated(AstraEngine engine) {
        skyShader.markContextLost();
        pbrShader.markContextLost();
        waterShader.markContextLost();
        postCasShader.markContextLost();
        wireShader.markContextLost();
        sceneFboA.markContextLost();
        sceneFboB.markContextLost();
        hasHistory = false;

        for (int t = 0; t < meshBank.length; t++) {
            for (int l = 0; l < 3; l++) {
                if (meshBank[t][l] != null) meshBank[t][l].markContextLost();
            }
        }
        if (customHeroMesh != null) customHeroMesh.markContextLost();
        if (waterGridHigh != null) waterGridHigh.markContextLost();
        if (waterGridEco != null) waterGridEco.markContextLost();

        List<WorldMapManager.StaticBatchDraw> mapBatches = engine.worldMap.mapBatches;
        for (int i = 0; i < mapBatches.size(); i++) {
            mapBatches.get(i).mesh.markContextLost();
        }

        int[] vaos = new int[1];
        GLES30.glGenVertexArrays(1, vaos, 0);
        fullscreenVaoId = vaos[0];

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
        if (e.meshType == MeshFactory.MESH_CUSTOM_MODEL && customHeroMesh != null) {
            return customHeroMesh;
        }
        return meshBank[Math.max(0, Math.min(6, e.meshType))][lod];
    }

    public void render(AstraEngine engine) {
        lastDrawCalls = 0;
        lastTriangles = 0;
        int culled = 0;

        boolean isV3 = engine.isVersion3();
        float scale = engine.hyperOptTech.getEffectiveRenderScale(engine);
        int fboW = Math.max(64, Math.round(surfaceWidth * scale));
        int fboH = Math.max(64, Math.round(surfaceHeight * scale));

        // Pre-bake 1080p-8K GPU procedural texture if dirty BEFORE binding scene FBO!
        engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);

        if (sceneFboA.width != fboW || sceneFboA.height != fboH) {
            hasHistory = false;
        }
        sceneFboA.ensureSize(fboW, fboH);
        sceneFboB.ensureSize(fboW, fboH);

        OffscreenFBO currFbo = pingFlip ? sceneFboB : sceneFboA;
        OffscreenFBO prevFbo = pingFlip ? sceneFboA : sceneFboB;

        currFbo.bind();
        GLES30.glClearColor(0.06f, 0.09f, 0.16f, 1.0f);
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT | GLES30.GL_DEPTH_BUFFER_BIT);

        // 1A. Atmospheric Sky Dome
        GLES30.glDepthMask(false);
        GLES30.glDisable(GLES30.GL_DEPTH_TEST);
        skyShader.use();
        skyShader.setMat4("u_InvVP", engine.camera.invViewProjMatrix);
        skyShader.setVec3("u_CamPos", engine.camera.position);
        skyShader.setVec3("u_SunDir", engine.scene.sunDirection);
        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        lastDrawCalls++;

        // 1B. Opaque PBR + LiteRay™ Scene & Static Architectural Map Batches
        GLES30.glDepthMask(true);
        GLES30.glEnable(GLES30.GL_DEPTH_TEST);
        GLES30.glEnable(GLES30.GL_CULL_FACE);

        pbrShader.use();
        pbrShader.setVec3("u_CamPos", engine.camera.position);
        pbrShader.setVec3("u_SunDir", engine.scene.sunDirection);
        pbrShader.setFloat("u_FloorY", engine.physics.floorY);
        pbrShader.setFloat("u_Time", engine.elapsedTimeSec);
        pbrShader.setInt("u_BuoyancyWaterEnabled", engine.physics.buoyancyEnabled ? 1 : 0);
        pbrShader.setFloat("u_WaterLevelY", engine.physics.waterLevelY);

        float jx = isV3 ? (engine.astraSRTech.jitterX * 1.35f) / fboW : 0f;
        float jy = isV3 ? (engine.astraSRTech.jitterY * 1.35f) / fboH : 0f;
        pbrShader.setVec2("u_JitterOffset", jx, jy);
        pbrShader.setFloat("u_AnimWaveAmp", 0f);
        pbrShader.setFloat("u_AnimWavePhase", 0f);

        boolean texActive = isV3 && engine.textureManager.currentStyle > 0;
        engine.textureManager.ensureReadyAndBind(1, fullscreenVaoId, isV3);
        pbrShader.setInt("u_AlbedoMap", 1);
        pbrShader.setInt("u_UseAlbedoMap", 0);
        pbrShader.setFloat("u_TexDetailScale", engine.textureManager.getDetailScale());

        engine.techRegistry.applyUniformsAll(pbrShader, engine);

        // Static Architectural Map Batches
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

        List<Entity> entities = engine.scene.entities;
        int entityCount = entities.size();
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (e.visible) e.updateModelMatrix();
        }

        int baseLod = Math.min(2, Math.max(0, engine.hyperOptTech.getRecommendedLod() + forcedLodOffset));

        // Draw Floor + Hero + Satellites
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (!e.visible || e.isDynamicSpawn) continue;
            if (!e.isFloor && !engine.hyperOptTech.isSphereInFrustum(e.position.x, e.position.y, e.position.z, e.getApproxWorldRadius() * 1.4f)) {
                culled++;
                continue;
            }

            boolean isHero = (e == engine.heroEntity);
            if (isHero && isV3) {
                pbrShader.setFloat("u_AnimWaveAmp", engine.animController.gpuWaveAmp);
                pbrShader.setFloat("u_AnimWavePhase", engine.animController.gpuWavePhase);
            } else {
                pbrShader.setFloat("u_AnimWaveAmp", 0f);
            }
            pbrShader.setInt("u_UseAlbedoMap", (isHero && texActive) ? 1 : 0);

            if (e.meshType == MeshFactory.MESH_CUSTOM_MODEL) GLES30.glDisable(GLES30.GL_CULL_FACE);

            int lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
            Mesh mesh = resolveEntityMesh(e, lod);
            if (mesh != null) {
                Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                pbrShader.setMat4("u_MVP", mvpMatrix);
                pbrShader.setMat4("u_Model", e.modelMatrix);
                bindMaterialUniforms(e.material);
                pbrShader.setInt("u_CurrentEntityId", e.isFloor ? -100 : e.id);
                mesh.drawTriangles();
                lastDrawCalls++;
                lastTriangles += mesh.triangleCount;
            }
            if (e.meshType == MeshFactory.MESH_CUSTOM_MODEL) GLES30.glEnable(GLES30.GL_CULL_FACE);
        }

        pbrShader.setFloat("u_AnimWaveAmp", 0f);
        pbrShader.setInt("u_UseAlbedoMap", 0);

        // VAO-Batched Pass for Spawned Dynamic Physics Bodies + Frustum Culling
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

        // Moving Background Traffic, Sky-Trains & Flying Drones Pass + Frustum Culling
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
        engine.hyperOptTech.culledObjects = culled;
        GLES30.glBindVertexArray(0);

        // 1C. Realistic 3D Gerstner Wave Water Surface Pass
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

        // 1D. Optional Wireframe Mesh Inspector Overlay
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

        // Pass 2: Fullscreen AstraSR™ (DLSS Analogue) + ChronoFrame™ (Frame Generation) + ACES Upscale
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
        postCasShader.setVec2("u_TexelSize", 1.0f / fboW, 1.0f / fboH);
        postCasShader.setFloat("u_Sharpness", engine.hyperOptTech.getCasSharpness());
        postCasShader.setFloat("u_TemporalBlend", hasHistory ? engine.astraSRTech.getTemporalBlend(isV3) : 0f);
        postCasShader.setInt("u_ChronoEnabled", (hasHistory && chronoMult > 1) ? 1 : 0);
        postCasShader.setVec2("u_MotionVec", engine.chronoFrameTech.motionVecX, engine.chronoFrameTech.motionVecY);
        postCasShader.setFloat("u_SubFrameAlpha", chronoMult > 1 ? 0.5f : 0f);

        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        lastDrawCalls++;

        pingFlip = !pingFlip;
        hasHistory = true;
    }

    private void bindMaterialUniforms(Material mat) {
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
