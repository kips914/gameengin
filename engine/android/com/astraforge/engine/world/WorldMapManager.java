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
 * Large-Scale 3D World & Location Map Builder for AstraForge 3D Engine (v2.1).
 * Spans a 72-meter diameter world (±36m) with multi-district skyscrapers, elevated monorail
 * viaducts, suburban houses & forests, stunt arenas, and static VBO batching!
 */
public final class WorldMapManager {
    public static final int MAP_STUDIO = 0;
    public static final int MAP_VILLAGE_HOUSES = 1;
    public static final int MAP_CITY_DOWNTOWN = 2;
    public static final int MAP_PARKOUR_RAMPS = 3;
    public static final int MAP_CYBER_DISTRICT = 4;

    public static final String[] MAP_NAMES = new String[] {
        "Студия",
        "Дома (Деревня)",
        "Большой Город",
        "Рампы (Паркур)",
        "Кибер-Мегаполис"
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
    public final List<float[]> mapRayProxies = new ArrayList<float[]>();

    public void buildMap(
        int mapType,
        Scene scene,
        PhysicsWorld physics,
        Entity floorEntity,
        List<Entity> satellites
    ) {
        this.currentMap = Math.max(0, Math.min(4, mapType));
        this.mapBatches.clear();
        this.mapRayProxies.clear();
        physics.staticColliders.clear();

        boolean isStudio = (currentMap == MAP_STUDIO);
        for (int i = 0; i < satellites.size(); i++) {
            satellites.get(i).visible = isStudio;
        }

        float fy = physics.floorY;

        if (currentMap == MAP_STUDIO) {
            physics.arenaBounds = 5.5f;
            floorEntity.material = Material.createStudioFloor();
            scene.sunElevationDeg = 52f;
            scene.updateSunVector();
            buildStudioHorizonRing(fy);
        } else if (currentMap == MAP_VILLAGE_HOUSES) {
            physics.arenaBounds = 18.0f;
            Material grassMat = new Material("VillageGround");
            grassMat.albedo.set(0.22f, 0.50f, 0.20f);
            grassMat.roughness = 0.78f;
            grassMat.patternType = Material.PATTERN_GRASS_PATH;
            floorEntity.material = grassMat;
            scene.sunElevationDeg = 46f;
            scene.updateSunVector();
            buildVillageHousesMap(fy, physics);
        } else if (currentMap == MAP_CITY_DOWNTOWN) {
            physics.arenaBounds = 22.0f;
            Material roadMat = new Material("CityGround");
            roadMat.albedo.set(0.16f, 0.17f, 0.21f);
            roadMat.roughness = 0.52f;
            roadMat.metallic = 0.04f;
            roadMat.patternType = Material.PATTERN_CITY_ROAD;
            floorEntity.material = roadMat;
            scene.sunElevationDeg = 40f;
            scene.updateSunVector();
            buildLargeCityMap(fy, physics);
        } else if (currentMap == MAP_PARKOUR_RAMPS) {
            physics.arenaBounds = 16.0f;
            floorEntity.material = Material.createStudioFloor();
            scene.sunElevationDeg = 55f;
            scene.updateSunVector();
            buildParkourRampsMap(fy, physics);
        } else {
            physics.arenaBounds = 22.0f;
            Material cyberRoad = new Material("CyberGround");
            cyberRoad.albedo.set(0.07f, 0.08f, 0.13f);
            cyberRoad.roughness = 0.22f;
            cyberRoad.metallic = 0.35f;
            cyberRoad.patternType = Material.PATTERN_CITY_ROAD;
            floorEntity.material = cyberRoad;
            scene.sunElevationDeg = 14f;
            scene.updateSunVector();
            buildLargeCyberMap(fy, physics);
        }
    }

    private void addStaticBox(PhysicsWorld physics, float cx, float cy, float cz, float hx, float hy, float hz, float rest, float fric) {
        StaticBoxCollider sc = new StaticBoxCollider(cx, cy, cz, hx, hy, hz);
        sc.restitution = rest;
        sc.friction = fric;
        physics.staticColliders.add(sc);
    }

    private void buildStudioHorizonRing(float fy) {
        MeshFactory.BatchBuilder pylons = new MeshFactory.BatchBuilder(false);
        for (int i = 0; i < 12; i++) {
            float ang = (float) (i * Math.PI * 2.0 / 12.0);
            float px = (float) Math.cos(ang) * 18.0f;
            float pz = (float) Math.sin(ang) * 18.0f;
            float h = 2.2f + (i % 3) * 1.1f;
            pylons.addBox(px, fy + h, pz, 0.55f, h, 0.55f, 0f, 1.0f);
        }
        Material pylonMat = new Material("StudioPylons");
        pylonMat.albedo.set(0.22f, 0.28f, 0.38f);
        pylonMat.roughness = 0.55f;
        mapBatches.add(new StaticBatchDraw(pylons.build(), pylonMat));
    }

    private void buildVillageHousesMap(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder wallsBatch = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder roofsBatch = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder woodBatch = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder foliageBatch = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder windowBatch = new MeshFactory.BatchBuilder(false);

        float[][] houses = new float[][] {
            {-3.8f, -3.6f, 0.95f, 0.80f, 0.86f},
            { 3.8f, -3.6f, 1.05f, 0.86f, 0.84f},
            {-3.9f,  3.6f, 0.90f, 0.76f, 0.92f},
            { 3.9f,  3.6f, 1.00f, 0.84f, 0.88f},
            { 0.0f, -5.2f, 1.35f, 0.98f, 0.88f},
            {-5.6f,  0.0f, 0.88f, 0.78f, 1.05f},
            { 5.6f,  0.0f, 0.92f, 0.82f, 1.02f},
            {-14.5f, -7.5f, 1.45f, 1.15f, 1.25f},
            { 14.5f, -7.5f, 1.40f, 1.10f, 1.20f},
            {-14.5f,  7.5f, 1.35f, 1.05f, 1.30f},
            { 14.5f,  7.5f, 1.50f, 1.20f, 1.25f},
            { -7.5f, -15.0f, 1.55f, 1.25f, 1.15f},
            {  7.5f, -15.0f, 1.35f, 1.08f, 1.20f},
            { -7.5f,  15.0f, 1.40f, 1.12f, 1.22f},
            {  7.5f,  15.0f, 1.45f, 1.18f, 1.18f},
            {  0.0f, -17.5f, 1.10f, 2.45f, 1.10f}
        };

        for (int i = 0; i < houses.length; i++) {
            float hx = houses[i][0], hz = houses[i][1];
            float wx = houses[i][2], wy = houses[i][3], wz = houses[i][4];
            float cy = fy + wy;

            wallsBatch.addBox(hx, cy, hz, wx, wy, wz, 0f, 1.0f);
            addStaticBox(physics, hx, cy, hz, wx, wy, wz, 0.42f, 0.52f);

            float roofBaseY = fy + wy * 2.0f;
            float roofH = (i == 15) ? 1.35f : 0.78f;
            roofsBatch.addPitchedRoof(hx, roofBaseY, hz, wx + 0.16f, roofH, wz + 0.16f);

            woodBatch.addBox(hx + wx * 0.48f, roofBaseY + roofH * 0.68f, hz - wz * 0.3f, 0.14f, 0.32f, 0.14f, 0f, 1.0f);
            float faceSign = (hz < 0f) ? 1f : -1f;
            float frontZ = hz + faceSign * (wz + 0.02f);
            woodBatch.addBox(hx, fy + 0.40f, frontZ, 0.24f, 0.40f, 0.04f, 0f, 1.0f);
            windowBatch.addBox(hx - wx * 0.50f, fy + wy * 1.10f, frontZ, 0.21f, 0.22f, 0.04f, 0f, 1.0f);
            windowBatch.addBox(hx + wx * 0.50f, fy + wy * 1.10f, frontZ, 0.21f, 0.22f, 0.04f, 0f, 1.0f);

            if (i < 6) {
                mapRayProxies.add(new float[] { hx, cy + 0.2f, hz, Math.max(wx, wy) * 1.05f, 0.92f, 0.76f, 0.58f });
            }
        }

        for (int t = 0; t < 36; t++) {
            float tx, tz;
            if (t < 8) {
                float ang = (float) (t * Math.PI * 0.25 + 0.35);
                tx = (float) Math.cos(ang) * 7.8f;
                tz = (float) Math.sin(ang) * 7.8f;
            } else {
                float ang = (float) ((t - 8) * Math.PI * 2.0 / 28.0);
                float rad = 21.5f + (t % 3) * 2.4f;
                tx = (float) Math.cos(ang) * rad;
                tz = (float) Math.sin(ang) * rad;
            }
            float sc = (t < 8) ? 1.0f : 1.45f;
            woodBatch.addBox(tx, fy + 0.45f * sc, tz, 0.14f * sc, 0.45f * sc, 0.14f * sc, 0f, 1.0f);
            foliageBatch.addConeAt(tx, fy + (0.75f + 0.625f) * sc, tz, 0.68f * sc, 1.25f * sc, 8);
            foliageBatch.addConeAt(tx, fy + (1.45f + 0.525f) * sc, tz, 0.50f * sc, 1.05f * sc, 8);
        }

        Material wallMat = new Material("HousePlaster");
        wallMat.albedo.set(0.94f, 0.89f, 0.78f); wallMat.roughness = 0.72f;

        Material roofMat = new Material("TerracottaRoof");
        roofMat.albedo.set(0.78f, 0.26f, 0.18f); roofMat.roughness = 0.62f;

        Material woodMat = new Material("TimberWood");
        woodMat.albedo.set(0.42f, 0.25f, 0.14f); woodMat.roughness = 0.80f;

        Material leafMat = new Material("PineFoliage");
        leafMat.albedo.set(0.16f, 0.54f, 0.22f); leafMat.roughness = 0.74f;

        Material winMat = new Material("WarmWindow");
        winMat.albedo.set(0.98f, 0.86f, 0.48f);
        winMat.emissive.set(0.90f, 0.68f, 0.26f);

        mapBatches.add(new StaticBatchDraw(wallsBatch.build(), wallMat));
        mapBatches.add(new StaticBatchDraw(roofsBatch.build(), roofMat));
        mapBatches.add(new StaticBatchDraw(woodBatch.build(), woodMat));
        mapBatches.add(new StaticBatchDraw(foliageBatch.build(), leafMat));
        mapBatches.add(new StaticBatchDraw(windowBatch.build(), winMat));
    }

    private void buildLargeCityMap(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder glassTowers = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder stoneTowers = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder bridgesAndCurbs = new MeshFactory.BatchBuilder(false);

        float[] blockCenters = new float[] { -24.8f, -15.0f, -5.2f, 5.2f, 15.0f, 24.8f };
        int bIdx = 0;
        for (int ix = 0; ix < blockCenters.length; ix++) {
            for (int iz = 0; iz < blockCenters.length; iz++) {
                float bx = blockCenters[ix];
                float bz = blockCenters[iz];
                float distFromOrigin = (float) Math.hypot(bx, bz);

                bridgesAndCurbs.addBox(bx, fy + 0.07f, bz, 3.35f, 0.07f, 3.35f, 0f, 1.0f);

                int subCount = (distFromOrigin < 18.0f) ? 2 : 1;
                for (int s = 0; s < subCount; s++) {
                    bIdx++;
                    float ox = (subCount == 2) ? (s == 0 ? -1.15f : 1.15f) : 0.0f;
                    float oz = (subCount == 2) ? ((bIdx % 2 == 0) ? -0.95f : 0.95f) : 0.0f;
                    float tx = bx + ox;
                    float tz = bz + oz;

                    float hx = (subCount == 2) ? (0.95f + (bIdx % 3) * 0.18f) : 1.85f;
                    float hz = (subCount == 2) ? (0.95f + ((bIdx + 1) % 3) * 0.18f) : 1.85f;
                    float hy = 1.65f + (bIdx % 5) * 0.72f + (distFromOrigin > 12f ? 1.35f : 0f);
                    float cy = fy + hy;

                    MeshFactory.BatchBuilder target = (bIdx % 2 == 0) ? glassTowers : stoneTowers;
                    target.addBox(tx, cy, tz, hx, hy, hz, 0f, 1.0f);
                    target.addBox(tx, fy + hy * 2f + 0.22f, tz, hx * 0.60f, 0.22f, hz * 0.60f, 0f, 1.0f);
                    if (hy > 3.4f) {
                        bridgesAndCurbs.addBox(tx, fy + hy * 2f + 0.85f, tz, 0.08f, 0.65f, 0.08f, 0f, 1.0f);
                    }

                    if (distFromOrigin < 23.0f) {
                        addStaticBox(physics, tx, cy, tz, hx, hy, hz, 0.52f, 0.42f);
                    }
                    if (mapRayProxies.size() < 4 && distFromOrigin < 9.0f) {
                        mapRayProxies.add(new float[] { tx, fy + 1.6f, tz, 1.25f, 0.38f, 0.58f, 0.84f });
                    }
                }
            }
        }

        float[] bridgeZ = new float[] { -10.5f, 10.5f };
        for (int b = 0; b < bridgeZ.length; b++) {
            float bz = bridgeZ[b];
            bridgesAndCurbs.addBox(0f, fy + 3.35f, bz, 30.0f, 0.14f, 0.55f, 0f, 1.0f);
            for (int p = -24; p <= 24; p += 12) {
                bridgesAndCurbs.addBox((float) p, fy + 1.68f, bz, 0.22f, 1.68f, 0.22f, 0f, 1.0f);
            }
        }

        Material curbMat = new Material("CityConcrete");
        curbMat.albedo.set(0.46f, 0.48f, 0.53f); curbMat.roughness = 0.72f;

        Material towerMatA = new Material("GlassSkyscraper");
        towerMatA.albedo.set(0.30f, 0.42f, 0.58f);
        towerMatA.metallic = 0.45f; towerMatA.roughness = 0.30f;
        towerMatA.patternType = Material.PATTERN_BUILDING_WINDOWS;

        Material towerMatB = new Material("WarmStoneTower");
        towerMatB.albedo.set(0.56f, 0.53f, 0.48f);
        towerMatB.metallic = 0.20f; towerMatB.roughness = 0.48f;
        towerMatB.patternType = Material.PATTERN_BUILDING_WINDOWS;

        mapBatches.add(new StaticBatchDraw(bridgesAndCurbs.build(), curbMat));
        mapBatches.add(new StaticBatchDraw(glassTowers.build(), towerMatA));
        mapBatches.add(new StaticBatchDraw(stoneTowers.build(), towerMatB));
    }

    private void buildParkourRampsMap(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder ramps = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder platforms = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder bumpers = new MeshFactory.BatchBuilder(false);

        ramps.addBox(-2.85f, fy + 0.42f, 0f, 1.55f, 0.16f, 1.45f, -0.28f, 1.0f);
        StaticBoxCollider r1 = new StaticBoxCollider(-2.85f, fy + 0.42f, 0f, 1.55f, 0.16f, 1.45f).setTiltZ(-0.28f);
        r1.restitution = 0.62f; r1.friction = 0.24f;
        physics.staticColliders.add(r1);

        ramps.addBox(2.85f, fy + 0.42f, 0f, 1.55f, 0.16f, 1.45f, 0.28f, 1.0f);
        StaticBoxCollider r2 = new StaticBoxCollider(2.85f, fy + 0.42f, 0f, 1.55f, 0.16f, 1.45f).setTiltZ(0.28f);
        r2.restitution = 0.62f; r2.friction = 0.24f;
        physics.staticColliders.add(r2);

        ramps.addBox(-9.5f, fy + 1.05f, 0f, 2.8f, 0.22f, 2.4f, -0.34f, 1.0f);
        physics.staticColliders.add(new StaticBoxCollider(-9.5f, fy + 1.05f, 0f, 2.8f, 0.22f, 2.4f).setTiltZ(-0.34f));
        ramps.addBox(9.5f, fy + 1.05f, 0f, 2.8f, 0.22f, 2.4f, 0.34f, 1.0f);
        physics.staticColliders.add(new StaticBoxCollider(9.5f, fy + 1.05f, 0f, 2.8f, 0.22f, 2.4f).setTiltZ(0.34f));

        float[][] steps = new float[][] {
            {0.0f, -3.2f, 1.25f, 0.40f, 1.05f},
            {0.0f,  3.2f, 1.25f, 0.65f, 1.05f},
            {0.0f, -7.2f, 1.85f, 1.10f, 1.45f},
            {0.0f,  7.2f, 1.85f, 1.10f, 1.45f}
        };
        for (int i = 0; i < steps.length; i++) {
            float px = steps[i][0], pz = steps[i][1], hx = steps[i][2], hy = steps[i][3], hz = steps[i][4];
            platforms.addBox(px, fy + hy, pz, hx, hy, hz, 0f, 1.0f);
            addStaticBox(physics, px, fy + hy, pz, hx, hy, hz, 0.68f, 0.35f);
        }

        for (int i = 0; i < 12; i++) {
            float ang = (float) (i * Math.PI * 2.0 / 12.0);
            float bx = (float) Math.cos(ang) * 16.5f;
            float bz = (float) Math.sin(ang) * 16.5f;
            bumpers.addBox(bx, fy + 2.4f, bz, 0.75f, 2.4f, 0.75f, 0f, 1.0f);
        }

        float[][] pillars = new float[][] { {-1.85f, -1.35f}, {1.85f, -1.35f}, {-1.85f, 1.35f}, {1.85f, 1.35f} };
        for (int i = 0; i < pillars.length; i++) {
            bumpers.addBox(pillars[i][0], fy + 0.55f, pillars[i][1], 0.28f, 0.55f, 0.28f, 0f, 1.0f);
            addStaticBox(physics, pillars[i][0], fy + 0.55f, pillars[i][1], 0.28f, 0.55f, 0.28f, 0.88f, 0.22f);
        }

        Material rampMat = new Material("SpeedRamp");
        rampMat.albedo.set(0.96f, 0.58f, 0.14f); rampMat.metallic = 0.25f; rampMat.roughness = 0.38f;

        Material platMat = new Material("ArenaPlatform");
        platMat.albedo.set(0.16f, 0.58f, 0.88f); platMat.metallic = 0.20f; platMat.roughness = 0.45f;

        Material bumpMat = new Material("BumperPillar");
        bumpMat.albedo.set(0.90f, 0.18f, 0.32f); bumpMat.metallic = 0.40f; bumpMat.roughness = 0.32f;

        mapBatches.add(new StaticBatchDraw(ramps.build(), rampMat));
        mapBatches.add(new StaticBatchDraw(platforms.build(), platMat));
        mapBatches.add(new StaticBatchDraw(bumpers.build(), bumpMat));
    }

    private void buildLargeCyberMap(float fy, PhysicsWorld physics) {
        MeshFactory.BatchBuilder cyberTowers = new MeshFactory.BatchBuilder(false);
        MeshFactory.BatchBuilder neonArches = new MeshFactory.BatchBuilder(false);

        float[] blockCenters = new float[] { -24.8f, -15.0f, -5.2f, 5.2f, 15.0f, 24.8f };
        int idx = 0;
        for (int ix = 0; ix < blockCenters.length; ix++) {
            for (int iz = 0; iz < blockCenters.length; iz++) {
                idx++;
                float tx = blockCenters[ix];
                float tz = blockCenters[iz];
                float dist = (float) Math.hypot(tx, tz);
                float hx = 1.55f + (idx % 3) * 0.32f;
                float hz = 1.55f + ((idx + 1) % 3) * 0.32f;
                float hy = 2.4f + (idx % 5) * 0.92f + (dist > 14f ? 1.6f : 0f);

                cyberTowers.addBox(tx, fy + hy, tz, hx, hy, hz, 0f, 1.0f);
                if (dist < 22.0f) {
                    addStaticBox(physics, tx, fy + hy, tz, hx, hy, hz, 0.58f, 0.35f);
                }
                if (mapRayProxies.size() < 4 && dist < 9.0f) {
                    mapRayProxies.add(new float[] {
                        tx, fy + 1.5f, tz, 1.25f,
                        (idx % 2 == 0) ? 0.10f : 0.96f,
                        (idx % 2 == 0) ? 0.92f : 0.18f,
                        (idx % 2 == 0) ? 1.00f : 0.78f
                    });
                }
            }
        }

        float[] gatesZ = new float[] { -5.2f, 5.2f };
        for (int g = 0; g < gatesZ.length; g++) {
            float gz = gatesZ[g];
            neonArches.addBox(-2.1f, fy + 1.55f, gz, 0.18f, 1.55f, 0.18f, 0f, 1.0f);
            neonArches.addBox( 2.1f, fy + 1.55f, gz, 0.18f, 1.55f, 0.18f, 0f, 1.0f);
            neonArches.addBox( 0.0f, fy + 3.05f, gz, 2.28f, 0.16f, 0.22f, 0f, 1.0f);
        }
        neonArches.addBox(0f, fy + 3.40f, -10.5f, 30.0f, 0.12f, 0.48f, 0f, 1.0f);
        neonArches.addBox(0f, fy + 3.40f,  10.5f, 30.0f, 0.12f, 0.48f, 0f, 1.0f);

        Material cyberBldg = new Material("CyberTower");
        cyberBldg.albedo.set(0.07f, 0.09f, 0.16f);
        cyberBldg.metallic = 0.55f; cyberBldg.roughness = 0.26f;
        cyberBldg.patternType = Material.PATTERN_CYBER_WINDOWS;

        Material archNeon = new Material("ArchNeon");
        archNeon.albedo.set(0.10f, 0.95f, 0.90f);
        archNeon.emissive.set(0.18f, 1.35f, 1.25f);

        mapBatches.add(new StaticBatchDraw(cyberTowers.build(), cyberBldg));
        mapBatches.add(new StaticBatchDraw(neonArches.build(), archNeon));
    }
}
