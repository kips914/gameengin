package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * ChronoFrame compatibility stub: generated frames are not implemented on Android.
 */
public final class ChronoFrameTech implements CustomTechModule {
    public static final String ID = "chronoframe";

    private int multiplier = 1; // Android does not yet synthesize extra presentation frames
    private float prevYaw = 0.48f;
    private float prevPitch = 0.34f;
    public float motionVecX = 0f;
    public float motionVecY = 0f;
    private float lastCpuMs = 0.01f;

    public String getId() { return ID; }
    public String getDisplayName() { return "ChronoFrame™ (Генерация кадров)"; }
    public String getDescription() { return "Промежуточные кадры пока доступны только в Web."; }
    public boolean isEnabled() { return multiplier > 1; }
    public void setEnabled(boolean enabled) { this.multiplier = 1; }

    public int getMultiplier(boolean isV3) {
        return isV3 ? multiplier : 1;
    }

    public void setMultiplier(int mult) {
        this.multiplier = 1; // No generated frames on Android yet.
    }

    public void onFrameUpdate(AstraEngine engine, float dt) {
        long t0 = System.nanoTime();
        float dyaw = engine.camera.yawRad - prevYaw;
        float dpitch = engine.camera.pitchRad - prevPitch;
        prevYaw = engine.camera.yawRad;
        prevPitch = engine.camera.pitchRad;
        motionVecX = Math.max(-0.08f, Math.min(0.08f, dyaw * 0.45f));
        motionVecY = Math.max(-0.08f, Math.min(0.08f, -dpitch * 0.45f));
        lastCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }

    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {}
    public float getLastCpuTimeMs() { return lastCpuMs; }
}
