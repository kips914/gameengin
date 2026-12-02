package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * AstraSR™ — Spatial-Temporal Super Resolution (Custom DLSS Analogue for Android OpenGL ES 3.0).
 * Combines Halton(2,3) sub-pixel projection jitter, 3x3 neighborhood-clamped temporal accumulation,
 * and Edge-Guided Contrast-Adaptive Lanczos Upscaling.
 */
public final class AstraSRTech implements CustomTechModule {
    public static final String ID = "astrasr";

    public static final int MODE_OFF = 0;           // 100% Native
    public static final int MODE_ULTRA_QUALITY = 1; // 77%
    public static final int MODE_QUALITY = 2;       // 67%
    public static final int MODE_BALANCED = 3;      // 58%
    public static final int MODE_PERFORMANCE = 4;   // 50%
    public static final int MODE_ULTRA_PERF = 5;    // 38%

    public static final String[] MODE_NAMES = new String[] {
        "Выкл (100%)",
        "UltraQ (77%)",
        "Quality (67%)",
        "Баланс (58%)",
        "Perf (50%)",
        "UltraP (38%)"
    };

    private static final float[] SCALES = new float[] { 1.00f, 0.77f, 0.67f, 0.58f, 0.50f, 0.38f };
    private static final float[] SHARPNESS = new float[] { 0.20f, 0.78f, 0.88f, 0.95f, 1.04f, 1.14f };
    private static final float[] TEMPORAL = new float[] { 0.00f, 0.16f, 0.20f, 0.24f, 0.28f, 0.32f };

    private int mode = MODE_QUALITY;
    private int frameIndex = 0;
    public float jitterX = 0f;
    public float jitterY = 0f;
    private float lastCpuMs = 0.01f;

    public String getId() { return ID; }
    public String getDisplayName() { return "AstraSR™ (Аналог DLSS)"; }
    public String getDescription() { return "Пространственно-временное супер-разрешение с анти-гостингом."; }
    public boolean isEnabled() { return mode > 0; }
    public void setEnabled(boolean enabled) { this.mode = enabled ? MODE_QUALITY : MODE_OFF; }

    public int getMode() { return mode; }
    public void setMode(int m) {
        this.mode = Math.max(0, Math.min(5, m));
    }

    public float getScaleForEngine(boolean isV3) {
        return isV3 ? SCALES[mode] : 1.0f;
    }

    public float getSharpnessForEngine(boolean isV3) {
        return isV3 ? SHARPNESS[mode] : 0.20f;
    }

    public float getTemporalBlend(boolean isV3) {
        return isV3 ? TEMPORAL[mode] : 0.0f;
    }

    private static float halton(int index, int base) {
        float result = 0f;
        float f = 1f / base;
        int i = index;
        while (i > 0) {
            result += f * (i % base);
            i /= base;
            f /= base;
        }
        return result - 0.5f;
    }

    public void onFrameUpdate(AstraEngine engine, float dt) {
        long t0 = System.nanoTime();
        frameIndex = (frameIndex + 1) & 1023;
        if (engine.isVersion3() && mode > 0) {
            int seq = (frameIndex % 8) + 1;
            jitterX = halton(seq, 2);
            jitterY = halton(seq, 3);
        } else {
            jitterX = 0f;
            jitterY = 0f;
        }
        lastCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }

    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {}
    public float getLastCpuTimeMs() { return lastCpuMs; }
}
