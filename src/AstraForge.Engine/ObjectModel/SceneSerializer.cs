using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Deterministic JSON serializer for Scene graphs. Design goals (per the editor
    /// architecture spec):
    ///  - deterministic: same data -> same file (insertion-ordered traversal);
    ///  - versioned: carries a formatVersion field;
    ///  - tolerant: missing fields fall back to defaults (System.Text.Json behaviour);
    ///  - no in-memory object references: component cross-links use IDs, resolved on load.
    /// Components are stored as { type, data } so new component types are supported
    /// without changing the file format.
    /// </summary>
    public static class SceneSerializer
    {
        private static readonly JsonSerializerOptions Opts = new JsonSerializerOptions
        {
            IncludeFields = true,
            WriteIndented = true
        };

        public static string Serialize(Scene scene)
        {
            var root = new JsonObject
            {
                ["formatVersion"] = scene.formatVersion,
                ["name"] = scene.name
            };
            var arr = new JsonArray();
            foreach (var r in scene.roots) Collect(arr, r);
            root["gameObjects"] = arr;
            return root.ToJsonString(Opts);
        }

        private static void Collect(JsonArray arr, GameObject go)
        {
            var compArr = new JsonArray();
            foreach (var c in go.GetComponents())
            {
                var data = JsonSerializer.SerializeToNode(c, c.GetType(), Opts);
                compArr.Add(new JsonObject { ["type"] = c.GetType().AssemblyQualifiedName, ["data"] = data });
            }
            var obj = new JsonObject
            {
                ["id"] = go.id,
                ["name"] = go.name,
                ["activeSelf"] = go.activeSelf,
                ["parentId"] = go.parent == null ? null : go.parent.id,
                ["components"] = compArr
            };
            arr.Add(obj);
            foreach (var ch in go.children) Collect(arr, ch);
        }

        public static Scene Deserialize(string json)
        {
            var doc = JsonNode.Parse(json)!.AsObject();
            int version = doc["formatVersion"]!.GetValue<int>();
            var scene = new Scene();
            scene.formatVersion = version;
            scene.name = doc["name"]?.GetValue<string>() ?? "Scene";

            var arr = doc["gameObjects"]!.AsArray();
            var map = new Dictionary<string, GameObject>();

            // Pass 1: recreate GameObjects and their components.
            foreach (var node in arr)
            {
                var o = node!.AsObject();
                string id = o["id"]!.GetValue<string>();
                string name = o["name"]?.GetValue<string>() ?? "GameObject";
                bool active = o["activeSelf"]?.GetValue<bool>() ?? true;

                var go = GameObject.CreateForDeserialize(id, name, active);
                go.components.Clear();
                go.transform = null;

                foreach (var cn in o["components"]!.AsArray())
                {
                    var co = cn!.AsObject();
                    string typeName = co["type"]!.GetValue<string>();
                    var dataNode = co["data"]!;
                    var type = Type.GetType(typeName);
                    if (type == null || !typeof(Component).IsAssignableFrom(type)) continue;
                    var dataEl = JsonSerializer.SerializeToElement(dataNode, Opts);
                    var comp = (Component)JsonSerializer.Deserialize(dataEl, type, Opts)!;
                    go.AttachComponent(comp);
                    if (comp is Transform t) go.transform = t;
                }
                map[id] = go;
                scene.roots.Add(go); // provisional; corrected in pass 2
            }

            // Pass 2: wire parent/child relationships.
            foreach (var node in arr)
            {
                var o = node!.AsObject();
                string id = o["id"]!.GetValue<string>();
                string pid = o["parentId"]?.GetValue<string>();
                if (!string.IsNullOrEmpty(pid) && map.TryGetValue(pid, out var parent))
                    map[id].SetParent(parent, false);
            }

            // Finalize: roots are objects with no parent.
            scene.roots.Clear();
            foreach (var go in map.Values)
                if (go.parent == null) scene.roots.Add(go);

            scene.RebuildIndex();
            return scene;
        }
    }
}
