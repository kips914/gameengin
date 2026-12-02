package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * AstraSR™ Dual-Generation Super-Resolution (Astra DLSS 1.5 ⚡ & Astra DLSS 2.0 💎):
 *  - DLSS 1.5 (GEN_1_5): High-Visual-Quality + Extreme GPU Optimization!
 *    Uses 5-Tap Fast-Cross spatial reconstruction, Luma-Guided AABB anti-ghosting (zero sqrt/YCoCg matrix overhead),
 *    8-phase Halton(2,3) sub-pixel jitter, Fast-CAS 1.5 micro-edge sharpening, and aggressive pixel savings.
 *  - DLSS 2.0 (GEN_2_0): Maximum Cinema Ultra TAAU!
 *    Uses full 9-Tap 3x3 neighborhood YCoCg variance clipping (mu +/- gamma*sigma), Sobel RCAS 2.0, and DLAA 2.0.
 */
public final class AstraSRTech implements CustomTechModule {
    public static final String ID = "astrasr";

    public static final int GEN_DLSS_1_5 = 15; // Good Graphics + Very Strong Optimization (Default!)
    public static final int GEN_DLSS_2_0 = 20; // Cinema Ultra Quality TAAU

    public static final int MODE_OFF = 0;
    public static final int MODE_ULTRA_QUALITY = 1;
    public static final int MODE_QUALITY = 2;
    public static final int MODE_BALANCED = 3;
    public static final int MODE_PERFORMANCE = 4;
    public static final int MODE_ULTRA_PERF = 5;

    public static final String[] MODE_NAMES_1_5 = new String[] {
        "Выкл (100%)",
        "UltraQ 1.5 (75%)",
        "Quality 1.5 (60%)",
        "Баланс 1.5 (50%)",
        "Perf 1.5 (42%)",
        "UltraP 1.5 (34%)"
    };

    public static final String[] MODE_NAMES_2_0 = new String[] {
        "Выкл (100%)",
        "DLAA 2.0 (100%)",
        "Quality 2.0 (75%)",
        "Баланс 2.0 (64%)",
        "Perf 2.0 (54%)",
        "UltraP 2.0 (44%)"
    };

    // Backwards-compatible alias
    public static final String[] MODE_NAMES = MODE_NAMES_1_5;

    // DLSS 1.5: Strong pixel savings (-44% to -88% GPU pixels!) + crisp Fast-CAS 1.5 compensation
    private static final float[] SCALES_1_5    = new float[] { 1.00f, 0.75f, 0.60f, 0.50f, 0.42f, 0.34f };
    private static final float[] SHARPNESS_1_5 = new float[] { 0.24f, 0.62f, 0.72f, 0.78f, 0.84f, 0.90f };
    private static final float[] TEMPORAL_1_5  = new float[] { 0.00f, 0.14f, 0.17f, 0.19f, 0.21f, 0.23f };

    // DLSS 2.0: Bicubic Catmull-Rom 5-Tap + Perceptual Reinhard YCoCg Tight-Chroma TAAU + Post-RCAS 2.0
    private static final float[] SCALES_2_0    = new float[] { 1.00f, 1.00f, 0.75f, 0.64f, 0.54f, 0.44f };
    private static final float[] SHARPNESS_2_0 = new float[] { 0.20f, 0.48f, 0.60f, 0.68f, 0.74f, 0.80f };
    private static final float[] TEMPORAL_2_0  = new float[] { 0.00f, 0.15f, 0.18f, 0.20f, 0.22f, 0.24f };

    private int dlssGeneration = GEN_DLSS_1_5;
    private int mode = MODE_QUALITY;
    private int frameIndex = 0;
    public float jitterX = 0f;
    public float jitterY = 0f;
    private float lastCpuMs = 0.01f;

    public String getId() { return ID; }

    public String getDisplayName() {
        return dlssGeneration == GEN_DLSS_1_5
            ? "Astra DLSS 1.5 ⚡ (Сильная оптимизация)"
            : "Astra DLSS 2.0 💎 (Ультра TAAU)";
    }

    public String getDescription() {
        return dlssGeneration == GEN_DLSS_1_5
            ? "Чёткая графика + сильное ускорение FPS (5-Tap Fast-CAS + Luma Clamp)."
            : "9-Tap YCoCg дисперсионный анти-гостинг + Sobel RCAS 2.0.";
    }

    public boolean isEnabled() { return mode > 0; }
    public void setEnabled(boolean enabled) { this.mode = enabled ? MODE_QUALITY : MODE_OFF; }

    public int getGeneration() { return dlssGeneration; }
    public boolean isDlss15() { return dlssGeneration == GEN_DLSS_1_5; }

    public void setGeneration(int gen) {
        this.dlssGeneration = (gen == GEN_DLSS_2_0) ? GEN_DLSS_2_0 : GEN_DLSS_1_5;
    }

    public String[] getActiveModeNames() {
        return dlssGeneration == GEN_DLSS_1_5 ? MODE_NAMES_1_5 : MODE_NAMES_2_0;
    }

    public int getMode() { return mode; }
    public void setMode(int m) {
        this.mode = Math.max(0, Math.min(5, m));
    }

    public float getScaleForEngine(boolean isV3) {
        if (!isV3) return 1.0f;
        return dlssGeneration == GEN_DLSS_1_5 ? SCALES_1_5[mode] : SCALES_2_0[mode];
    }

    public float getSharpnessForEngine(boolean isV3) {
        if (!isV3) return 0.28f;
        return dlssGeneration == GEN_DLSS_1_5 ? SHARPNESS_1_5[mode] : SHARPNESS_2_0[mode];
    }

    public float getTemporalBlend(boolean isV3) {
        if (!isV3) return 0.0f;
        return dlssGeneration == GEN_DLSS_1_5 ? TEMPORAL_1_5[mode] : TEMPORAL_2_0[mode];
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
            int phases = (dlssGeneration == GEN_DLSS_1_5) ? 8 : 16;
            int seq = (frameIndex % phases) + 1;
            float spread = (dlssGeneration == GEN_DLSS_1_5) ? 0.78f : 0.85f;
            jitterX = halton(seq, 2) * spread;
            jitterY = halton(seq, 3) * spread;
        } else {
            jitterX = 0f;
            jitterY = 0f;
        }
        lastCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }

    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {}
    public float getLastCpuTimeMs() { return lastCpuMs; }
}
