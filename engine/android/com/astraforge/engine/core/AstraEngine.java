package com.astraforge.engine.core;

import com.astraforge.engine.graphics.AstraRenderer;
import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Ray;
import com.astraforge.engine.math.Vec3;
import com.astraforge.engine.physics.ForceField;
import com.astraforge.engine.physics.PhysicsWorld;
import com.astraforge.engine.physics.RigidBody;
import com.astraforge.engine.physics.SpringJoint;
import com.astraforge.engine.tech.CustomTechModule;
import com.astraforge.engine.tech.CustomTechRegistry;
import com.astraforge.engine.tech.HyperOptTech;
import com.astraforge.engine.tech.LiteRayTech;
import com.astraforge.engine.tech.MicroShadowTech;
import com.astraforge.engine.tech.NanoGITech;
import com.astraforge.engine.tools.EngineProfiler;
import com.astraforge.engine.tools.TouchOrbitController;
import com.astraforge.engine.world.WorldMapManager;
import java.util.ArrayList;
import java.util.List;

/**
 * Main Facade of AstraForge 3D Mobile Engine (v2.0).
 * Coordinates Scene ECS, Shape-Accurate PhysicsWorld, 3D WorldMapManager (Studio, Houses, City,
 * Parkour, Cyber-City), Gerstner Water & Weight/Sinking Physics, and CustomTechRegistry.
 */
public final class AstraEngine {
    public static final int PRESET_LOW = 0;
    public static final int PRESET_MEDIUM = 1;
    public static final int PRESET_HIGH = 2;
    public static final int PRESET_ULTRA = 3;
    public static final int MAX_DYNAMIC_BODIES = 56;

    public final Scene scene = new Scene();
    public final Camera camera = new Camera();
    public final PhysicsWorld physics = new PhysicsWorld();
    public final WorldMapManager worldMap = new WorldMapManager();
    public final AstraRenderer renderer = new AstraRenderer();
    public final CustomTechRegistry techRegistry = new CustomTechRegistry();
    public final EngineProfiler profiler = new EngineProfiler();
    public final TouchOrbitController touchController = new TouchOrbitController();

    public final LiteRayTech liteRayTech = new LiteRayTech();
    public final HyperOptTech hyperOptTech = new HyperOptTech();
    public final NanoGITech nanoGITech = new NanoGITech();
    public final MicroShadowTech microShadowTech = new MicroShadowTech();

    public Entity heroEntity;
    public Entity floorEntity;
    public final List<Entity> satellites = new ArrayList<Entity>();
    public SpringJoint heroSpringJoint;
    public ForceField vortexField;

    /** Selected physical weight (kg) for hero and newly spawned test objects. */
    public float currentWeightKg = 2.5f;
    public float elapsedTimeSec = 0f;
    private long lastFrameNano = 0L;
    private int spawnCounter = 0;
    private final Ray tmpRay = new Ray();

    public AstraEngine() {
        techRegistry.register(liteRayTech);
        techRegistry.register(hyperOptTech);
        techRegistry.register(nanoGITech);
        techRegistry.register(microShadowTech);

        initDefaultShowcaseScene();
    }

    public void registerCustomTech(CustomTechModule customModule) {
        techRegistry.register(customModule);
    }

