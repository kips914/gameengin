package com.astraforge.engine.graphics;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.math.Vec3;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.List;

/**
 * AstraVFX™ — Built-in Effects & Realistic Multi-Stage 3D Explosion Library for Android OpenGL ES 3.0.
 *  - 4 Realistic Multi-Effect 3D Explosions (Thermobaric, Plasma EMP, Cluster 4x, Supernova Mushroom Cloud)
 *  - 6 Continuous Ambient 3D Particle Presets (Off, Fire Vortex, Quantum Aura, Neon Rain, Blizzard Snow, Cosmic Dust)
 *  - Optical Lens & Glare Suite (HDR Bloom, Anamorphic & Sun/Explosion Lens Flare, Chromatic Dispersion, Camera Shake)
 *  - Zero-GC Direct FloatBuffer GPU Billboard Batching (Smoke Alpha + Additive Fire/Shockwave/Sparks)
 */
public final class EffectsLibrary {
    public static final int EXP_THERMOBARIC = 0;
    public static final int EXP_PLASMA_EMP  = 1;
    public static final int EXP_CLUSTER     = 2;
    public static final int EXP_SUPERNOVA   = 3;

    public static final String[] EXPLOSION_LABELS = new String[] {
        "🔥 Термобарический",
        "⚡ Плазменный ЭМИ",
        "🧨 Каскадный (4×)",
        "☢️ Сверхновая (Гриб)"
    };

    public static final String[] AMBIENT_LABELS = new String[] {
        "🚫 Выкл",
        "🔥 Огненный вихрь",
        "⚛️ Квантовая аура",
        "🌧️ Неон. ливень",
        "❄️ Снежная метель",
        "✨ Звёздная пыль"
    };

    public static final int KIND_FIREBALL  = 0;
    public static final int KIND_SHOCKWAVE = 1;
    public static final int KIND_SPARK     = 2;
    public static final int KIND_SMOKE     = 3;
    public static final int KIND_PLASMA    = 4;

    public static final int MAX_PARTICLES = 320;
    public static final int FLOATS_PER_VERT = 12;

    private static final float[][] QUAD_CORNERS = new float[][] {
        {-1f, -1f}, {1f, -1f}, {1f, 1f},
        {-1f, -1f}, {1f,  1f}, {-1f, 1f}
    };

    private static final class Particle {
        boolean active;
        int kind;
        float x, y, z;
        float vx, vy, vz;
        float size, endSize;
        float life, maxLife;
        float gravityMul, drag, bounce;
        float r, g, b, seed;
    }

    private static final class PendingBlast {
        float delay, x, y, z, scale;
        PendingBlast(float delay, float x, float y, float z, float scale) {
            this.delay = delay;
            this.x = x;
            this.y = y;
            this.z = z;
            this.scale = scale;
        }
    }

    public int selectedExplosionType = EXP_THERMOBARIC;
    public int ambientEffectId = 0;

    public boolean bloomEnabled = true;
    public float bloomIntensity = 0.72f;
    public boolean lensFlareEnabled = true;
    public float flareIntensity = 0.75f;
    public boolean chromaticDispersion = true;
    public boolean cameraShakeEnabled = true;

    public final Vec3 flashPos = new Vec3(0f, 1.0f, 0f);
    public final Vec3 flashColor = new Vec3(1.0f, 0.62f, 0.22f);
    public float flashIntensity = 0f;
    public float flashRadius = 12.0f;

    public float cameraTrauma = 0f;
    public final Vec3 shakeOffset = new Vec3(0f, 0f, 0f);

    private final Particle[] pool = new Particle[MAX_PARTICLES];
    private int cursor = 0;
    private float ambientAccum = 0f;
    private final List<PendingBlast> pendingBlasts = new ArrayList<PendingBlast>();

    private final float[] smokeStaging = new float[MAX_PARTICLES * 6 * FLOATS_PER_VERT];
    private final float[] additiveStaging = new float[MAX_PARTICLES * 6 * FLOATS_PER_VERT];
    public final FloatBuffer smokeBuffer;
    public final FloatBuffer additiveBuffer;
    public int smokeVertCount = 0;
    public int additiveVertCount = 0;
    public int activeParticleCount = 0;

