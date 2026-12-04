package com.astraforge.engine.core;

import android.os.Debug;

import com.astraforge.engine.audio.SpatialAudioEngine;
import com.astraforge.engine.graphics.AstraRenderer;
import com.astraforge.engine.graphics.EffectsLibrary;
import com.astraforge.engine.graphics.HighResTextureManager;
import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.Mesh;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Ray;
import com.astraforge.engine.math.Vec3;
import com.astraforge.engine.physics.ForceField;
import com.astraforge.engine.physics.PhysicsWorld;
import com.astraforge.engine.physics.RigidBody;
import com.astraforge.engine.physics.SpringJoint;
import com.astraforge.engine.tech.AstraSRTech;
import com.astraforge.engine.tech.ChronoFrameTech;
import com.astraforge.engine.tech.CustomTechModule;
import com.astraforge.engine.tech.CustomTechRegistry;
import com.astraforge.engine.tech.HyperOptTech;
import com.astraforge.engine.tech.LiteRayTech;
import com.astraforge.engine.tech.MicroShadowTech;
import com.astraforge.engine.tech.NanoGITech;
import com.astraforge.engine.tools.EngineProfiler;
import com.astraforge.engine.tools.ModelAssetLoader;
import com.astraforge.engine.tools.TouchOrbitController;
import com.astraforge.engine.world.BackgroundTrafficManager;
import com.astraforge.engine.world.WorldMapManager;
import java.util.ArrayList;
import java.util.List;

/**
 * Unified Dual-Core Facade of AstraForge 3D Engine (v2.1.0 ⇄ v3.0.0).
 * Supports live switching between Engine v2.1.0 (Classic Core) and Engine v3.0.0:
 *  - FluxPhys™ Multi-Parameter Lightweight Realism Physics
 *  - AstraSR™ (DLSS Analogue) + ChronoFrame™ (Frame Generation)
 *  - 1080p -> 8K High-Resolution PBR Textures + EchoWave™ Realistic 3D Spatial Audio
 *  - Universal OBJ / FBX / JSON 3D Model Loading + AnimGraph™ Animations
 *  - HyperOpt™ 3.0 Frustum Culling & Phone/Tablet/PC Adaptation
 */
public final class AstraEngine {
    public android.content.Context projectAssetContext;
    public static final int PRESET_LOW = 0;
    public static final int PRESET_MEDIUM = 1;
    public static final int PRESET_HIGH = 2;
    public static final int PRESET_ULTRA = 3;
    public static final int MAX_DYNAMIC_BODIES = 56;

    public static final String VERSION_2_1_0 = "2.1.0";
    public static final String VERSION_3_0_0 = "3.0.0";

    private String engineVersion = VERSION_3_0_0;

    public final Scene scene = new Scene();
    public final Camera camera = new Camera();
    public final PhysicsWorld physics = new PhysicsWorld();
    public final WorldMapManager worldMap = new WorldMapManager();
    public final BackgroundTrafficManager trafficManager = new BackgroundTrafficManager();
    public final AstraRenderer renderer = new AstraRenderer();
    public final HighResTextureManager textureManager = new HighResTextureManager();
    public final EffectsLibrary effectsLibrary = new EffectsLibrary();
    public final SpatialAudioEngine audioEngine = new SpatialAudioEngine();
    public final ModelAssetLoader.AnimationController animController = new ModelAssetLoader.AnimationController();
    public final CustomTechRegistry techRegistry = new CustomTechRegistry();
    public final EngineProfiler profiler = new EngineProfiler();
    private com.astraforge.engine.tools.GpuQueryTimer gpuTimer;
    /** A newly created GL context invalidates old query IDs; do not delete them in the new context. */
    public void onGraphicsContextCreated() {
        profiler.recordGpu(-1f);
        gpuTimer=null;
        try {gpuTimer=new com.astraforge.engine.tools.GpuQueryTimer(new com.astraforge.engine.tools.GlesGpuTimerBackend());}
        catch (RuntimeException ignored) { /* GPU timing is optional. */ }
        catch (LinkageError ignored) { /* Driver/API unavailable. */ }
    }
    public final TouchOrbitController touchController = new TouchOrbitController();

    public final LiteRayTech liteRayTech = new LiteRayTech();
    public final AstraSRTech astraSRTech = new AstraSRTech();
    public final ChronoFrameTech chronoFrameTech = new ChronoFrameTech();
    public final HyperOptTech hyperOptTech = new HyperOptTech();
    public final NanoGITech nanoGITech = new NanoGITech();
    public final MicroShadowTech microShadowTech = new MicroShadowTech();

