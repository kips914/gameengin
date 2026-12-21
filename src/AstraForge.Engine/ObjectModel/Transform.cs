using System;
using System.Collections.Generic;
using AstraForge.Engine.Math;
using System.Text.Json.Serialization;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Mandatory component of every GameObject. Stores the local transform (position /
    /// rotation / scale) plus a link to the parent Transform. The world matrix is cached
    /// and recomputed whenever the hierarchy changes. This is data + a small cache, not
    /// rendering logic.
    /// </summary>
    public class Transform : Component
    {
        public Vec3 localPosition = new Vec3();
        public Quat localRotation = new Quat();
        public Vec3 localScale = new Vec3(1, 1, 1);

        [JsonIgnore] public Transform parent = null;
        [JsonIgnore] internal List<Transform> children = new List<Transform>();
        [JsonIgnore] public Mat4 worldMatrix = new Mat4();

        public void SetParent(Transform p, bool worldPositionStays = true)
        {
            if (parent != null) parent.children.Remove(this);
            parent = p;
            if (p != null) p.children.Add(this);
            RecomputeWorld();
        }

        /// <summary>Rebuild this world matrix and cascade to descendants.</summary>
        public void RecomputeWorld()
        {
            var local = new Mat4();
            local.SetTRS(localPosition, localRotation, localScale);
            if (parent != null)
                worldMatrix = Mat4.Multiply(parent.worldMatrix, local, new Mat4());
            else
            {
                var id = new Mat4(); id.Identity();
                worldMatrix = Mat4.Multiply(id, local, new Mat4());
            }
            foreach (var c in children) c.RecomputeWorld();
        }

        public Vec3 GetWorldPosition()
        {
            RecomputeWorld();
            return new Vec3(worldMatrix.m[12], worldMatrix.m[13], worldMatrix.m[14]);
        }
    }
}
