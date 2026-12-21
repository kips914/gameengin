using System;
using System.Collections.Generic;
using AstraForge.Engine.Physics;
using AstraForge.Engine.Rendering;
using AstraForge.Engine.Scene;

namespace AstraForge.Engine.World
{
    public static class MapTypes
    {
        public const int STUDIO = 0;
        public const int VILLAGE = 1;
        public const int CITY = 2;
        public const int PARKOUR = 3;
        public const int CYBER = 4;
    }

    public static class MapNames
    {
        public static readonly string[] Names = {
            "Студия (Полигон)", "Дома (Деревня)", "Город (Мегаполис)", "Рампы (Паркур)", "Кибер-Город"
        };
    }

    /// <summary>Static map geometry + colliders + LiteRay architectural proxies. Port of worldMapManager.js.</summary>
    public class StaticBatch
    {
        public MeshData Mesh;
        public Material Material;
    }

    public class WorldMapManager
    {
        public int currentMap = MapTypes.STUDIO;
        public int version = 0;
        public List<StaticBatch> mapBatches = new List<StaticBatch>();
        public List<float[]> mapProxies = new List<float[]>(); // [x,y,z,r,cr,cg,cb]

        private static Material Mat(float[] albedo, float metallic, float roughness, int patternType = 0, float clearcoat = 0f, float[] emissive = null)
        {
            return new Material
            {
                name = "MapMat",
                albedo = (float[])albedo.Clone(),
                metallic = metallic,
                roughness = roughness,
                transmission = 0f,
                ior = 1.5f,
                clearcoat = clearcoat,
                emissive = emissive != null ? (float[])emissive.Clone() : new float[] { 0, 0, 0 },
                patternType = patternType
            };
        }

        public void BuildMap(int mapType, AstraForgeEngine engine)
        {
            currentMap = System.Math.Max(0, System.Math.Min(4, mapType));
            version++;
            mapBatches.Clear();
            mapProxies.Clear();
            engine.physics.staticColliders.Clear();

            bool isStudio = currentMap == MapTypes.STUDIO;
            foreach (var s in engine.satellites) s.visible = isStudio;

            float fy = engine.physics.floorY;

            if (currentMap == MapTypes.STUDIO)
            {
                engine.physics.arenaBounds = 4.2f;
                engine.floor.material = Mat(new[] { 0.24f, 0.26f, 0.31f }, 0.15f, 0.24f, Patterns.CHECKER_FLOOR);
                engine.sunElevationDeg = 52; engine.UpdateSun();
            }
            else if (currentMap == MapTypes.VILLAGE)
            {
                engine.physics.arenaBounds = 7.6f;
                engine.floor.material = Mat(new[] { 0.22f, 0.50f, 0.20f }, 0.02f, 0.65f, Patterns.GRASS_PATH);
                engine.sunElevationDeg = 46; engine.UpdateSun();
                _buildVillage(fy, engine.physics);
            }
            else if (currentMap == MapTypes.CITY)
            {
                engine.physics.arenaBounds = 7.8f;
                engine.floor.material = Mat(new[] { 0.16f, 0.17f, 0.21f }, 0.08f, 0.42f, Patterns.CITY_ROAD);
                engine.sunElevationDeg = 40; engine.UpdateSun();
                _buildCity(fy, engine.physics);
            }
            else if (currentMap == MapTypes.PARKOUR)
            {
                engine.physics.arenaBounds = 7.4f;
                engine.floor.material = Mat(new[] { 0.24f, 0.26f, 0.31f }, 0.15f, 0.24f, Patterns.CHECKER_FLOOR);
                engine.sunElevationDeg = 55; engine.UpdateSun();
                _buildParkour(fy, engine.physics);
            }
            else
            {
                engine.physics.arenaBounds = 7.8f;
                engine.floor.material = Mat(new[] { 0.07f, 0.08f, 0.13f }, 0.55f, 0.12f, Patterns.CITY_ROAD, 0.9f);
                engine.sunElevationDeg = 14; engine.UpdateSun();
                _buildCyber(fy, engine.physics);
            }
        }

        private void _addBatch(StaticBatchBuilder b, Material mat)
        {
            if (b.IsEmpty()) return;
            mapBatches.Add(new StaticBatch { Mesh = b.ToData(), Material = mat });
        }

