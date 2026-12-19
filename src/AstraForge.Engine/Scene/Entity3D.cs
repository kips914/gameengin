using System;
using AstraForge.Engine.Math;
using AstraForge.Engine.Physics;

namespace AstraForge.Engine.Scene
{
    /// <summary>A scene object. Port of engine/web/index.js Entity3D.</summary>
    public class Entity3D
    {
        public int id;
        public string name = "Object";
        public int meshType = 0;
        public Material material;
        public Vec3 position = new Vec3();
        public Quat rotation = new Quat();
        public Vec3 scale = new Vec3(1, 1, 1);
        public Mat4 modelMatrix = new Mat4();
        public RigidBody rigidBody = null;
        public bool visible = true;
        public bool isFloor = false;
        public bool isSatellite = false;
        public bool isDynamicSpawn = false;
        public string role = null;
        public bool editable = false;
        public bool locked = false;

        // satellite orbit state (studio map only)
        public float orbitAngle = 0;
        public float orbitRadius = 1.95f;
        public float orbitHeight = 0;
        public float orbitSpeed = 0.6f;

        public Entity3D(int id, string name, int meshType, Material material)
        {
            this.id = id;
            this.name = name;
            this.meshType = meshType;
            this.material = material;
            position = new Vec3();
            rotation = new Quat();
            scale = new Vec3(1, 1, 1);
            modelMatrix = new Mat4();
        }

        public void UpdateMatrix()
        {
            modelMatrix.SetTRS(position, rotation, scale);
        }

        public float GetBoundingRadius()
        {
            if (rigidBody != null) return rigidBody.boundingRadius;
            float s = MathF.Max(scale.x, MathF.Max(scale.y, scale.z));
            return (meshType == MeshTypes.CUBE ? 0.68f : 0.62f) * s;
        }
    }
}