    private ProjectSpherePhysics projectSpherePhysics;
    /** Current exported-scene physics adapter, or null. Use only on the engine/GL thread;
     * do not retain it across replacement. It is not the demo PhysicsWorld. */
    public ProjectSpherePhysics getProjectSpherePhysics() {return projectSpherePhysics;}
    public void installProjectSpherePhysics(ProjectSpherePhysics value) {
        if(nativeSceneBinding!=null)nativeSceneBinding.validatePhysics(value);
        projectSpherePhysics=value;
    }
    private ProjectScriptScene projectScriptScene;
    public void setProjectScriptScene(ProjectScriptScene value) {
        if(projectScriptScene!=null || value==null)throw new IllegalStateException("Project script scene already configured");
        projectScriptScene=value;
    }
    // These operations must run on the GL thread. On pause the VM is closed;
    // the next frame after resume starts the project again from its initial state.
    public void startProjectScriptScene() {
        if(projectScriptScene!=null && !projectScriptScene.isStarted())projectScriptScene.start(this);
    }
    public void stopProjectScriptScene() {
        if(projectScriptScene!=null)projectScriptScene.close(this);
    }
    public int newlyDisabledProjectScripts() {
        return projectScriptScene==null ? 0 : projectScriptScene.newlyDisabled();
    }
    public String lastDisabledProjectScriptMessage() {
        return projectScriptScene==null ? "" : projectScriptScene.lastDisabledMessage();
    }
    private NativeSceneBinding nativeSceneBinding;
    /** Install and remove on the GL thread; caller must clear before the thread exits. */
    public void installNativeSceneBinding(NativeSceneBinding binding) {
        if(binding==null||nativeSceneBinding!=null||projectAnimation!=null)
            throw new IllegalStateException("Native scene binding conflicts with an existing project runtime");
        binding.validateScene(scene);binding.validatePhysics(projectSpherePhysics);binding.apply();nativeSceneBinding=binding;
    }
    public void clearNativeSceneBinding() {
        if(nativeSceneBinding!=null){nativeSceneBinding.close();nativeSceneBinding=null;}
    }
    private ProjectAnimation projectAnimation;
    private Entity[] projectAnimationEntities;

    public void installProjectAnimation(ProjectAnimation animation, Entity[] entities) {
        if(animation!=null && nativeSceneBinding!=null)throw new IllegalStateException("Native scene binding cannot coexist with project animation");
        projectAnimation=animation;
        projectAnimationEntities=entities;
        applyProjectAnimation();
    }

    private void applyProjectAnimation() {
        for (int i=0;i<projectAnimationEntities.length;i++)
            projectAnimationEntities[i].setStaticProjectMatrix(projectAnimation.world[i]);
    }

    public Entity heroEntity;
    public Entity floorEntity;
    public final List<Entity> satellites = new ArrayList<Entity>();
    public SpringJoint heroSpringJoint;
    public ForceField vortexField;

    public float currentWeightKg = 2.5f;
    public String loadedModelLabel = "Примитив";
    public float elapsedTimeSec = 0f;
    private long lastFrameNano = 0L;
    private long lastMemorySampleNano = 0L;
    private int spawnCounter = 0;
    private final Ray tmpRay = new Ray();

    public AstraEngine() {
        techRegistry.register(liteRayTech);
        techRegistry.register(astraSRTech);
        techRegistry.register(chronoFrameTech);
        techRegistry.register(hyperOptTech);
        techRegistry.register(nanoGITech);
        techRegistry.register(microShadowTech);

        physics.impactListener = new PhysicsWorld.ImpactAudioListener() {
            public void onPhysicalImpact(float x, float y, float z, float joules, int soundClass, boolean isWater) {
                if (isVersion3()) {
                    audioEngine.triggerImpact3D(x, y, z, joules, soundClass, isWater);
                }
            }
        };

        initDefaultShowcaseScene();
    }

    public String getEngineVersion() {
        return engineVersion;
    }

    public boolean isVersion3() {
        return VERSION_3_0_0.equals(engineVersion);
    }

    /**
     * Switches live between Engine v2.1.0 and Engine v3.0.0!
     */
    public void setEngineVersion(String version) {
        this.engineVersion = VERSION_2_1_0.equals(version) ? VERSION_2_1_0 : VERSION_3_0_0;
        boolean v3 = isVersion3();
        physics.fluxPhysEnabled = v3;
        if (!v3) {
            physics.windEnabled = false;
            animController.mode = ModelAssetLoader.ANIM_OFF;
            if (heroEntity != null && heroEntity.meshType == MeshFactory.MESH_CUSTOM_MODEL) {
                setHeroShape(MeshFactory.MESH_CUBE);
            }
        }
        renderer.resetTemporalHistory();
        physics.wakeAll();
    }

