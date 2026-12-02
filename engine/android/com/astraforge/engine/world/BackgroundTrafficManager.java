package com.astraforge.engine.world;

import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.math.Quat;
import com.astraforge.engine.math.Vec3;
import java.util.ArrayList;
import java.util.List;

/**
 * Simulates and updates moving 3D background objects (boulevard cars, buses, elevated sky-trains,
 * flying drones, airships, and kinetic rings) that bring the city/world to life AND provide
 * a real, controllable CPU + GPU benchmark load!
 */
public final class BackgroundTrafficManager {
    public static final int LOAD_OFF = 0;
    public static final int LOAD_NORMAL = 1;   // ~54 moving 3D objects
    public static final int LOAD_HEAVY = 2;    // ~140 moving 3D objects
    public static final int LOAD_EXTREME = 3;  // ~280 moving 3D objects (GPU/CPU stress test!)

    public static final String[] LOAD_NAMES = new String[] {
        "Выкл (0)", "Обычный (54)", "Высокий (140)", "Экстрим (280)"
    };

    public static final class MovingActor {
        public int meshType;
        public Material material;
        public int motionKind; // 0 = Road X, 1 = Road Z, 2 = Sky Drone Orbit, 3 = Elevated Monorail, 4 = Kinetic Spinner
        public float laneCoord;
        public float travelPos;
        public float speed;
        public float baseHeight;
        public float orbitRadius;
        public float orbitPhase;
        public final Vec3 position = new Vec3();
        public final Quat rotation = new Quat();
        public final Vec3 scale = new Vec3(1f, 1f, 1f);
        public final Mat4 modelMatrix = new Mat4();
    }

    public int loadLevel = LOAD_NORMAL;
    public final List<MovingActor> actors = new ArrayList<MovingActor>();
    public float lastUpdateCpuMs = 0f;

    private final Material[] carMaterials = new Material[6];
    private final Material[] droneMaterials = new Material[4];
    private final Material trainMaterial;

    public BackgroundTrafficManager() {
        float[][] carPalette = new float[][] {
            {0.92f, 0.18f, 0.22f}, // Sports Red
            {0.98f, 0.76f, 0.12f}, // Yellow Taxi
            {0.16f, 0.56f, 0.96f}, // Electric Blue
            {0.92f, 0.94f, 0.97f}, // Pearl White
            {0.15f, 0.86f, 0.54f}, // Emerald
            {0.88f, 0.36f, 0.12f}  // Sunset Orange
        };
        for (int i = 0; i < carPalette.length; i++) {
            Material m = new Material("TrafficCar" + i);
            m.albedo.set(carPalette[i][0], carPalette[i][1], carPalette[i][2]);
            m.metallic = 0.45f;
            m.roughness = 0.32f;
            m.clearcoat = 0.55f;
            m.emissive.set(carPalette[i][0] * 0.18f, carPalette[i][1] * 0.18f, carPalette[i][2] * 0.18f);
            carMaterials[i] = m;
        }

        float[][] dronePalette = new float[][] {
            {0.12f, 0.88f, 1.00f},
            {1.00f, 0.24f, 0.72f},
            {1.00f, 0.68f, 0.16f},
            {0.35f, 0.96f, 0.48f}
        };
        for (int i = 0; i < dronePalette.length; i++) {
            Material dm = new Material("SkyDrone" + i);
            dm.albedo.set(0.18f, 0.22f, 0.28f);
            dm.metallic = 0.65f;
            dm.roughness = 0.28f;
            dm.emissive.set(dronePalette[i][0] * 0.95f, dronePalette[i][1] * 0.95f, dronePalette[i][2] * 0.95f);
            droneMaterials[i] = dm;
        }

        trainMaterial = new Material("SkyTrain");
        trainMaterial.albedo.set(0.84f, 0.90f, 0.98f);
        trainMaterial.metallic = 0.70f;
        trainMaterial.roughness = 0.22f;
        trainMaterial.emissive.set(0.18f, 0.62f, 0.95f);
    }

