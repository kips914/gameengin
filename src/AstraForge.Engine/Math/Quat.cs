using System;

namespace AstraForge.Engine.Math
{
    /// <summary>Mutable quaternion (x,y,z,w). Port of engine/web/core/math3d.js Quat.</summary>
    public class Quat
    {
        public float x, y, z, w;

        public Quat(float x = 0, float y = 0, float z = 0, float w = 1)
        {
            this.x = x; this.y = y; this.z = z; this.w = w;
        }

        public Quat Identity() { x = 0; y = 0; z = 0; w = 1; return this; }

        public Quat CopyFrom(Quat q)
        {
            x = q.x; y = q.y; z = q.z; w = q.w;
            return this;
        }

        public Quat SetAxisAngle(float ax, float ay, float az, float rad)
        {
            float len = MathF.Sqrt(ax * ax + ay * ay + az * az);
            if (len < 1e-6f) return Identity();
            float half = rad * 0.5f;
            float s = MathF.Sin(half) / len;
            x = ax * s; y = ay * s; z = az * s; w = MathF.Cos(half);
            return Normalize();
        }

        // this = q * this
        public Quat MulLeft(Quat q)
        {
            float nw = q.w * w - q.x * x - q.y * y - q.z * z;
            float nx = q.w * x + q.x * w + q.y * z - q.z * y;
            float ny = q.w * y - q.x * z + q.y * w + q.z * x;
            float nz = q.w * z + q.x * y - q.y * x + q.z * w;
            x = nx; y = ny; z = nz; w = nw;
            return Normalize();
        }

        public Quat IntegrateAngularVelocity(Vec3 omega, float dt)
        {
            float ox = omega.x * dt * 0.5f;
            float oy = omega.y * dt * 0.5f;
            float oz = omega.z * dt * 0.5f;
            float dx = ox * w + oy * z - oz * y;
            float dy = oy * w + oz * x - ox * z;
            float dz = oz * w + ox * y - oy * x;
            float dw = -ox * x - oy * y - oz * z;
            x += dx; y += dy; z += dz; w += dw;
            return Normalize();
        }

        public Quat Normalize()
        {
            float len = MathF.Sqrt(x * x + y * y + z * z + w * w);
            if (len > 1e-6f) { x /= len; y /= len; z /= len; w /= len; }
            else Identity();
            return this;
        }
    }
}
