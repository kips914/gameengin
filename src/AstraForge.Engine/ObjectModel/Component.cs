using System;
using AstraForge.Engine.Math;
using System.Text.Json.Serialization;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Base class for every component attached to a GameObject. A component holds
    /// serializable data only - never rendering, physics, or UI logic (that lives in
    /// systems / behaviour components). The link back to the owning GameObject is a
    /// runtime-only reference and is intentionally NOT serialized.
    /// </summary>
    public abstract class Component
    {
        public bool enabled = true;

        // Runtime-only owner. Never written to scene files.
        [JsonIgnore]
        public GameObject GameObject { get; internal set; }

        public Transform transform => GameObject?.transform;

        // Lifecycle (overridable). Driven by Runtime in the documented order.
        public virtual void Awake() { }
        public virtual void OnEnable() { }
        public virtual void Start() { }
        public virtual void FixedUpdate(float fixedDt) { }
        public virtual void Update(float dt) { }
        public virtual void LateUpdate(float dt) { }
        public virtual void OnDisable() { }
        public virtual void OnDestroy() { }
    }
}
