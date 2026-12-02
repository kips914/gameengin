package com.astraforge.engine.graphics;

import com.astraforge.engine.math.Vec3;

/**
 * Physically Based Material supporting Metallic-Roughness PBR, LiteRay™ Mirror/Glass
 * transmission & IOR, procedural 3D surface patterns (including Skyscraper Windows,
 * Village Grass/Path, City Asphalt Roads), clearcoat, and default physical weight density.
 */
public final class Material {
    public static final int PATTERN_SOLID = 0;
    public static final int PATTERN_CHECKER_FLOOR = 1;
    public static final int PATTERN_MARBLE = 2;
    public static final int PATTERN_BRUSHED_METAL = 3;
    public static final int PATTERN_IRIDESCENT = 4;
    public static final int PATTERN_CARBON_GRID = 5;
    public static final int PATTERN_GRASS_PATH = 6;
    public static final int PATTERN_CITY_ROAD = 7;
    public static final int PATTERN_BUILDING_WINDOWS = 8;
    public static final int PATTERN_CYBER_WINDOWS = 9;

    public String name;
    public final Vec3 albedo = new Vec3(0.85f, 0.85f, 0.88f);
    public float metallic = 0.0f;
    public float roughness = 0.25f;
    public float transmission = 0.0f;
    public float ior = 1.50f;
    public float clearcoat = 0.0f;
    public final Vec3 emissive = new Vec3(0f, 0f, 0f);
    public int patternType = PATTERN_SOLID;
    /** Suggested physical weight (kg) at 1.0x scale (> 5.0 kg sinks in water!). */
    public float defaultWeightKg = 2.5f;

    public Material(String name) {
        this.name = name;
    }

    public Material copy() {
        Material m = new Material(this.name);
        m.albedo.set(this.albedo);
        m.metallic = this.metallic;
        m.roughness = this.roughness;
        m.transmission = this.transmission;
        m.ior = this.ior;
        m.clearcoat = this.clearcoat;
        m.emissive.set(this.emissive);
        m.patternType = this.patternType;
        m.defaultWeightKg = this.defaultWeightKg;
        return m;
    }

    public static Material createMirror() {
        Material m = new Material("Зеркало");
        m.albedo.set(0.97f, 0.98f, 1.00f);
        m.metallic = 1.0f;
        m.roughness = 0.015f;
        m.clearcoat = 1.0f;
        m.defaultWeightKg = 7.8f; // Steel/Chrome mirror sinks!
        return m;
    }

    public static Material createGold() {
        Material m = new Material("Золото");
        m.albedo.set(1.00f, 0.78f, 0.32f);
        m.metallic = 1.0f;
        m.roughness = 0.11f;
        m.patternType = PATTERN_BRUSHED_METAL;
        m.defaultWeightKg = 19.3f; // Pure gold is super heavy — sinks fast!
        return m;
    }

    public static Material createCrystalGlass() {
        Material m = new Material("Стекло");
        m.albedo.set(0.86f, 0.96f, 1.00f);
        m.metallic = 0.0f;
        m.roughness = 0.02f;
        m.transmission = 0.92f;
        m.ior = 1.52f;
        m.clearcoat = 1.0f;
        m.defaultWeightKg = 6.2f; // Solid crystal glass sinks gently
        return m;
    }

    public static Material createRubyChrome() {
        Material m = new Material("Рубин");
        m.albedo.set(0.95f, 0.14f, 0.28f);
        m.metallic = 0.92f;
        m.roughness = 0.08f;
        m.clearcoat = 0.8f;
        m.defaultWeightKg = 9.0f;
        return m;
    }

    public static Material createMarble() {
        Material m = new Material("Мрамор");
        m.albedo.set(0.93f, 0.92f, 0.90f);
        m.metallic = 0.02f;
        m.roughness = 0.12f;
        m.clearcoat = 0.85f;
        m.patternType = PATTERN_MARBLE;
        m.defaultWeightKg = 11.5f; // Heavy stone — sinks!
        return m;
    }

    public static Material createCeramic() {
        Material m = new Material("Керамика");
        m.albedo.set(0.18f, 0.56f, 0.92f);
        m.metallic = 0.0f;
        m.roughness = 0.28f;
        m.clearcoat = 0.65f;
        m.defaultWeightKg = 2.2f; // Hollow/light ceramic — floats!
        return m;
    }

    public static Material createCyberNeon() {
        Material m = new Material("Неон");
        m.albedo.set(0.08f, 0.95f, 0.82f);
        m.metallic = 0.35f;
        m.roughness = 0.18f;
        m.emissive.set(0.15f, 1.35f, 1.15f);
        m.patternType = PATTERN_CARBON_GRID;
        m.defaultWeightKg = 1.4f; // Light carbon-neon — floats high!
        return m;
    }

    public static Material createHologram() {
        Material m = new Material("Голограмма");
        m.albedo.set(0.82f, 0.75f, 1.00f);
        m.metallic = 0.88f;
        m.roughness = 0.06f;
        m.patternType = PATTERN_IRIDESCENT;
        m.defaultWeightKg = 0.8f; // Ultra-light — floats!
        return m;
    }

    public static Material createStudioFloor() {
        Material m = new Material("Пол Студии");
        m.albedo.set(0.24f, 0.26f, 0.31f);
        m.metallic = 0.15f;
        m.roughness = 0.24f;
        m.patternType = PATTERN_CHECKER_FLOOR;
        return m;
    }
}
