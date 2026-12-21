using System;
using System.Collections.Generic;
using System.Text.Json;
using AstraForge.Engine.Math;
using AstraForge.Engine.ObjectModel;
using AstraForge.Engine.Physics;
using AstraForge.Engine.Rendering;
using AstraForge.Engine.Scene;
using AstraForge.Engine.Tech;
using AstraForge.Engine.Tools;
using AstraForge.Engine.World;
using AstraForge.Engine.AAV;

namespace AstraForge.Engine
{
    /// <summary>Immutable-free builder spec for addEntity. Mirrors the JS addEntity(spec).</summary>
    public class AddEntitySpec
    {
        public string name;
        public int meshType = MeshTypes.CUBE;
        public Material material = null;
        public int materialIndex = -1;
        public float[] position = null;
        public float[] rotationEuler = null;
        public float[] quaternion = null;
        public float scale = 1.0f;
        public float weightKg = -1f;
        public bool dynamic = false;
        public int id = -1;
    }

    /// <summary>
    /// Headless AstraForge 3D engine. Owns the scene graph, physics, tech and (cached) mesh data.
    /// The GL renderer reads this state each frame; this class never touches OpenGL.
    /// Faithful port of engine/web/index.js AstraForgeEngine.
    /// </summary>
    public class AstraForgeEngine
    {
        public List<Entity3D> entities = new List<Entity3D>();
        public int nextId = 1;
        public PhysicsWorld physics = new PhysicsWorld();
        public WorldMapManager worldMap = new WorldMapManager();
        public EngineProfiler profiler = new EngineProfiler();
        public CustomTechRegistry techRegistry = new CustomTechRegistry();

        public LiteRayTech liteRay = new LiteRayTech();
        public HyperOptTech hyperOpt = new HyperOptTech();
        public SimpleFlagTech nanoGI = new SimpleFlagTech("nanogi", "NanoGI™", "u_NanoGIEnabled", true);
        public SimpleFlagTech microShadow = new SimpleFlagTech("microshadow", "MicroShadow™", "u_MicroShadowEnabled", true);
        public AavController aav = new AavController();

        public Camera editorCamera = new Camera();   // free orbit camera used by the Scene view
        public Camera gameCamera = new Camera();     // gameplay camera used by the Game view
        public Camera camera;                         // active camera (points to one of the above)
        public Entity3D floor;
        public Entity3D hero;
        public List<Entity3D> satellites = new List<Entity3D>();
        public Entity3D selected;
        public SpringJoint heroSpring;

        // New Unity-style object model (Slice 1-6). The renderer + editor operate on this.
        public AstraForge.Engine.ObjectModel.Scene scene = new AstraForge.Engine.ObjectModel.Scene();
        public GameObject selectedGO = null;

        public float currentWeightKg = 2.5f;
        public int maxDynamicBodies = 56;

        public float sunAzimuthDeg = 42;
        public float sunElevationDeg = 52;
        public Vec3 sunDir = new Vec3();
        public float[] sunColor = { 1.0f, 0.96f, 0.88f };
        public float sunIntensity = 1.15f;

        public string touchMode = "object";
        public bool autoRotate = false;
        public float spinVelX = 0, spinVelY = 0;
        public float elapsedSec = 0;
        private int _spawnIdx = 0;

        public int forcedLodOffset = 0;

        private Dictionary<int, MeshData> _meshCache = new Dictionary<int, MeshData>();
        private Ray _ray = new Ray();
        private Quat _qYaw = new Quat();
        private Quat _qPitch = new Quat();
        private float[] _viewport = { 1, 1 };

        public AstraForgeEngine()
        {
            techRegistry.Register(liteRay);
            techRegistry.Register(hyperOpt);
            techRegistry.Register(nanoGI);
            techRegistry.Register(microShadow);
            _InitShowcaseScene();
            selected = hero;

            // Initialise the gameplay camera to match the default editor view so the
            // Game view shows something sensible before the user frames it.
            gameCamera.fov = editorCamera.fov;
            gameCamera.yaw = editorCamera.yaw;
            gameCamera.pitch = editorCamera.pitch;
            gameCamera.distance = editorCamera.distance;
            gameCamera.target.CopyFrom(editorCamera.target);
            camera = editorCamera;

            BuildComponentShowcase();
        }

        /// <summary>Populate the new GameObject/Component scene with a small demo (floor, hero, primitives, main camera).</summary>
        private void BuildComponentShowcase()
        {
            if (scene == null) scene = new AstraForge.Engine.ObjectModel.Scene();

            var floor = new GameObject("Floor");
            floor.transform.localPosition = new Vec3(0, 0, 0);
            floor.transform.localScale = new Vec3(8, 1, 8);
            var ff = floor.AddComponent<MeshFilter>(); ff.meshType = MeshTypes.FLOOR;
            floor.AddComponent<MeshRenderer>().material = Materials.Presets[4]; // marble
            scene.AddRoot(floor);

            var hero = new GameObject("Hero");
            hero.transform.localPosition = new Vec3(0, 1.0f, 0);
            var hf = hero.AddComponent<MeshFilter>(); hf.meshType = MeshTypes.CAPSULE;
            hero.AddComponent<MeshRenderer>().material = Materials.Presets[7]; // hologram
            scene.AddRoot(hero);

            var presets = new[] { 0, 1, 2, 3, 5 };
            var names = new[] { "Cube", "Sphere", "Cylinder", "Torus", "Cone" };
            for (int i = 0; i < presets.Length; i++)
            {
                float a = i * (MathF.PI * 2f / presets.Length);
                var go = new GameObject(names[i]);
                go.transform.localPosition = new Vec3(MathF.Cos(a) * 3.2f, 0.8f, MathF.Sin(a) * 3.2f);
                var mf = go.AddComponent<MeshFilter>(); mf.meshType = presets[i];
                go.AddComponent<MeshRenderer>().material = Materials.Presets[i % Materials.Presets.Count];
                scene.AddRoot(go);
            }

            var cam = new GameObject("Main Camera");
            cam.transform.localPosition = new Vec3(0, 3.2f, 7.5f);
            cam.AddComponent<CameraComponent>().fov = 48f;
            scene.AddRoot(cam);

            scene.RebuildIndex();
        }

