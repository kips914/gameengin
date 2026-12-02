package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.graphics.ShaderProgram;
import java.util.List;

/**
 * LiteRay™ — Custom Minimal CPU-Light Ray Tracing Technology.
 *
 * Instead of constructing expensive BVH hierarchies on the CPU every frame,
 * LiteRay™ packs active scene entities into a compact 16-slot Proxy Primitive Buffer
 * (<0.03 ms CPU cost) and evaluates closed-form single-bounce analytical ray intersections
 * directly inside the OpenGL ES 3.0 fragment shader.
 */
public final class LiteRayTech implements CustomTechModule {
    public static final String ID = "literay";
    public static final int MAX_PROXIES = 16;

    private boolean enabled = true;
    private int activeProxyCount = 0;
    private final float[] proxyPosRad = new float[MAX_PROXIES * 4];
    private final float[] proxyColorMeta = new float[MAX_PROXIES * 4];
    private float lastCpuMs = 0f;
    public String getId() {
        return ID;
    }
    public String getDisplayName() {
        return "LiteRay™ (Мин. трассировка лучей)";
    }
    public String getDescription() {
        return "Гибридная аналитическая трассировка лучей одного отскока с минимальной нагрузкой на CPU (<0.05 мс).";
    }
    public boolean isEnabled() {
        return enabled;
    }
    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public int getActiveProxyCount() {
        return activeProxyCount;
    }
    public void onFrameUpdate(AstraEngine engine, float dt) {
        long t0 = System.nanoTime();
        activeProxyCount = 0;
        if (enabled) {
            List<Entity> entities = engine.scene.entities;
            for (int i = 0; i < entities.size() && activeProxyCount < MAX_PROXIES; i++) {
                Entity e = entities.get(i);
                if (!e.visible || e.isFloor) continue;
                int b = activeProxyCount * 4;
                proxyPosRad[b] = e.position.x;
                proxyPosRad[b + 1] = e.position.y;
                proxyPosRad[b + 2] = e.position.z;
                proxyPosRad[b + 3] = e.getBoundingRadius();

                proxyColorMeta[b] = e.material.albedo.x;
                proxyColorMeta[b + 1] = e.material.albedo.y;
                proxyColorMeta[b + 2] = e.material.albedo.z;
                proxyColorMeta[b + 3] = (float) e.id;
                activeProxyCount++;
            }
        }
        lastCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }
    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {
        pbrShader.setInt("u_LiteRayEnabled", enabled ? 1 : 0);
        pbrShader.setInt("u_ProxyCount", activeProxyCount);
        if (activeProxyCount > 0) {
            pbrShader.setVec4Array("u_ProxyPosRad", activeProxyCount, proxyPosRad);
            pbrShader.setVec4Array("u_ProxyColorMeta", activeProxyCount, proxyColorMeta);
        }
    }
    public float getLastCpuTimeMs() {
        return lastCpuMs;
    }
}