        private void _buildVillage(float fy, PhysicsWorld physics)
        {
            var walls = new StaticBatchBuilder();
            var roofs = new StaticBatchBuilder();
            var wood = new StaticBatchBuilder();
            var foliage = new StaticBatchBuilder();
            var glass = new StaticBatchBuilder();

            float[][] houses = {
                new[]{-3.5f,-3.3f,0.95f,0.78f,0.85f},
                new[]{ 3.5f,-3.3f,1.05f,0.86f,0.82f},
                new[]{-3.7f, 3.2f,0.88f,0.74f,0.92f},
                new[]{ 3.6f, 3.3f,0.98f,0.82f,0.88f},
                new[]{ 0.0f,-4.6f,1.32f,0.96f,0.86f},
                new[]{-5.3f, 0.0f,0.86f,0.75f,1.02f}
            };
            foreach (var h in houses)
            {
                float hx = h[0], hz = h[1], wx = h[2], wy = h[3], wz = h[4];
                float cy = fy + wy;
                walls.AddBox(hx, cy, hz, wx, wy, wz, 0);
                physics.staticColliders.Add(new StaticBoxCollider(hx, cy, hz, wx, wy, wz, 0, 0.42f, 0.52f));

                float roofBaseY = fy + wy * 2.0f;
                float roofH = 0.72f;
                roofs.AddPitchedRoof(hx, roofBaseY, hz, wx + 0.14f, roofH, wz + 0.14f);
                physics.staticColliders.Add(new StaticBoxCollider(hx, roofBaseY + roofH * 0.36f, hz, wx * 0.75f, roofH * 0.36f, wz, 0, 0.38f, 0.55f));

                wood.AddBox(hx + wx * 0.48f, roofBaseY + roofH * 0.68f, hz - wz * 0.3f, 0.13f, 0.30f, 0.13f, 0);
                float faceSign = hz < 0 ? 1 : -1;
                float fz = hz + faceSign * (wz + 0.02f);
                wood.AddBox(hx, fy + 0.38f, fz, 0.22f, 0.38f, 0.04f, 0);
                glass.AddBox(hx - wx * 0.52f, fy + wy * 1.12f, fz, 0.19f, 0.20f, 0.04f, 0);
                glass.AddBox(hx + wx * 0.52f, fy + wy * 1.12f, fz, 0.19f, 0.20f, 0.04f, 0);

                mapProxies.Add(new[] { hx, cy + 0.2f, hz, System.Math.Max(wx, wy) * 1.05f, 0.92f, 0.76f, 0.58f });
            }

            float[][] trees = {
                new[]{-1.95f,-2.05f}, new[]{2.05f,-1.95f}, new[]{-2.05f,2.05f}, new[]{2.05f,2.05f},
                new[]{5.1f,-0.4f}, new[]{-5.2f,-2.5f}, new[]{5.2f,2.2f}, new[]{0.0f,4.9f}
            };
            foreach (var tr in trees)
            {
                float tx = tr[0], tz = tr[1];
                wood.AddBox(tx, fy + 0.42f, tz, 0.13f, 0.42f, 0.13f, 0);
                foliage.AddCone(tx, fy + 0.72f, tz, 0.62f, 1.05f, 10);
                foliage.AddCone(tx, fy + 1.32f, tz, 0.46f, 0.85f, 10);
                physics.staticColliders.Add(new StaticBoxCollider(tx, fy + 0.85f, tz, 0.32f, 0.85f, 0.32f, 0, 0.45f, 0.5f));
            }

            _addBatch(walls, Mat(new[] { 0.94f, 0.89f, 0.78f }, 0.02f, 0.62f));
            _addBatch(roofs, Mat(new[] { 0.78f, 0.26f, 0.18f }, 0.06f, 0.48f));
            _addBatch(wood, Mat(new[] { 0.42f, 0.25f, 0.14f }, 0.02f, 0.72f));
            _addBatch(foliage, Mat(new[] { 0.16f, 0.56f, 0.24f }, 0.02f, 0.58f));
            _addBatch(glass, Mat(new[] { 0.98f, 0.86f, 0.48f }, 0.5f, 0.12f, Patterns.SOLID, 0.8f, new[] { 0.85f, 0.65f, 0.25f }));
        }