        public string SerializeScene()
        {
            if (scene == null) scene = new AstraForge.Engine.ObjectModel.Scene();
            return SceneSerializer.Serialize(scene);
        }

        public void LoadScene(string json)
        {
            scene = SceneSerializer.Deserialize(json);
            selectedGO = null;
        }

        /// <summary>Screen-space pick against GameObjects that have a MeshFilter+MeshRenderer. Returns the nearest hit.</summary>
        public GameObject PickGameObject(float screenX, float screenY, int width, int height)
        {
            if (scene == null) return null;
            var list = new List<GameObject>();
            CollectRenderable(scene.roots, list);
            float bestDist = float.MaxValue;
            GameObject best = null;
            foreach (var go in list)
            {
                var t = go.transform; if (t == null) continue;
                var model = new Mat4(); model.SetTRS(t.GetWorldPosition(), t.localRotation, t.localScale);
                var mvp = Mat4.Multiply(camera.proj, Mat4.Multiply(camera.view, model, new Mat4()), new Mat4());
                float w = mvp.m[15];
                if (MathF.Abs(w) < 1e-5f) continue;
                float ndcx = mvp.m[12] / w, ndcy = mvp.m[13] / w;
                float sx = (ndcx * 0.5f + 0.5f) * width;
                float sy = (1.0f - (ndcy * 0.5f + 0.5f)) * height;
                float dx = sx - screenX, dy = sy - screenY;
                float d = dx * dx + dy * dy;
                if (d < 28f * 28f && mvp.m[14] < bestDist) { bestDist = mvp.m[14]; best = go; }
            }
            return best;
        }

        private void CollectRenderable(List<GameObject> roots, List<GameObject> outList)
        {
            foreach (var go in roots)
            {
                if (go.activeInHierarchy && go.GetComponent<MeshFilter>() != null && go.GetComponent<MeshRenderer>() != null)
                    outList.Add(go);
                CollectRenderable(go.children, outList);
            }
        }

        /// <summary>Switch the active render camera between the editor (free orbit) and game cameras.</summary>
        public void UseEditorCamera() { camera = editorCamera; }
        public void UseGameCamera() { camera = gameCamera; }

        /// <summary>Copy the current editor view into the gameplay camera (Unity "set game camera").</summary>
        public void CopyEditorToGame()
        {
            gameCamera.fov = editorCamera.fov;
            gameCamera.yaw = editorCamera.yaw;
            gameCamera.pitch = editorCamera.pitch;
            gameCamera.distance = editorCamera.distance;
            gameCamera.target.CopyFrom(editorCamera.target);
        }

        /// <summary>Copy the gameplay camera back into the editor view.</summary>
        public void CopyGameToEditor()
        {
            editorCamera.fov = gameCamera.fov;
            editorCamera.yaw = gameCamera.yaw;
            editorCamera.pitch = gameCamera.pitch;
            editorCamera.distance = gameCamera.distance;
            editorCamera.target.CopyFrom(gameCamera.target);
        }

        public void RegisterCustomTech(object plugin) => techRegistry.Register(plugin);

        public void UpdateSun()
        {
            float az = (sunAzimuthDeg * MathF.PI) / 180f;
            float el = (MathF.Max(8, MathF.Min(85, sunElevationDeg)) * MathF.PI) / 180f;
            sunDir.Set(
                MathF.Cos(az) * MathF.Cos(el),
                MathF.Sin(el),
                MathF.Sin(az) * MathF.Cos(el)).Normalize();
            sunIntensity = 0.7f + (1.35f - 0.7f) * MathF.Sin(el);
        }

        // ---- cached primitive meshes ----
        public MeshData GetMesh(int meshType)
        {
            if (_meshCache.TryGetValue(meshType, out var m)) return m;
            MeshData d = meshType switch
            {
                MeshTypes.SPHERE => MeshFactory.CreateSphereData(),
                MeshTypes.CYLINDER => MeshFactory.CreateCylinderData(),
                MeshTypes.TORUS => MeshFactory.CreateTorusData(),
                MeshTypes.CAPSULE => MeshFactory.CreateCapsuleData(),
                MeshTypes.CONE => MeshFactory.CreateConeData(),
                MeshTypes.FLOOR => MeshFactory.CreateFloorDiscData(),
                _ => MeshFactory.CreateBeveledCubeData()
            };
            _meshCache[meshType] = d;
            return d;
        }