    public void registerCustomTech(CustomTechModule customModule) {
        techRegistry.register(customModule);
    }

    private void initDefaultShowcaseScene() {
        floorEntity = new Entity(scene.allocateId(), "WorldFloor", MeshFactory.MESH_FLOOR, Material.createStudioFloor());
        floorEntity.isFloor = true;
        floorEntity.position.set(0f, physics.floorY, 0f);
        scene.addEntity(floorEntity);

        heroEntity = new Entity(scene.allocateId(), "HeroObject", MeshFactory.MESH_CUBE, Material.createMirror());
        heroEntity.position.set(0f, 0.15f, 0f);
        RigidBody heroBody = new RigidBody(heroEntity.id, RigidBody.SHAPE_CUBE, currentWeightKg, 1.0f);
        heroBody.position.set(heroEntity.position);
        heroBody.setStaticOrKinematic(false, true);
        heroEntity.rigidBody = heroBody;
        physics.addBody(heroBody);
        scene.addEntity(heroEntity);

        heroSpringJoint = new SpringJoint(heroBody, null, 1.35f, 44.0f, 4.8f);
        heroSpringJoint.worldAnchorB.set(0f, 1.75f, 0f);
        heroSpringJoint.enabled = false;
        physics.joints.add(heroSpringJoint);

        vortexField = new ForceField();
        vortexField.type = ForceField.TYPE_VORTEX;
        vortexField.radius = 6.0f;
        vortexField.enabled = false;
        physics.forceFields.add(vortexField);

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
        trafficManager.rebuildActors(WorldMapManager.MAP_STUDIO, physics.floorY);
    }

    public void loadMap(int mapType) {
        worldMap.buildMap(mapType, scene, physics, floorEntity, satellites);
        trafficManager.rebuildActors(worldMap.currentMap, physics.floorY);
        if (mapType != WorldMapManager.MAP_STUDIO) {
            if (camera.distance < 6.4f) camera.distance = 6.8f;
            if (camera.pitchRad < 0.36f) camera.pitchRad = 0.38f;
        }
        physics.wakeAll();
    }

