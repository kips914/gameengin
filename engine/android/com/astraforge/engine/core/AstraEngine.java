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

/**
 * Main Facade of AstraForge 3D Mobile Engine.
 * Coordinates Scene ECS, PhysicsWorld, CustomTechRegistry (LiteRay™, HyperOpt™, NanoGI™, MicroShadow™),
 * OpenGL ES 3.0 Renderer, Touch Controllers, and Real-Time Telemetry Profiler.
 */
public final class AstraEngine {
    public static final int PRESET_LOW = 0;
    public static final int PRESET_MEDIUM = 1;
    public static final int PRESET_HIGH = 2;
    public static final int PRESET_ULTRA = 3;

    public final Scene scene = new Scene();
    public final Camera camera = new Camera();
    public final PhysicsWorld physics = new PhysicsWorld();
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
    public SpringJoint heroSpringJoint;
    public ForceField vortexField;

    public float elapsedTimeSec = 0f;
    private long lastFrameNano = 0L;
    private int spawnCounter = 0;
    private final Ray tmpRay = new Ray();

    public AstraEngine() {
        // Register built-in Custom Technologies
        techRegistry.register(liteRayTech);
        techRegistry.register(hyperOptTech);
        techRegistry.register(nanoGITech);
        techRegistry.register(microShadowTech);

        initDefaultShowcaseScene();
    }

    /**
     * Public API allowing game developers to register their own custom rendering/optimization tech.
     */
    public void registerCustomTech(CustomTechModule customModule) {
        techRegistry.register(customModule);
    }

    private void initDefaultShowcaseScene() {
        // 1. Studio Floor
        floorEntity = new Entity(scene.allocateId(), "StudioFloor", MeshFactory.MESH_FLOOR, Material.createStudioFloor());
        floorEntity.isFloor = true;
        floorEntity.position.set(0f, physics.floorY, 0f);
        scene.addEntity(floorEntity);

        // 2. Central Hero Rotatable Object (starts as Mirror Cube/Sphere ready to inspect!)
        heroEntity = new Entity(scene.allocateId(), "HeroObject", MeshFactory.MESH_CUBE, Material.createMirror());
        heroEntity.position.set(0f, 0.05f, 0f);
        RigidBody heroBody = new RigidBody(heroEntity.id, RigidBody.SHAPE_CUBE, 2.2f, 1.15f);
        heroBody.position.set(heroEntity.position);
        heroBody.setStaticOrKinematic(false, true); // Kinematic in inspection mode; dynamic when gravity enabled!
        heroEntity.rigidBody = heroBody;
        physics.addBody(heroBody);
        scene.addEntity(heroEntity);

        // Optional spring suspension attached to hero object
        heroSpringJoint = new SpringJoint(heroBody, null, 1.35f, 42.0f, 4.5f);
        heroSpringJoint.worldAnchorB.set(0f, 1.55f, 0f);
        heroSpringJoint.enabled = false;
        physics.joints.add(heroSpringJoint);

        // Optional vortex force field
        vortexField = new ForceField();
        vortexField.type = ForceField.TYPE_VORTEX;
        vortexField.enabled = false;
        physics.forceFields.add(vortexField);

        // 3. Three colorful orbiting reference spheres so Mirror & Glass materials reflect dynamic objects immediately!
        float[][] satColors = new float[][] {
            {0.96f, 0.22f, 0.34f}, // Ruby Red
            {0.16f, 0.78f, 0.98f}, // Cyber Cyan
            {1.00f, 0.76f, 0.18f}  // Solar Gold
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
            sat.orbitRadius = 1.92f;
            sat.orbitHeight = -0.15f + i * 0.24f;
            sat.orbitSpeed = 0.68f + i * 0.12f;

            RigidBody sb = new RigidBody(sat.id, RigidBody.SHAPE_SPHERE, 0.7f, 0.36f);
            sb.setStaticOrKinematic(false, true);
            sat.rigidBody = sb;
            physics.addBody(sb);
            scene.addEntity(sat);
        }
    }

    public void setHeroShape(int meshType) {
        if (heroEntity == null) return;
        heroEntity.meshType = meshType;
        if (heroEntity.rigidBody != null) {
            heroEntity.rigidBody.shapeType = meshType;
            if (!heroEntity.rigidBody.isKinematic) {
                heroEntity.rigidBody.configureMassAndInertia(2.2f, heroEntity.scale.x * 1.15f);
            }
        }
    }

    public void setHeroMaterial(Material mat) {
        if (heroEntity == null || mat == null) return;
        heroEntity.material = mat;
    }