        public MeshData GetWaterMesh() => MeshFactory.CreateWaterGridData();

        private void _InitShowcaseScene()
        {
            var floorMat = new Material
            {
                name = "Floor",
                albedo = new[] { 0.24f, 0.26f, 0.31f },
                metallic = 0.15f,
                roughness = 0.24f,
                transmission = 0,
                ior = 1.5f,
                clearcoat = 0,
                emissive = new[] { 0f, 0f, 0f },
                patternType = Patterns.CHECKER_FLOOR
            };
            floor = new Entity3D(nextId++, "WorldFloor", MeshTypes.FLOOR, floorMat);
            floor.isFloor = true;
            floor.locked = true;
            floor.position.Set(0, physics.floorY, 0);
            entities.Add(floor);

            hero = new Entity3D(nextId++, "HeroObject", MeshTypes.CUBE, Materials.Clone(Materials.Presets[0]));
            hero.position.Set(0, 0.15f, 0);
            var hb = new RigidBody(hero.id, MeshTypes.CUBE, currentWeightKg, 1.0f);
            hb.position.CopyFrom(hero.position);
            hb.SetKinematic(true);
            hero.rigidBody = hb;
            physics.bodies.Add(hb);
            entities.Add(hero);
            hero.role = "hero";
            hero.editable = true;

            heroSpring = new SpringJoint(hb, new Vec3(0, 1.75f, 0), 1.35f, 44.0f, 4.8f);
            physics.joints.Add(heroSpring);

            float[][] satColors = {
                new[]{0.96f,0.22f,0.34f},
                new[]{0.16f,0.78f,0.98f},
                new[]{1.00f,0.76f,0.18f}
            };
            for (int i = 0; i < 3; i++)
            {
                var sm = new Material
                {
                    name = "Ref" + i,
                    albedo = (float[])satColors[i].Clone(),
                    metallic = i == 2 ? 0.92f : 0.25f,
                    roughness = 0.14f,
                    transmission = 0,
                    ior = 1.5f,
                    clearcoat = 0.5f,
                    emissive = new[] { 0f, 0f, 0f },
                    patternType = Patterns.SOLID
                };
                var sat = new Entity3D(nextId++, "RefSphere" + i, MeshTypes.SPHERE, sm);
                sat.isSatellite = true;
                sat.locked = true;
                sat.scale.Set(0.30f, 0.30f, 0.30f);
                sat.orbitAngle = (i * MathF.PI * 2f) / 3f;
                sat.orbitRadius = 1.95f;
                sat.orbitHeight = -0.10f + i * 0.24f;
                sat.orbitSpeed = 0.68f + i * 0.12f;
                var sb = new RigidBody(sat.id, MeshTypes.SPHERE, 1.2f, 0.30f);
                sb.SetKinematic(true);
                sat.rigidBody = sb;
                physics.bodies.Add(sb);
                satellites.Add(sat);
                entities.Add(sat);
            }

            LoadMap(MapTypes.STUDIO);
        }

        public void LoadMap(int mapType)
        {
            worldMap.BuildMap(mapType, this);
            if (mapType != MapTypes.STUDIO && camera.distance < 4.9f) camera.distance = 5.5f;
            physics.WakeAll();
        }

        public void ResetHeroToCenter()
        {
            float spawnY = physics.gravityEnabled ? 0.85f : 0.15f;
            hero.position.Set(0, spawnY, 0);
            hero.rotation.Identity();
            spinVelX = 0; spinVelY = 0;
            if (hero.rigidBody != null) hero.rigidBody.ResetMotionAt(0, spawnY, 0);
            camera.target.Set(0, -0.05f, 0);
        }

        public void SetHeroShape(int meshType)
        {
            hero.meshType = meshType;
            bool wasKin = hero.rigidBody.isKinematic;
            hero.rigidBody.ConfigureShapeAndMass(meshType, currentWeightKg, hero.scale.x);
            hero.rigidBody.SetKinematic(wasKin);
            hero.rigidBody.WakeUp();
        }

        public void SetHeroMaterial(int presetIndex)
        {
            hero.material = Materials.Clone(Materials.Presets[presetIndex]);
        }

        public void SetHeroWeightKg(float weightKg)
        {
            currentWeightKg = MathF.Max(0.2f, MathF.Min(35.0f, weightKg));
            bool wasKin = hero.rigidBody.isKinematic;
            hero.rigidBody.SetWeightKg(currentWeightKg);
            if (wasKin) hero.rigidBody.SetKinematic(true);
        }

        public void SetHeroScale(float s)
        {
            float sc = MathF.Max(0.45f, MathF.Min(1.75f, s));
            hero.scale.Set(sc, sc, sc);
            bool wasKin = hero.rigidBody.isKinematic;
            hero.rigidBody.ConfigureShapeAndMass(hero.meshType, currentWeightKg, sc);
            hero.rigidBody.SetKinematic(wasKin);
        }

