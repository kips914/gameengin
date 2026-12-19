using System;

namespace AstraForge.Engine.Math
{
    /// <summary>Mutable 3-component float vector (port of engine/web/core/math3d.js Vec3).</summary>
    public class Vec3
    {
        public float x, y, z;

        public Vec3(float x = 0, float y = 0, float z = 0)
        {
            this.x = x; this.y = y; this.z = z;
        }

        public Vec3 Set(float x, float y, float z)
        {
            this.x = x; this.y = y; this.z = z;
            return this;
        }

        public Vec3 CopyFrom(Vec3 v)
        {
            this.x = v.x; this.y = v.y; this.z = v.z;
            return this;
        }

        public Vec3 Clone() => new Vec3(x, y, z);

        public Vec3 AddScaled(Vec3 v, float s)
        {
            x += v.x * s; y += v.y * s; z += v.z * s;
            return this;
        }

        public Vec3 Scale(float s)
        {
            x *= s; y *= s; z *= s;
            return this;
        }

        public float Dot(Vec3 v) => x * v.x + y * v.y + z * v.z;

        public float LengthSq() => x * x + y * y + z * z;

        public float Length() => MathF.Sqrt(LengthSq());

        public Vec3 Normalize()
        {
            float len = Length();
            if (len > 1e-6f) { x /= len; y /= len; z /= len; }
            return this;
        }
    }
}
