using System;
using System.Collections.Generic;
using AstraForge.Engine.ObjectModel;

namespace AstraForge.Engine.Assets
{
    /// <summary>
    /// A Prefab is a serialized GameObject (or sub-tree) stored as an asset. An instance in
    /// a scene references the original and may carry per-instance overrides.
    /// </summary>
    public class Prefab
    {
        public AssetRef asset;
        public GameObject source;

        public Prefab(AssetRef asset, GameObject source) { this.asset = asset; this.source = source; }

        /// <summary>Deep-clone the source into a fresh, independent object graph.</summary>
        public GameObject Instantiate()
        {
            var json = SceneSerializer.Serialize(new AstraForge.Engine.ObjectModel.Scene { roots = new List<GameObject> { source } });
            var scene = SceneSerializer.Deserialize(json);
            return scene.roots[0];
        }

        public static string SerializeSource(GameObject go) =>
            SceneSerializer.Serialize(new AstraForge.Engine.ObjectModel.Scene { roots = new List<GameObject> { go } });

        public static GameObject DeserializeSource(string json) =>
            SceneSerializer.Deserialize(json).roots[0];
    }

    /// <summary>A live instance of a Prefab inside a scene.</summary>
    public class PrefabInstance
    {
        public Prefab prefab;
        public GameObject instance;
        public List<Override> overrides = new List<Override>();

        public PrefabInstance(Prefab prefab)
        {
            this.prefab = prefab;
            this.instance = prefab.Instantiate();
        }

        public void RecordOverride(Component comp, string field, object value)
        {
            overrides.RemoveAll(o => o.componentId == comp.GameObject.id && o.field == field);
            overrides.Add(new Override { componentId = comp.GameObject.id, field = field, value = value });
        }
    }

    public class Override
    {
        public string componentId;
        public string field;
        public object value;
    }
}