        public void SetGravity(bool enabled)
        {
            physics.gravityEnabled = enabled;
            hero.rigidBody.SetKinematic(!enabled);
            if (!enabled)
            {
                hero.position.Set(0, 0.15f, 0);
                hero.rigidBody.position.CopyFrom(hero.position);
            }
            else
            {
                hero.rigidBody.ConfigureShapeAndMass(hero.meshType, currentWeightKg, hero.scale.x);
                hero.rigidBody.position.CopyFrom(hero.position);
                hero.rigidBody.rotation.CopyFrom(hero.rotation);
                hero.rigidBody.WakeUp();
            }
            physics.WakeAll();
        }

        public int GetDynamicSpawnCount()
        {
            int c = 0;
            foreach (var e in entities) if (e.isDynamicSpawn) c++;
            return c;
        }

        public void SpawnDynamicBodies(int count = 5)
        {
            if (!physics.gravityEnabled) SetGravity(true);
            int dynCount = GetDynamicSpawnCount();
            for (int k = 0; k < count && dynCount < maxDynamicBodies; k++)
            {
                _spawnIdx++;
                dynCount++;
                int shape = _spawnIdx % 6;
                var mat = Materials.Clone(Materials.Presets[(_spawnIdx * 2) % Materials.Presets.Count]);
                var e = new Entity3D(nextId++, "DynBody" + _spawnIdx, shape, mat);
                e.isDynamicSpawn = true;
                float sc = 0.42f;
                e.scale.Set(sc, sc, sc);

                float ang = _spawnIdx * 1.618f;
                float ringR = 0.65f + (_spawnIdx % 4) * 0.48f;
                e.position.Set(MathF.Cos(ang) * ringR, 1.85f + (k % 5) * 0.48f, MathF.Sin(ang) * ringR);

                float scaledMass = MathF.Max(0.15f, currentWeightKg * sc * sc * sc);
                var rb = new RigidBody(e.id, shape, scaledMass, sc);
                rb.position.CopyFrom(e.position);
                rb.restitution = 0.56f;
                rb.linearVelocity.Set(-MathF.Cos(ang) * 0.65f, 0, -MathF.Sin(ang) * 0.65f);
                rb.angularVelocity.Set(1.8f, -2.4f, 1.3f);
                e.rigidBody = rb;
                physics.bodies.Add(rb);
                entities.Add(e);
            }
        }

        public void ClearDynamicBodies()
        {
            var keep = new List<Entity3D>();
            foreach (var e in entities)
            {
                if (!e.isDynamicSpawn) { keep.Add(e); continue; }
                if (e.rigidBody != null)
                {
                    int idx = physics.bodies.IndexOf(e.rigidBody);
                    if (idx >= 0) physics.bodies.RemoveAt(idx);
                }
            }
            entities = keep;
        }

        public Entity3D SelectEntity(int id)
        {
            foreach (var e in entities) if (e.id == id) { selected = e; break; }
            return selected;
        }

        private static readonly string[] ShapeNames = { "Куб", "Сфера", "Цилиндр", "Тор", "Капсула", "Конус", "Пол" };
        private string _ShapeName(int mt) => (mt >= 0 && mt < ShapeNames.Length) ? ShapeNames[mt] : "Объект";

        private void _SetQuatFromEuler(Quat q, float x, float y, float z)
        {
            q.Identity();
            _qYaw.SetAxisAngle(0, 1, 0, y); q.MulLeft(_qYaw);
            _qPitch.SetAxisAngle(1, 0, 0, x); q.MulLeft(_qPitch);
            var qr = new Quat(); qr.SetAxisAngle(0, 0, 1, z); q.MulLeft(qr);
        }

        public Entity3D AddEntity(AddEntitySpec spec)
        {
            spec ??= new AddEntitySpec();
            int meshType = spec.meshType;
            Material material;
            if (spec.material != null) material = Materials.Clone(spec.material);
            else if (spec.materialIndex >= 0) material = Materials.Clone(Materials.Presets[spec.materialIndex]);
            else material = Materials.Clone(Materials.Presets[0]);

            string name = spec.name ?? $"{_ShapeName(meshType)} {nextId}";
            int id = spec.id >= 0 ? spec.id : nextId;
            if (id >= nextId) nextId = id + 1;

            var e = new Entity3D(id, name, meshType, material);
            float[] pos = spec.position ?? new[] { 0f, 0.2f, 0f };
            float sc = spec.scale;
            e.position.Set(pos[0], pos[1], pos[2]);
            if (spec.rotationEuler != null) _SetQuatFromEuler(e.rotation, spec.rotationEuler[0], spec.rotationEuler[1], spec.rotationEuler[2]);
            else if (spec.quaternion != null) { var q = spec.quaternion; e.rotation.x = q[0]; e.rotation.y = q[1]; e.rotation.z = q[2]; e.rotation.w = q[3]; }
            e.scale.Set(sc, sc, sc);
            e.editable = true;

            float w = spec.weightKg > 0 ? spec.weightKg : currentWeightKg;
            var rb = new RigidBody(e.id, meshType, w, sc);
            rb.position.CopyFrom(e.position);
            rb.rotation.CopyFrom(e.rotation);
            bool dynamic = spec.dynamic;
            rb.SetKinematic(!dynamic);
            if (dynamic && !physics.gravityEnabled) SetGravity(true);
            e.rigidBody = rb;
            physics.bodies.Add(rb);
            entities.Add(e);
            selected = e;
            physics.WakeAll();
            return e;
        }

