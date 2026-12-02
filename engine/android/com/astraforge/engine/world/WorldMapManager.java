package com.astraforge.engine.world;

import com.astraforge.engine.core.Entity;
import com.astraforge.engine.core.Scene;
import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.Mesh;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.physics.PhysicsWorld;
import com.astraforge.engine.physics.StaticBoxCollider;
import java.util.ArrayList;
import java.util.List;

/**
 * Procedural 3D Game World & Location Builder.
 * Builds 5 distinct game environments with batched static GPU meshes (only 4-5 draw calls per map!)
 * and exact 3D StaticBoxColliders so physics objects collide with houses, roofs, skyscrapers, and ramps!
 */
public final class WorldMapManager {
    public static final int MAP_STUDIO = 0;
    public static final int MAP_VILLAGE = 1;
    public static final int MAP_CITY = 2;
    public static final int MAP_PARKOUR = 3;
    public static final int MAP_CYBER = 4;

    public static final String[] MAP_NAMES = new String[] {
        "Студия", "Дома (Деревня)", "Город", "Полигон (Рампы)", "Кибер-Город"
    };

    public static final class StaticBatchDraw {
        public final Mesh mesh;
        public final Material material;

        public StaticBatchDraw(Mesh mesh, Material material) {
            this.mesh = mesh;
            this.material = material;
        }
    }

    public int currentMap = MAP_STUDIO;
    public final List<StaticBatchDraw> mapBatches = new ArrayList<StaticBatchDraw>();
    // Up to 8 representative environment color/position proxies so LiteRay™ reflects houses & skyscrapers!
    public final List<float[]> mapRayProxies = new ArrayList<float[]>();

    public void buildMap(int mapType, Scene scene, PhysicsWorld physics, Entity floorEntity, List<Entity> satellites) {
        this.currentMap = mapType;
        mapBatches.clear();
        mapRayProxies.clear();
        physics.clearStaticMapColliders();

        float fy = physics.floorY;
        boolean showSatellites = (mapType == MAP_STUDIO);
        for (int i = 0; i < satellites.size(); i++) {
            satellites.get(i).visible = showSatellites;
        }

        if (mapType == MAP_STUDIO) {
            physics.arenaBounds = 5.5f;
            scene.sunElevationDeg = 52f;
            scene.updateSunVector();
            floorEntity.material = Material.createStudioFloor();
        } else if (mapType == MAP_VILLAGE) {
            physics.arenaBounds = 7.4f;
            scene.sunElevationDeg = 56f;
            scene.updateSunVector();
            Material lawn = new Material("Трава и Дорожки");
            lawn.albedo.set(0.24f, 0.54f, 0.22f);
            lawn.roughness = 0.72f;
            lawn.metallic = 0.0f;
            lawn.patternType = Material.PATTERN_GRASS_PATH;
            floorEntity.material = lawn;
            buildVillageHouses(fy, physics);
        } else if (mapType == MAP_CITY) {
            physics.arenaBounds = 7.8f;
            scene.sunElevationDeg = 46f;
            scene.updateSunVector();
            Material road = new Material("Асфальт Города");
            road.albedo.set(0.18f, 0.20f, 0.23f);
            road.roughness = 0.52f;
            road.metallic = 0.05f;
            road.patternType = Material.PATTERN_CITY_ROAD;
            floorEntity.material = road;
            buildCityDowntown(fy, physics, false);
        } else if (mapType == MAP_PARKOUR) {
            physics.arenaBounds = 6.6f;
            scene.sunElevationDeg = 58f;
            scene.updateSunVector();
            Material deck = Material.createStudioFloor();
            deck.albedo.set(0.28f, 0.32f, 0.38f);
            floorEntity.material = deck;
            buildParkourArena(fy, physics);
        } else {
            // MAP_CYBER
            physics.arenaBounds = 7.8f;
            scene.sunElevationDeg = 16f; // Dramatic dusk/night horizon!
            scene.updateSunVector();
            Material wetRoad = new Material("Мокрый Неон-Асфальт");
            wetRoad.albedo.set(0.08f, 0.10f, 0.15f);
            wetRoad.roughness = 0.09f;
            wetRoad.metallic = 0.35f;
            wetRoad.patternType = Material.PATTERN_CITY_ROAD;
            floorEntity.material = wetRoad;
            buildCityDowntown(fy, physics, true);
        }
    }