        private void _buildCity(float fy, PhysicsWorld physics)
        {
            var towersA = new StaticBatchBuilder();
            var towersB = new StaticBatchBuilder();
            var sidewalks = new StaticBatchBuilder();

            float[][] blocks = { new[]{-4.2f,-4.2f}, new[]{4.2f,-4.2f}, new[]{-4.2f,4.2f}, new[]{4.2f,4.2f} };
            foreach (var bl in blocks)
                sidewalks.AddBox(bl[0], fy + 0.07f, bl[1], 2.45f, 0.07f, 2.45f, 0);

            float[][] towers = {
                new[]{-3.4f,-3.4f,0.88f,2.05f,0.88f,0f},
                new[]{-5.2f,-3.3f,0.76f,1.42f,0.82f,1f},
                new[]{-3.3f,-5.2f,0.82f,2.55f,0.76f,0f},
                new[]{ 3.4f,-3.4f,0.92f,2.35f,0.92f,1f},
                new[]{ 5.2f,-3.5f,0.78f,1.65f,0.84f,0f},
                new[]{-3.4f, 3.4f,0.86f,1.85f,0.86f,1f},
                new[]{-5.1f, 3.6f,0.75f,2.65f,0.75f,0f},
                new[]{ 3.4f, 3.4f,0.90f,2.15f,0.90f,0f},
                new[]{ 5.2f, 3.4f,0.76f,1.50f,0.80f,1f},
                new[]{ 3.5f, 5.2f,0.84f,2.85f,0.78f,1f}
            };
            for (int i = 0; i < towers.Length; i++)
            {
                float[] t = towers[i];
                float tx = t[0], tz = t[1], hx = t[2], hy = t[3], hz = t[4];
                int group = (int)t[5];
                float cy = fy + hy;
                var bld = group == 0 ? towersA : towersB;
                bld.AddBox(tx, cy, tz, hx, hy, hz, 0);
                bld.AddBox(tx, fy + hy * 2 + 0.14f, tz, hx * 0.55f, 0.14f, hz * 0.55f, 0);
                physics.staticColliders.Add(new StaticBoxCollider(tx, cy, tz, hx, hy, hz, 0, 0.52f, 0.42f));
                if (i < 6)
                    mapProxies.Add(new[] { tx, fy + System.Math.Min(hy, 1.5f), tz, System.Math.Max(hx, hz) * 1.25f, 0.42f, 0.62f, 0.88f });
            }

            _addBatch(sidewalks, Mat(new[] { 0.46f, 0.48f, 0.53f }, 0.05f, 0.58f));
            _addBatch(towersA, Mat(new[] { 0.32f, 0.42f, 0.56f }, 0.65f, 0.18f, Patterns.BUILDING_WINDOWS, 0.7f));
            _addBatch(towersB, Mat(new[] { 0.52f, 0.50f, 0.48f }, 0.45f, 0.24f, Patterns.BUILDING_WINDOWS, 0.5f));
        }