        public bool RemoveEntity(int id)
        {
            Entity3D e = null;
            foreach (var x in entities) if (x.id == id) { e = x; break; }
            if (e == null || e.locked) return false;
            entities.Remove(e);
            if (e.rigidBody != null) physics.bodies.Remove(e.rigidBody);
            satellites.Remove(e);
            if (selected == e) selected = hero;
            return true;
        }

        public Entity3D DuplicateEntity(int id)
        {
            Entity3D e = null;
            foreach (var x in entities) if (x.id == id) { e = x; break; }
            if (e == null) return null;
            return AddEntity(new AddEntitySpec
            {
                name = e.name + " копия",
                meshType = e.meshType,
                material = e.material,
                position = new[] { e.position.x + 0.6f, e.position.y, e.position.z + 0.6f },
                quaternion = new[] { e.rotation.x, e.rotation.y, e.rotation.z, e.rotation.w },
                scale = e.scale.x,
                weightKg = e.rigidBody != null ? e.rigidBody.mass : currentWeightKg,
                dynamic = e.rigidBody != null ? !e.rigidBody.isKinematic : false
            });
        }

        public void ClearUserObjects()
        {
            var keep = new List<Entity3D>();
            foreach (var e in entities)
            {
                if (e.editable && !e.locked)
                {
                    if (e.rigidBody != null) physics.bodies.Remove(e.rigidBody);
                    satellites.Remove(e);
                }
                else keep.Add(e);
            }
            entities = keep;
            if (!entities.Contains(selected)) selected = hero;
        }

        public void SetSelectedTransform(float[] position = null, float[] rotationEuler = null, float[] quaternion = null, float? scale = null)
        {
            var e = selected;
            if (e == null) return;
            if (position != null) e.position.Set(position[0], position[1], position[2]);
            if (rotationEuler != null) _SetQuatFromEuler(e.rotation, rotationEuler[0], rotationEuler[1], rotationEuler[2]);
            if (quaternion != null) { var q = quaternion; e.rotation.x = q[0]; e.rotation.y = q[1]; e.rotation.z = q[2]; e.rotation.w = q[3]; }
            if (scale.HasValue) { float s = scale.Value; e.scale.Set(s, s, s); if (e.rigidBody != null) e.rigidBody.ConfigureShapeAndMass(e.meshType, e.rigidBody.mass, s); }
            if (e.rigidBody != null && e.rigidBody.isKinematic)
            {
                e.rigidBody.position.CopyFrom(e.position);
                e.rigidBody.rotation.CopyFrom(e.rotation);
            }
            else if (e.rigidBody != null)
            {
                e.rigidBody.ResetMotionAt(e.position.x, e.position.y, e.position.z);
                e.rigidBody.rotation.CopyFrom(e.rotation);
                e.rigidBody.WakeUp();
            }
            e.UpdateMatrix();
        }

        public void SetSelectedShape(int meshType)
        {
            var e = selected; if (e == null) return;
            e.meshType = meshType;
            if (e.rigidBody != null)
            {
                bool wasKin = e.rigidBody.isKinematic;
                e.rigidBody.ConfigureShapeAndMass(meshType, e.rigidBody.mass, e.scale.x);
                e.rigidBody.SetKinematic(wasKin);
                e.rigidBody.WakeUp();
            }
        }

        public void SetSelectedMaterial(int presetIndex)
        {
            var e = selected; if (e == null) return;
            e.material = Materials.Clone(Materials.Presets[presetIndex]);
            e.UpdateMatrix();
        }

        public void SetSelectedMaterialProps(float? rough = null, float? metal = null)
        {
            var e = selected; if (e == null || e.material == null) return;
            if (rough.HasValue) e.material.roughness = rough.Value;
            if (metal.HasValue) e.material.metallic = metal.Value;
        }

        public void SetSelectedScale(float s) => SetSelectedTransform(scale: s);

        public void SetSelectedWeightKg(float kg)
        {
            var e = selected; if (e == null || e.rigidBody == null) return;
            e.rigidBody.SetWeightKg(kg);
            if (!e.rigidBody.isKinematic) physics.WakeAll();
        }

        public void SetEntityDynamic(Entity3D e, bool dynamic)
        {
            if (e == null || e.rigidBody == null) return;
            if (dynamic && !physics.gravityEnabled) SetGravity(true);
            e.rigidBody.SetKinematic(!dynamic);
            if (!dynamic) { e.rigidBody.position.CopyFrom(e.position); e.rigidBody.rotation.CopyFrom(e.rotation); }
            physics.WakeAll();
        }

        public void SetHeroTransform(float[] position = null, float[] quaternion = null, float[] scale = null)
        {
            if (position != null) hero.position.Set(position[0], position[1], position[2]);
            if (quaternion != null) { var q = quaternion; hero.rotation.x = q[0]; hero.rotation.y = q[1]; hero.rotation.z = q[2]; hero.rotation.w = q[3]; }
            if (scale != null) { float s = scale[0]; hero.scale.Set(s, s, s); }
            if (hero.rigidBody != null) { hero.rigidBody.position.CopyFrom(hero.position); hero.rigidBody.rotation.CopyFrom(hero.rotation); }
            hero.UpdateMatrix();
        }