    private void initDefaultShowcaseScene() {
        // 1. World Floor
        floorEntity = new Entity(scene.allocateId(), "WorldFloor", MeshFactory.MESH_FLOOR, Material.createStudioFloor());
        floorEntity.isFloor = true;
        floorEntity.position.set(0f, physics.floorY, 0f);
        scene.addEntity(floorEntity);

        // 2. Central Hero Rotatable Object
        heroEntity = new Entity(scene.allocateId(), "HeroObject", MeshFactory.MESH_CUBE, Material.createMirror());
        heroEntity.position.set(0f, 0.15f, 0f);
        RigidBody heroBody = new RigidBody(heroEntity.id, RigidBody.SHAPE_CUBE, currentWeightKg, 1.0f);
        heroBody.position.set(heroEntity.position);
        heroBody.setStaticOrKinematic(false, true);
        heroEntity.rigidBody = heroBody;
        physics.addBody(heroBody);
        scene.addEntity(heroEntity);

        // Spring suspension joint
        heroSpringJoint = new SpringJoint(heroBody, null, 1.35f, 44.0f, 4.8f);
        heroSpringJoint.worldAnchorB.set(0f, 1.75f, 0f);
        heroSpringJoint.enabled = false;
        physics.joints.add(heroSpringJoint);

        // Vortex force field
        vortexField = new ForceField();
        vortexField.type = ForceField.TYPE_VORTEX;
        vortexField.radius = 6.0f;
        vortexField.enabled = false;
        physics.forceFields.add(vortexField);

        // 3. Orbiting reference spheres (shown in Studio map)
        float[][] satColors = new float[][] {
            {0.96f, 0.22f, 0.34f},
            {0.16f, 0.78f, 0.98f},
            {1.00f, 0.76f, 0.18f}
        };
        for (int i = 0; i < 3; i++) {
            Material sm = new Material("Satellite" + i);
            sm.albedo.set(satColors[i][0], satColors[i][1], satColors[i][2]);
            sm.metallic = (i == 2) ? 0.92f : 0.25f;
            sm.roughness = 0.14f;

            Entity sat = new Entity(scene.allocateId(), "RefSphere" + i, MeshFactory.MESH_SPHERE, sm);
            sat.isSatellite = true;
            sat.scale.set(0.30f, 0.30f, 0.30f);
            sat.orbitAngle = (float) (i * Math.PI * 2.0 / 3.0);
            sat.orbitRadius = 1.95f;
            sat.orbitHeight = -0.10f + i * 0.24f;
            sat.orbitSpeed = 0.68f + i * 0.12f;

            RigidBody sb = new RigidBody(sat.id, RigidBody.SHAPE_SPHERE, 1.2f, 0.30f);
            sb.setStaticOrKinematic(false, true);
            sat.rigidBody = sb;
            physics.addBody(sb);
            satellites.add(sat);
            scene.addEntity(sat);
        }

        worldMap.buildMap(WorldMapManager.MAP_STUDIO, scene, physics, floorEntity, satellites);
    }

    /**
     * Loads one of the 5 3D Game Maps (Studio, Village Houses, City Downtown, Parkour Ramps, Cyber-City).
     */
    public void loadMap(int mapType) {
        worldMap.buildMap(mapType, scene, physics, floorEntity, satellites);
        if (mapType != WorldMapManager.MAP_STUDIO) {
            // Slightly wider camera framing so houses/skyscrapers are immediately visible!
            if (camera.distance < 4.6f) camera.distance = 5.2f;
        }
        physics.wakeAll();
    }

    /**
     * Teleports the main Hero Object directly back to the center of the scene (0, y, 0),
     * zeroing all velocities and restoring upright orientation.
     */
    public void resetHeroToCenter() {
        if (heroEntity == null) return;
        float spawnY = physics.gravityEnabled ? 0.85f : 0.15f;
        heroEntity.position.set(0f, spawnY, 0f);
        heroEntity.rotation.identity();
        touchController.spinVelX = 0f;
        touchController.spinVelY = 0f;
        if (heroEntity.rigidBody != null) {
            heroEntity.rigidBody.resetMotionAt(0f, spawnY, 0f);
        }
        camera.target.set(0f, -0.05f, 0f);
    }

    public void setHeroShape(int meshType) {
        if (heroEntity == null) return;
        heroEntity.meshType = meshType;
        if (heroEntity.rigidBody != null) {
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.configureShapeAndMass(meshType, currentWeightKg, heroEntity.scale.x);
            heroEntity.rigidBody.setStaticOrKinematic(false, wasKin);
            heroEntity.rigidBody.wakeUp();
        }
    }

