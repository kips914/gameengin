package com.astraforge.engine.graphics;

import com.astraforge.engine.math.Vec3;

/**
 * Physically-Based & Optical Material Library (v3.1 — 10 Distinct Presets).
 *  - Mirror: 100% Chrome world/floor/water/cloud/explosion reflection
 *  - Crystal Glass: True see-through optical lens refraction & Cauchy dispersion (IOR 1.52)
 *  - Diamond Prism: High-dispersion spectral crystal prism (IOR 2.42)
 *  - Emerald Glass: Deep green Beer-Lambert see-through crystal (IOR 1.62)
 *  - Gold, Ruby, Marble, Matte Ceramic, Carbon-Neon, Hologram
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

    public static final String[] PRESET_LABELS = new String[] {
        "🪞 Зеркало",
        "💎 Стекло (Прозр.)",
        "💠 Алмаз (Призма)",
        "🧪 Изумруд-Стекло",
        "🥇 Золото",
        "♦️ Рубин",
        "🏛️ Мрамор",
        "🏺 Керамика",
        "⚡ Карбон-Неон",
        "🔮 Голограмма"
    };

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

    public static Material createByPresetIndex(int index) {
        switch (index) {
            case 0: return createMirror();
            case 1: return createCrystalGlass();
            case 2: return createDiamondPrism();
            case 3: return createEmeraldGlass();
            case 4: return createGold();
            case 5: return createRubyChrome();
            case 6: return createMarble();
            case 7: return createCeramic();
            case 8: return createCyberNeon();
            case 9: return createHologram();
            default: return createMirror();
        }
    }

    /** 0: True 100% Chrome Mirror — razor-sharp world, floor, water, cloud & explosion reflections */
    public static Material createMirror() {
        Material m = new Material("Зеркало");
        m.albedo.set(0.98f, 0.99f, 1.00f);
        m.metallic = 1.0f;
        m.roughness = 0.012f;
        m.clearcoat = 0.45f;
        m.defaultWeightKg = 7.8f;
        return m;
    }

    /** 1: True See-Through Optical Crystal Glass (IOR 1.52) */
    public static Material createCrystalGlass() {
        Material m = new Material("Стекло (Прозр.)");
        m.albedo.set(0.88f, 0.96f, 1.00f);
        m.metallic = 0.0f;
        m.roughness = 0.018f;
        m.transmission = 0.96f;
        m.ior = 1.52f;
        m.clearcoat = 0.50f;
        m.defaultWeightKg = 3.2f;
        return m;
    }

    /** 2: High-Dispersion Optical Diamond Prism (IOR 2.42) */
    public static Material createDiamondPrism() {
        Material m = new Material("Алмаз (Призма)");
        m.albedo.set(0.95f, 0.98f, 1.00f);
        m.metallic = 0.0f;
        m.roughness = 0.010f;
        m.transmission = 0.98f;
        m.ior = 2.42f;
        m.clearcoat = 0.75f;
        m.defaultWeightKg = 4.4f;
        return m;
    }

    /** 3: See-Through Emerald Optical Glass (IOR 1.62) */
    public static Material createEmeraldGlass() {
        Material m = new Material("Изумруд-Стекло");
        m.albedo.set(0.22f, 0.94f, 0.62f);
        m.metallic = 0.0f;
        m.roughness = 0.025f;
        m.transmission = 0.94f;
        m.ior = 1.62f;
        m.clearcoat = 0.45f;
        m.defaultWeightKg = 3.6f;
        return m;
    }

    /** 4: Brushed 24K Satin Gold */
    public static Material createGold() {
        Material m = new Material("Золото");
        m.albedo.set(1.00f, 0.72f, 0.22f);
        m.metallic = 1.0f;
        m.roughness = 0.30f;
        m.clearcoat = 0.08f;
        m.patternType = PATTERN_BRUSHED_METAL;
        m.defaultWeightKg = 19.3f;
        return m;
    }

    /** 5: Satin Ruby Anodized */
    public static Material createRubyChrome() {
        Material m = new Material("Рубин");
        m.albedo.set(0.84f, 0.06f, 0.16f);
        m.metallic = 0.38f;
        m.roughness = 0.42f;
        m.clearcoat = 0.32f;
        m.defaultWeightKg = 6.4f;
        return m;
    }

    /** 6: Natural Carved Marble */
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

    /** 7: Matte Clay / Cobalt Ceramic */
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

    /** 8: Matte Carbon + Glowing Neon Circuits */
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

    /** 9: Sci-Fi Scanline Hologram */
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