        public void LoadSceneFromJson(string text)
        {
            using var doc = JsonDocument.Parse(text);
            var data = doc.RootElement;
            if (data.TryGetProperty("mapIndex", out var mi) && mi.ValueKind == JsonValueKind.Number) LoadMap(mi.GetInt32());
            if (data.TryGetProperty("sunAzimuthDeg", out var az) && az.ValueKind == JsonValueKind.Number) sunAzimuthDeg = az.GetSingle();
            if (data.TryGetProperty("sunElevationDeg", out var el) && el.ValueKind == JsonValueKind.Number) sunElevationDeg = el.GetSingle();
            UpdateSun();
            if (data.TryGetProperty("customTech", out var ct) && ct.ValueKind == JsonValueKind.Object)
            {
                if (ct.TryGetProperty("liteRay", out var v) && v.ValueKind == JsonValueKind.True) liteRay.enabled = true;
                else if (ct.TryGetProperty("liteRay", out v) && v.ValueKind == JsonValueKind.False) liteRay.enabled = false;
                if (ct.TryGetProperty("hyperOpt", out v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False)) hyperOpt.SetEnabled(v.GetBoolean());
                if (ct.TryGetProperty("nanoGI", out v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False)) nanoGI.enabled = v.GetBoolean();
                if (ct.TryGetProperty("microShadow", out v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False)) microShadow.enabled = v.GetBoolean();
            }
            if (data.TryGetProperty("heroWeightKg", out var hw) && hw.ValueKind == JsonValueKind.Number)
            {
                currentWeightKg = hw.GetSingle();
                if (hero.rigidBody != null) hero.rigidBody.SetWeightKg(currentWeightKg);
            }
            if (data.TryGetProperty("heroTransform", out var ht) && ht.ValueKind == JsonValueKind.Object) ApplyHeroTransformFromJson(ht);
            ClearUserObjects();
            if (data.TryGetProperty("objects", out var objs) && objs.ValueKind == JsonValueKind.Array)
            {
                foreach (var o in objs.EnumerateArray()) AddEntity(ParseEntityJson(o));
            }
            if (data.TryGetProperty("selectedId", out var sid) && sid.ValueKind == JsonValueKind.Number) SelectEntity(sid.GetInt32());
        }

        private void ApplyHeroTransformFromJson(JsonElement ht)
        {
            float[] pos = null, quat = null, sc = null;
            if (ht.TryGetProperty("position", out var p)) pos = ReadFloats(p, 3);
            if (ht.TryGetProperty("quaternion", out var q)) quat = ReadFloats(q, 4);
            if (ht.TryGetProperty("scale", out var s)) sc = ReadFloats(s, 1);
            SetHeroTransform(pos, quat, sc);
        }

        private AddEntitySpec ParseEntityJson(JsonElement o)
        {
            var spec = new AddEntitySpec();
            if (o.TryGetProperty("id", out var v) && v.ValueKind == JsonValueKind.Number) spec.id = v.GetInt32();
            if (o.TryGetProperty("name", out v) && v.ValueKind == JsonValueKind.String) spec.name = v.GetString();
            if (o.TryGetProperty("meshType", out v) && v.ValueKind == JsonValueKind.Number) spec.meshType = v.GetInt32();
            if (o.TryGetProperty("position", out v)) spec.position = ReadFloats(v, 3);
            if (o.TryGetProperty("quaternion", out v)) spec.quaternion = ReadFloats(v, 4);
            if (o.TryGetProperty("scale", out v) && v.ValueKind == JsonValueKind.Number) spec.scale = v.GetSingle();
            if (o.TryGetProperty("weightKg", out v) && v.ValueKind == JsonValueKind.Number) spec.weightKg = v.GetSingle();
            if (o.TryGetProperty("dynamic", out v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False)) spec.dynamic = v.GetBoolean();
            if (o.TryGetProperty("material", out v) && v.ValueKind == JsonValueKind.Object) spec.material = ParseMaterialJson(v);
            else if (o.TryGetProperty("materialIndex", out v) && v.ValueKind == JsonValueKind.Number) spec.materialIndex = v.GetInt32();
            return spec;
        }

        private Material ParseMaterialJson(JsonElement m)
        {
            var mat = new Material();
            if (m.TryGetProperty("name", out var v) && v.ValueKind == JsonValueKind.String) mat.name = v.GetString();
            if (m.TryGetProperty("albedo", out v)) mat.albedo = ReadFloats(v, 3);
            if (m.TryGetProperty("metallic", out v) && v.ValueKind == JsonValueKind.Number) mat.metallic = v.GetSingle();
            if (m.TryGetProperty("roughness", out v) && v.ValueKind == JsonValueKind.Number) mat.roughness = v.GetSingle();
            if (m.TryGetProperty("transmission", out v) && v.ValueKind == JsonValueKind.Number) mat.transmission = v.GetSingle();
            if (m.TryGetProperty("ior", out v) && v.ValueKind == JsonValueKind.Number) mat.ior = v.GetSingle();
            if (m.TryGetProperty("clearcoat", out v) && v.ValueKind == JsonValueKind.Number) mat.clearcoat = v.GetSingle();
            if (m.TryGetProperty("emissive", out v)) mat.emissive = ReadFloats(v, 3);
            if (m.TryGetProperty("patternType", out v) && v.ValueKind == JsonValueKind.Number) mat.patternType = v.GetInt32();
            return mat;
        }