    private void buildVillageHouses(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder walls = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder roofs = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder wood = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder foliage = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder windows = new MeshFactory.BatchBuilder(false);

        // 4 Detailed Village Houses around central courtyard
        float[][] houseCoords = new float[][] {
            {-3.6f, -3.2f, 1.15f, 0.95f, 1.05f},
            { 3.6f, -3.1f, 1.10f, 1.05f, 1.15f},
            {-3.9f,  3.1f, 1.25f, 0.90f, 1.00f},
            { 3.8f,  3.2f, 1.05f, 1.15f, 1.05f}
        };

        for (int i = 0; i < houseCoords.length; i++) {
            float hxPos = houseCoords[i][0];
            float hzPos = houseCoords[i][1];
            float hw = houseCoords[i][2];
            float hh = houseCoords[i][3];
            float hd = houseCoords[i][4];

            float wallCy = fy + hh;
            walls.addBox(hxPos, wallCy, hzPos, hw, hh, hd, 0f, 0.5f);
            physics.staticColliders.add(new StaticBoxCollider(hxPos, wallCy, hzPos, hw, hh, hd));

            // Pitched overhanging roof + chimney
            float roofBaseY = fy + hh * 2f;
            float ridgeH = 0.92f;
            roofs.addPitchedRoof(hxPos, roofBaseY, hzPos, hw + 0.18f, ridgeH, hd + 0.18f);
            physics.staticColliders.add(new StaticBoxCollider(hxPos, roofBaseY + ridgeH * 0.42f, hzPos, hw * 0.85f, ridgeH * 0.45f, hd));
            walls.addBox(hxPos + hw * 0.45f, roofBaseY + ridgeH * 0.65f, hzPos - hd * 0.35f, 0.18f, 0.42f, 0.18f, 0f, 1f);

            // Wooden door facing courtyard + glowing windows
            float signZ = hzPos < 0f ? 1f : -1f;
            wood.addBox(hxPos, fy + 0.48f, hzPos + signZ * (hd + 0.03f), 0.26f, 0.48f, 0.04f, 0f, 1f);
            windows.addBox(hxPos - 0.55f, fy + hh * 1.15f, hzPos + signZ * (hd + 0.03f), 0.24f, 0.24f, 0.03f, 0f, 1f);
            windows.addBox(hxPos + 0.55f, fy + hh * 1.15f, hzPos + signZ * (hd + 0.03f), 0.24f, 0.24f, 0.03f, 0f, 1f);

            // Register LiteRay proxy so mirror reflects the house!
            mapRayProxies.add(new float[] { hxPos, wallCy + 0.3f, hzPos, 1.35f, 0.92f, 0.78f, 0.62f });
        }

        // Stylized Pine Trees & Wooden Fence Posts
        float[][] treeCoords = new float[][] {
            {-5.6f, 0.0f}, {5.6f, 0.0f}, {0.0f, -5.4f}, {-1.8f, -5.2f}, {2.0f, 5.2f}, {-2.2f, 5.1f}
        };
        for (int t = 0; t < treeCoords.length; t++) {
            float tx = treeCoords[t][0], tz = treeCoords[t][1];
            wood.addBox(tx, fy + 0.55f, tz, 0.16f, 0.55f, 0.16f, 0f, 1f);
            foliage.addConeAt(tx, fy + 1.55f, tz, 0.85f, 1.35f, 12);
            foliage.addConeAt(tx, fy + 2.30f, tz, 0.62f, 1.15f, 12);
            physics.staticColliders.add(new StaticBoxCollider(tx, fy + 1.1f, tz, 0.45f, 1.1f, 0.45f));
        }

        Material mWall = new Material("Стены Домов");
        mWall.albedo.set(0.94f, 0.89f, 0.79f); mWall.roughness = 0.68f;
        Material mRoof = new Material("Черепица");
        mRoof.albedo.set(0.78f, 0.27f, 0.19f); mRoof.roughness = 0.48f;
        Material mWood = new Material("Дерево");
        mWood.albedo.set(0.45f, 0.28f, 0.15f); mWood.roughness = 0.75f;
        Material mLeaf = new Material("Хвоя");
        mLeaf.albedo.set(0.14f, 0.52f, 0.22f); mLeaf.roughness = 0.62f;
        Material mWin = new Material("Окна");
        mWin.albedo.set(0.95f, 0.85f, 0.55f); mWin.roughness = 0.08f; mWin.emissive.set(0.55f, 0.42f, 0.18f);

        addIfNonEmpty(walls, mWall);
        addIfNonEmpty(roofs, mRoof);
        addIfNonEmpty(wood, mWood);
        addIfNonEmpty(foliage, mLeaf);
        addIfNonEmpty(windows, mWin);
    }

