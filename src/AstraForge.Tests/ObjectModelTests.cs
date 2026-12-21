using Xunit;
using AstraForge.Engine.ObjectModel;
using AstraForge.Engine.Math;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace AstraForge.Tests
{
    /// <summary>Behaviour component used to record lifecycle call order during a test run.</summary>
    internal class Recorder : Component
    {
        [JsonIgnore] public List<string> log = new List<string>();
        public int counter = 0;
        public float speed = 2.5f;
        public string label = "hello";

        public override void Awake() { log.Add("Awake"); }
        public override void OnEnable() { log.Add("OnEnable"); }
        public override void Start() { log.Add("Start"); }
        public override void Update(float dt) { log.Add("Update"); counter++; }
    }

    /// <summary>Tests for the Unity-style data model (Срез 1): GameObject/Component/Transform/Scene, serialization, runtime lifecycle.</summary>
    public class ObjectModelTests
    {
        [Fact]
        public void Scene_SaveLoad_RoundTripsWithoutLoss()
        {
            var scene = new Scene { name = "Test" };
            var parent = new GameObject("Parent");
            parent.transform.localPosition = new Vec3(1, 2, 3);
            var child = new GameObject("Child");
            child.transform.localPosition = new Vec3(0, 1, 0);
            child.SetParent(parent, false);
            var rec = parent.AddComponent<Recorder>();
            rec.speed = 3.5f; rec.label = "agent"; rec.counter = 7;
            scene.AddRoot(parent);

            string json = SceneSerializer.Serialize(scene);
            var loaded = SceneSerializer.Deserialize(json);

            Assert.Equal("Test", loaded.name);
            Assert.Single(loaded.roots);

            var lparent = loaded.roots[0];
            Assert.Equal("Parent", lparent.name);
            Assert.Equal(parent.id, lparent.id);
            Assert.Single(lparent.children);

            var lchild = lparent.children[0];
            Assert.Equal("Child", lchild.name);
            Assert.Equal(lparent, lchild.parent);

            var lrec = lparent.GetComponent<Recorder>();
            Assert.NotNull(lrec);
            Assert.Equal(3.5f, lrec.speed);
            Assert.Equal("agent", lrec.label);
            Assert.Equal(7, lrec.counter);

            // Child world position = parent local + child local (parent has no parent).
            var wp = lchild.transform.GetWorldPosition();
            Assert.Equal(1f, wp.x, 3);
            Assert.Equal(3f, wp.y, 3);
            Assert.Equal(3f, wp.z, 3);

            // Search by component type works across the hierarchy.
            Assert.Single(loaded.FindComponents<Recorder>());
        }

        [Fact]
        public void Runtime_Lifecycle_CallsInOrderAndTenFrames()
        {
            var scene = new Scene();
            var go = new GameObject("Obj");
            var rec = go.AddComponent<Recorder>();
            scene.AddRoot(go);

            var rt = new Runtime(scene);
            rt.EnterPlayMode();
            for (int i = 0; i < 10; i++) rt.Step(1f / 60f);
            rt.ExitPlayMode();

            int firstUpdate = rec.log.IndexOf("Update");
            Assert.True(firstUpdate > rec.log.IndexOf("Awake"));
            Assert.True(firstUpdate > rec.log.IndexOf("OnEnable"));
            Assert.True(firstUpdate > rec.log.IndexOf("Start"));
            Assert.Equal(10, rec.counter);
            Assert.Equal(10, rec.log.FindAll(x => x == "Update").Count);
            Assert.Contains("OnDestroy", rec.log);
        }

        [Fact]
        public void GameObject_ActiveInHierarchy_ReflectsAncestors()
        {
            var parent = new GameObject("P");
            var child = new GameObject("C");
            child.SetParent(parent, false);
            Assert.True(child.activeInHierarchy);

            parent.activeSelf = false;
            Assert.False(child.activeInHierarchy);

            parent.activeSelf = true;
            child.activeSelf = false;
            Assert.False(child.activeInHierarchy);
        }
    }
}
