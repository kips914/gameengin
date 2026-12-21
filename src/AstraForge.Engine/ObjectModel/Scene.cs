using System;
using System.Collections.Generic;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// A serialized graph of GameObjects. Only root GameObjects are stored explicitly;
    /// the rest are reached through the hierarchy. Supports save / load, add / remove,
    /// and lookup by ID or by component type.
    /// </summary>
    public class Scene
    {
        public int formatVersion = 1;
        public string name = "Scene";
        public List<GameObject> roots = new List<GameObject>();

        private Dictionary<string, GameObject> _byId = new Dictionary<string, GameObject>();

        public void AddRoot(GameObject go) { roots.Add(go); Register(go); }

        public void Remove(GameObject go)
        {
            if (go.parent != null) go.parent.children.Remove(go);
            roots.Remove(go);
            _byId.Remove(go.id);
        }

        public GameObject FindById(string id) => _byId.TryGetValue(id, out var g) ? g : null;

        public List<T> FindComponents<T>() where T : Component
        {
            var res = new List<T>();
            foreach (var r in roots) TraverseFind(r, res);
            return res;
        }

        public void RebuildIndex()
        {
            _byId.Clear();
            foreach (var r in roots) Register(r);
        }

        private void Register(GameObject go)
        {
            _byId[go.id] = go;
            foreach (var c in go.children) Register(c);
        }

        private void TraverseFind<T>(GameObject go, List<T> res) where T : Component
        {
            foreach (var c in go.GetComponents()) if (c is T t) res.Add(t);
            foreach (var c in go.children) TraverseFind(c, res);
        }
    }
}