    private void buildCityDowntown(float fy, PhysicsWorld physics, boolean cyberNight) {
        MeshFactory.BatchBuilder towers = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder sidewalks = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder neonAccents = new MeshFactory.BatchBuilder(false);

        // 8 Skyscrapers surrounding the central avenue intersection
        float[][] bld = new float[][] {
            // x, z, halfW, halfH, halfD
            {-4.5f, -4.2f, 1.15f, 2.65f, 1.15f},
            { 4.5f, -4.2f, 1.20f, 3.20f, 1.10f},
            {-4.6f,  4.2f, 1.10f, 2.90f, 1.20f},
            { 4.6f,  4.2f, 1.25f, 2.35f, 1.15f},
            {-5.4f,  0.0f, 0.95f, 1.95f, 1.35f},
            { 5.4f,  0.0f, 0.95f, 2.40f, 1.35f},
            { 0.0f, -5.5f, 1.45f, 3.55f, 0.95f},
            { 0.0f,  5.6f, 1.40f, 2.15f, 0.95f}
        };

        for (int i = 0; i < bld.length; i++) {
            float bx = bld[i][0], bz = bld[i][1];
            float hw = bld[i][2], hh = bld[i][3], hd = bld[i][4];
            float cy = fy + hh;

            // Concrete sidewalk plinth
            sidewalks.addBox(bx, fy + 0.08f, bz, hw + 0.38f, 0.08f, hd + 0.38f, 0f, 0.5f);
            // Main skyscraper tower with procedural lit window grid!
            towers.addBox(bx, cy, bz, hw, hh, hd, 0f, 0.85f);
            // Rooftop crown & glowing beacon strip
            sidewalks.addBox(bx, fy + hh * 2f + 0.12f, bz, hw * 0.72f, 0.12f, hd * 0.72f, 0f, 0.5f);
            neonAccents.addBox(bx, fy + hh * 2f + 0.03f, bz, hw + 0.03f, 0.05f, hd + 0.03f, 0f, 1f);

            physics.staticColliders.add(new StaticBoxCollider(bx, cy, bz, hw, hh, hd));

            if (i < 6) {
                if (cyberNight) {
                    boolean cyan = (i % 2 == 0);
                    mapRayProxies.add(new float[] {
                        bx, fy + 1.6f, bz, 1.55f,
                        cyan ? 0.12f : 0.96f, cyan ? 0.88f : 0.18f, cyan ? 0.98f : 0.78f
                    });
                } else {
                    mapRayProxies.add(new float[] { bx, fy + 1.6f, bz, 1.55f, 0.52f, 0.64f, 0.78f });
                }
            }
        }

        if (cyberNight) {
            // Overhead Neon Cyber Archway spanning the avenue
            neonAccents.addBox(-3.1f, fy + 2.2f, -2.6f, 0.12f, 2.2f, 0.12f, 0f, 1f);
            neonAccents.addBox( 3.1f, fy + 2.2f, -2.6f, 0.12f, 2.2f, 0.12f, 0f, 1f);
            neonAccents.addBox( 0.0f, fy + 4.35f, -2.6f, 3.22f, 0.10f, 0.14f, 0f, 1f);
        }

        Material mTower = new Material("Небоскрёбы");
        if (cyberNight) {
            mTower.albedo.set(0.10f, 0.13f, 0.22f);
            mTower.metallic = 0.65f;
            mTower.roughness = 0.16f;
            mTower.patternType = Material.PATTERN_CYBER_WINDOWS;
        } else {
            mTower.albedo.set(0.46f, 0.55f, 0.66f);
            mTower.metallic = 0.55f;
            mTower.roughness = 0.18f;
            mTower.patternType = Material.PATTERN_BUILDING_WINDOWS;
        }

        Material mSidewalk = new Material("Бетон");
        mSidewalk.albedo.set(cyberNight ? 0.16f : 0.58f, cyberNight ? 0.18f : 0.60f, cyberNight ? 0.24f : 0.63f);
        mSidewalk.roughness = 0.65f;

        Material mNeon = new Material("Неон Акцент");
        if (cyberNight) {
            mNeon.albedo.set(0.12f, 0.95f, 1.0f);
            mNeon.emissive.set(0.25f, 1.45f, 1.65f);
        } else {
            mNeon.albedo.set(0.95f, 0.75f, 0.35f);
            mNeon.emissive.set(0.45f, 0.35f, 0.12f);
        }

        addIfNonEmpty(towers, mTower);
        addIfNonEmpty(sidewalks, mSidewalk);
        addIfNonEmpty(neonAccents, mNeon);
    }