    public void rebuildActors(int mapType, float floorY) {
        actors.clear();
        if (loadLevel == LOAD_OFF) return;

        int targetCount;
        if (loadLevel == LOAD_NORMAL) targetCount = 54;
        else if (loadLevel == LOAD_HEAVY) targetCount = 140;
        else targetCount = 280;

        float[] boulevardCoords = new float[] { -19.5f, -10.5f, 10.5f, 19.5f };

        for (int i = 0; i < targetCount; i++) {
            MovingActor a = new MovingActor();
            if (mapType == WorldMapManager.MAP_CITY_DOWNTOWN || mapType == WorldMapManager.MAP_CYBER_DISTRICT) {
                int bucket = i % 10;
                if (bucket < 5) {
                    // Boulevard Cars & Buses along X or Z avenues
                    boolean alongX = (i % 2 == 0);
                    a.motionKind = alongX ? 0 : 1;
                    float roadCenter = boulevardCoords[(i / 2) % boulevardCoords.length];
                    float dirSign = ((i / 4) % 2 == 0) ? 1f : -1f;
                    a.laneCoord = roadCenter + dirSign * 0.68f;
                    a.travelPos = -28f + ((i * 7.3f) % 56f);
                    a.speed = dirSign * (4.2f + (i % 5) * 1.15f);
                    boolean isBus = (i % 7 == 0);
                    a.meshType = isBus ? MeshFactory.MESH_CAPSULE : MeshFactory.MESH_CUBE;
                    a.material = carMaterials[i % carMaterials.length];
                    a.baseHeight = floorY + (isBus ? 0.30f : 0.19f);
                    if (alongX) {
                        a.scale.set(isBus ? 0.85f : 0.52f, isBus ? 0.28f : 0.19f, 0.26f);
                    } else {
                        a.scale.set(0.26f, isBus ? 0.28f : 0.19f, isBus ? 0.85f : 0.52f);
                    }
                } else if (bucket == 5) {
                    // Elevated Monorail Sky-Trains gliding on viaducts at z = -10.5 and z = +10.5
                    a.motionKind = 3;
                    float dirSign = (i % 2 == 0) ? 1f : -1f;
                    a.laneCoord = (i % 2 == 0) ? -10.5f : 10.5f;
                    a.travelPos = -30f + ((i * 9.5f) % 60f);
                    a.speed = dirSign * 8.5f;
                    a.baseHeight = floorY + 3.72f;
                    a.meshType = MeshFactory.MESH_CAPSULE;
                    a.material = trainMaterial;
                    a.scale.set(1.35f, 0.26f, 0.28f);
                } else {
                    // Flying Drones / Hover-Craft / Airships weaving between skyscrapers!
                    a.motionKind = 2;
                    int shapePick = i % 3;
                    a.meshType = (shapePick == 0) ? MeshFactory.MESH_TORUS
                               : (shapePick == 1) ? MeshFactory.MESH_CONE : MeshFactory.MESH_SPHERE;
                    a.material = droneMaterials[i % droneMaterials.length];
                    a.orbitRadius = 5.2f + (i % 9) * 2.35f;
                    a.orbitPhase = i * 0.85f;
                    a.speed = ((i % 2 == 0) ? 1f : -1f) * (0.32f + (i % 5) * 0.09f);
                    a.baseHeight = floorY + 2.6f + (i % 7) * 1.10f;
                    float sc = (i % 11 == 0) ? 0.65f : 0.34f; // Occasional large airship!
                    a.scale.set(sc, sc * 0.55f, sc);
                }
            } else {
                // Studio / Village / Parkour: Ring road vehicles + Wind-birds/Drones + Orbiting Kinetic Rings
                if (i % 3 == 0 && mapType == WorldMapManager.MAP_VILLAGE_HOUSES) {
                    a.motionKind = 2;
                    a.meshType = MeshFactory.MESH_CUBE;
                    a.material = carMaterials[i % carMaterials.length];
                    a.orbitRadius = 11.5f; // Drives right along the circular cobblestone village ring road!
                    a.orbitPhase = i * 0.62f;
                    a.speed = (i % 2 == 0 ? 1f : -1f) * 0.36f;
                    a.baseHeight = floorY + 0.20f;
                    a.scale.set(0.32f, 0.20f, 0.52f);
                } else {
                    a.motionKind = 4;
                    a.meshType = i % 6;
                    a.material = (i % 2 == 0) ? droneMaterials[i % droneMaterials.length] : carMaterials[i % carMaterials.length];
                    a.orbitRadius = 5.4f + (i % 10) * 2.15f;
                    a.orbitPhase = i * 0.77f;
                    a.speed = (i % 2 == 0 ? 1f : -1f) * (0.28f + (i % 6) * 0.08f);
                    a.baseHeight = floorY + 1.4f + (i % 7) * 0.95f;
                    float sc = 0.34f + (i % 3) * 0.10f;
                    a.scale.set(sc, sc, sc);
                }
            }
            actors.add(a);
        }
        update(0.016f, 0f);
    }

    public void update(float dt, float elapsedSec) {
        long t0 = System.nanoTime();
        int n = actors.size();
        for (int i = 0; i < n; i++) {
            MovingActor a = actors.get(i);
            if (a.motionKind == 0 || a.motionKind == 3) {
                a.travelPos += a.speed * dt;
                if (a.travelPos > 30f) a.travelPos -= 60f;
                if (a.travelPos < -30f) a.travelPos += 60f;
                a.position.set(a.travelPos, a.baseHeight, a.laneCoord);
                if (a.motionKind == 3) {
                    // Capsule is Y-aligned by default; rotate 90 deg around Z to lie sleekly along X!
                    a.rotation.setFromAxisAngle(0f, 0f, 1f, 1.5707963f);
                } else {
                    a.rotation.identity();
                }
            } else if (a.motionKind == 1) {
                a.travelPos += a.speed * dt;
                if (a.travelPos > 30f) a.travelPos -= 60f;
                if (a.travelPos < -30f) a.travelPos += 60f;
                a.position.set(a.laneCoord, a.baseHeight, a.travelPos);
                a.rotation.identity();
            } else if (a.motionKind == 2) {
                a.orbitPhase += a.speed * dt;
                float x = (float) Math.cos(a.orbitPhase) * a.orbitRadius;
                float z = (float) Math.sin(a.orbitPhase) * a.orbitRadius;
                float bob = (a.baseHeight > 0f) ? (float) Math.sin(elapsedSec * 2.4f + i) * 0.22f : 0f;
                a.position.set(x, a.baseHeight + bob, z);
                float yaw = -a.orbitPhase + (a.speed > 0 ? 0f : 3.14159f);
                a.rotation.setFromAxisAngle(0f, 1f, 0f, yaw);
            } else {
                a.orbitPhase += a.speed * dt;
                float x = (float) Math.cos(a.orbitPhase) * a.orbitRadius;
                float z = (float) Math.sin(a.orbitPhase) * a.orbitRadius;
                float y = a.baseHeight + (float) Math.sin(elapsedSec * 1.9f + i * 0.7f) * 0.38f;
                a.position.set(x, y, z);
                a.rotation.setFromAxisAngle(0.577f, 0.577f, 0.577f, elapsedSec * 1.8f + i);
            }
            a.modelMatrix.setTRS(a.position, a.rotation, a.scale);
        }
        lastUpdateCpuMs = (System.nanoTime() - t0) / 1000000.0f;
    }
}