    public void setTrafficLoadLevel(int level) {
        trafficManager.loadLevel = Math.max(0, Math.min(3, level));
        trafficManager.rebuildActors(worldMap.currentMap, physics.floorY);
    }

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
        if (meshType != MeshFactory.MESH_CUSTOM_MODEL) {
            loadedModelLabel = "Примитив";
        }
        if (heroEntity.rigidBody != null) {
            int physShape = (meshType == MeshFactory.MESH_CUSTOM_MODEL) ? RigidBody.SHAPE_CONE : meshType;
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.configureShapeAndMass(physShape, currentWeightKg, heroEntity.scale.x);
            heroEntity.rigidBody.setStaticOrKinematic(false, wasKin);
            heroEntity.rigidBody.wakeUp();
        }
    }

    public void applyCustomHeroMesh(Mesh mesh, String label) {
        if (mesh == null || heroEntity == null) return;
        renderer.setCustomHeroMesh(mesh);
        heroEntity.meshType = MeshFactory.MESH_CUSTOM_MODEL;
        loadedModelLabel = label != null ? label : "CustomModel";
        if (heroEntity.rigidBody != null) {
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.configureShapeAndMass(RigidBody.SHAPE_CONE, currentWeightKg, heroEntity.scale.x);
            heroEntity.rigidBody.setStaticOrKinematic(false, wasKin);
        }
    }

    public void setHeroMaterial(int presetIndex) {
        setHeroMaterial(Material.createByPresetIndex(presetIndex));
    }

    public void setHeroMaterial(Material mat) {
        if (heroEntity == null || mat == null) return;
        heroEntity.material = mat;
        if (heroEntity.rigidBody != null) {
            if (mat.metallic > 0.7f && mat.roughness < 0.35f) {
                heroEntity.rigidBody.materialSoundClass = 0; // Metal
                heroEntity.rigidBody.surfaceHardness = 0.96f;
            } else if (mat.transmission > 0.4f) {
                heroEntity.rigidBody.materialSoundClass = 1; // Crystal Glass
                heroEntity.rigidBody.surfaceHardness = 0.98f;
            } else if (mat.patternType == Material.PATTERN_MARBLE) {
                heroEntity.rigidBody.materialSoundClass = 2; // Stone
                heroEntity.rigidBody.surfaceHardness = 0.88f;
            } else {
                heroEntity.rigidBody.materialSoundClass = 3; // Matte Ceramic / Carbon
                heroEntity.rigidBody.surfaceHardness = 0.65f;
            }
        }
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
        animController.baseScale = s;
        if (heroEntity.rigidBody != null) {
            int physShape = (heroEntity.meshType == MeshFactory.MESH_CUSTOM_MODEL) ? RigidBody.SHAPE_CONE : heroEntity.meshType;
            boolean wasKin = heroEntity.rigidBody.isKinematic;
            heroEntity.rigidBody.configureShapeAndMass(physShape, currentWeightKg, s);
            heroEntity.rigidBody.setStaticOrKinematic(false, wasKin);
        }
    }

    public void setGravitySimulation(boolean enabled) {
        physics.gravityEnabled = enabled;
        if (heroEntity != null && heroEntity.rigidBody != null) {
            if (enabled) {
                int physShape = (heroEntity.meshType == MeshFactory.MESH_CUSTOM_MODEL) ? RigidBody.SHAPE_CONE : heroEntity.meshType;
                heroEntity.rigidBody.setStaticOrKinematic(false, false);
                heroEntity.rigidBody.configureShapeAndMass(physShape, currentWeightKg, heroEntity.scale.x);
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

    public void spawnPhysicsBodies(int count) {
        if (!physics.gravityEnabled) {
            setGravitySimulation(true);
        }
        int currentDyn = getDynamicSpawnCount();
        for (int k = 0; k < count && currentDyn < MAX_DYNAMIC_BODIES; k++) {
            spawnCounter++;
            currentDyn++;
            int shape = spawnCounter % 6;
            int mPick = spawnCounter % 10;
            Material m = Material.createByPresetIndex(mPick);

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

            float scaledMass = Math.max(0.15f, currentWeightKg * sc * sc * sc);
            RigidBody rb = new RigidBody(dyn.id, shape, scaledMass, sc);
            rb.position.set(dyn.position);
            rb.restitution = 0.56f;
            rb.materialSoundClass = mPick % 4;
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

    public void triggerRealisticExplosion(int explosionType) {
        int clampedType = Math.max(0, Math.min(3, explosionType));
        effectsLibrary.selectedExplosionType = clampedType;
        if (!physics.gravityEnabled) {
            if (getDynamicSpawnCount() == 0) {
                spawnPhysicsBodies(6);
            } else {
                setGravitySimulation(true);
            }
        }
        float ox = (heroEntity != null) ? heroEntity.position.x * 0.35f : 0f;
        float oy = Math.max(physics.floorY + 0.18f, (heroEntity != null ? heroEntity.position.y : 0f) - 0.35f);
        float oz = (heroEntity != null) ? heroEntity.position.z * 0.35f : 0f;

        effectsLibrary.triggerExplosion(ox, oy, oz, clampedType, 1.0f);
        float force = (clampedType == EffectsLibrary.EXP_SUPERNOVA) ? 17.5f : 11.5f;
        float rad = (clampedType == EffectsLibrary.EXP_SUPERNOVA) ? 14.0f : 9.0f;
        physics.triggerExplosionImpulse(new Vec3(ox, oy - 0.35f, oz), force, rad);

        if (isVersion3()) {
            audioEngine.triggerExplosion3D(ox, oy, oz, clampedType, clampedType == EffectsLibrary.EXP_SUPERNOVA ? 1.35f : 1.0f);
        }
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
            astraSRTech.setMode(AstraSRTech.MODE_PERFORMANCE);
            nanoGITech.setEnabled(false);
            microShadowTech.setEnabled(false);
            renderer.forcedLodOffset = 2;
        } else if (preset == PRESET_MEDIUM) {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(true);
            hyperOptTech.setManualMaxScale(0.76f);
            astraSRTech.setMode(AstraSRTech.MODE_BALANCED);
            nanoGITech.setEnabled(true);
            microShadowTech.setEnabled(false);
            renderer.forcedLodOffset = 1;
        } else if (preset == PRESET_HIGH) {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(true);
            hyperOptTech.setManualMaxScale(0.88f);
            astraSRTech.setMode(AstraSRTech.MODE_QUALITY);
            nanoGITech.setEnabled(true);
            microShadowTech.setEnabled(true);
            renderer.forcedLodOffset = 0;
        } else {
            liteRayTech.setEnabled(true);
            hyperOptTech.setEnabled(false);
            hyperOptTech.setManualMaxScale(1.00f);
            astraSRTech.setMode(AstraSRTech.MODE_OFF);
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

    private void disableGpuTimer() {
        if(gpuTimer!=null) {
            try {gpuTimer.close();} catch (RuntimeException ignored) {} catch (LinkageError ignored) {}
            gpuTimer=null;
        }
        profiler.recordGpu(-1f);
    }

    public void stepAndRender() {
        long cpuStart = Debug.threadCpuTimeNanos();
        long now = System.nanoTime();
        float frameInterval = (lastFrameNano == 0L) ? 0f : ((now - lastFrameNano) / 1000000000.0f);
        lastFrameNano = now;
        float dt = (frameInterval <= 0f || frameInterval > 0.25f) ? (1.0f / 60.0f) : frameInterval;
        elapsedTimeSec += dt;
        if (projectAnimation != null) {
            projectAnimation.update(dt);
            applyProjectAnimation();
        }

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

        if (isVersion3()) {
            animController.update(heroEntity, dt, physics.floorY, physics.gravityEnabled);
        } else {
            animController.gpuWaveAmp = 0f;
        }

        boolean animOwnsTransform = isVersion3() &&
            animController.mode > ModelAssetLoader.ANIM_OFF &&
            animController.mode != ModelAssetLoader.ANIM_SKELETAL_GPU;
        if (!animOwnsTransform) {
            touchController.updateInertia(heroEntity, dt);
        }

        long projectPhysicsStart=System.nanoTime();
        if(projectSpherePhysics!=null)projectSpherePhysics.advance(dt);
        float projectPhysicsMs=(System.nanoTime()-projectPhysicsStart)/1000000.0f;
        physics.step(dt, elapsedTimeSec);
        for (int i = 0; i < scene.entities.size(); i++) {
            scene.entities.get(i).syncFromPhysics();
        }
        if(nativeSceneBinding!=null) {nativeSceneBinding.validateScene(scene);nativeSceneBinding.advance(dt,projectSpherePhysics);}
        trafficManager.update(dt, elapsedTimeSec);
        effectsLibrary.update(dt, this);

        camera.aspect = (float) renderer.surfaceWidth / Math.max(1.0f, (float) renderer.surfaceHeight);
        camera.shakeOffset.set(effectsLibrary.shakeOffset);
        camera.updateMatrices();
        audioEngine.updateListener(camera.position, camera.yawRad);

        techRegistry.updateAll(this, dt);
        float techCpu = liteRayTech.getLastCpuTimeMs()
            + hyperOptTech.getLastCpuTimeMs()
            + astraSRTech.getLastCpuTimeMs()
            + chronoFrameTech.getLastCpuTimeMs()
            + trafficManager.lastUpdateCpuMs;

        boolean gpuStarted=false;
        if(gpuTimer!=null) {
            try {profiler.recordGpu(gpuTimer.poll());gpuStarted=gpuTimer.begin();}
            catch (RuntimeException ignored) {disableGpuTimer();}
            catch (LinkageError ignored) {disableGpuTimer();}
        }
        try {renderer.render(this);} finally {
            if(gpuStarted && gpuTimer!=null) {
                try {gpuTimer.end();}
                catch (RuntimeException ignored) {disableGpuTimer();}
                catch (LinkageError ignored) {disableGpuTimer();}
            }
        }

        long cpuEnd = Debug.threadCpuTimeNanos();
        profiler.recordWork(cpuStart >= 0 && cpuEnd >= cpuStart ? (cpuEnd - cpuStart) / 1000000.0f : -1f,
                            (System.nanoTime() - now) / 1000000.0f);
        if (lastMemorySampleNano == 0L || now - lastMemorySampleNano >= 500000000L) {
            Runtime runtime = Runtime.getRuntime();
            long pss=-1;
            try {
                Debug.MemoryInfo memoryInfo=new Debug.MemoryInfo();Debug.getMemoryInfo(memoryInfo);
                int kb=memoryInfo.getTotalPss();if(kb>0)pss=(long)kb*1024L;
            } catch (RuntimeException ignored) { /* PSS not available on this device. */ }
            profiler.recordMemory(runtime.totalMemory() - runtime.freeMemory(), Debug.getNativeHeapAllocatedSize(),pss);
            lastMemorySampleNano = now;
        }
        profiler.recordFrame(frameInterval, physics.lastStepTimeMs+projectPhysicsMs, techCpu, renderer.lastDrawCalls, renderer.lastTriangles, renderer.lastRenderWidth, renderer.lastRenderHeight);
    }
}