    public void setHeroScale(float uniformScale) {
        if (heroEntity == null) return;
        float s = Math.max(0.45f, Math.min(1.75f, uniformScale));
        heroEntity.scale.set(s, s, s);
        if (heroEntity.rigidBody != null && !heroEntity.rigidBody.isKinematic) {
            heroEntity.rigidBody.configureMassAndInertia(2.2f, s * 1.15f);
        }
    }

    public void setGravitySimulation(boolean enabled) {
        physics.gravityEnabled = enabled;
        if (heroEntity != null && heroEntity.rigidBody != null) {
            if (enabled) {
                heroEntity.rigidBody.setStaticOrKinematic(false, false);
                heroEntity.rigidBody.position.set(heroEntity.position);
                heroEntity.rigidBody.rotation.set(heroEntity.rotation);
                heroEntity.rigidBody.wakeUp();
            } else {
                heroEntity.rigidBody.setStaticOrKinematic(false, true);
                heroEntity.position.set(0f, 0.05f, 0f);
                heroEntity.rigidBody.position.set(heroEntity.position);
            }
        }
        physics.wakeAll();
    }

    public void spawnPhysicsBodies(int count) {
        physics.gravityEnabled = true;
        for (int k = 0; k < count && scene.entities.size() < 16; k++) {
            spawnCounter++;
            int shape = spawnCounter % 3; // Cube, Sphere, Cylinder
            Material m;
            int mPick = spawnCounter % 4;
            if (mPick == 0) m = Material.createMirror();
            else if (mPick == 1) m = Material.createGold();
            else if (mPick == 2) m = Material.createRubyChrome();
            else m = Material.createCyberNeon();

            Entity dyn = new Entity(scene.allocateId(), "DynBody" + spawnCounter, shape, m);
            float sc = 0.36f;
            dyn.scale.set(sc, sc, sc);
            float angle = spawnCounter * 1.7f;
            dyn.position.set(
                (float) Math.cos(angle) * 0.95f,
                1.65f + k * 0.45f,
                (float) Math.sin(angle) * 0.95f
            );

            RigidBody rb = new RigidBody(dyn.id, shape, 0.85f, sc * 1.1f);
            rb.position.set(dyn.position);
            rb.restitution = 0.72f;
            rb.linearVelocity.set(-(float) Math.cos(angle) * 0.8f, 0f, -(float) Math.sin(angle) * 0.8f);
            rb.angularVelocity.set(2.2f, -3.1f, 1.5f);
            dyn.rigidBody = rb;

            physics.addBody(rb);
            scene.addEntity(dyn);
        }
    }

    public void clearSpawnedBodies() {
        for (int i = scene.entities.size() - 1; i >= 0; i--) {
            Entity e = scene.entities.get(i);
            if (!e.isFloor && e != heroEntity && !e.isSatellite) {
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
            // PRESET_ULTRA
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

        // 1. Update orbiting satellites
        if (scene.animateSatellites) {
            for (int i = 0; i < scene.entities.size(); i++) {
                Entity e = scene.entities.get(i);
                if (e.isSatellite) {
                    e.orbitAngle += e.orbitSpeed * dt;
                    e.position.set(
                        (float) Math.cos(e.orbitAngle) * e.orbitRadius,
                        e.orbitHeight + (float) Math.sin(elapsedTimeSec * 1.8f + i) * 0.16f,
                        (float) Math.sin(e.orbitAngle) * e.orbitRadius
                    );
                }
            }
        }

        // 2. Update touch spin inertia & camera matrices
        touchController.updateInertia(heroEntity, dt);
        camera.aspect = (float) renderer.surfaceWidth / Math.max(1.0f, (float) renderer.surfaceHeight);
        camera.updateMatrices();

        // 3. Step 3D Physics World
        physics.step(dt, elapsedTimeSec);
        for (int i = 0; i < scene.entities.size(); i++) {
            scene.entities.get(i).syncFromPhysics();
        }

        // 4. Update Custom Technologies (LiteRay™ proxy pack + HyperOpt™ adaptive DRS/LOD)
        techRegistry.updateAll(this, dt);
        float techCpu = liteRayTech.getLastCpuTimeMs() + hyperOptTech.getLastCpuTimeMs();

        // 5. Render OpenGL ES 3.0 Frame
        renderer.render(this);

        // 6. Record Profiler Telemetry
        int rw = Math.round(renderer.surfaceWidth * hyperOptTech.getEffectiveRenderScale());
        int rh = Math.round(renderer.surfaceHeight * hyperOptTech.getEffectiveRenderScale());
        profiler.recordFrame(dt, physics.lastStepTimeMs, techCpu, renderer.lastDrawCalls, renderer.lastTriangles, rw, rh);
    }
}
