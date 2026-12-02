package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.math.Quat;
import com.astraforge.engine.math.Vec3;
import java.util.List;

/**
 * OpenGL ES 3.0 Mobile Forward+ & Hybrid LiteRay™ Renderer with Offscreen Dynamic-Resolution FBO
 * and Contrast Adaptive Sharpening (CAS) + ACES Filmic Post-Processing.
 */
public final class AstraRenderer {
    // [meshType 0..6][lodTier 0..2]
    private final Mesh[][] meshBank = new Mesh[7][3];
    private Mesh waterPlaneMesh;
    private int fullscreenVaoId = 0;

    private final ShaderProgram skyShader = new ShaderProgram(AstraShaders.SKY_VERT, AstraShaders.SKY_FRAG);
    private final ShaderProgram pbrShader = new ShaderProgram(AstraShaders.PBR_LITERAY_VERT, AstraShaders.PBR_LITERAY_FRAG);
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
    private final Mat4 waterModelMatrix = new Mat4();
    private final Vec3 waterPos = new Vec3();
    private final Quat waterRot = new Quat();
    private final Vec3 waterScale = new Vec3(1f, 1f, 1f);
    private final Material waterMat = new Material("Вода");

    public AstraRenderer() {
        buildMeshBank();
        waterMat.albedo.set(0.10f, 0.55f, 0.78f);
        waterMat.metallic = 0.1f;
        waterMat.roughness = 0.06f;
        waterMat.patternType = Material.PATTERN_WATER;
    }

    private void buildMeshBank() {
        // LOD 0: Ultra/High, LOD 1: Balanced, LOD 2: Eco
        meshBank[MeshFactory.MESH_CUBE][0] = MeshFactory.createBeveledCube(0.62f, 3);
        meshBank[MeshFactory.MESH_CUBE][1] = MeshFactory.createBeveledCube(0.62f, 2);
        meshBank[MeshFactory.MESH_CUBE][2] = MeshFactory.createBeveledCube(0.62f, 1);

        meshBank[MeshFactory.MESH_SPHERE][0] = MeshFactory.createSphere(0.68f, 52, 34);
        meshBank[MeshFactory.MESH_SPHERE][1] = MeshFactory.createSphere(0.68f, 32, 20);
        meshBank[MeshFactory.MESH_SPHERE][2] = MeshFactory.createSphere(0.68f, 18, 12);

        meshBank[MeshFactory.MESH_CYLINDER][0] = MeshFactory.createCylinder(0.56f, 1.24f, 48);
        meshBank[MeshFactory.MESH_CYLINDER][1] = MeshFactory.createCylinder(0.56f, 1.24f, 28);
        meshBank[MeshFactory.MESH_CYLINDER][2] = MeshFactory.createCylinder(0.56f, 1.24f, 16);

        meshBank[MeshFactory.MESH_TORUS][0] = MeshFactory.createTorus(0.54f, 0.22f, 52, 28);
        meshBank[MeshFactory.MESH_TORUS][1] = MeshFactory.createTorus(0.54f, 0.22f, 32, 18);
        meshBank[MeshFactory.MESH_TORUS][2] = MeshFactory.createTorus(0.54f, 0.22f, 20, 10);

        meshBank[MeshFactory.MESH_CAPSULE][0] = MeshFactory.createCapsule(0.45f, 0.68f, 42, 14);
        meshBank[MeshFactory.MESH_CAPSULE][1] = MeshFactory.createCapsule(0.45f, 0.68f, 26, 9);
        meshBank[MeshFactory.MESH_CAPSULE][2] = MeshFactory.createCapsule(0.45f, 0.68f, 16, 5);

        meshBank[MeshFactory.MESH_CONE][0] = MeshFactory.createCone(0.64f, 1.30f, 48);
        meshBank[MeshFactory.MESH_CONE][1] = MeshFactory.createCone(0.64f, 1.30f, 28);
        meshBank[MeshFactory.MESH_CONE][2] = MeshFactory.createCone(0.64f, 1.30f, 16);

        Mesh floor = MeshFactory.createFloorDisc(9.0f, 48);
        meshBank[MeshFactory.MESH_FLOOR][0] = floor;
        meshBank[MeshFactory.MESH_FLOOR][1] = floor;
        meshBank[MeshFactory.MESH_FLOOR][2] = floor;

        waterPlaneMesh = MeshFactory.createFloorDisc(4.2f, 36);
    }