    public EffectsLibrary() {
        for (int i = 0; i < MAX_PARTICLES; i++) {
            pool[i] = new Particle();
        }
        smokeBuffer = ByteBuffer.allocateDirect(smokeStaging.length * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer();
        additiveBuffer = ByteBuffer.allocateDirect(additiveStaging.length * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer();
    }

    public void setAmbientPreset(int id) {
        this.ambientEffectId = Math.max(0, Math.min(5, id));
    }

    private Particle alloc() {
        for (int k = 0; k < MAX_PARTICLES; k++) {
            int idx = (cursor + k) % MAX_PARTICLES;
            if (!pool[idx].active) {
                cursor = (idx + 1) % MAX_PARTICLES;
                return pool[idx];
            }
        }
        Particle p = pool[cursor];
        cursor = (cursor + 1) % MAX_PARTICLES;
        return p;
    }

    private static float rand() {
        return (float) Math.random();
    }

    public void spawn(int kind, float x, float y, float z,
                      float vx, float vy, float vz,
                      float size, float endSize, float maxLife,
                      float gravMul, float drag, float bounce,
                      float r, float g, float b) {
        Particle p = alloc();
        p.active = true;
        p.kind = kind;
        p.x = x; p.y = y; p.z = z;
        p.vx = vx; p.vy = vy; p.vz = vz;
        p.size = size; p.endSize = endSize;
        p.life = 0f; p.maxLife = Math.max(0.08f, maxLife);
        p.gravityMul = gravMul; p.drag = drag; p.bounce = bounce;
        p.r = r; p.g = g; p.b = b;
        p.seed = rand() * 97.3f;
    }

    public void triggerExplosion(float ox, float oy, float oz, int type, float scale) {
        oy = Math.max(-1.05f, oy);
        flashPos.set(ox, oy + 0.55f, oz);

        if (type == EXP_PLASMA_EMP) {
            flashColor.set(0.22f, 0.88f, 1.0f);
            flashIntensity = Math.max(flashIntensity, 11.0f * scale);
            flashRadius = 15.0f * scale;
            cameraTrauma = Math.min(1.0f, cameraTrauma + 0.68f * scale);

            spawn(KIND_PLASMA, ox, oy + 0.2f, oz, 0f, 0f, 0f, 0.35f * scale, 2.8f * scale, 0.55f, 0f, 0.96f, 0f, 0.45f, 0.96f, 1.0f);
            spawn(KIND_SHOCKWAVE, ox, oy + 0.08f, oz, 0f, 0f, 0f, 0.25f * scale, 7.6f * scale, 0.62f, 0f, 1f, 0f, 0.18f, 0.92f, 1.0f);
            spawn(KIND_SHOCKWAVE, ox, oy + 0.35f, oz, 0f, 0.6f, 0f, 0.20f * scale, 5.2f * scale, 0.48f, 0f, 1f, 0f, 0.78f, 0.32f, 1.0f);

            for (int i = 0; i < 42; i++) {
                float th = rand() * 6.283185f;
                float ph = (float) Math.acos(2f * rand() - 1f);
                float sp = (5.0f + rand() * 9.5f) * scale;
                boolean cyan = rand() > 0.35f;
                spawn(KIND_SPARK, ox, oy + 0.2f, oz,
                    (float) (Math.sin(ph) * Math.cos(th)) * sp,
                    Math.abs((float) Math.cos(ph)) * sp * 0.85f + 1.0f,
                    (float) (Math.sin(ph) * Math.sin(th)) * sp,
                    0.12f * scale, 0.04f * scale, 0.45f + rand() * 0.55f,
                    0.25f, 0.95f, 0.55f,
                    cyan ? 0.2f : 0.85f, cyan ? 0.95f : 0.35f, 1.0f);
            }
            for (int i = 0; i < 12; i++) {
                float a = (i / 12f) * 6.283185f;
                spawn(KIND_PLASMA, ox + (float) Math.cos(a) * 0.4f, oy + 0.25f, oz + (float) Math.sin(a) * 0.4f,
                    (float) Math.cos(a) * 2.2f * scale, (0.8f + rand() * 2.0f) * scale, (float) Math.sin(a) * 2.2f * scale,
                    0.45f * scale, 1.35f * scale, 0.7f + rand() * 0.4f, -0.1f, 0.93f, 0f, 0.22f, 0.75f, 1.0f);
            }
            return;
        }

        if (type == EXP_CLUSTER) {
            triggerExplosion(ox, oy, oz, EXP_THERMOBARIC, 0.85f * scale);
            for (int c = 0; c < 4; c++) {
                float ang = (c / 4f) * 6.283185f + rand() * 0.5f;
                float dist = 1.6f + rand() * 2.2f;
                pendingBlasts.add(new PendingBlast(
                    0.12f + c * 0.11f,
                    ox + (float) Math.cos(ang) * dist,
                    oy + rand() * 0.4f,
                    oz + (float) Math.sin(ang) * dist,
                    0.68f * scale
                ));
            }
            return;
        }

        boolean isSupernova = (type == EXP_SUPERNOVA);
        float mult = isSupernova ? 1.55f * scale : scale;

        flashColor.set(1.0f, isSupernova ? 0.76f : 0.62f, isSupernova ? 0.38f : 0.20f);
        flashIntensity = Math.max(flashIntensity, (isSupernova ? 16.5f : 10.5f) * scale);
        flashRadius = (isSupernova ? 22.0f : 14.0f) * scale;
        cameraTrauma = Math.min(1.0f, cameraTrauma + (isSupernova ? 0.95f : 0.65f) * scale);

        // 1. Blinding Core Flash + supersonic Mach shockwaves
        spawn(KIND_PLASMA, ox, oy + 0.25f, oz, 0f, 0f, 0f, 0.6f * mult, 3.4f * mult, 0.24f, 0f, 1f, 0f, 1.0f, 0.97f, 0.86f);
        spawn(KIND_SHOCKWAVE, ox, oy + 0.06f, oz, 0f, 0f, 0f, 0.3f * mult, 7.2f * mult, isSupernova ? 0.82f : 0.56f, 0f, 1f, 0f, 1.0f, 0.78f, 0.42f);
        if (isSupernova) {
            spawn(KIND_SHOCKWAVE, ox, oy + 1.4f, oz, 0f, 1.2f, 0f, 0.4f * mult, 9.0f * mult, 0.95f, 0f, 0.98f, 0f, 1.0f, 0.55f, 0.18f);
        }

        // 2. Turbulent Volumetric Fireball Lobes
        int fireCount = isSupernova ? 28 : 18;
        for (int i = 0; i < fireCount; i++) {
            float th = rand() * 6.283185f;
            float rSpread = rand() * 0.55f * mult;
            float upVel = (1.4f + rand() * (isSupernova ? 4.8f : 3.0f)) * mult;
            float outVel = (0.8f + rand() * 2.6f) * mult;
            spawn(KIND_FIREBALL,
                ox + (float) Math.cos(th) * rSpread, oy + 0.15f + rand() * 0.4f * mult, oz + (float) Math.sin(th) * rSpread,
                (float) Math.cos(th) * outVel, upVel, (float) Math.sin(th) * outVel,
                (0.45f + rand() * 0.35f) * mult, (1.35f + rand() * 0.95f) * mult,
                (isSupernova ? 1.25f : 0.85f) + rand() * 0.55f,
                -0.18f, 0.94f, 0f, 1.0f, 0.68f + rand() * 0.25f, 0.18f);
        }

        // 3. Ballistic Bouncing Sparks & Shrapnel
        int sparkCount = isSupernova ? 52 : 36;
        for (int i = 0; i < sparkCount; i++) {
            float th = rand() * 6.283185f;
            float elev = 0.15f + rand() * 1.25f;
            float sp = (4.5f + rand() * 10.5f) * mult;
            spawn(KIND_SPARK, ox, oy + 0.22f, oz,
                (float) (Math.cos(th) * Math.cos(elev)) * sp,
                (float) Math.sin(elev) * sp + 1.8f,
                (float) (Math.sin(th) * Math.cos(elev)) * sp,
                0.09f * mult, 0.035f * mult, 0.65f + rand() * 0.85f,
                1.0f, 0.985f, 0.52f, 1.0f, 0.62f + rand() * 0.35f, 0.16f);
        }

        // 4. Rising Billowing Volumetric Soot Smoke Plume
        int smokeCount = isSupernova ? 26 : 16;
        for (int i = 0; i < smokeCount; i++) {
            float th = rand() * 6.283185f;
            float rad = rand() * 0.8f * mult;
            spawn(KIND_SMOKE,
                ox + (float) Math.cos(th) * rad, oy + 0.25f + rand() * 0.5f, oz + (float) Math.sin(th) * rad,
                (float) Math.cos(th) * (0.5f + rand() * 1.3f) * mult,
                (1.1f + rand() * (isSupernova ? 3.2f : 2.1f)) * mult,
                (float) Math.sin(th) * (0.5f + rand() * 1.3f) * mult,
                0.55f * mult, (1.9f + rand() * 1.2f) * mult,
                1.8f + rand() * 1.4f, -0.08f, 0.96f, 0f,
                0.18f, 0.17f, 0.19f);
        }
    }

    private void emitAmbient(float dt, Vec3 heroPos, float surfaceY, float timeSec) {
        if (ambientEffectId == 0) return;
        float hx = heroPos != null ? heroPos.x : 0f;
        float hy = heroPos != null ? heroPos.y : 0.2f;
        float hz = heroPos != null ? heroPos.z : 0f;
        ambientAccum += dt;

        if (ambientEffectId == 1) {
            flashPos.set(hx, hy + 0.4f, hz);
            flashColor.set(1.0f, 0.52f, 0.14f);
            flashIntensity = Math.max(flashIntensity, 2.2f);
            flashRadius = 7.0f;
            while (ambientAccum > 0.022f) {
                ambientAccum -= 0.022f;
                float a = timeSec * 4.0f + rand() * 6.283185f;
                float r = 0.45f + rand() * 0.65f;
                spawn(rand() < 0.42f ? KIND_FIREBALL : KIND_SPARK,
                    hx + (float) Math.cos(a) * r, Math.max(surfaceY + 0.08f, hy - 0.35f), hz + (float) Math.sin(a) * r,
                    -(float) Math.sin(a) * 1.6f, 1.8f + rand() * 2.4f, (float) Math.cos(a) * 1.6f,
                    0.16f, 0.36f, 0.75f + rand() * 0.45f, -0.15f, 0.97f, 0f, 1.0f, 0.55f + rand() * 0.35f, 0.12f);
            }
        } else if (ambientEffectId == 2) {
            flashPos.set(hx, hy + 0.2f, hz);
            flashColor.set(0.22f, 0.88f, 1.0f);
            flashIntensity = Math.max(flashIntensity, 1.85f);
            flashRadius = 6.0f;
            while (ambientAccum > 0.028f) {
                ambientAccum -= 0.028f;
                float strand = (rand() > 0.5f ? 0f : 3.14159f) + timeSec * 3.0f;
                float rad = 0.85f + 0.25f * (float) Math.sin(timeSec * 6.0f);
                boolean cyan = rand() > 0.35f;
                spawn(KIND_PLASMA,
                    hx + (float) Math.cos(strand) * rad, hy - 0.45f + rand() * 0.9f, hz + (float) Math.sin(strand) * rad,
                    -(float) Math.sin(strand) * 1.1f, 0.55f + rand() * 0.6f, (float) Math.cos(strand) * 1.1f,
                    0.14f, 0.04f, 0.85f, 0f, 0.98f, 0f, cyan ? 0.14f : 0.92f, cyan ? 0.92f : 0.25f, 1.0f);
            }
        } else if (ambientEffectId == 3) {
            while (ambientAccum > 0.012f) {
                ambientAccum -= 0.012f;
                float rx = hx + (rand() - 0.5f) * 15f;
                float rz = hz + (rand() - 0.5f) * 15f;
                spawn(KIND_SPARK, rx, 7.5f + rand() * 3.0f, rz, -1.8f, -16.5f, -0.6f,
                    0.055f, 0.045f, 0.62f, 0.3f, 1.0f, 0f, 0.42f, 0.82f, 1.0f);
                if (rand() < 0.22f) {
                    spawn(KIND_SHOCKWAVE, rx - 0.8f, surfaceY + 0.03f, rz - 0.3f, 0f, 0f, 0f,
                        0.05f, 0.42f, 0.32f, 0f, 1f, 0f, 0.48f, 0.86f, 1.0f);
                }
            }
        } else if (ambientEffectId == 4) {
            while (ambientAccum > 0.024f) {
                ambientAccum -= 0.024f;
                spawn(KIND_PLASMA,
                    hx + (rand() - 0.5f) * 15f, 6.2f + rand() * 2.5f, hz + (rand() - 0.5f) * 15f,
                    1.4f + (float) Math.sin(timeSec) * 0.8f, -1.35f - rand() * 0.8f, 0.6f + (rand() - 0.5f) * 0.8f,
                    0.09f + rand() * 0.06f, 0.07f, 4.0f, 0f, 0.995f, 0f, 0.88f, 0.95f, 1.0f);
            }
        } else if (ambientEffectId == 5) {
            while (ambientAccum > 0.032f) {
                ambientAccum -= 0.032f;
                boolean meteor = rand() < 0.12f;
                spawn(meteor ? KIND_SPARK : KIND_PLASMA,
                    hx + (rand() - 0.5f) * 12f, meteor ? 6.5f : (surfaceY + 0.3f + rand() * 4.0f), hz + (rand() - 0.5f) * 12f,
                    meteor ? 9.5f : (rand() - 0.5f) * 0.5f, meteor ? -5.2f : (0.25f + rand() * 0.45f), meteor ? -4.2f : (rand() - 0.5f) * 0.5f,
                    meteor ? 0.12f : 0.10f, 0.03f, meteor ? 0.75f : 2.4f, 0f, 0.99f, 0f, 1.0f, 0.82f, 0.42f);
            }
        }
    }

    public void update(float dt, AstraEngine engine) {
        float floorY = engine.physics.floorY;
        float surfaceY = engine.physics.buoyancyEnabled ? Math.max(floorY, engine.physics.waterLevelY) : floorY;

        for (int i = pendingBlasts.size() - 1; i >= 0; i--) {
            PendingBlast pb = pendingBlasts.get(i);
            pb.delay -= dt;
            if (pb.delay <= 0f) {
                pendingBlasts.remove(i);
                triggerExplosion(pb.x, pb.y, pb.z, EXP_THERMOBARIC, pb.scale);
                engine.physics.triggerExplosionImpulse(new Vec3(pb.x, pb.y - 0.3f, pb.z), 6.2f, 5.5f);
                if (engine.isVersion3()) {
                    engine.audioEngine.triggerExplosion3D(pb.x, pb.y, pb.z, EXP_THERMOBARIC, 0.55f);
                }
            }
        }

        flashIntensity *= (float) Math.exp(-5.4 * dt);
        if (flashIntensity < 0.02f) flashIntensity = 0f;

        if (cameraTrauma > 0.001f) {
            cameraTrauma = Math.max(0f, cameraTrauma - dt * 1.45f);
            if (cameraShakeEnabled) {
                float shk = cameraTrauma * cameraTrauma * 0.22f;
                float t = engine.elapsedTimeSec * 47.0f;
                shakeOffset.set(
                    (float) Math.sin(t * 1.1f) * shk,
                    (float) Math.cos(t * 1.7f) * shk * 0.85f,
                    (float) Math.sin(t * 1.3f) * shk
                );
            } else {
                shakeOffset.set(0f, 0f, 0f);
            }
        } else {
            shakeOffset.set(0f, 0f, 0f);
        }

        emitAmbient(dt, engine.heroEntity != null ? engine.heroEntity.position : null, surfaceY, engine.elapsedTimeSec);

        int sOut = 0;
        int aOut = 0;
        int live = 0;

        for (int i = 0; i < MAX_PARTICLES; i++) {
            Particle p = pool[i];
            if (!p.active) continue;
            p.life += dt;
            if (p.life >= p.maxLife) {
                p.active = false;
                continue;
            }
            live++;

            float tNorm = p.life / p.maxLife;
            if (p.gravityMul != 0f) {
                p.vy -= 9.81f * p.gravityMul * dt;
            }
            float damp = (float) Math.pow(p.drag, dt * 60.0f);
            p.vx *= damp; p.vy *= damp; p.vz *= damp;
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

            if (p.y < surfaceY + 0.04f && p.vy < 0f) {
                if (p.bounce > 0.01f) {
                    p.y = surfaceY + 0.04f;
                    p.vy = -p.vy * p.bounce;
                    p.vx *= 0.82f;
                    p.vz *= 0.82f;
                } else if (p.kind == KIND_SPARK) {
                    p.active = false;
                    continue;
                }
            }

            float oneMinus = 1.0f - tNorm;
            float curSize = p.size + (p.endSize - p.size) * (1.0f - oneMinus * oneMinus);
            float spd = (float) Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
            float seedOrStretch = (p.kind == KIND_SPARK) ? Math.min(3.5f, 1.0f + spd * 0.14f) : p.seed;

            float[] dst = (p.kind == KIND_SMOKE) ? smokeStaging : additiveStaging;
            int base = (p.kind == KIND_SMOKE) ? sOut : aOut;

            for (int c = 0; c < 6; c++) {
                dst[base++] = p.x;
                dst[base++] = p.y;
                dst[base++] = p.z;
                dst[base++] = QUAD_CORNERS[c][0];
                dst[base++] = QUAD_CORNERS[c][1];
                dst[base++] = curSize;
                dst[base++] = seedOrStretch;
                dst[base++] = (float) p.kind;
                dst[base++] = tNorm;
                dst[base++] = p.r;
                dst[base++] = p.g;
                dst[base++] = p.b;
            }

            if (p.kind == KIND_SMOKE) sOut = base;
            else aOut = base;
        }

        smokeVertCount = sOut / FLOATS_PER_VERT;
        additiveVertCount = aOut / FLOATS_PER_VERT;
        activeParticleCount = live;

        if (smokeVertCount > 0) {
            smokeBuffer.clear();
            smokeBuffer.put(smokeStaging, 0, sOut);
            smokeBuffer.position(0);
        }
        if (additiveVertCount > 0) {
            additiveBuffer.clear();
            additiveBuffer.put(additiveStaging, 0, aOut);
            additiveBuffer.position(0);
        }
    }
}
