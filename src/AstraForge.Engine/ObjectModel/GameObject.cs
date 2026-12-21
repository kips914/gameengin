using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// A node of the scene graph. It is a container: identity, activation, hierarchy
    /// (parent / children) and a list of attached components. It contains no rendering,
    /// physics or UI behaviour - those live in components and systems.
    /// </summary>
    public class GameObject
    {
        public string id;
        public string name = "GameObject";
        public bool activeSelf = true;

        // Hierarchy links are runtime object references; serialization stores the parent
        // id (see parentId) and the links are rebuilt on load.
        [JsonIgnore] public GameObject parent = null;
        [JsonIgnore] public List<GameObject> children = new List<GameObject>();
        [JsonIgnore] public Transform transform { get; internal set; }

        // Serialized as a plain string, never as an object reference.
        public string parentId = null;

        internal List<Component> components = new List<Component>();

        public GameObject(string name = null)
        {
            id = Guid.NewGuid().ToString("N");
            this.name = name ?? "GameObject";
            var t = new Transform();
            AttachComponent(t);
            transform = t;
        }

        // Rebuild entry point used by the serializer: creates a GameObject without the
        // implicit default Transform so the deserialized one can take its place.
        internal static GameObject CreateForDeserialize(string id, string name, bool active)
        {
            var go = new GameObject(name);
            go.id = id;
            go.activeSelf = active;
            return go;
        }

        /// <summary>True when this object and every ancestor is active.</summary>
        public bool activeInHierarchy
        {
            get
            {
                var p = parent;
                while (p != null) { if (!p.activeSelf) return false; p = p.parent; }
                return activeSelf;
            }
        }

        internal void AttachComponent(Component c)
        {
            c.GameObject = this;
            components.Add(c);
        }

        /// <summary>Public entry point for attaching a component (e.g. from editor / clone logic in another assembly).</summary>
        public void AttachComponentPublic(Component c) => AttachComponent(c);

        public T AddComponent<T>() where T : Component, new()
        {
            var c = new T();
            AttachComponent(c);
            return c;
        }

        public T GetComponent<T>() where T : Component
        {
            foreach (var c in components) if (c is T t) return t;
            return null;
        }

        public Component[] GetComponents() => components.ToArray();

        public void SetParent(GameObject p, bool worldPositionStays = true)
        {
            if (parent != null) parent.children.Remove(this);
            parent = p;
            if (p != null) p.children.Add(this);
            transform.SetParent(p?.transform, worldPositionStays);
        }
    }
}
