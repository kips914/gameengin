using System;

namespace AstraForge.Engine.Math
{
    /// <summary>Screen-space picking ray. Port of engine/web/core/math3d.js Ray.</summary>
    public class Ray
    {
        public Vec3 origin = new Vec3();
        public Vec3 dir = new Vec3(0, 0, -1);

        public Ray SetFromScreen(float px, float py, float width, float height, Mat4 invVP)
        {
            float nx = (2.0f * px) / MathF.Max(1f, width) - 1.0f;
            float ny = 1.0f - (2.0f * py) / MathF.Max(1f, height);
            float[] nearP = Unproject(invVP.m, nx, ny, -1.0f);
            float[] farP = Unproject(invVP.m, nx, ny, 1.0f);
            origin.Set(nearP[0], nearP[1], nearP[2]);
            dir.Set(farP[0] - nearP[0], farP[1] - nearP[1], farP[2] - nearP[2]).Normalize();
            return this;
        }

        public static float[] Unproject(float[] m, float x, float y, float z)
        {
            float rx = m[0] * x + m[4] * y + m[8] * z + m[12];
            float ry = m[1] * x + m[5] * y + m[9] * z + m[13];
            float rz = m[2] * x + m[6] * y + m[10] * z + m[14];
            float rw = m[3] * x + m[7] * y + m[11] * z + m[15];
            if (rw == 0f) rw = 1e-6f;
            return new float[] { rx / rw, ry / rw, rz / rw };
        }

        public float IntersectSphere(Vec3 center, float radius)
        {
            float ocx = origin.x - center.x, ocy = origin.y - center.y, ocz = origin.z - center.z;
            float b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
            float c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
            float disc = b * b - c;
            if (disc < 0) return -1f;
            float s = MathF.Sqrt(disc);
            float t0 = -b - s;
            if (t0 > 0.001f) return t0;
            float t1 = -b + s;
            return t1 > 0.001f ? t1 : -1f;
        }
    }
}