    public void onSurfaceCreated() {
        skyShader.markContextLost();
        pbrShader.markContextLost();
        postCasShader.markContextLost();
        wireShader.markContextLost();
        sceneFbo.markContextLost();

        for (int t = 0; t < meshBank.length; t++) {
            for (int l = 0; l < 3; l++) {
                if (meshBank[t][l] != null) meshBank[t][l].markContextLost();
            }
        }
        if (waterPlaneMesh != null) waterPlaneMesh.markContextLost();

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

        // Pass 1: Render 3D Sky + PBR + LiteRay™ Scene into Dynamic-Resolution FBO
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
        skyShader.setFloat("u_Time", engine.elapsedTimeSec);
        GLES30.glBindVertexArray(fullscreenVaoId);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3);
        GLES30.glBindVertexArray(0);
        lastDrawCalls++;

        // 1B. Opaque & Refractive PBR + LiteRay™ Entities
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

        // Apply all registered Custom Technologies (LiteRay™, HyperOpt™, NanoGI™, MicroShadow™, + custom plugins)
        engine.techRegistry.applyUniformsAll(pbrShader, engine);

        int baseLod = Math.min(2, Math.max(0, engine.hyperOptTech.getRecommendedLod() + forcedLodOffset));
        List<Entity> entities = engine.scene.entities;

        for (int i = 0; i < entities.size(); i++) {
            Entity e = entities.get(i);
            if (!e.visible) continue;
            e.updateModelMatrix();
            Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);

            int lod = e.isSatellite ? Math.min(2, baseLod + 1) : baseLod;
            int mType = Math.max(0, Math.min(6, e.meshType));
            Mesh mesh = meshBank[mType][lod];
            if (mesh == null) continue;

            Material mat = e.material;
            pbrShader.setMat4("u_MVP", mvpMatrix);
            pbrShader.setMat4("u_Model", e.modelMatrix);
            pbrShader.setVec3("u_Albedo", mat.albedo);
            pbrShader.setFloat("u_Metallic", mat.metallic);
            pbrShader.setFloat("u_Roughness", mat.roughness);
            pbrShader.setFloat("u_Transmission", mat.transmission);
            pbrShader.setFloat("u_IOR", mat.ior);
            pbrShader.setFloat("u_Clearcoat", mat.clearcoat);
            pbrShader.setVec3("u_Emissive", mat.emissive);
            pbrShader.setInt("u_PatternType", mat.patternType);
            pbrShader.setInt("u_CurrentEntityId", e.isFloor ? -100 : e.id);

            mesh.drawTriangles();
            lastDrawCalls++;
            lastTriangles += mesh.triangleCount;
        }

        // 1C. Optional Archimedes Fluid Buoyancy Water Surface
        if (engine.physics.buoyancyEnabled && waterPlaneMesh != null) {
            GLES30.glEnable(GLES30.GL_BLEND);
            GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
            GLES30.glDisable(GLES30.GL_CULL_FACE);

            waterPos.set(0f, engine.physics.waterLevelY, 0f);
            waterModelMatrix.setTRS(waterPos, waterRot, waterScale);
            Mat4.multiply(engine.camera.viewProjMatrix, waterModelMatrix, mvpMatrix);

            pbrShader.setMat4("u_MVP", mvpMatrix);
            pbrShader.setMat4("u_Model", waterModelMatrix);
            pbrShader.setVec3("u_Albedo", waterMat.albedo);
            pbrShader.setFloat("u_Metallic", waterMat.metallic);
            pbrShader.setFloat("u_Roughness", waterMat.roughness);
            pbrShader.setFloat("u_Transmission", 0.0f);
            pbrShader.setFloat("u_Clearcoat", 1.0f);
            pbrShader.setVec3("u_Emissive", 0f, 0f, 0f);
            pbrShader.setInt("u_PatternType", Material.PATTERN_WATER);
            pbrShader.setInt("u_CurrentEntityId", -101);

            waterPlaneMesh.drawTriangles();
            lastDrawCalls++;
            lastTriangles += waterPlaneMesh.triangleCount;

            GLES30.glDisable(GLES30.GL_BLEND);
            GLES30.glEnable(GLES30.GL_CULL_FACE);
        }

        // 1D. Optional Wireframe Mesh Inspector Tool Overlay
        if (wireframeOverlay) {
            GLES30.glEnable(GLES30.GL_BLEND);
            GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
            wireShader.use();
            wireShader.setVec3("u_WireColor", 0.22f, 0.92f, 1.0f);
            for (int i = 0; i < entities.size(); i++) {
                Entity e = entities.get(i);
                if (!e.visible || e.isFloor) continue;
                Mat4.multiply(engine.camera.viewProjMatrix, e.modelMatrix, mvpMatrix);
                wireShader.setMat4("u_MVP", mvpMatrix);
                Mesh mesh = meshBank[Math.max(0, Math.min(6, e.meshType))][baseLod];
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
}
