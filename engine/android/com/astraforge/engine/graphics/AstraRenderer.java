package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.world.WorldMapManager;
import java.util.List;

/**
 * OpenGL ES 3.0 Mobile Renderer (v2.0):
 *  - Mesh-VAO Batched Rendering for 50+ physics bodies without VAO driver stalls
 *  - Static Architectural Map Batch Rendering (entire City/Village in 3-5 draw calls!)
 *  - Dedicated 3D Gerstner Wave Water Shader Pass with Fresnel, Caustics & Shoreline Foam
 *  - Dynamic-Resolution Offscreen FBO + HyperOpt™ CAS Sharpening
 */
public final class AstraRenderer {
    private final Mesh[][] meshBank = new Mesh[7][3];
    private Mesh waterGridHigh;
    private Mesh waterGridEco;
    private int fullscreenVaoId = 0;

    private final ShaderProgram skyShader = new ShaderProgram(AstraShaders.SKY_VERT, AstraShaders.SKY_FRAG);
    private final ShaderProgram pbrShader = new ShaderProgram(AstraShaders.PBR_LITERAY_VERT, AstraShaders.PBR_LITERAY_FRAG);
    private final ShaderProgram waterShader = new ShaderProgram(AstraShaders.WATER_VERT, AstraShaders.WATER_FRAG);
    private final ShaderProgram postCasShader = new ShaderProgram(AstraShaders.POST_CAS_VERT, AstraShaders.POST_CAS_FRAG);
    private final ShaderProgram wireShader = new ShaderProgram(AstraShaders.WIRE_VERT, AstraShaders.WIRE_FRAG);
    private final OffscreenFBO sceneFbo = new OffscreenFBO();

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

        Mesh floor = MeshFactory.createFloorDisc(12.5f, 48);
        meshBank[MeshFactory.MESH_FLOOR][0] = floor;
        meshBank[MeshFactory.MESH_FLOOR][1] = floor;
        meshBank[MeshFactory.MESH_FLOOR][2] = floor;

        waterGridHigh = MeshFactory.createWaterGrid(9.2f, 44);
        waterGridEco = MeshFactory.createWaterGrid(9.2f, 24);
    }

    public void onSurfaceCreated(AstraEngine engine) {
        skyShader.markContextLost();
        pbrShader.markContextLost();
        waterShader.markContextLost();
        postCasShader.markContextLost();
        wireShader.markContextLost();
        sceneFbo.markContextLost();

        for (int t = 0; t < meshBank.length; t++) {
            for (int l = 0; l < 3; l++) {
                if (meshBank[t][l] != null) meshBank[t][l].markContextLost();
            }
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

        GLES30.glEnable(GLES30.GL_DEPTH_TEST);
        GLES30.glEnable(GLES30.GL_CULL_FACE);
        GLES30.glCullFace(GLES30.GL_BACK);
    }

    public void onSurfaceChanged(int width, int height) {
        this.surfaceWidth = Math.max(1, width);
        this.surfaceHeight = Math.max(1, height);
    }

    public void render(AstraEngine engine) {
        lastDrawCalls = 0;
        lastTriangles = 0;

        float scale = engine.hyperOptTech.getEffectiveRenderScale();
        int fboW = Math.max(64, Math.round(surfaceWidth * scale));
        int fboH = Math.max(64, Math.round(surfaceHeight * scale));
        sceneFbo.ensureSize(fboW, fboH);

        sceneFbo.bind();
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

        engine.techRegistry.applyUniformsAll(pbrShader, engine);

        // Draw Static Architectural Map Batches (Houses, Roofs, Skyscrapers, Ramps in just 3-5 draw calls!)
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

        // Precompute model matrices once for all visible entities
        List<Entity> entities = engine.scene.entities;
        int entityCount = entities.size();
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (e.visible) e.updateModelMatrix();
        }

        int baseLod = Math.min(2, Math.max(0, engine.hyperOptTech.getRecommendedLod() + forcedLodOffset));

        // Draw Floor + Hero + Satellites first
        for (int i = 0; i < entityCount; i++) {
            Entity e = entities.get(i);
            if (!e.visible || e.isDynamicSpawn) continue;
            int lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
            Mesh mesh = meshBank[Math.max(0, Math.min(6, e.meshType))][lod];
            if (mesh == null) continue;

            Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
            pbrShader.setMat4("u_MVP", mvpMatrix);
            pbrShader.setMat4("u_Model", e.modelMatrix);
            bindMaterialUniforms(e.material);
            pbrShader.setInt("u_CurrentEntityId", e.isFloor ? -100 : e.id);
            mesh.drawTriangles();
            lastDrawCalls++;
            lastTriangles += mesh.triangleCount;
        }

        // VAO-Batched Pass for Spawned Dynamic Physics Bodies (binds each shape VAO only ONCE!)
        int spawnLod = (entityCount > 18 || engine.hyperOptTech.isEnabled()) ? 2 : Math.min(2, baseLod + 1);
        for (int shape = 0; shape <= 5; shape++) {
            Mesh batchMesh = null;
            for (int i = 0; i < entityCount; i++) {
                Entity e = entities.get(i);
                if (!e.visible || !e.isDynamicSpawn || e.meshType != shape) continue;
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
                Mesh mesh = meshBank[Math.max(0, Math.min(6, e.meshType))][lod];
                if (mesh != null) {
                    mesh.drawWireframe();
                    lastDrawCalls++;
                }
            }
            GLES30.glDisable(GLES30.GL_BLEND);
        }

        // Pass 2: Fullscreen HyperOpt™ Contrast Adaptive Sharpening (CAS) + ACES Filmic Upscale
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0);
        GLES30.glViewport(0, 0, surfaceWidth, surfaceHeight);
        GLES30.glDisable(GLES30.GL_DEPTH_TEST);

        postCasShader.use();
        sceneFbo.bindColorTexture(0);
        postCasShader.setInt("u_SceneTex", 0);
        postCasShader.setVec2("u_TexelSize", 1.0f / fboW, 1.0f / fboH);
        postCasShader.setFloat("u_Sharpness", engine.hyperOptTech.getCasSharpness());

        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        lastDrawCalls++;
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