    public void setHeroMaterial(Material mat) {
        if (heroEntity == null || mat == null) return;
        heroEntity.material = mat;
    }

    public void setHeroWeightKg(float weightKg) {
        this.currentWeightKg = Math.max(0.2f, Math.min(35.0f, weightKg));
        if (heroEntity != null && heroEntity.rigidBody != null) {
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.setWeightKg(this.currentWeightKg);
            if (wasKin) {
                heroEntity.rigidBody.setStaticOrKinematic(false, true);
            }
        }
    }

    public void setHeroScale(float uniformScale) {
        if (heroEntity == null) return;
        float s = Math.max(0.45f, Math.min(1.75f, uniformScale));
        heroEntity.scale.set(s, s, s);
        if (heroEntity.rigidBody != null) {
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.configureShapeAndMass(heroEntity.meshType, currentWeightKg, s);
            heroEntity.rigidBody.setStaticOrKinematic(false, wasKin);
        }
    }

    public void setGravitySimulation(boolean enabled) {
        physics.gravityEnabled = enabled;
        if (heroEntity != null && heroEntity.rigidBody != null) {
            if (enabled) {
                heroEntity.rigidBody.setStaticOrKinematic(false, false);
                heroEntity.rigidBody.configureShapeAndMass(heroEntity.meshType, currentWeightKg, heroEntity.scale.x);
                heroEntity.rigidBody.position.set(heroEntity.position);
                heroEntity.rigidBody.rotation.set(heroEntity.rotation);
                heroEntity.rigidBody.wakeUp();
            } else {
                heroEntity.rigidBody.setStaticOrKinematic(false, true);
                heroEntity.position.set(0f, 0.15f, 0f);
                heroEntity.rigidBody.position.set(heroEntity.position);
            }
        }
        physics.wakeAll();
    }

    /**
     * Spawns dynamic 3D physics bodies across all 6 shapes with accurate shape colliders
     * and the currently configured weight/density (supports up to 56 bodies smoothly!).
     */
    public void spawnPhysicsBodies(int count) {
        if (!physics.gravityEnabled) {
            setGravitySimulation(true);
        }
        int currentDyn = getDynamicSpawnCount();
        for (int k = 0; k < count && currentDyn < MAX_DYNAMIC_BODIES; k++) {
            spawnCounter++;
            currentDyn++;
            int shape = spawnCounter % 6; // Cycles Cube, Sphere, Cylinder, Torus, Capsule, Cone!
            Material m;
            int mPick = spawnCounter % 5;
            if (mPick == 0) m = Material.createMirror();
            else if (mPick == 1) m = Material.createGold();
            else if (mPick == 2) m = Material.createRubyChrome();
            else if (mPick == 3) m = Material.createCeramic();
            else m = Material.createCyberNeon();

            Entity dyn = new Entity(scene.allocateId(), "DynBody" + spawnCounter, shape, m);
            dyn.isDynamicSpawn = true;
            float sc = 0.42f;
            dyn.scale.set(sc, sc, sc);

            float angle = spawnCounter * 1.618f;
            float ringR = 0.65f + (spawnCounter % 4) * 0.48f;
            dyn.position.set(
                (float) Math.cos(angle) * ringR,
                1.85f + (k % 5) * 0.48f,
                (float) Math.sin(angle) * ringR
            );

            // Scale mass proportionally to volume (sc^3) relative to hero's selected weight density!
            float scaledMass = Math.max(0.15f, currentWeightKg * sc * sc * sc);
            RigidBody rb = new RigidBody(dyn.id, shape, scaledMass, sc);
            rb.position.set(dyn.position);
            rb.restitution = 0.56f;
            rb.linearVelocity.set(-(float) Math.cos(angle) * 0.65f, 0f, -(float) Math.sin(angle) * 0.65f);
            rb.angularVelocity.set(1.8f, -2.4f, 1.3f);
            dyn.rigidBody = rb;

            physics.addBody(rb);
            scene.addEntity(dyn);
        }
    }