        private void _buildParkour(float fy, PhysicsWorld physics)
        {
            var ramps = new StaticBatchBuilder();
            var platforms = new StaticBatchBuilder();
            var bumpers = new StaticBatchBuilder();

            float r1y = fy + 0.42f;
            ramps.AddBox(0, r1y, -2.75f, 1.35f, 0.16f, 1.45f, 0.28f);
            physics.staticColliders.Add(new StaticBoxCollider(0, r1y, -2.75f, 1.35f, 0.16f, 1.45f, 0.28f, 0.62f, 0.24f));
            ramps.AddBox(0, r1y, 2.75f, 1.35f, 0.16f, 1.45f, -0.28f);
            physics.staticColliders.Add(new StaticBoxCollider(0, r1y, 2.75f, 1.35f, 0.16f, 1.45f, -0.28f, 0.62f, 0.24f));

            float[][] steps = { new[]{-3.1f,0.0f,0.95f,0.38f,1.15f}, new[]{3.1f,0.0f,0.95f,0.62f,1.15f} };
            foreach (var st in steps)
            {
                float px = st[0], pz = st[1], hx = st[2], hy = st[3], hz = st[4];
                platforms.AddBox(px, fy + hy, pz, hx, hy, hz, 0);
                physics.staticColliders.Add(new StaticBoxCollider(px, fy + hy, pz, hx, hy, hz, 0, 0.68f, 0.35f));
                mapProxies.Add(new[] { px, fy + hy, pz, hx * 1.1f, 0.18f, 0.72f, 0.96f });
            }

            float[][] pillars = { new[]{-1.85f,-1.35f}, new[]{1.85f,-1.35f}, new[]{-1.85f,1.35f}, new[]{1.85f,1.35f} };
            foreach (var pl in pillars)
            {
                float bx = pl[0], bz = pl[1];
                bumpers.AddBox(bx, fy + 0.55f, bz, 0.28f, 0.55f, 0.28f, 0);
                physics.staticColliders.Add(new StaticBoxCollider(bx, fy + 0.55f, bz, 0.28f, 0.55f, 0.28f, 0, 0.88f, 0.22f));
                mapProxies.Add(new[] { bx, fy + 0.55f, bz, 0.42f, 0.98f, 0.35f, 0.22f });
            }

            _addBatch(ramps, Mat(new[] { 0.96f, 0.58f, 0.14f }, 0.35f, 0.20f, Patterns.BRUSHED_METAL, 0.7f));
            _addBatch(platforms, Mat(new[] { 0.16f, 0.68f, 0.94f }, 0.45f, 0.18f, Patterns.CARBON_GRID, 0.7f));
            _addBatch(bumpers, Mat(new[] { 0.96f, 0.20f, 0.36f }, 0.82f, 0.10f, Patterns.SOLID, 0.9f));
        }

        private void _buildCyber(float fy, PhysicsWorld physics)
        {
            var cyberTowers = new StaticBatchBuilder();
            var neonArches = new StaticBatchBuilder();

            float[][] towers = {
                new[]{-3.4f,-3.4f,0.92f,2.45f,0.92f},
                new[]{ 3.4f,-3.4f,0.92f,2.75f,0.92f},
                new[]{-3.4f, 3.4f,0.92f,2.35f,0.92f},
                new[]{ 3.4f, 3.4f,0.92f,2.60f,0.92f},
                new[]{-5.1f, 0.0f,0.78f,1.95f,1.25f},
                new[]{ 5.1f, 0.0f,0.78f,1.95f,1.25f}
            };
            for (int i = 0; i < towers.Length; i++)
            {
                float[] t = towers[i];
                float tx = t[0], tz = t[1], hx = t[2], hy = t[3], hz = t[4];
                cyberTowers.AddBox(tx, fy + hy, tz, hx, hy, hz, 0);
                physics.staticColliders.Add(new StaticBoxCollider(tx, fy + hy, tz, hx, hy, hz, 0, 0.58f, 0.35f));
                mapProxies.Add(new[] {
                    tx, fy + 1.35f, tz, 1.15f,
                    i % 2 == 0 ? 0.10f : 0.96f,
                    i % 2 == 0 ? 0.92f : 0.18f,
                    i % 2 == 0 ? 1.00f : 0.78f
                });
            }

            neonArches.AddBox(-1.95f, fy + 1.35f, -4.6f, 0.18f, 1.35f, 0.18f, 0);
            neonArches.AddBox(1.95f, fy + 1.35f, -4.6f, 0.18f, 1.35f, 0.18f, 0);
            neonArches.AddBox(0.00f, fy + 2.65f, -4.6f, 2.13f, 0.16f, 0.20f, 0);
            physics.staticColliders.Add(new StaticBoxCollider(-1.95f, fy + 1.35f, -4.6f, 0.18f, 1.35f, 0.18f, 0, 0.65f, 0.3f));
            physics.staticColliders.Add(new StaticBoxCollider(1.95f, fy + 1.35f, -4.6f, 0.18f, 1.35f, 0.18f, 0, 0.65f, 0.3f));

            _addBatch(cyberTowers, Mat(new[] { 0.08f, 0.10f, 0.18f }, 0.82f, 0.12f, Patterns.CYBER_WINDOWS, 0.9f));
            _addBatch(neonArches, Mat(new[] { 0.10f, 0.95f, 0.90f }, 0.4f, 0.15f, Patterns.SOLID, 0.8f, new[] { 0.18f, 1.45f, 1.35f }));
        }
    }
}
