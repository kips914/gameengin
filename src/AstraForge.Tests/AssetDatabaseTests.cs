using Xunit;
using AstraForge.Engine.Assets;
using AstraForge.Engine.ObjectModel;
using AstraForge.Engine.Math;
using System.IO;
using System;

namespace AstraForge.Tests
{
    /// <summary>Tests for Slice 2: Asset Database + Prefab.</summary>
    public class AssetDatabaseTests
    {
        [Fact]
        public void Prefab_InstancesIndependent_OverridesPreserved()
        {
            var src = new GameObject("Cube");
            src.transform.localPosition = new Vec3(1, 0, 0);

            var prefab = new Prefab(new AssetRef("g1", "Assets/Cube.prefab"), src);
            var a = new PrefabInstance(prefab);
            var b = new PrefabInstance(prefab);

            // Modify only instance A.
            a.instance.transform.localPosition = new Vec3(5, 0, 0);
            a.RecordOverride(a.instance.transform, "localPosition", new Vec3(5, 0, 0));

            // Instance B must be untouched (independent copy).
            Assert.Equal(1f, b.instance.transform.localPosition.x, 3);
            Assert.Equal(5f, a.instance.transform.localPosition.x, 3);
            Assert.Single(a.overrides);
            Assert.Empty(b.overrides);

            // Both still link back to the same source prefab.
            Assert.Equal(prefab, a.prefab);
            Assert.Equal(prefab, b.prefab);
        }

        [Fact]
        public void AssetDatabase_Scan_AssignsStableGuids_ResolvesRefs()
        {
            var dir = Path.Combine(Path.GetTempPath(), "afdb_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            var meshDir = Path.Combine(dir, "Meshes");
            Directory.CreateDirectory(meshDir);
            File.WriteAllText(Path.Combine(meshDir, "cube.amsh"), "{\"primitive\":\"cube\"}");

            try
            {
                var db = new AssetDatabase(dir);
                db.RegisterImporter(new MeshImporter());
                db.Scan();

                var rec = db.GetByPath("Meshes/cube.amsh");
                Assert.NotNull(rec);
                Assert.Equal("mesh", rec.type);
                Assert.NotNull(rec.artifact);
                Assert.IsType<MeshAsset>(rec.artifact);
                var guid = rec.guid;

                // GUID stays stable across a re-scan (re-import, not re-id).
                db.Scan();
                Assert.Equal(guid, db.GetByPath("Meshes/cube.amsh").guid);

                // Resolution via AssetRef.
                var aref = db.RefForPath("Meshes/cube.amsh");
                Assert.Equal(guid, db.Resolve(aref).guid);

                // Content change triggers re-import (artifact still present, guid unchanged).
                bool reimported = false;
                db.OnReimport += r => reimported = true;
                File.WriteAllText(Path.Combine(meshDir, "cube.amsh"), "{\"primitive\":\"sphere\"}");
                db.Scan();
                Assert.True(reimported);
                Assert.Equal(guid, db.GetByPath("Meshes/cube.amsh").guid);
                Assert.Equal("sphere", ((MeshAsset)db.GetByPath("Meshes/cube.amsh").artifact).primitive);
            }
            finally
            {
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
            }
        }
    }
}
