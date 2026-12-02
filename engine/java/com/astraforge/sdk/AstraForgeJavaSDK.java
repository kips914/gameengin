package com.astraforge.sdk;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Pure Cross-Platform Java SDK (Desktop JVM + Server + Android Headless) for AstraForge 3D (v2.1.0 ⇄ v3.0.0).
 * Complements the OpenGL ES 3.0 Android Java Engine in engine/android/.
 */
public final class AstraForgeJavaSDK {
    public static final String VERSION_2_1_0 = "2.1.0";
    public static final String VERSION_3_0_0 = "3.0.0";
    public static final int DLSS_GEN_1_5 = 15;
    public static final int DLSS_GEN_2_0 = 20;

    private static final float[] SR_SCALES_1_5 = { 1.00f, 0.75f, 0.60f, 0.50f, 0.42f, 0.34f };
    private static final float[] SR_SCALES_2_0 = { 1.00f, 1.00f, 0.75f, 0.64f, 0.54f, 0.44f };
    private static final int[] TEX_W = { 1024, 2048, 4096, 8192 };
    private static final int[] TEX_H = { 1024, 2048, 4096, 4096 };

    public static final int OPTICAL_MIRROR_CHROME = 0;
    public static final int OPTICAL_CRYSTAL_GLASS = 1;
    public static final int OPTICAL_DIAMOND_PRISM = 2;
    public static final int OPTICAL_EMERALD_GLASS = 3;

    public static final class Body {
        public final String name;
        public float x, y, z;
        public float vx, vy, vz;
        public float wx, wy, wz = 14.0f;
        public float massKg;
        public float radius = 0.5f;

        public Body(String name, float massKg, float x, float y, float z) {
            this.name = name;
            this.massKg = Math.max(0.05f, massKg);
            this.x = x; this.y = y; this.z = z;
        }
    }

    private String version = VERSION_3_0_0;
    private boolean mobileProfile = false;
    private int dlssGen = DLSS_GEN_1_5;
    private int srMode = 2; // Quality 1.5 (60%) / Quality 2.0 (67%)
    private int chronoMult = 2;
    private int texTier = 3; // 8K
    private boolean fluxPhys = true;
    public int heroOpticalPreset = OPTICAL_MIRROR_CHROME;
    public float explosionFlashHdr = 0f;
    public float lastAeroDragN = 0f;
    public final List<Body> bodies = new ArrayList<Body>();

    public int triggerRealisticExplosion(float ox, float oy, float oz, int explosionType) {
        float force = (explosionType == 3) ? 17.5f : 11.5f;
        float radius = (explosionType == 3) ? 14.0f : 9.0f;
        this.explosionFlashHdr = (explosionType == 3) ? 8.2f : 5.4f;
        int pushed = 0;
        for (int i = 0; i < bodies.size(); i++) {
            Body b = bodies.get(i);
            float dx = b.x - ox, dy = b.y - oy, dz = b.z - oz;
            float dist = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist < radius) {
                float falloff = 1.0f - dist / radius;
                float invD = 1.0f / Math.max(0.15f, dist);
                float j = (force * falloff) / b.massKg;
                b.vx += dx * invD * j;
                b.vy += (dy * invD + 0.65f) * j;
                b.vz += dz * invD * j;
                pushed++;
            }
        }
        return pushed;
    }

    public void setEngineVersion(String v) {
        this.version = VERSION_2_1_0.equals(v) ? VERSION_2_1_0 : VERSION_3_0_0;
        this.fluxPhys = VERSION_3_0_0.equals(this.version);
    }

    public void setDeviceProfile(boolean mobile) {
        this.mobileProfile = mobile;
        this.srMode = mobile ? 3 : 2;
        this.texTier = mobile ? 1 : 3;
    }

    public void setChronoFrameMultiplier(int mult) {
        this.chronoMult = Math.max(1, Math.min(3, mult));
    }

    public void setDlssGeneration(int gen) {
        this.dlssGen = (gen == DLSS_GEN_2_0) ? DLSS_GEN_2_0 : DLSS_GEN_1_5;
    }

    public float getEffectiveRenderScale() {
        if (VERSION_3_0_0.equals(version) && srMode > 0) {
            return (dlssGen == DLSS_GEN_2_0) ? SR_SCALES_2_0[srMode] : SR_SCALES_1_5[srMode];
        }
        return mobileProfile ? 0.78f : 1.00f;
    }

    public float getEffectiveFps(float nativeFps) {
        return nativeFps * (VERSION_3_0_0.equals(version) ? chronoMult : 1);
    }

    public String getTextureTierSummary() {
        int idx = VERSION_3_0_0.equals(version) ? texTier : 0;
        return TEX_W[idx] + "x" + TEX_H[idx];
    }

    public void step(float dt) {
        lastAeroDragN = 0f;
        int sub = fluxPhys ? 2 : 1;
        float h = dt / sub;
        for (int s = 0; s < sub; s++) {
            for (int i = 0; i < bodies.size(); i++) {
                Body b = bodies.get(i);
                float invM = 1.0f / b.massKg;
                b.vy -= 9.81f * h;
                if (fluxPhys) {
                    float rvx = b.vx - 7.5f, rvy = b.vy, rvz = b.vz - 2.0f;
                    float spd = (float) Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz);
                    if (spd > 0.02f) {
                        float area = 3.14159f * b.radius * b.radius;
                        float kDrag = 0.5f * 1.225f * 0.47f * area;
                        lastAeroDragN = Math.max(lastAeroDragN, kDrag * spd * spd);
                        float dec = (float) Math.exp(-(kDrag * spd * invM) * h);
                        b.vx = 7.5f + rvx * dec;
                        b.vy = rvy * dec;
                        b.vz = 2.0f + rvz * dec;
                    }
                }
                b.x += b.vx * h;
                b.y += b.vy * h;
                b.z += b.vz * h;
                if (b.y - b.radius < -1.25f) {
                    b.y = -1.25f + b.radius;
                    if (b.vy < 0f) b.vy = -b.vy * 0.56f;
                }
            }
        }
    }

    public static void main(String[] args) {
        AstraForgeJavaSDK sdk = new AstraForgeJavaSDK();
        sdk.setChronoFrameMultiplier(3);
        Body hero = new Body("Starship.obj", 2.5f, 0f, 3.0f, 0f);
        sdk.bodies.add(hero);
        for (int i = 0; i < 60; i++) sdk.step(1.0f / 60.0f);

        System.out.println(String.format(Locale.US,
            "[AstraForge Java SDK] v%s | Scale=%.2f | 60->%.0f FPS | Tex=%s | AeroDrag=%.3f N",
            sdk.version, sdk.getEffectiveRenderScale(), sdk.getEffectiveFps(60f),
            sdk.getTextureTierSummary(), sdk.lastAeroDragN
        ));
        sdk.setEngineVersion(VERSION_2_1_0);
        System.out.println(String.format(Locale.US,
            "[Unified Switch -> v2.1.0] FPS=%.0f", sdk.getEffectiveFps(60f)
        ));
    }
}