        private static float[] ReadFloats(JsonElement e, int n)
        {
            if (e.ValueKind != JsonValueKind.Array) return null;
            var arr = e.EnumerateArray();
            var outp = new float[n];
            int i = 0;
            foreach (var item in arr)
            {
                if (i >= n) break;
                outp[i++] = item.GetSingle();
            }
            return outp;
        }

        public string SerializeSceneToJson()
        {
            var root = new Dictionary<string, object>
            {
                ["engine"] = "astraforge",
                ["version"] = "2.0.0",
                ["mapIndex"] = worldMap.currentMap,
                ["heroWeightKg"] = currentWeightKg,
                ["sunAzimuthDeg"] = sunAzimuthDeg,
                ["sunElevationDeg"] = sunElevationDeg,
                ["customTech"] = new Dictionary<string, object>
                {
                    ["liteRay"] = liteRay.enabled,
                    ["hyperOpt"] = hyperOpt.enabled,
                    ["nanoGI"] = nanoGI.enabled,
                    ["microShadow"] = microShadow.enabled
                },
                ["heroTransform"] = new Dictionary<string, object>
                {
                    ["id"] = hero.id,
                    ["name"] = hero.name,
                    ["meshType"] = hero.meshType,
                    ["material"] = MaterialToDict(hero.material),
                    ["position"] = new[] { hero.position.x, hero.position.y, hero.position.z },
                    ["quaternion"] = new[] { hero.rotation.x, hero.rotation.y, hero.rotation.z, hero.rotation.w },
                    ["scale"] = hero.scale.x,
                    ["weightKg"] = hero.rigidBody != null ? hero.rigidBody.mass : currentWeightKg,
                    ["dynamic"] = hero.rigidBody != null ? !hero.rigidBody.isKinematic : false
                },
                ["selectedId"] = selected != null ? selected.id : hero.id,
                ["objects"] = BuildObjectsArray()
            };
            return JsonSerializer.Serialize(root);
        }

        private List<object> BuildObjectsArray()
        {
            var list = new List<object>();
            foreach (var e in entities)
            {
                if (e == floor || e == hero || e.isSatellite) continue;
                list.Add(new Dictionary<string, object>
                {
                    ["id"] = e.id,
                    ["name"] = e.name,
                    ["meshType"] = e.meshType,
                    ["material"] = MaterialToDict(e.material),
                    ["position"] = new[] { e.position.x, e.position.y, e.position.z },
                    ["quaternion"] = new[] { e.rotation.x, e.rotation.y, e.rotation.z, e.rotation.w },
                    ["scale"] = e.scale.x,
                    ["weightKg"] = e.rigidBody != null ? e.rigidBody.mass : currentWeightKg,
                    ["dynamic"] = e.rigidBody != null ? !e.rigidBody.isKinematic : false
                });
            }
            return list;
        }

        private Dictionary<string, object> MaterialToDict(Material m)
        {
            return new Dictionary<string, object>
            {
                ["name"] = m.name,
                ["albedo"] = new[] { m.albedo[0], m.albedo[1], m.albedo[2] },
                ["metallic"] = m.metallic,
                ["roughness"] = m.roughness,
                ["transmission"] = m.transmission,
                ["ior"] = m.ior,
                ["clearcoat"] = m.clearcoat,
                ["emissive"] = new[] { m.emissive[0], m.emissive[1], m.emissive[2] },
                ["patternType"] = m.patternType
            };
        }

        public void ApplyGraphicsPreset(string preset)
        {
            if (preset == "low")
            {
                liteRay.enabled = false;
                hyperOpt.SetEnabled(true); hyperOpt.SetManualMaxScale(0.62f);
                nanoGI.enabled = false; microShadow.enabled = false;
                forcedLodOffset = 2;
            }
            else if (preset == "medium")
            {
                liteRay.enabled = true;
                hyperOpt.SetEnabled(true); hyperOpt.SetManualMaxScale(0.76f);
                nanoGI.enabled = true; microShadow.enabled = false;
                forcedLodOffset = 1;
            }
            else if (preset == "high")
            {
                liteRay.enabled = true;
                hyperOpt.SetEnabled(true); hyperOpt.SetManualMaxScale(0.86f);
                nanoGI.enabled = true; microShadow.enabled = true;
                forcedLodOffset = 0;
            }
            else
            {
                liteRay.enabled = true;
                hyperOpt.SetEnabled(false); hyperOpt.SetManualMaxScale(1.0f);
                nanoGI.enabled = true; microShadow.enabled = true;
                forcedLodOffset = 0;
            }
        }

        /// <summary>
        /// Build the AAV Benchmark scene (ТЗ §11): fine geometric details, thin/emissive lines,
        /// moving objects, contrast edges, objects at varied distances and reflective surfaces.
        /// Reconstruction / compare modes can be switched at runtime via <see cref="aav"/>.
        /// </summary>
        public void BuildAavBenchmarkScene()
        {
            AavBenchmark.Build(this);
        }

        public void OnPointerDrag(float dx, float dy)
        {
            if (touchMode == "object")
            {
                spinVelY = dx * 0.34f;
                spinVelX = dy * 0.34f;
            }
            else
            {
                camera.yaw -= dx * 0.0065f;
                camera.pitch = MathF.Max(-0.18f, MathF.Min(1.42f, camera.pitch + dy * 0.0065f));
            }
        }