    public int getDynamicSpawnCount() {
        int c = 0;
        for (int i = 0; i < scene.entities.size(); i++) {
            if (scene.entities.get(i).isDynamicSpawn) c++;
        }
        return c;
    }

    public void clearSpawnedBodies() {
        for (int i = scene.entities.size() - 1; i >= 0; i--) {
            Entity e = scene.entities.get(i);
            if (e.isDynamicSpawn) {
                if (e.rigidBody != null) {
                    physics.bodies.remove(e.rigidBody);
                }
                scene.entities.remove(i);
            }
        }
    }

    public void applyGraphicsPreset(int preset) {
        if (preset == PRESET_LOW) {
            liteRayTech.setEnabled(false);
            hyperOptTech.setEnabled(true);
            hyperOptTech.setManualMaxScale(0.62f);
            nanoGITech.setEnabled(false);
            microShadowTech.setEnabled(false);
            renderer.forcedLodOffset = 2;
        } else if (preset == PRESET_MEDIUM) {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(true);
            hyperOptTech.setManualMaxScale(0.76f);
            nanoGITech.setEnabled(true);
            microShadowTech.setEnabled(false);
            renderer.forcedLodOffset = 1;
        } else if (preset == PRESET_HIGH) {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(true);
            hyperOptTech.setManualMaxScale(0.86f);
            nanoGITech.setEnabled(true);
            microShadowTech.setEnabled(true);
            renderer.forcedLodOffset = 0;
        } else {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(false);
            hyperOptTech.setManualMaxScale(1.00f);
            nanoGITech.setEnabled(true);
            microShadowTech.setEnabled(true);
            renderer.forcedLodOffset = 0;
        }
    }

    public Entity pickEntityAtScreen(float touchX, float touchY) {
        Ray.fromScreenTouch(touchX, touchY, renderer.surfaceWidth, renderer.surfaceHeight, camera.invViewProjMatrix, tmpRay);
        float[] dist = new float[1];
        RigidBody hit = physics.raycast(tmpRay, dist);
        if (hit != null) {
            return scene.findById(hit.id);
        }
        return null;
    }

    public void stepAndRender() {
        long now = System.nanoTime();
        float dt = (lastFrameNano == 0L) ? (1.0f / 60.0f) : ((now - lastFrameNano) / 1000000000.0f);
        lastFrameNano = now;
        if (dt <= 0f || dt > 0.25f) dt = 1.0f / 60.0f;
        elapsedTimeSec += dt;

        if (scene.animateSatellites && worldMap.currentMap == WorldMapManager.MAP_STUDIO) {
            for (int i = 0; i < satellites.size(); i++) {
                Entity e = satellites.get(i);
                e.orbitAngle += e.orbitSpeed * dt;
                e.position.set(
                    (float) Math.cos(e.orbitAngle) * e.orbitRadius,
                    e.orbitHeight + (float) Math.sin(elapsedTimeSec * 1.8f + i) * 0.16f,
                    (float) Math.sin(e.orbitAngle) * e.orbitRadius
                );
            }
        }

        touchController.updateInertia(heroEntity, dt);
        camera.aspect = (float) renderer.surfaceWidth / Math.max(1.0f, (float) renderer.surfaceHeight);
        camera.updateMatrices();

        physics.step(dt, elapsedTimeSec);
        for (int i = 0; i < scene.entities.size(); i++) {
            scene.entities.get(i).syncFromPhysics();
        }

        techRegistry.updateAll(this, dt);
        float techCpu = liteRayTech.getLastCpuTimeMs() + hyperOptTech.getLastCpuTimeMs();

        renderer.render(this);

        int rw = Math.round(renderer.surfaceWidth * hyperOptTech.getEffectiveRenderScale());
        int rh = Math.round(renderer.surfaceHeight * hyperOptTech.getEffectiveRenderScale());
        profiler.recordFrame(dt, physics.lastStepTimeMs, techCpu, renderer.lastDrawCalls, renderer.lastTriangles, rw, rh);
    }
}