    private void buildParkourArena(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder ramps = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder pillars = new MeshFactory.BatchBuilder(false);

        // Two opposing sloped launch ramps leading toward the center!
        float rampTilt = 0.34f; // ~19.5 degrees
        ramps.addBox(-2.85f, fy + 0.42f, 0.0f, 1.35f, 0.12f, 1.25f, -rampTilt, 0.5f);
        physics.staticColliders.add(new StaticBoxCollider(-2.85f, fy + 0.42f, 0.0f, 1.35f, 0.12f, 1.25f).setTiltZ(-rampTilt));

        ramps.addBox(2.85f, fy + 0.42f, 0.0f, 1.35f, 0.12f, 1.25f, rampTilt, 0.5f);
        physics.staticColliders.add(new StaticBoxCollider(2.85f, fy + 0.42f, 0.0f, 1.35f, 0.12f, 1.25f).setTiltZ(rampTilt));

        // Elevated rear platform + steps
        pillars.addBox(0.0f, fy + 0.35f, -3.2f, 1.8f, 0.35f, 0.95f, 0f, 0.5f);
        physics.staticColliders.add(new StaticBoxCollider(0.0f, fy + 0.35f, -3.2f, 1.8f, 0.35f, 0.95f));

        // 4 Bounce bumper pillars
        float[][] cols = new float[][] { {-1.9f, -2.1f}, {1.9f, -2.1f}, {-1.9f, 2.1f}, {1.9f, 2.1f} };
        for (int i = 0; i < cols.length; i++) {
            float px = cols[i][0], pz = cols[i][1];
            pillars.addBox(px, fy + 0.65f, pz, 0.28f, 0.65f, 0.28f, 0f, 0.5f);
            StaticBoxCollider sc = new StaticBoxCollider(px, fy + 0.65f, pz, 0.28f, 0.65f, 0.28f);
            sc.restitution = 0.82f;
            physics.staticColliders.add(sc);
            mapRayProxies.add(new float[] { px, fy + 0.65f, pz, 0.45f, 0.95f, 0.52f, 0.16f });
        }

        Material mRamp = new Material("Рампы");
        mRamp.albedo.set(0.95f, 0.52f, 0.14f);
        mRamp.metallic = 0.25f;
        mRamp.roughness = 0.28f;

        Material mPillar = new Material("Платформы");
        mPillar.albedo.set(0.22f, 0.66f, 0.92f);
        mPillar.metallic = 0.35f;
        mPillar.roughness = 0.24f;

        addIfNonEmpty(ramps, mRamp);
        addIfNonEmpty(pillars, mPillar);
    }

    private void addIfNonEmpty(MeshFactory.BatchBuilder builder, Material mat) {
        if (!builder.isEmpty()) {
            mapBatches.add(new StaticBatchDraw(builder.build(), mat));
        }
    }
}