        public void OnZoom(float deltaFactor)
        {
            camera.distance = MathF.Max(1.80f, MathF.Min(13.5f, camera.distance * deltaFactor));
        }

        public void UpdateCameraMatrices(int width, int height)
        {
            _viewport[0] = MathF.Max(1, width);
            _viewport[1] = MathF.Max(1, height);
            float cp = MathF.Cos(camera.pitch), sp = MathF.Sin(camera.pitch);
            float cy = MathF.Cos(camera.yaw), sy = MathF.Sin(camera.yaw);
            camera.position.Set(
                camera.target.x + camera.distance * cp * sy,
                camera.target.y + camera.distance * sp,
                camera.target.z + camera.distance * cp * cy);
            camera.view.LookAt(camera.position, camera.target, new Vec3(0, 1, 0));
            camera.proj.Perspective(camera.fov, _viewport[0] / _viewport[1], 0.12f, 65.0f);
            Mat4.Multiply(camera.proj, camera.view, camera.vp);
            camera.vp.Invert(camera.invVP);
        }

        public void Step(float dt)
        {
            elapsedSec += dt;

            if (worldMap.currentMap == MapTypes.STUDIO)
            {
                for (int i = 0; i < satellites.Count; i++)
                {
                    var s = satellites[i];
                    s.orbitAngle += s.orbitSpeed * dt;
                    s.position.Set(
                        MathF.Cos(s.orbitAngle) * s.orbitRadius,
                        s.orbitHeight + MathF.Sin(elapsedSec * 1.8f + i) * 0.16f,
                        MathF.Sin(s.orbitAngle) * s.orbitRadius);
                    if (s.rigidBody != null) s.rigidBody.position.CopyFrom(s.position);
                }
            }

            if (selected != null && selected != hero)
            {
                var tgt = selected;
                if (MathF.Abs(spinVelY) > 1e-4f || MathF.Abs(spinVelX) > 1e-4f)
                {
                    _qYaw.SetAxisAngle(0, 1, 0, spinVelY * dt);
                    _qPitch.SetAxisAngle(1, 0, 0, spinVelX * dt);
                    tgt.rotation.MulLeft(_qYaw);
                    tgt.rotation.MulLeft(_qPitch);
                    tgt.UpdateMatrix();
                    if (tgt.rigidBody != null && tgt.rigidBody.isKinematic) tgt.rigidBody.rotation.CopyFrom(tgt.rotation);
                }
            }
            else if (hero.rigidBody.isKinematic)
            {
                float wy = spinVelY;
                float wx = spinVelX;
                if (autoRotate && MathF.Abs(wy) < 0.85f && MathF.Abs(wx) < 0.35f) wy += 0.72f;
                if (MathF.Abs(wy) > 1e-4f || MathF.Abs(wx) > 1e-4f)
                {
                    _qYaw.SetAxisAngle(0, 1, 0, wy * dt);
                    _qPitch.SetAxisAngle(1, 0, 0, wx * dt);
                    hero.rotation.MulLeft(_qYaw);
                    hero.rotation.MulLeft(_qPitch);
                }
                hero.rigidBody.position.CopyFrom(hero.position);
                hero.rigidBody.rotation.CopyFrom(hero.rotation);
            }
            else if (MathF.Abs(spinVelX) > 0.05f || MathF.Abs(spinVelY) > 0.05f)
            {
                hero.rigidBody.WakeUp();
                hero.rigidBody.angularVelocity.y = spinVelY * 0.65f;
                hero.rigidBody.angularVelocity.x = spinVelX * 0.65f;
            }
            float decay = MathF.Max(0, 1.0f - 4.2f * dt);
            spinVelX *= decay; spinVelY *= decay;

            foreach (var e in entities)
            {
                if (e != hero && e.rigidBody != null && e.rigidBody.isKinematic)
                {
                    e.rigidBody.position.CopyFrom(e.position);
                    e.rigidBody.rotation.CopyFrom(e.rotation);
                }
            }

            physics.Step(dt, elapsedSec);
            foreach (var e in entities)
            {
                if (e.rigidBody != null && !e.rigidBody.isKinematic)
                {
                    e.position.CopyFrom(e.rigidBody.position);
                    e.rotation.CopyFrom(e.rigidBody.rotation);
                }
            }

            UpdateCameraMatrices(_lastW, _lastH);
            techRegistry.UpdateAll(this, dt);
        }

        private int _lastW = 1, _lastH = 1;
        public void SetViewport(int w, int h) { _lastW = System.Math.Max(1, w); _lastH = System.Math.Max(1, h); }

        public int PickEntity(float screenX, float screenY, int width, int height)
        {
            _ray.SetFromScreen(screenX, screenY, width, height, camera.invVP);
            int bestId = -1;
            float bestT = float.MaxValue;
            foreach (var e in entities)
            {
                if (e.isFloor || !e.visible) continue;
                float r = e.GetBoundingRadius();
                float t = _ray.IntersectSphere(e.position, r);
                if (t > 0 && t < bestT) { bestT = t; bestId = e.id; }
            }
            return bestId;
        }
    }
}
