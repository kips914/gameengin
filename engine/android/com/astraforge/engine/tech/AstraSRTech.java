package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * AstraSR™ 2.0 — Upgraded Astra DLSS 2.0 for Android OpenGL ES 3.0.
 * Combines 16-phase Halton(2,3) sub-pixel projection jitter, YCoCg neighborhood variance clipping,
 * Sobel 9-tap directional RCAS 2.0 sharpening, and DLAA 2.0 native super-sampling.
 */
public final class AstraSRTech implements CustomTechModule {
    public static final String ID = "astrasr";

    public static final int MODE_OFF = 0;           // 100% Native (No TAA)
    public static final int MODE_ULTRA_QUALITY = 1; // DLAA 2.0 (100% + YCoCg AI-Edge)
    public static final int MODE_QUALITY = 2;       // Quality 2.0 (67% -> 100%)
    public static final int MODE_BALANCED = 3;      // Balanced 2.0 (58% -> 100%)
    public static final int MODE_PERFORMANCE = 4;   // Performance 2.0 (50% -> 100%)
    public static final int MODE_ULTRA_PERF = 5;    // Ultra Perf 2.0 (38% -> 100%)

    public static final String[] MODE_NAMES = new String[] {
        "Выкл (100%)",
        "DLAA 2.0 (100%)",
        "Quality 2 (67%)",
        "Баланс 2 (58%)",
        "Perf 2 (50%)",
        "UltraP 2 (38%)"
    };

    private static final float[] SCALES = new float[] { 1.00f, 1.00f, 0.67f, 0.58f, 0.50f, 0.38f };
    private static final float[] SHARPNESS = new float[] { 0.28f, 0.72f, 0.92f, 0.98f, 1.06f, 1.16f };
    private static final float[] TEMPORAL = new float[] { 0.00f, 0.22f, 0.26f, 0.30f, 0.34f, 0.38f };

    private int mode = MODE_QUALITY;
    private int frameIndex = 0;
    public float jitterX = 0f;
    public float jitterY = 0f;
    private float lastCpuMs = 0.01f;

    public String getId() { return ID; }
    public String getDisplayName() { return "AstraSR™ 2.0 (Astra DLSS 2.0)"; }
    public String getDescription() { return "YCoCg дисперсионный анти-гостинг + Sobel RCAS 2.0 + DLAA 2.0."; }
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
        return isV3 ? SHARPNESS[mode] : 0.24f;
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
        frameIndex = (frameIndex + 1) & 4095;
        if (engine.isVersion3() && mode > 0) {
            int seq = (frameIndex % 16) + 1;
            jitterX = halton(seq, 2) * 0.85f;
            jitterY = halton(seq, 3) * 0.85f;
        } else {
            jitterX = 0f;
            jitterY = 0f;
        }
        lastCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }

    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {}
    public float getLastCpuTimeMs() { return lastCpuMs; }
}
