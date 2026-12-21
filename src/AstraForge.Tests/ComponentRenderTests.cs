using Xunit;
using AstraForge.Engine.ObjectModel;
using AstraForge.Engine.Scene;

namespace AstraForge.Tests
{
    /// <summary>Tests for Slice 6: render-from-components (MeshFilter / MeshRenderer / Camera as components + model→renderer bridge).</summary>
    public class ComponentRenderTests
    {
        [Fact]
        public void Components_CanBeAddedAndRead()
        {
            var go = new GameObject("Cube");
            var mf = go.AddComponent<MeshFilter>();
            mf.meshType = MeshTypes.SPHERE;
            var mr = go.AddComponent<MeshRenderer>();
            var cam = go.AddComponent<CameraComponent>();
            cam.fov = 60f;

            Assert.Same(mf, go.GetComponent<MeshFilter>());
            Assert.Same(mr, go.GetComponent<MeshRenderer>());
            Assert.Equal(MeshTypes.SPHERE, mf.meshType);
            Assert.Equal(60f, cam.fov);
            Assert.NotNull(mr.material);
        }

        [Fact]
        public void Scene_WithRenderComponents_RoundTrips()
        {
            var scene = new Scene { name = "Render" };
            var root = new GameObject("Hero");
            root.AddComponent<MeshFilter>().meshType = MeshTypes.CAPSULE;
            var mr = root.AddComponent<MeshRenderer>();
            mr.material = Materials.Presets[2];
            root.AddComponent<CameraComponent>().fov = 55f;
            scene.AddRoot(root);

            var json = SceneSerializer.Serialize(scene);
            var loaded = SceneSerializer.Deserialize(json);

            var go = loaded.FindById(root.id);
            Assert.NotNull(go);
            Assert.Equal(MeshTypes.CAPSULE, go.GetComponent<MeshFilter>().meshType);
            Assert.Equal(55f, go.GetComponent<CameraComponent>().fov);
            Assert.NotNull(go.GetComponent<MeshRenderer>().material);
            Assert.Equal(Materials.Presets[2].name, go.GetComponent<MeshRenderer>().material.name);
        }

        [Fact]
        public void Engine_BuildsComponentShowcase()
        {
            var engine = new AstraForge.Engine.AstraForgeEngine();
            Assert.NotNull(engine.scene);
            Assert.True(engine.scene.roots.Count >= 6);
            // There must be at least one renderable (MeshFilter + MeshRenderer) object.
            bool hasRenderable = false;
            var all = engine.scene.FindComponents<MeshFilter>();
            foreach (var mf in all)
            {
                var go = mf.GameObject;
                if (go.GetComponent<MeshRenderer>() != null) { hasRenderable = true; break; }
            }
            Assert.True(hasRenderable);
            // A main camera object should exist.
            Assert.NotEmpty(engine.scene.FindComponents<CameraComponent>());
        }

        [Fact]
        public void SerializeScene_ReturnsValidJson()
        {
            var engine = new AstraForge.Engine.AstraForgeEngine();
            var json = engine.SerializeScene();
            Assert.Contains("formatVersion", json);
            Assert.Contains("gameObjects", json);
            // Round-trip through the engine API.
            engine.LoadScene(json);
            Assert.NotNull(engine.scene);
            Assert.True(engine.scene.roots.Count > 0);
        }
    }
}
