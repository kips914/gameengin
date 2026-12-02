package com.astraforge.engine.graphics;

import com.astraforge.engine.math.Vec3;

/**
 * Physically-Based Material definition (v2.1 — Distinct Surface Models).
 * Clearly differentiates Chrome Mirror from Brushed Satin Gold, Refractive Glass,
 * Matte Clay Ceramic, Carved Veined Marble, Deep Crimson Car-Paint, Matte Carbon Neon & Sci-Fi Hologram.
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
    public static final int PATTERN_MATTE_CERAMIC = 10;

    public String name;
    public final Vec3 albedo = new Vec3(0.85f, 0.87f, 0.90f);
    public float metallic = 0.0f;
    public float roughness = 0.35f;
    public float transmission = 0.0f;
    public float ior = 1.50f;
    public float clearcoat = 0.0f;
    public final Vec3 emissive = new Vec3(0f, 0f, 0f);
    public int patternType = PATTERN_SOLID;
    public float defaultWeightKg = 2.5f;

    public Material(String name) {
        this.name = name;
    }

    /** 0: True 100% Chrome Mirror — razor-sharp LiteRay reflections */
    public static Material createMirror() {
        Material m = new Material("Зеркало");
        m.albedo.set(0.97f, 0.98f, 1.00f);
        m.metallic = 1.0f;
        m.roughness = 0.015f;
        m.clearcoat = 0.4f;
        m.defaultWeightKg = 7.8f;
        return m;
    }

    /** 1: Brushed 24K Satin Gold — warm anisotropic rings, soft blurred metallic sheen */
    public static Material createGold() {
        Material m = new Material("Золото");
        m.albedo.set(1.00f, 0.71f, 0.20f);
        m.metallic = 1.0f;
        m.roughness = 0.34f;
        m.clearcoat = 0.0f;
        m.patternType = PATTERN_BRUSHED_METAL;
        m.defaultWeightKg = 19.3f;
        return m;
    }

    /** 2: Refractive Crystal Glass — transparent lens distortion & cyan Beer-Lambert tint */
    public static Material createCrystalGlass() {
        Material m = new Material("Стекло");
        m.albedo.set(0.74f, 0.94f, 1.00f);
        m.metallic = 0.0f;
        m.roughness = 0.03f;
        m.transmission = 0.96f;
        m.ior = 1.54f;
        m.clearcoat = 0.35f;
        m.defaultWeightKg = 3.2f;
        return m;
    }

    /** 3: Satin Ruby Anodized — rich crimson diffuse-metallic flake, soft sheen (not mirror!) */
    public static Material createRubyChrome() {
        Material m = new Material("Рубин");
        m.albedo.set(0.82f, 0.06f, 0.16f);
        m.metallic = 0.38f;
        m.roughness = 0.44f;
        m.clearcoat = 0.28f;
        m.defaultWeightKg = 6.4f;
        return m;
    }

    /** 4: Natural Carved Marble — non-metallic ivory stone with dark charcoal & ochre veins */
    public static Material createMarble() {
        Material m = new Material("Мрамор");
        m.albedo.set(0.93f, 0.91f, 0.87f);
        m.metallic = 0.0f;
        m.roughness = 0.56f;
        m.clearcoat = 0.08f;
        m.patternType = PATTERN_MARBLE;
        m.defaultWeightKg = 12.0f;
        return m;
    }

    /** 5: Matte Clay / Cobalt Ceramic — tactile micro-grain, 0% metallic, 0.80 roughness */
    public static Material createCeramic() {
        Material m = new Material("Керамика (Мат)");
        m.albedo.set(0.16f, 0.48f, 0.86f);
        m.metallic = 0.0f;
        m.roughness = 0.80f;
        m.clearcoat = 0.0f;
        m.patternType = PATTERN_MATTE_CERAMIC;
        m.defaultWeightKg = 2.4f;
        return m;
    }

    /** 6: Matte Carbon + Glowing Neon Circuits — dark carbon weave with bright cyan/magenta lines */
    public static Material createCyberNeon() {
        Material m = new Material("Карбон-Неон");
        m.albedo.set(0.06f, 0.08f, 0.11f);
        m.metallic = 0.12f;
        m.roughness = 0.76f;
        m.clearcoat = 0.0f;
        m.emissive.set(0.0f, 0.0f, 0.0f);
        m.patternType = PATTERN_CARBON_GRID;
        m.defaultWeightKg = 1.6f;
        return m;
    }

    /** 7: Sci-Fi Scanline Hologram — rainbow spectral bands + animated holographic scanlines */
    public static Material createHologram() {
        Material m = new Material("Голограмма");
        m.albedo.set(0.20f, 0.82f, 1.00f);
        m.metallic = 0.22f;
        m.roughness = 0.44f;
        m.clearcoat = 0.0f;
        m.patternType = PATTERN_IRIDESCENT;
        m.defaultWeightKg = 0.8f;
        return m;
    }

    public static Material createStudioFloor() {
        Material m = new Material("StudioFloor");
        m.albedo.set(0.24f, 0.26f, 0.31f);
        m.metallic = 0.06f;
        m.roughness = 0.48f;
        m.patternType = PATTERN_CHECKER_FLOOR;
        return m;
    }
}
